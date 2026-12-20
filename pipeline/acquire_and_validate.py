"""Acquire (or verify local), validate, and load authentic Bank360 datasets into DuckDB.

Sources:
1. UCI Bank Marketing (bank-full.csv, bank-additional-full.csv) — Moro, Cortez & Rita (2014).
2. Official Economic Survey of India Statistical Appendix Tables 3.1, 3.2, 3.3 (sourced from RBI).
"""

from __future__ import annotations

import hashlib
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.request import urlretrieve

import duckdb
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA_RAW = ROOT / "data" / "raw"
DATA_PROCESSED = ROOT / "data" / "processed"
UCI_DIR = DATA_RAW / "uci_unpacked"
DUCKDB_PATH = DATA_PROCESSED / "bank360.duckdb"

UCI_URL = "https://archive.ics.uci.edu/static/public/222/bank+marketing.zip"
ECON_SURVEY_URLS = {
    "economic_survey_tab3_1.xlsx": "https://www.indiabudget.gov.in/economicsurvey/doc/stat/tab3.1.xlsx",
    "economic_survey_tab3_2.xlsx": "https://www.indiabudget.gov.in/economicsurvey/doc/stat/tab3.2.xlsx",
    "economic_survey_tab3_3.xlsx": "https://www.indiabudget.gov.in/economicsurvey/doc/stat/tab3.3.xlsx",
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_raw_files(allow_download: bool = False) -> None:
    DATA_RAW.mkdir(parents=True, exist_ok=True)
    DATA_PROCESSED.mkdir(parents=True, exist_ok=True)

    bank_full_path = UCI_DIR / "bank" / "bank-full.csv"
    bank_add_path = UCI_DIR / "bank-additional" / "bank-additional" / "bank-additional-full.csv"

    if not (bank_full_path.exists() and bank_add_path.exists()):
        zip_path = DATA_RAW / "bank+marketing.zip"
        if not zip_path.exists():
            if not allow_download:
                raise FileNotFoundError(
                    f"Missing UCI dataset at {bank_full_path}. Run with --download to fetch from {UCI_URL}."
                )
            urlretrieve(UCI_URL, zip_path)
        with zipfile.ZipFile(zip_path, "r") as zf:
            zf.extractall(UCI_DIR)
        with zipfile.ZipFile(UCI_DIR / "bank.zip", "r") as zf:
            zf.extractall(UCI_DIR / "bank")
        with zipfile.ZipFile(UCI_DIR / "bank-additional.zip", "r") as zf:
            zf.extractall(UCI_DIR / "bank-additional")

    for fname, url in ECON_SURVEY_URLS.items():
        fpath = DATA_RAW / fname
        if not fpath.exists():
            if not allow_download:
                raise FileNotFoundError(
                    f"Missing Economic Survey file {fpath}. Place officially downloaded file there or pass --download."
                )
            urlretrieve(url, fpath)


def reconstruct_chronology(df: pd.DataFrame) -> pd.DataFrame:
    """Reconstruct sequential campaign month-block index from file ordering.

    Per UCI documentation (bank-names.txt), bank-full.csv is ordered chronologically
    from May 2008 to November 2010. Year is inferred solely from sequential month
    rollovers for transparent EDA/temporal splitting — never treated as an exact date.
    """
    out = df.copy()
    out["row_id"] = np.arange(len(out), dtype=np.int64)
    months = out["month"].astype(str).tolist()

    block_ids = np.zeros(len(out), dtype=np.int32)
    cur_block = 0
    for i in range(1, len(months)):
        if months[i] != months[i - 1]:
            cur_block += 1
        block_ids[i] = cur_block
    out["month_block_id"] = block_ids

    month_order = {
        "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
        "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
    }
    # Assign calendar year by stepping forward when month index decreases.
    # Start at May 2008 as documented in bank-names.txt.
    block_months = out.groupby("month_block_id")["month"].first().tolist()
    year = 2008
    prev_m = month_order[block_months[0]]
    block_year: dict[int, int] = {0: year}
    block_label: dict[int, str] = {0: f"{year}-{prev_m:02d}"}
    for b in range(1, len(block_months)):
        cur_m = month_order[block_months[b]]
        if cur_m < prev_m:
            year += 1
        block_year[b] = year
        block_label[b] = f"{year}-{cur_m:02d}"
        prev_m = cur_m

    out["inferred_year"] = out["month_block_id"].map(block_year).astype(np.int32)
    out["inferred_period"] = out["month_block_id"].map(block_label)
    out["month_num"] = out["month"].map(month_order).astype(np.int32)
    out["target"] = (out["y"] == "yes").astype(np.int8)
    return out


def validate_and_build_duckdb(allow_download: bool = False) -> dict[str, Any]:
    ensure_raw_files(allow_download=allow_download)

    bank_full_path = UCI_DIR / "bank" / "bank-full.csv"
    bank_add_path = UCI_DIR / "bank-additional" / "bank-additional" / "bank-additional-full.csv"

    bf = pd.read_csv(bank_full_path, sep=";")
    ba = pd.read_csv(bank_add_path, sep=";")

    # Strict schema assertions
    expected_bf_cols = [
        "age", "job", "marital", "education", "default", "balance", "housing", "loan",
        "contact", "day", "month", "duration", "campaign", "pdays", "previous", "poutcome", "y",
    ]
    assert list(bf.columns) == expected_bf_cols, f"Unexpected bank-full columns: {list(bf.columns)}"
    assert len(bf) == 45211, f"Expected 45211 rows in bank-full.csv, got {len(bf)}"
    assert int(bf.isna().sum().sum()) == 0, "Unexpected null values in bank-full.csv"
    assert set(bf["y"].unique()) == {"yes", "no"}, "Unexpected target values"

    bf_clean = reconstruct_chronology(bf)
    assert bf_clean["inferred_year"].min() == 2008 and bf_clean["inferred_year"].max() == 2010, (
        f"Chronology reconstruction sanity check failed: {bf_clean['inferred_year'].unique()}"
    )

    # Flag exact duplicates excluding duration (record-level caveat)
    feature_cols_no_dur = [c for c in expected_bf_cols if c != "duration"]
    bf_clean["is_dup_excl_duration"] = bf_clean.duplicated(subset=feature_cols_no_dur, keep=False).astype(np.int8)

    # Reconstruct chronology for bank-additional-full.csv (separate table — NEVER joined!)
    ba_clean = reconstruct_chronology(ba)

    # Save cleaned parquet + DuckDB
    bf_clean.to_parquet(DATA_PROCESSED / "bank_full.parquet", index=False)
    ba_clean.to_parquet(DATA_PROCESSED / "bank_additional_full.parquet", index=False)

    if DUCKDB_PATH.exists():
        DUCKDB_PATH.unlink()
    con = duckdb.connect(str(DUCKDB_PATH))
    con.execute("CREATE TABLE bank_campaigns AS SELECT * FROM read_parquet(?)", [str(DATA_PROCESSED / "bank_full.parquet")])
    con.execute("CREATE TABLE bank_additional_benchmark AS SELECT * FROM read_parquet(?)", [str(DATA_PROCESSED / "bank_additional_full.parquet")])
    con.close()

    # Build data quality summary
    unknown_counts = {
        col: int((bf_clean[col] == "unknown").sum())
        for col in ["job", "marital", "education", "default", "housing", "loan", "contact", "poutcome"]
    }
    quality_report = {
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "primary_dataset": {
            "name": "UCI Bank Marketing (bank-full.csv)",
            "source_url": "https://archive.ics.uci.edu/dataset/222/bank+marketing",
            "doi": "10.24432/C5K306",
            "sha256": sha256_file(bank_full_path),
            "rows": int(len(bf_clean)),
            "columns": len(expected_bf_cols),
            "positives": int(bf_clean["target"].sum()),
            "base_conversion_rate": float(bf_clean["target"].mean()),
            "exact_duplicates_all_cols": int(bf.duplicated().sum()),
            "exact_duplicates_excl_duration": int(bf.drop(columns=["duration"]).duplicated().sum()),
            "null_cells": int(bf.isna().sum().sum()),
            "unknown_value_counts": unknown_counts,
            "not_previously_contacted_count": int((bf_clean["pdays"] == -1).sum()),
            "not_previously_contacted_pct": float((bf_clean["pdays"] == -1).mean()),
            "negative_balance_count": int((bf_clean["balance"] < 0).sum()),
            "zero_balance_count": int((bf_clean["balance"] == 0).sum()),
            "balance_eur_quantiles": {
                k: float(v)
                for k, v in bf_clean["balance"].quantile([0.0, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99, 1.0]).items()
            },
            "age_range": [int(bf_clean["age"].min()), int(bf_clean["age"].max())],
            "month_blocks": int(bf_clean["month_block_id"].nunique()),
            "inferred_periods": [str(bf_clean["inferred_period"].iloc[0]), str(bf_clean["inferred_period"].iloc[-1])],
            "limitations": [
                "Historical Portuguese banking telemarketing campaigns (May 2008 – Nov 2010), not Indian or ICICI Bank customers.",
                "No unique customer identifier exists; repeated records cannot be deduplicated to unique households.",
                "Actual subscribed term deposit principal amounts are not observed in the dataset.",
                "Balance represents average yearly balance in EUR and cannot be assumed to equal investable surplus.",
                "Year is inferred solely from sequential month rollovers in the date-ordered file.",
                "Call duration is excluded from all predictive models because it is unknown prior to dialing.",
            ],
        },
        "secondary_benchmark": {
            "name": "UCI Bank Marketing Additional (bank-additional-full.csv)",
            "sha256": sha256_file(bank_add_path),
            "rows": int(len(ba_clean)),
            "columns": int(ba.shape[1]),
            "positives": int(ba_clean["target"].sum()),
            "base_conversion_rate": float(ba_clean["target"].mean()),
            "exact_duplicates_all_cols": int(ba.duplicated().sum()),
            "exact_duplicates_excl_duration": int(ba.drop(columns=["duration"]).duplicated().sum()),
            "not_previously_contacted_pct": float((ba_clean["pdays"] == 999).mean()),
            "selection_rationale": (
                "bank-full.csv is selected as the primary platform dataset because it contains account balance (EUR), "
                "larger sample size (45,211 vs 41,188), far fewer duplicate rows excluding duration (16 vs 1,784), "
                "and higher historical re-contact coverage (18.3% vs 3.7%). bank-additional-full.csv is retained "
                "strictly as an independent macro-context benchmark and is never merged with bank-full.csv."
            ),
        },
        "raw_indian_files_sha256": {
            fname: sha256_file(DATA_RAW / fname) for fname in ECON_SURVEY_URLS
        },
    }

    (DATA_PROCESSED / "data_quality.json").write_text(json.dumps(quality_report, indent=2), encoding="utf-8")
    return quality_report


if __name__ == "__main__":
    import sys

    report = validate_and_build_duckdb(allow_download="--download" in sys.argv)
    print(json.dumps(report, indent=2))

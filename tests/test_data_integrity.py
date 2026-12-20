from __future__ import annotations

import json
from pathlib import Path

import duckdb
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
PROC = ROOT / "data" / "processed"


def test_uci_primary_integrity() -> None:
    df = pd.read_parquet(PROC / "bank_full_segmented.parquet")
    assert len(df) == 45211
    assert int(df["target"].sum()) == 5289
    assert int(df.isna().sum().sum()) == 0
    assert df["month_block_id"].nunique() == 30
    assert set(df["inferred_year"].unique()) == {2008, 2009, 2010}
    assert df["segment"].nunique() == 6


def test_no_dataset_mixing_in_duckdb() -> None:
    con = duckdb.connect(str(PROC / "bank360.duckdb"), read_only=True)
    n_main = con.execute("SELECT COUNT(*) FROM bank_campaigns").fetchone()[0]
    n_add = con.execute("SELECT COUNT(*) FROM bank_additional_benchmark").fetchone()[0]
    con.close()
    assert n_main == 45211
    assert n_add == 41188


def test_sales_model_leakage_excluded() -> None:
    report = json.loads((PROC / "sales_model_report.json").read_text(encoding="utf-8"))
    for forbidden in ("duration", "campaign", "month_block_id", "inferred_year", "inferred_period", "age", "marital", "education", "job", "y", "target"):
        assert forbidden not in report["core_features"]
    assert report["selected_feature_set"] == "non_demographic"
    assert report["holdout_evaluation_calibrated"]["n"] == 11034
    assert report["holdout_evaluation_calibrated"]["roc_auc"] > 0.70
    assert report["duration_leakage_audit"]["roc_auc"] > report["holdout_evaluation_calibrated"]["roc_auc"] + 0.05


def test_indian_market_data_verified() -> None:
    im = json.loads((PROC / "indian_markets.json").read_text(encoding="utf-8"))
    states = im["state_banking"]["states"]
    all_india = im["state_banking"]["all_india"]
    assert len(states) == 36
    assert len(im["state_banking"]["regions"]) == 6
    sum_dep = sum(s["deposits_2025_cr"] for s in states)
    assert abs(sum_dep - all_india["deposits_2025_cr"]) / all_india["deposits_2025_cr"] < 0.002

    # Cross-check independent ICICI FY2026 standalone figures
    icici = im["icici_benchmark"]
    fy26 = icici["annual_series"][-1]
    assert fy26["fy"] == "FY2026"
    assert fy26["deposits_bn"] == 17946.25
    assert fy26["advances_bn"] == 15538.93
    assert fy26["nim_pct"] == 4.32
    assert fy26["gross_npa_pct_derived"] == 1.40
    assert fy26["net_npa_pct"] == 0.33
    assert fy26["car_pct"] == 17.18

"""Reproducible end-to-end offline build pipeline for Bank360."""

from __future__ import annotations

import sys

from pipeline.acquire_and_validate import validate_and_build_duckdb
from pipeline.eda_and_segments import run_customer_intelligence
from pipeline.indian_markets import run_indian_markets
from pipeline.train_sales_model import run_sales_engine


def main() -> None:
    allow_dl = "--download" in sys.argv
    print("[1/4] Validating raw datasets and building DuckDB store...")
    validate_and_build_duckdb(allow_download=allow_dl)
    print("[2/4] Running Customer Intelligence & segmentation...")
    run_customer_intelligence()
    print("[3/4] Training, calibrating, and evaluating Sales Propensity Engine...")
    r = run_sales_engine()
    print(f"      Selected: {r['selected_model']} ({r['calibration_selected']}) | Holdout ROC={r['holdout_evaluation_calibrated']['roc_auc']} PR={r['holdout_evaluation_calibrated']['pr_auc']} Lift@10%={r['holdout_evaluation_calibrated']['lift_at_10pct']}x")
    print("[4/4] Parsing verified Indian banking market datasets...")
    run_indian_markets()
    print("Bank360 pipeline complete.")


if __name__ == "__main__":
    main()

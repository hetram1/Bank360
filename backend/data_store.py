"""Read-only in-memory analytical store loaded once from verified processed artifacts."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd

from engine.policy import build_hypothetical_policy_overlay

ROOT = Path(__file__).resolve().parent.parent
DATA_PROCESSED = ROOT / "data" / "processed"


class Bank360Store:
    def __init__(self) -> None:
        self.data_quality: dict[str, Any] = json.loads((DATA_PROCESSED / "data_quality.json").read_text(encoding="utf-8"))
        self.customer_intelligence: dict[str, Any] = json.loads((DATA_PROCESSED / "customer_intelligence.json").read_text(encoding="utf-8"))
        self.sales_model_report: dict[str, Any] = json.loads((DATA_PROCESSED / "sales_model_report.json").read_text(encoding="utf-8"))
        self.indian_markets: dict[str, Any] = json.loads((DATA_PROCESSED / "indian_markets.json").read_text(encoding="utf-8"))

        # Untouched chronological holdout population used for lead explorer & Strategy Optimizer
        self.holdout_leads: pd.DataFrame = pd.read_parquet(DATA_PROCESSED / "holdout_leads.parquet").reset_index(drop=True)
        # Separate deterministically seeded HYPOTHETICAL policy overlay (never conflated with observed UCI data!)
        self.policy_overlay: pd.DataFrame = build_hypothetical_policy_overlay(self.holdout_leads, seed=2026)

        # Precompute quick searchable metadata
        self.segments_list: list[str] = [s["segment"] for s in self.customer_intelligence["segments"]]
        self.jobs_list: list[str] = sorted(self.holdout_leads["job"].unique().tolist())

    def get_executive_overview(self) -> dict[str, Any]:
        """Distill high-signal executive metrics directly from verified artifacts (zero hardcoding)."""
        ci = self.customer_intelligence
        sm = self.sales_model_report
        im = self.indian_markets
        ai = im["state_banking"]["all_india"]
        icici_latest = im["icici_benchmark"]["annual_series"][-1]
        gain_10 = next((g for g in sm["capacity_matched_gains"] if g["capacity_pct"] == 10.0), sm["capacity_matched_gains"][0])
        gain_20 = next((g for g in sm["capacity_matched_gains"] if g["capacity_pct"] == 20.0), sm["capacity_matched_gains"][1])
        top_states = sorted(im["state_banking"]["states"], key=lambda s: s["research_screen_score"], reverse=True)[:5]

        return {
            "product": {
                "name": "Bank360",
                "subtitle": "Banking Strategy & Decision Intelligence Platform",
                "tagline": "Acquire Smarter. Serve Better. Grow Responsibly.",
                "disclaimer": "Independent public-data research and decision-support platform. Not affiliated with or endorsed by any bank.",
            },
            "data_summary": {
                "campaign_records": ci["total_records"],
                "campaign_conversions": ci["total_conversions"],
                "overall_conversion_rate": ci["overall_conversion_rate"],
                "holdout_records": sm["holdout_evaluation_calibrated"]["n"],
                "holdout_base_rate": sm["holdout_evaluation_calibrated"]["base_rate"],
                "states_tracked": len(im["state_banking"]["states"]),
            },
            "sales_headline": {
                "selected_model": sm["selected_model"],
                "calibration": sm["calibration_selected"],
                "holdout_roc_auc": sm["holdout_evaluation_calibrated"]["roc_auc"],
                "holdout_pr_auc": sm["holdout_evaluation_calibrated"]["pr_auc"],
                "gain_at_10pct": gain_10,
                "gain_at_20pct": gain_20,
                "train_base_rate": sm["distribution_shift"]["train_wave"]["base_rate"],
                "holdout_base_rate": sm["distribution_shift"]["holdout_wave"]["base_rate"],
            },
            "segment_highlights": [
                {
                    "segment": s["segment"],
                    "code": s["code"],
                    "records": s["records"],
                    "conversion_rate": s["conversion_rate"],
                    "lift_vs_avg": s["lift_vs_avg"],
                    "median_balance_eur": s["median_balance_eur"],
                    "color": s["color"],
                }
                for s in ci["segments"]
            ],
            "india_headline": {
                "all_india_deposits_2025_cr": ai["deposits_2025_cr"],
                "all_india_deposit_yoy": ai["deposit_yoy_2025"],
                "all_india_credit_2025_cr": ai["credit_2025_cr"],
                "all_india_credit_yoy": ai["credit_yoy_2025"],
                "all_india_cd_ratio": ai["cd_ratio_2025"],
                "top_screened_states": [
                    {
                        "name": s["name"],
                        "region": s["region"],
                        "deposits_2025_cr": s["deposits_2025_cr"],
                        "deposit_yoy_2025": s["deposit_yoy_2025"],
                        "credit_yoy_2025": s["credit_yoy_2025"],
                        "cd_ratio_2025": s["cd_ratio_2025"],
                        "research_screen_score": s["research_screen_score"],
                    }
                    for s in top_states
                ],
                "icici_fy26_context": {
                    "deposits_bn": icici_latest["deposits_bn"],
                    "advances_bn": icici_latest["advances_bn"],
                    "nim_pct": icici_latest["nim_pct"],
                    "car_pct": icici_latest["car_pct"],
                    "net_npa_pct": icici_latest["net_npa_pct"],
                    "gross_npa_pct_derived": icici_latest["gross_npa_pct_derived"],
                    "avg_casa_pct": icici_latest["avg_casa_pct"],
                },
            },
            "data_separation_legend": [
                {"kind": "Observed historical data", "example": "UCI Bank Marketing 45,211 records (Portugal, 2008–2010)"},
                {"kind": "Official reported statistics", "example": "RBI BSR 1 & 2 via Economic Survey Table 3.3 & ICICI FY26 MD&A"},
                {"kind": "Derived analytical results", "example": "MECE segments, YoY/CAGR, C-D ratios, SHAP attributions"},
                {"kind": "Model predictions", "example": "Chronological holdout calibrated subscription probabilities"},
                {"kind": "Financial assumptions", "example": "INR deposit tickets, retention tenure, SLR/CRR drag, outreach costs"},
                {"kind": "Hypothetical policy overlay", "example": "Simulated consent, DNC, and open grievance gates (NOT real authorization)"},
            ],
        }


_STORE: Bank360Store | None = None


def get_store() -> Bank360Store:
    global _STORE
    if _STORE is None:
        _STORE = Bank360Store()
    return _STORE

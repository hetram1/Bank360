from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_core_get_endpoints() -> None:
    assert client.get("/api/health").status_code == 200
    ov = client.get("/api/overview").json()
    assert ov["data_summary"]["campaign_records"] == 45211
    assert len(ov["india_headline"]["top_screened_states"]) == 5
    assert len(ov["sales_headline"]["capacity_matched_gains"]) >= 6

    ci = client.get("/api/customer-intelligence").json()
    assert len(ci["segments"]) == 6
    assert "segment_campaign_fatigue" in ci
    assert ci["segment_campaign_fatigue"]["Higher-Balance Savers"][0]["conversion_rate"] > 0.20

    sm = client.get("/api/sales-intelligence").json()
    assert "non_demographic" in {m["feature_set"] for m in sm["model_comparison"]}

    im = client.get("/api/indian-markets").json()
    assert len(im["state_banking"]["states"]) == 36

    leads = client.get("/api/leads?limit=10").json()
    assert leads["total"] == 11034
    assert len(leads["rows"]) == 10

    elig = client.get("/api/leads?status=eligible&limit=5").json()
    rev = client.get("/api/leads?status=review&limit=5").json()
    blk = client.get("/api/leads?status=blocked&limit=5").json()
    assert elig["total"] + rev["total"] + blk["total"] == 11034


def test_optimize_and_report_exports() -> None:
    payload = {
        "num_rms": 6,
        "working_days": 20,
        "contacts_per_day": 20,
        "campaign_budget_inr": 800000,
        "deposit_target_inr": 100000000,
        "differentiated_economics": True,
        "min_prob_mode": "prior_adjusted_diag",
    }
    res = client.post("/api/optimize", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert data["solver_status"] in ("optimal_lp_integral", "near_optimal_lp_guided", "optimal_milp_exact")
    assert "optimality_gap_pct" in data
    assert "customer_protection_impact" in data
    assert data["strategies"]["responsible_optimal"]["contacts_selected"] > 0
    assert data["strategies"]["responsible_optimal"]["contacts_selected"] <= 2400

    md = client.post("/api/report/markdown", json=payload)
    assert md.status_code == 200
    assert "Campaign Strategy Decision Brief" in md.text

    pdf = client.post("/api/report/pdf", json=payload)
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"


def test_pdays_missing_display_regression() -> None:
    # Row 39989 has pdays == -1 (never previously contacted); must NOT display "0"!
    res = client.get("/api/leads?search_id=39989").json()
    assert res["total"] == 1
    row = res["rows"][0]
    assert row["pdays"] == -1
    for d in row["drivers"]:
        if d["feature"] == "pdays_clean":
            assert d["value"] == "Not previously contacted"


def test_default_planner_savings_and_single_roi_reconcile() -> None:
    data = client.post("/api/optimize", json={}).json()
    opt = data["strategies"]["responsible_optimal"]
    trad = data["strategies"]["untargeted"]
    targ = data["strategies"]["propensity_ranking"]
    assert "primary_roi_pct" in opt
    assert "annualized_roi_pct" not in opt
    assert "scenario_roi_pct" not in opt
    # Verify exact dynamic savings math
    sv_t = data["savings_vs_traditional"]
    assert sv_t["contacts_saved"] == trad["contacts_selected"] - opt["contacts_selected"]
    assert sv_t["campaign_spend_saved_inr"] == pytest.approx(trad["campaign_expenditure_inr"] - opt["campaign_expenditure_inr"])
    # Verify total_all_in_cost = campaign_expenditure + incremental_servicing
    assert opt["total_all_in_cost_inr"] == pytest.approx(opt["campaign_expenditure_inr"] + opt["incremental_servicing_cost_inr"], abs=0.05)
    assert opt["primary_roi_pct"] == pytest.approx(round(opt["estimated_contribution_inr"] / opt["total_all_in_cost_inr"] * 100.0, 1))
    assert data["savings_vs_targeted"]["contacts_saved"] == targ["contacts_selected"] - opt["contacts_selected"]
    assert set(data["objectives"].keys()) == {"max_contribution", "max_deposits", "min_cost_target"}
    assert "resilience" in data
    assert "frontier_points" in data

    # Verify objective switch returns genuinely distinct objective outputs
    d_min = client.post("/api/optimize", json={"objective": "min_cost_target", "deposit_target_inr": 80_000_000}).json()
    assert d_min["objective"] == "min_cost_target"
    assert d_min["solver_feasible"] is True
    assert d_min["strategies"]["responsible_optimal"]["total_all_in_cost_inr"] <= opt["total_all_in_cost_inr"] + 0.01

    d_dep = client.post("/api/optimize", json={"objective": "max_deposits"}).json()
    assert d_dep["objective"] == "max_deposits"
    assert d_dep["strategies"]["responsible_optimal"]["expected_deposit_mobilization_inr"] >= opt["expected_deposit_mobilization_inr"] - 0.01

    # Verify exact minimum manual reviews needed & infeasible summary
    assert data["resilience"]["conditional_review_opportunity"]["min_reviews_needed_to_meet_target"] == 64
    d_inf = client.post("/api/optimize", json={"objective": "min_cost_target", "deposit_target_inr": 200_000_000}).json()
    assert d_inf["solver_feasible"] is False
    inf_s = d_inf["infeasible_summary"]
    assert inf_s["max_achievable_current_constraints_inr"] < inf_s["eligible_pool_ceiling_inr"]
    assert inf_s["shortfall_current_constraints_inr"] > 0
    assert inf_s["best_feasible_alternative"]["contacts_selected"] > 0


def test_invalid_inputs_rejected() -> None:
    bad = client.post("/api/optimize", json={"num_rms": -2})
    assert bad.status_code == 422
    bad2 = client.post("/api/optimize", json={"slr_pct": 50, "crr_pct": 25})
    # Note: schema allows slr<=50 and crr<=25 individually, valid sum=75; check impossible holding period
    assert bad2.status_code == 200
    bad3 = client.post("/api/optimize", json={"holding_period_years": 0})
    assert bad3.status_code == 422

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_core_get_endpoints() -> None:
    assert client.get("/api/health").status_code == 200
    ov = client.get("/api/overview").json()
    assert ov["data_summary"]["campaign_records"] == 45211
    assert len(ov["india_headline"]["top_screened_states"]) == 5

    ci = client.get("/api/customer-intelligence").json()
    assert len(ci["segments"]) == 6

    sm = client.get("/api/sales-intelligence").json()
    assert "non_demographic" in {m["feature_set"] for m in sm["model_comparison"]}

    im = client.get("/api/indian-markets").json()
    assert len(im["state_banking"]["states"]) == 36

    leads = client.get("/api/leads?limit=10").json()
    assert leads["total"] == 11034
    assert len(leads["rows"]) == 10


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


def test_invalid_inputs_rejected() -> None:
    bad = client.post("/api/optimize", json={"num_rms": -2})
    assert bad.status_code == 422
    bad2 = client.post("/api/optimize", json={"slr_pct": 50, "crr_pct": 25})
    # Note: schema allows slr<=50 and crr<=25 individually, valid sum=75; check impossible holding period
    assert bad2.status_code == 200
    bad3 = client.post("/api/optimize", json={"holding_period_years": 0})
    assert bad3.status_code == 422

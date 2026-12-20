from __future__ import annotations

import numpy as np
import pandas as pd

from engine.finance import FinancialAssumptions
from engine.optimizer import OperationalConfig, _solve_milp_selection, optimize_campaign
from engine.policy import PolicyConfig


def _tiny_dataset() -> tuple[pd.DataFrame, pd.DataFrame]:
    df = pd.DataFrame({
        "row_id": [10, 11, 12, 13, 14],
        "age": [40, 45, 50, 32, 36],
        "job": ["management", "technician", "retired", "services", "admin."],
        "balance": [6000.0, 2000.0, 1000.0, 100.0, -50.0],
        "housing": ["no", "yes", "no", "no", "no"],
        "loan": ["no", "no", "no", "no", "no"],
        "default": ["no", "no", "no", "no", "no"],
        "contact": ["cellular", "cellular", "cellular", "cellular", "cellular"],
        "education": ["tertiary", "tertiary", "secondary", "secondary", "secondary"],
        "campaign": [1, 1, 2, 1, 1],
        "poutcome": ["success", "failure", "unknown", "unknown", "unknown"],
        "segment": [
            "Prior Converters (Warm)",
            "High-Balance Borrowers",
            "Mid-Balance New Prospects",
            "Mid-Balance New Prospects",
            "Credit-Stress / Review First",
        ],
        "prob_calibrated": [0.35, 0.25, 0.20, 0.02, 0.40],
        "prob_prior_adjusted_diag": [0.45, 0.30, 0.25, 0.03, 0.50],
        "target": [1, 0, 1, 0, 1],
        "top_drivers_json": ["[]"] * 5,
    })
    ov = pd.DataFrame({
        "row_id": [10, 11, 12, 13, 14],
        "consent_status": ["granted", "granted", "granted", "granted", "granted"],
        "open_grievance": [False] * 5,
        "cooling_off": [False] * 5,
        "requires_suitability_review": [False, True, False, False, False],
        "is_hypothetical_policy": [True] * 5,
    })
    return df, ov


def test_milp_exact_knapsack_solution() -> None:
    # Hand-verified knapsack:
    # Lead 0: EV=600, cost=300, review=0
    # Lead 1: EV=500, cost=200, review=1
    # Lead 2: EV=450, cost=200, review=0
    # Lead 3: EV=-50, cost=100, review=0
    # Budget=400, capacity=3, review_cap=1 -> Optimal is {1, 2} (EV=950, cost=400), NOT {0} (EV=600, cost=300)!
    ev = np.array([600.0, 500.0, 450.0, -50.0])
    costs = np.array([300.0, 200.0, 200.0, 100.0])
    eligible = np.array([True, True, True, True])
    rev = np.array([False, True, False, False])
    sel, status = _solve_milp_selection(
        ev=ev, costs=costs, eligible=eligible, requires_review=rev,
        max_contacts=3, available_var_budget=400.0, review_cap=1, skip_negative_ev=True,
    )
    assert status == "milp_highs_optimal"
    assert sel.tolist() == [False, True, True, False]

    # Now tighten review_cap=0 -> Lead 1 blocked, optimal becomes {0} (EV=600 <= 400 budget; {0,2} costs 500 > 400)!
    sel2, _ = _solve_milp_selection(
        ev=ev, costs=costs, eligible=eligible, requires_review=rev,
        max_contacts=3, available_var_budget=400.0, review_cap=0, skip_negative_ev=True,
    )
    assert sel2.tolist() == [True, False, False, False]


def test_optimizer_edge_cases_and_honesty_note() -> None:
    df, ov = _tiny_dataset()
    fin = FinancialAssumptions(
        avg_deposit_inr=200_000.0,
        holding_period_years=1.5,
        use_ftp_model=False,
        direct_net_spread_pct=1.5,
        outreach_cost_inr=250.0,
        onboarding_cost_inr=450.0,
        fixed_campaign_cost_inr=1_000.0,
        differentiated_economics=False,
    )

    # Zero capacity
    z_cap = optimize_campaign(df, ov, OperationalConfig(num_rms=0), fin, PolicyConfig())
    assert z_cap["strategies"]["responsible_optimal"]["contacts_selected"] == 0

    # Budget below fixed campaign cost
    low_b = optimize_campaign(df, ov, OperationalConfig(campaign_budget_inr=500.0), fin, PolicyConfig())
    assert low_b["strategies"]["responsible_optimal"]["contacts_selected"] == 0
    assert low_b["solver_status"] == "zero_capacity_or_insufficient_fixed_budget"

    # Normal run: uniform equivalence honesty note MUST be populated; credit stress lead 14 (p=0.40) blocked!
    res = optimize_campaign(df, ov, OperationalConfig(num_rms=1, working_days=5, contacts_per_day=1, campaign_budget_inr=50_000.0, deposit_target_inr=50_000_000.0), fin, PolicyConfig())
    assert res["uniform_equivalence_note"] is not None
    assert res["reverse_plan"]["achievable"] is False
    selected_ids = {r["row_id"] for r in res["selected_preview"]}
    assert 14 not in selected_ids  # Credit-stress shielded even though highest p=0.40!
    assert 13 not in selected_ids  # Negative EV skipped!

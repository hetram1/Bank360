from __future__ import annotations

import numpy as np
import pandas as pd

from engine.finance import FinancialAssumptions
from engine.optimizer import OperationalConfig, _solve_selection_with_gap, optimize_campaign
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
            "Previous Subscribers",
            "Customers with Recorded Loans",
            "New Prospects",
            "New Prospects",
            "Review Required",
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


def test_exact_milp_knapsack_and_proven_flag() -> None:
    ev = np.array([600.0, 500.0, 450.0, -50.0])
    costs = np.array([300.0, 200.0, 200.0, 100.0])
    eligible = np.array([True, True, True, True])
    rev = np.array([False, True, False, False])
    sel, meta = _solve_selection_with_gap(
        ev=ev, costs=costs, eligible=eligible, requires_review=rev,
        max_contacts=3, available_var_budget=400.0, review_cap=1, skip_negative_ev=True,
    )
    assert meta["proven_optimal"] is True
    assert meta["status"] == "optimal_milp_exact"
    assert sel.tolist() == [False, True, True, False]

    sel2, meta2 = _solve_selection_with_gap(
        ev=ev, costs=costs, eligible=eligible, requires_review=rev,
        max_contacts=3, available_var_budget=400.0, review_cap=0, skip_negative_ev=True,
    )
    assert meta2["proven_optimal"] is True
    assert sel2.tolist() == [True, False, False, False]


def test_strategies_share_protection_rules_and_edge_cases() -> None:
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

    z_cap = optimize_campaign(df, ov, OperationalConfig(num_rms=0), fin, PolicyConfig())
    assert z_cap["strategies"]["responsible_optimal"]["contacts_selected"] == 0

    low_b = optimize_campaign(df, ov, OperationalConfig(campaign_budget_inr=500.0), fin, PolicyConfig())
    assert low_b["strategies"]["responsible_optimal"]["contacts_selected"] == 0

    # All 3 strategies must exclude row 14 (Review Required, negative balance) even though it has highest p=0.40!
    res = optimize_campaign(
        df, ov,
        OperationalConfig(num_rms=1, working_days=5, contacts_per_day=1, campaign_budget_inr=50_000.0, deposit_target_inr=50_000_000.0),
        fin, PolicyConfig(),
    )
    assert res["uniform_equivalence_note"] is not None
    assert res["reverse_plan"]["achievable"] is False
    # Max eligible pool is 4 (row 14 blocked); Targeted Outreach obeys same rule!
    assert res["strategies"]["propensity_ranking"]["contacts_selected"] <= 4
    assert res["strategies"]["untargeted"]["contacts_selected"] <= 4
    selected_ids = {r["row_id"] for r in res["selected_preview"]}
    assert 14 not in selected_ids
    assert 13 not in selected_ids

from __future__ import annotations

import numpy as np
import pytest

from engine.finance import (
    FinancialAssumptions,
    compute_spread_breakdown,
    lead_unit_economics,
    summarize_portfolio,
)


def test_ftp_spread_hand_calculated() -> None:
    # Hand calculation:
    # SLR=20% @ 7.0%, CRR=5% @ 0%, deployable loans=75% @ 10.0%
    # Effective FTP = 0.20*7.0 + 0.05*0 + 0.75*10.0 = 1.4 + 7.5 = 8.90%
    # Gross spread = 8.90% - 6.40% = 2.50%
    # Net spread = 2.50% - 0.50% = 2.00%
    a = FinancialAssumptions(
        use_ftp_model=True,
        loan_yield_pct=10.0,
        slr_pct=20.0,
        slr_yield_pct=7.0,
        crr_pct=5.0,
        deposit_cost_pct=6.40,
        risk_ops_drag_pct=0.50,
    )
    sp = compute_spread_breakdown(a)
    assert sp["deployable_loan_share_pct"] == pytest.approx(75.0)
    assert sp["effective_ftp_credit_pct"] == pytest.approx(8.90)
    assert sp["gross_funding_spread_pct"] == pytest.approx(2.50)
    assert sp["annual_net_spread_pct"] == pytest.approx(2.00)


def test_single_lead_contribution_and_breakeven_hand_calculated() -> None:
    # Hand calculation (direct spread mode):
    # D = ₹200,000, net_spread = 1.50%, T = 2.0 yrs -> gross_margin = 200,000 * 0.015 * 2 = ₹6,000
    # onboarding s = ₹500 -> net value if converted = ₹5,500
    # outreach cost c = ₹275 -> break-even p = 275 / 5500 = 0.05 (5.0%)
    # Lead 0: p=0.20 -> EV = 0.20*5500 - 275 = ₹825
    # Lead 1: p=0.04 -> EV = 0.04*5500 - 275 = -₹55 (value-destroying!)
    a = FinancialAssumptions(
        avg_deposit_inr=200_000.0,
        holding_period_years=2.0,
        use_ftp_model=False,
        direct_net_spread_pct=1.50,
        outreach_cost_inr=275.0,
        onboarding_cost_inr=500.0,
        fixed_campaign_cost_inr=1_000.0,
    )
    probs = np.array([0.20, 0.04])
    bals = np.array([1000.0, 1000.0])
    segs = np.array(["Previous Subscribers", "New Prospects"], dtype=object)

    econ = lead_unit_economics(probs, bals, segs, a)
    assert econ["gross_margin_if_conv"][0] == pytest.approx(6_000.0)
    assert econ["net_value_if_conv"][0] == pytest.approx(5_500.0)
    assert econ["breakeven_prob"][0] == pytest.approx(0.05)
    assert econ["expected_contribution_inr"][0] == pytest.approx(825.0)
    assert econ["expected_contribution_inr"][1] == pytest.approx(-55.0)

    # Portfolio selecting Lead 0 only:
    # Expected conv = 0.20, Expected deposit = ₹40,000, Gross margin = ₹1,200
    # Servicing = ₹100, Spend = ₹275 + ₹1,000 = ₹1,275
    # Estimated contribution = 1200 - 100 - 1275 = -₹175
    port = summarize_portfolio(np.array([True, False]), econ, a, target_deposit_inr=50_000.0)
    assert port["expected_conversions"] == pytest.approx(0.20)
    assert port["expected_deposit_mobilization_inr"] == pytest.approx(40_000.0)
    assert port["campaign_expenditure_inr"] == pytest.approx(1_275.0)
    assert port["estimated_contribution_inr"] == pytest.approx(-175.0)
    assert port["cost_per_conversion_inr"] == pytest.approx(6_375.0)
    assert port["primary_roi_pct"] == pytest.approx(-12.7, abs=0.1)
    assert port["scenario_roi_all_in_pct"] == pytest.approx(-12.7, abs=0.1)
    assert "annualized_roi_pct" not in port
    assert "scenario_roi_pct" not in port
    assert port["target_achieved"] is False
    assert port["target_gap_inr"] == pytest.approx(10_000.0)


def test_zero_selected_and_invalid_assumptions() -> None:
    a = FinancialAssumptions(fixed_campaign_cost_inr=10_000.0)
    econ = lead_unit_economics(np.array([0.1]), np.array([500.0]), np.array(["New Prospects"], dtype=object), a)
    empty = summarize_portfolio(np.array([False]), econ, a)
    assert empty["contacts_selected"] == 0
    assert empty["campaign_expenditure_inr"] == 0.0
    assert empty["estimated_contribution_inr"] == 0.0
    assert empty["cost_per_conversion_inr"] is None
    assert empty["primary_roi_pct"] is None

    with pytest.raises(ValueError):
        FinancialAssumptions(avg_deposit_inr=-100.0).validate()
    with pytest.raises(ValueError):
        FinancialAssumptions(holding_period_years=0.0).validate()
    with pytest.raises(ValueError):
        FinancialAssumptions(slr_pct=55.0, crr_pct=25.0).validate()
    with pytest.raises(ValueError):
        FinancialAssumptions(outreach_cost_inr=-5.0).validate()

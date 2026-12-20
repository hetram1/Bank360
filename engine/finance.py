"""Single authoritative financial & Funds Transfer Pricing (FTP) scenario model for Bank360.

Key discipline:
- Deposit mobilization is a banking LIABILITY (balance-sheet funding), NOT revenue or profit.
- Scenario contribution is NOT audited bank profit; excludes corporate overhead, capital charges
  beyond explicit risk/ops spread deduction, and tax.
- Reserve drags (SLR / CRR) reduce the share of each mobilized rupee deployable into earning loans.
- Every assumption is transparent, validated, and reproducible via pure functions.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

import numpy as np


@dataclass(frozen=True)
class FinancialAssumptions:
    # Deposit sizing & retention (hypothetical scenario inputs; EUR dataset has no deposit amount!)
    avg_deposit_inr: float = 200_000.0          # ₹2.0 lakh conditional on conversion
    holding_period_years: float = 1.5           # Effective retained tenure in years
    # Simplified FTP / funding-spread parameters
    use_ftp_model: bool = True
    loan_yield_pct: float = 9.19                # Contextual ref: ICICI FY26 yield on advances 9.19%
    slr_pct: float = 18.0                       # RBI SLR 18.00% (noted in ICICI FY26 MD&A p.124)
    slr_yield_pct: float = 7.07                 # Contextual ref: ICICI FY26 yield on SLR 7.07%
    crr_pct: float = 4.0                        # Illustrative assumption (0% earning cash reserve)
    deposit_cost_pct: float = 6.41              # Contextual ref: ICICI FY26 cost of term deposits 6.41%
    risk_ops_drag_pct: float = 0.50             # Credit/liquidity/pre-closure risk buffer (50 bps)
    # Direct manual spread override when use_ftp_model=False
    direct_net_spread_pct: float = 1.50
    # Acquisition & servicing costs (₹) — illustrative marginal campaign inputs
    outreach_cost_inr: float = 350.0            # Per attempted contact (RM time + dialer/comms; excl. fixed salaries)
    onboarding_cost_inr: float = 650.0          # Per converted deposit (KYC, setup, servicing)
    fixed_campaign_cost_inr: float = 100_000.0  # Platform setup, scripting, compliance review
    # Optional hypothetical differentiated economics (EXPLICITLY labelled scenario assumption!)
    differentiated_economics: bool = False
    rm_outreach_cost_inr: float = 450.0         # High-touch RM contact
    assisted_outreach_cost_inr: float = 220.0   # Standard assisted phone contact
    digital_outreach_cost_inr: float = 60.0     # Low-cost digital outreach
    # Probability uncertainty haircut / stress multiplier (1.0 = base calibrated score)
    conversion_multiplier: float = 1.0

    def validate(self) -> None:
        if self.avg_deposit_inr < 0:
            raise ValueError("Average deposit amount cannot be negative.")
        if self.holding_period_years <= 0 or self.holding_period_years > 20:
            raise ValueError("Holding period must be between 0 (exclusive) and 20 years.")
        if not (0 <= self.slr_pct <= 50 and 0 <= self.crr_pct <= 25):
            raise ValueError("SLR/CRR reserve percentages are outside valid bounds.")
        if self.slr_pct + self.crr_pct >= 100:
            raise ValueError("SLR + CRR cannot reach or exceed 100% of deposits.")
        if self.outreach_cost_inr < 0 or self.onboarding_cost_inr < 0 or self.fixed_campaign_cost_inr < 0:
            raise ValueError("Campaign costs cannot be negative.")
        if self.rm_outreach_cost_inr < 0 or self.assisted_outreach_cost_inr < 0 or self.digital_outreach_cost_inr < 0:
            raise ValueError("Tiered outreach costs cannot be negative.")
        if not (0.0 <= self.conversion_multiplier <= 3.0):
            raise ValueError("Conversion multiplier must be between 0.0 and 3.0.")


def compute_spread_breakdown(a: FinancialAssumptions) -> dict[str, float]:
    """Return transparent FTP credit rate and annual net funding spread."""
    a.validate()
    if a.use_ftp_model:
        deployable_share = 1.0 - (a.slr_pct + a.crr_pct) / 100.0
        slr_share = a.slr_pct / 100.0
        crr_share = a.crr_pct / 100.0
        effective_ftp_pct = (
            crr_share * 0.0
            + slr_share * a.slr_yield_pct
            + deployable_share * a.loan_yield_pct
        )
        gross_spread_pct = effective_ftp_pct - a.deposit_cost_pct
        net_spread_pct = gross_spread_pct - a.risk_ops_drag_pct
        return {
            "mode": 1.0,
            "deployable_loan_share_pct": round(deployable_share * 100.0, 2),
            "slr_share_pct": round(slr_share * 100.0, 2),
            "crr_share_pct": round(crr_share * 100.0, 2),
            "effective_ftp_credit_pct": round(effective_ftp_pct, 4),
            "deposit_cost_pct": round(a.deposit_cost_pct, 4),
            "gross_funding_spread_pct": round(gross_spread_pct, 4),
            "risk_ops_drag_pct": round(a.risk_ops_drag_pct, 4),
            "annual_net_spread_pct": round(net_spread_pct, 4),
        }
    return {
        "mode": 0.0,
        "deployable_loan_share_pct": 100.0,
        "slr_share_pct": 0.0,
        "crr_share_pct": 0.0,
        "effective_ftp_credit_pct": round(a.deposit_cost_pct + a.direct_net_spread_pct, 4),
        "deposit_cost_pct": round(a.deposit_cost_pct, 4),
        "gross_funding_spread_pct": round(a.direct_net_spread_pct, 4),
        "risk_ops_drag_pct": 0.0,
        "annual_net_spread_pct": round(a.direct_net_spread_pct, 4),
    }


def lead_unit_economics(
    probs: np.ndarray,
    balances_eur: np.ndarray,
    segments: np.ndarray,
    a: FinancialAssumptions,
) -> dict[str, np.ndarray]:
    """Compute per-lead p_i, assumed D_i (₹), outreach cost c_i (₹), and expected contribution (₹).

    When `differentiated_economics=False`, every lead receives identical D_i = avg_deposit_inr
    and c_i = outreach_cost_inr.
    When `differentiated_economics=True`, a clearly labelled HYPOTHETICAL balance-band tier
    scales assumed deposit ticket size (0.5x to 2.5x of avg_deposit_inr) and maps contact
    cost by segment intensity — strictly an illustrative planning scenario, NOT observed data.
    """
    a.validate()
    p_eff = np.clip(probs * a.conversion_multiplier, 0.0, 1.0)
    spread_frac = compute_spread_breakdown(a)["annual_net_spread_pct"] / 100.0
    n = len(p_eff)

    if not a.differentiated_economics:
        deposit_i = np.full(n, a.avg_deposit_inr, dtype=float)
        cost_i = np.full(n, a.outreach_cost_inr, dtype=float)
        channel_i = np.full(n, "Standard RM Outreach", dtype=object)
    else:
        # Hypothetical ticket multiplier anchored loosely to observed balance quartile (NOT causal!)
        mult = np.select(
            [balances_eur >= 5000, balances_eur >= 1500, balances_eur >= 500, balances_eur >= 0],
            [2.4, 1.5, 1.0, 0.6],
            default=0.5,
        )
        deposit_i = a.avg_deposit_inr * mult
        # Segment-matched service intensity cost
        is_high_touch = np.isin(segments, ["Previous Subscribers", "Higher-Balance Savers", "Customers with Recorded Loans"])
        is_digital = (segments == "New Prospects") & (balances_eur < 500)
        cost_i = np.where(
            is_high_touch,
            a.rm_outreach_cost_inr,
            np.where(is_digital, a.digital_outreach_cost_inr, a.assisted_outreach_cost_inr),
        )
        channel_i = np.where(
            is_high_touch,
            "High-Touch RM",
            np.where(is_digital, "Digital Nudge", "Assisted Phone"),
        )

    gross_margin_if_conv = deposit_i * spread_frac * a.holding_period_years
    net_value_if_conv = gross_margin_if_conv - a.onboarding_cost_inr
    expected_deposit = p_eff * deposit_i
    expected_gross_margin = p_eff * gross_margin_if_conv
    expected_servicing = p_eff * a.onboarding_cost_inr
    expected_contribution = p_eff * net_value_if_conv - cost_i

    # Guard against zero/negative denominator in break-even probability
    breakeven_p = np.where(net_value_if_conv > 0, cost_i / net_value_if_conv, np.inf)

    return {
        "p_eff": p_eff,
        "deposit_inr": deposit_i,
        "outreach_cost_inr": cost_i,
        "channel": channel_i,
        "gross_margin_if_conv": gross_margin_if_conv,
        "net_value_if_conv": net_value_if_conv,
        "expected_deposit_inr": expected_deposit,
        "expected_gross_margin_inr": expected_gross_margin,
        "expected_servicing_inr": expected_servicing,
        "expected_contribution_inr": expected_contribution,
        "breakeven_prob": breakeven_p,
    }


def summarize_portfolio(
    selected_mask: np.ndarray,
    econ: dict[str, np.ndarray],
    a: FinancialAssumptions,
    y_true: np.ndarray | None = None,
    target_deposit_inr: float = 0.0,
) -> dict[str, Any]:
    """Aggregate exact portfolio financial metrics for any binary selection mask."""
    a.validate()
    idx = selected_mask.astype(bool)
    n_selected = int(idx.sum())
    spread = compute_spread_breakdown(a)

    exp_conv = float(econ["p_eff"][idx].sum()) if n_selected > 0 else 0.0
    exp_dep = float(econ["expected_deposit_inr"][idx].sum()) if n_selected > 0 else 0.0
    exp_gross_margin = float(econ["expected_gross_margin_inr"][idx].sum()) if n_selected > 0 else 0.0
    var_cost = float(econ["outreach_cost_inr"][idx].sum()) if n_selected > 0 else 0.0
    fixed_cost = float(a.fixed_campaign_cost_inr) if n_selected > 0 else 0.0
    campaign_spend = var_cost + fixed_cost
    exp_servicing = float(econ["expected_servicing_inr"][idx].sum()) if n_selected > 0 else 0.0
    net_contribution = exp_gross_margin - exp_servicing - campaign_spend

    total_cost = campaign_spend + exp_servicing
    cac = (campaign_spend / exp_conv) if exp_conv > 1e-9 else None
    all_in_cac = (total_cost / exp_conv) if exp_conv > 1e-9 else None
    roi = (net_contribution / campaign_spend) if campaign_spend > 1e-9 else None
    roi_all_in = (net_contribution / total_cost) if total_cost > 1e-9 else None
    # Annualized ROI computed only when (1 + roi) > 0 and holding_period > 0
    ann_roi = (
        float((1.0 + roi) ** (1.0 / a.holding_period_years) - 1.0)
        if (roi is not None and (1.0 + roi) > 0 and a.holding_period_years > 0)
        else None
    )
    avg_breakeven_p = (
        float(np.mean(econ["breakeven_prob"][idx]))
        if n_selected > 0 and np.all(np.isfinite(econ["breakeven_prob"][idx]))
        else None
    )
    avg_prob = float(econ["p_eff"][idx].mean()) if n_selected > 0 else 0.0

    # Break-even conversions needed to cover total campaign expenditure (using avg net value per conversion)
    avg_net_val = (
        float((econ["net_value_if_conv"][idx] * econ["p_eff"][idx]).sum() / exp_conv)
        if exp_conv > 1e-9
        else float(a.avg_deposit_inr * (spread["annual_net_spread_pct"] / 100.0) * a.holding_period_years - a.onboarding_cost_inr)
    )
    breakeven_conversions = (campaign_spend / avg_net_val) if avg_net_val > 0 and n_selected > 0 else None

    out: dict[str, Any] = {
        "contacts_selected": n_selected,
        "avg_predicted_prob": round(avg_prob, 4),
        "expected_conversions": round(exp_conv, 2),
        "expected_deposit_mobilization_inr": round(exp_dep, 2),
        "expected_gross_spread_margin_inr": round(exp_gross_margin, 2),
        "variable_outreach_cost_inr": round(var_cost, 2),
        "fixed_campaign_cost_inr": round(fixed_cost, 2),
        "campaign_expenditure_inr": round(campaign_spend, 2),
        "incremental_servicing_cost_inr": round(exp_servicing, 2),
        "total_all_in_cost_inr": round(total_cost, 2),
        "estimated_contribution_inr": round(net_contribution, 2),
        "contribution_before_fixed_inr": round(net_contribution + fixed_cost, 2),
        "cost_per_conversion_inr": round(cac, 2) if cac is not None else None,
        "all_in_cost_per_conversion_inr": round(all_in_cac, 2) if all_in_cac is not None else None,
        "holding_period_years": a.holding_period_years,
        "scenario_roi_pct": round(roi * 100.0, 1) if roi is not None else None,
        "scenario_roi_all_in_pct": round(roi_all_in * 100.0, 1) if roi_all_in is not None else None,
        "annualized_roi_pct": round(ann_roi * 100.0, 1) if ann_roi is not None else None,
        "breakeven_conversions": round(breakeven_conversions, 1) if breakeven_conversions is not None else None,
        "breakeven_probability_avg": round(avg_breakeven_p, 4) if avg_breakeven_p is not None else None,
        "target_deposit_inr": round(target_deposit_inr, 2),
        "target_achieved": (exp_dep >= target_deposit_inr) if target_deposit_inr > 0 else True,
        "target_gap_inr": round(max(0.0, target_deposit_inr - exp_dep), 2),
        "spread_breakdown": spread,
        "accounting_notes": (
            "Deposit mobilization is a balance-sheet LIABILITY, not revenue or profit. "
            "Estimated contribution reflects net funding spread (FTP credit minus deposit cost minus "
            "risk/ops buffer) over the holding period, less campaign and onboarding costs. It is NOT audited bank profit."
        ),
    }

    if y_true is not None:
        obs_conv = int(y_true[idx].sum()) if n_selected > 0 else 0
        out["observed_historical_conversions"] = obs_conv
        out["observed_historical_conversion_rate"] = round(obs_conv / n_selected, 4) if n_selected > 0 else 0.0
        obs_dep = obs_conv * (float(econ["deposit_inr"][idx].mean()) if n_selected > 0 else a.avg_deposit_inr)
        obs_margin = float((y_true[idx] * econ["gross_margin_if_conv"][idx]).sum()) if n_selected > 0 else 0.0
        obs_serv = float((y_true[idx] * a.onboarding_cost_inr).sum()) if n_selected > 0 else 0.0
        out["retrospective_scenario_deposit_inr"] = round(obs_dep, 2)
        out["retrospective_scenario_contribution_inr"] = round(obs_margin - obs_serv - campaign_spend, 2)

    return out


PRESET_SCENARIOS: dict[str, dict[str, Any]] = {
    "conservative": {
        "label": "Conservative",
        "description": "Higher funding cost (6.91%), shorter retention (1.0 yr), smaller ₹1.5L ticket, higher outreach cost (₹450), and 0.80× conversion sensitivity.",
        "overrides": {
            "avg_deposit_inr": 150_000.0,
            "holding_period_years": 1.0,
            "deposit_cost_pct": 6.91,
            "loan_yield_pct": 9.00,
            "risk_ops_drag_pct": 0.60,
            "outreach_cost_inr": 450.0,
            "onboarding_cost_inr": 750.0,
            "conversion_multiplier": 0.80,
        },
    },
    "base": {
        "label": "Base Case",
        "description": "Scenario defaults informed by public FY2026 Indian banking rates (9.19% advances, 7.07% SLR, 6.41% term deposits), ₹2.0L ticket, 1.5 yr retention.",
        "overrides": {},
    },
    "optimistic": {
        "label": "Optimistic",
        "description": "Longer retention (2.0 yrs), ₹2.75L ticket, lower funding cost (6.00%), and stronger conversion response (1.15×).",
        "overrides": {
            "avg_deposit_inr": 275_000.0,
            "holding_period_years": 2.0,
            "deposit_cost_pct": 6.00,
            "loan_yield_pct": 9.35,
            "risk_ops_drag_pct": 0.40,
            "outreach_cost_inr": 280.0,
            "onboarding_cost_inr": 550.0,
            "conversion_multiplier": 1.15,
        },
    },
}

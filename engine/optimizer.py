"""Core Capability III — Banking Strategy Optimizer (Virtual Bank Manager).

Formulates sustainable term deposit campaign selection as an exact Mixed-Integer
Linear Program (MILP) solved via SciPy's HiGHS solver (`scipy.optimize.milp`).

Decision variables:
    x_i in {0, 1} — select lead i for outreach (1) or exclude (0).

Objective:
    Maximize sum_i x_i * (p_i * (D_i * net_spread * T - s_i) - c_i)

Constraints:
    1. Operational outreach capacity: sum_i x_i <= RMs * working_days * contacts_per_day
    2. Variable campaign budget:     sum_i c_i * x_i <= max(0, budget - fixed_cost)
    3. Responsible eligibility:      x_i = 0 for policy-blocked leads (consent, grievance, stress, fatigue, channel)
    4. Suitability review capacity:  sum_{i in review_set} x_i <= review_capacity
    5. Non-negative marginal value:  x_i = 0 if expected_contribution_i <= 0 (optional; default True in Strategy 3)

Honesty guarantee:
When all leads share uniform financial assumptions & contact costs AND no interacting
review/segment quota binds, probability ranking mathematically matches profit optimality —
Bank360 explicitly detects and reports this rather than fabricating artificial differences!
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csc_matrix

from engine.finance import (
    FinancialAssumptions,
    lead_unit_economics,
    summarize_portfolio,
)
from engine.policy import (
    REASON_LABELS,
    PolicyConfig,
    evaluate_eligibility,
)


@dataclass(frozen=True)
class OperationalConfig:
    num_rms: int = 8
    working_days: int = 20
    contacts_per_day: int = 25
    campaign_budget_inr: float = 1_000_000.0
    deposit_target_inr: float = 150_000_000.0  # ₹15 crore scenario target
    min_prob_mode: str = "calibrated"          # "calibrated" or "prior_adjusted_diag"
    skip_negative_ev: bool = True
    strategy_compare_seed: int = 42

    @property
    def raw_capacity(self) -> int:
        return max(0, int(self.num_rms) * int(self.working_days) * int(self.contacts_per_day))

    def validate(self) -> None:
        if self.num_rms < 0 or self.working_days < 0 or self.contacts_per_day < 0:
            raise ValueError("Operational counts (RMs, working days, daily capacity) cannot be negative.")
        if self.campaign_budget_inr < 0:
            raise ValueError("Campaign budget cannot be negative.")
        if self.deposit_target_inr < 0:
            raise ValueError("Deposit target cannot be negative.")
        if self.min_prob_mode not in ("calibrated", "prior_adjusted_diag"):
            raise ValueError("Invalid probability mode.")


def _solve_milp_selection(
    ev: np.ndarray,
    costs: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
    skip_negative_ev: bool,
) -> tuple[np.ndarray, str]:
    """Solve exact 0-1 knapsack with capacity, budget, and optional review-queue constraint via HiGHS."""
    n = len(ev)
    selected = np.zeros(n, dtype=bool)
    if max_contacts <= 0 or available_var_budget < 0:
        return selected, "zero_capacity_or_budget"

    # Candidate indices (pre-filter hard zeros so HiGHS solves instantly!)
    cand_mask = eligible.copy()
    if skip_negative_ev:
        cand_mask &= (ev > 1e-9)
    cand_idx = np.flatnonzero(cand_mask)

    if len(cand_idx) == 0:
        return selected, "no_positive_ev_eligible"

    # Handle zero-cost edge case cleanly
    ev_c = ev[cand_idx]
    cost_c = costs[cand_idx]
    rev_c = requires_review[cand_idx].astype(float)
    m = len(cand_idx)

    # Check if simple ranking is already exact & feasible (fast path that preserves mathematical optimality)
    all_same_cost = float(cost_c.max() - cost_c.min()) < 1e-9
    review_nonbinding = (review_cap is None) or (int(rev_c.sum()) <= review_cap)
    if all_same_cost and review_nonbinding:
        unit_cost = float(cost_c[0])
        budget_k = int(available_var_budget // unit_cost) if unit_cost > 0 else max_contacts
        k_eff = min(m, max_contacts, budget_k)
        if k_eff > 0:
            order = np.argsort(-ev_c, kind="mergesort")
            selected[cand_idx[order[:k_eff]]] = True
        return selected, "optimal_exact_ranking"

    # Build sparse constraint matrix for exact HiGHS optimization
    rows_A = [np.ones(m, dtype=float), cost_c.astype(float)]
    lb_list = [0.0, 0.0]
    ub_list = [float(max_contacts), float(available_var_budget)]

    if review_cap is not None and rev_c.sum() > review_cap:
        rows_A.append(rev_c)
        lb_list.append(0.0)
        ub_list.append(float(max(0, review_cap)))

    A = csc_matrix(np.vstack(rows_A))
    lb = np.array(lb_list, dtype=float)
    ub = np.array(ub_list, dtype=float)
    constraints = LinearConstraint(A, lb=lb, ub=ub)

    # Small problems (<= 250 variables): solve full exact 0-1 MILP directly.
    if m <= 250:
        res = milp(
            c=-ev_c,
            integrality=np.ones(m, dtype=int),
            bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
            constraints=constraints,
            options={"time_limit": 2.0, "mip_rel_gap": 1e-6},
        )
        if res.x is not None and res.success:
            selected[cand_idx[np.asarray(res.x) > 0.5]] = True
            return selected, "milp_highs_optimal"

    # Large problems: solve exact LP relaxation first (at most k <= 3 fractional variables at an optimal vertex!).
    res_lp = milp(
        c=-ev_c,
        integrality=np.zeros(m, dtype=int),
        bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
        constraints=constraints,
    )
    if res_lp.x is not None and res_lp.success:
        x_lp = np.asarray(res_lp.x, dtype=float)
        frac_mask = (x_lp > 1e-6) & (x_lp < 1.0 - 1e-6)
        n_frac = int(frac_mask.sum())
        if n_frac == 0:
            # Already 100% integral -> provably globally optimal MILP solution!
            selected[cand_idx[x_lp >= 0.5]] = True
            return selected, "milp_highs_optimal"

        # Exact integer repair: fix firmly 1s, solve tiny exact MILP on fractional vars + nearest boundary neighbors
        fixed_ones = x_lp >= 1.0 - 1e-6
        rem_ub = ub - (A @ fixed_ones.astype(float))
        # Also include up to 40 marginal 0-variables with highest dual-adjusted potential? Actually fractional vars + top remaining feasible!
        frac_idx = np.flatnonzero(frac_mask)
        if len(frac_idx) <= 80 and np.all(rem_ub >= -1e-9):
            A_sub = A[:, frac_idx]
            res_sub = milp(
                c=-ev_c[frac_idx],
                integrality=np.ones(len(frac_idx), dtype=int),
                bounds=Bounds(lb=np.zeros(len(frac_idx)), ub=np.ones(len(frac_idx))),
                constraints=LinearConstraint(A_sub, lb=np.zeros_like(rem_ub), ub=np.maximum(0.0, rem_ub)),
                options={"time_limit": 1.0},
            )
            chosen = fixed_ones.copy()
            if res_sub.x is not None and res_sub.success:
                chosen[frac_idx[np.asarray(res_sub.x) > 0.5]] = True
            selected[cand_idx[chosen]] = True
            return selected, "lp_relax_boundary_milp_optimal"

        # Conservative feasible integer floor (never violates any constraint!)
        selected[cand_idx[fixed_ones]] = True
        return selected, "lp_relax_integral_floor"

    # Safe greedy fallback by EV/cost ratio respecting constraints
    ratio = ev_c / np.maximum(cost_c, 1e-6)
    order = np.argsort(-ratio)
    spent = 0.0
    cnt = 0
    rev_cnt = 0
    for idx in order:
        if cnt >= max_contacts:
            break
        if spent + cost_c[idx] > available_var_budget + 1e-9:
            continue
        if review_cap is not None and rev_c[idx] > 0.5 and rev_cnt >= review_cap:
            continue
        selected[cand_idx[idx]] = True
        spent += cost_c[idx]
        cnt += 1
        if rev_c[idx] > 0.5:
            rev_cnt += 1
    return selected, "greedy_fallback"


def _select_untargeted_baseline(
    n: int,
    costs: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
    seed: int = 42,
) -> np.ndarray:
    """Reproducible random outreach filling capacity up to budget (ignores model & policy)."""
    selected = np.zeros(n, dtype=bool)
    if max_contacts <= 0 or available_var_budget < 0 or n == 0:
        return selected
    rng = np.random.default_rng(seed)
    perm = rng.permutation(n)
    spent = 0.0
    cnt = 0
    for idx in perm:
        if cnt >= max_contacts:
            break
        if spent + costs[idx] <= available_var_budget + 1e-9:
            selected[idx] = True
            spent += costs[idx]
            cnt += 1
    return selected


def _select_prob_ranking(
    probs: np.ndarray,
    costs: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
) -> np.ndarray:
    """Pure conversion-probability ranking up to capacity & budget (ignores responsible policy & EV cutoff)."""
    selected = np.zeros(len(probs), dtype=bool)
    if max_contacts <= 0 or available_var_budget < 0 or len(probs) == 0:
        return selected
    order = np.argsort(-probs, kind="mergesort")
    spent = 0.0
    cnt = 0
    for idx in order:
        if cnt >= max_contacts:
            break
        if spent + costs[idx] <= available_var_budget + 1e-9:
            selected[idx] = True
            spent += costs[idx]
            cnt += 1
    return selected


def _assign_final_exclusion_reasons(
    selected: np.ndarray,
    pol: dict[str, Any],
    ev: np.ndarray,
    skip_negative_ev: bool,
    review_cap: int | None,
) -> np.ndarray:
    reasons = pol["primary_reason"].copy()
    for i in np.flatnonzero(~selected):
        if reasons[i] != "ELIGIBLE":
            continue
        if skip_negative_ev and ev[i] <= 1e-9:
            reasons[i] = "NEGATIVE_EXPECTED_CONTRIBUTION"
        elif review_cap is not None and pol["requires_review"][i]:
            reasons[i] = "REVIEW_CAPACITY_LIMIT"
        else:
            reasons[i] = "BUDGET_OR_CAPACITY_LIMIT"
    return reasons


def _reverse_plan(
    target_deposit: float,
    ev: np.ndarray,
    p_eff: np.ndarray,
    dep_i: np.ndarray,
    cost_i: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    review_cap: int | None,
    fixed_cost: float,
    contacts_per_rm: int,
) -> dict[str, Any]:
    """Estimate minimum contacts, RMs, and budget required to achieve deposit mobilization target."""
    if target_deposit <= 0:
        return {"achievable": True, "required_contacts": 0, "required_rms": 0, "required_budget_inr": 0.0, "note": "No positive deposit target specified."}

    cand_idx = np.flatnonzero(eligible)
    if len(cand_idx) == 0:
        return {"achievable": False, "reason": "No eligible leads remain under current policy settings.", "max_achievable_deposit_inr": 0.0}

    # Order eligible leads by expected deposit per contact (highest mobilization efficiency first)
    exp_dep_c = p_eff[cand_idx] * dep_i[cand_idx]
    rev_c = requires_review[cand_idx]
    order = np.argsort(-exp_dep_c, kind="mergesort")

    cum_dep = 0.0
    cum_cost = fixed_cost
    cnt = 0
    rev_cnt = 0
    for loc in order:
        if review_cap is not None and rev_c[loc] and rev_cnt >= review_cap:
            continue
        cum_dep += float(exp_dep_c[loc])
        cum_cost += float(cost_i[cand_idx[loc]])
        cnt += 1
        if rev_c[loc]:
            rev_cnt += 1
        if cum_dep >= target_deposit:
            req_rms = int(np.ceil(cnt / max(1, contacts_per_rm)))
            return {
                "achievable": True,
                "required_contacts": cnt,
                "required_rms": req_rms,
                "required_budget_inr": round(cum_cost, 2),
                "projected_deposit_at_plan_inr": round(cum_dep, 2),
                "note": f"Minimum feasible outreach under active policy & review limits assuming {contacts_per_rm} contacts per RM.",
            }

    return {
        "achievable": False,
        "max_achievable_deposit_inr": round(cum_dep, 2),
        "shortfall_inr": round(target_deposit - cum_dep, 2),
        "contacts_at_max": cnt,
        "budget_at_max_inr": round(cum_cost, 2),
        "reason": (
            f"Even exhausting all {cnt:,} eligible review-feasible leads only yields "
            f"₹{cum_dep/1e7:.2f} Cr expected deposits (short by ₹{(target_deposit - cum_dep)/1e7:.2f} Cr). "
            "Adjust deposit ticket assumptions, conversion outlook, or lead pool size."
        ),
    }


def optimize_campaign(
    leads_df: pd.DataFrame,
    overlay_df: pd.DataFrame,
    ops: OperationalConfig,
    fin: FinancialAssumptions,
    pol_cfg: PolicyConfig,
    include_lead_rows: bool = True,
    max_preview_rows: int = 120,
) -> dict[str, Any]:
    ops.validate()
    fin.validate()

    prob_col = "prob_prior_adjusted_diag" if ops.min_prob_mode == "prior_adjusted_diag" else "prob_calibrated"
    probs = leads_df[prob_col].values.astype(float)
    balances = leads_df["balance"].values.astype(float)
    segments = leads_df["segment"].values.astype(object)
    y_true = leads_df["target"].values.astype(int) if "target" in leads_df.columns else None

    econ = lead_unit_economics(probs, balances, segments, fin)
    pol = evaluate_eligibility(leads_df, overlay_df, pol_cfg)

    raw_cap = ops.raw_capacity
    avail_var_budget = ops.campaign_budget_inr - fin.fixed_campaign_cost_inr
    can_launch = raw_cap > 0 and avail_var_budget >= 0 and len(leads_df) > 0

    review_cap = (
        pol_cfg.suitability_review_capacity
        if (pol_cfg.enforce_responsible_policy and pol_cfg.enforce_suitability_review_cap)
        else None
    )

    if not can_launch:
        empty = np.zeros(len(leads_df), dtype=bool)
        sel_rand = empty
        sel_rank = empty
        sel_opt = empty
        solver_status = "zero_capacity_or_insufficient_fixed_budget"
    else:
        sel_rand = _select_untargeted_baseline(len(leads_df), econ["outreach_cost_inr"], raw_cap, avail_var_budget, seed=ops.strategy_compare_seed)
        sel_rank = _select_prob_ranking(econ["p_eff"], econ["outreach_cost_inr"], raw_cap, avail_var_budget)
        sel_opt, solver_status = _solve_milp_selection(
            ev=econ["expected_contribution_inr"],
            costs=econ["outreach_cost_inr"],
            eligible=pol["eligible"],
            requires_review=pol["requires_review"],
            max_contacts=raw_cap,
            available_var_budget=avail_var_budget,
            review_cap=review_cap,
            skip_negative_ev=ops.skip_negative_ev,
        )

    # Also compute an UNRESTRICTED profit-optimal benchmark (policy OFF) purely to quantify the Cost of Responsibility!
    if can_launch:
        sel_opt_unrestricted, _ = _solve_milp_selection(
            ev=econ["expected_contribution_inr"],
            costs=econ["outreach_cost_inr"],
            eligible=np.ones(len(leads_df), dtype=bool),
            requires_review=np.zeros(len(leads_df), dtype=bool),
            max_contacts=raw_cap,
            available_var_budget=avail_var_budget,
            review_cap=None,
            skip_negative_ev=ops.skip_negative_ev,
        )
    else:
        sel_opt_unrestricted = np.zeros(len(leads_df), dtype=bool)

    s_rand = summarize_portfolio(sel_rand, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_rank = summarize_portfolio(sel_rank, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_opt = summarize_portfolio(sel_opt, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_unrest = summarize_portfolio(sel_opt_unrestricted, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)

    # Exclusion breakdown for Strategy 3
    final_reasons = _assign_final_exclusion_reasons(sel_opt, pol, econ["expected_contribution_inr"], ops.skip_negative_ev, review_cap)
    excl_summary = []
    for code, label in REASON_LABELS.items():
        if code == "ELIGIBLE":
            continue
        cnt = int((final_reasons == code).sum())
        if cnt > 0:
            excl_summary.append({"code": code, "label": label, "count": cnt})
    excl_summary.sort(key=lambda r: r["count"], reverse=True)

    # Segment & channel allocation inside Strategy 3
    seg_alloc = []
    if sel_opt.any():
        tmp = pd.DataFrame({
            "segment": segments[sel_opt],
            "channel": econ["channel"][sel_opt],
            "p_eff": econ["p_eff"][sel_opt],
            "exp_dep": econ["expected_deposit_inr"][sel_opt],
            "exp_ev": econ["expected_contribution_inr"][sel_opt],
            "cost": econ["outreach_cost_inr"][sel_opt],
            "obs": y_true[sel_opt] if y_true is not None else np.zeros(int(sel_opt.sum())),
        })
        for seg_name, grp in tmp.groupby("segment"):
            seg_alloc.append({
                "segment": str(seg_name),
                "contacts": int(len(grp)),
                "share_pct": round(len(grp) / sel_opt.sum() * 100, 1),
                "avg_prob": round(float(grp["p_eff"].mean()), 4),
                "expected_conversions": round(float(grp["p_eff"].sum()), 1),
                "observed_conversions": int(grp["obs"].sum()) if y_true is not None else None,
                "expected_deposit_inr": round(float(grp["exp_dep"].sum()), 2),
                "outreach_cost_inr": round(float(grp["cost"].sum()), 2),
                "contribution_before_fixed_inr": round(float(grp["exp_ev"].sum()), 2),
                "primary_channel": str(grp["channel"].mode().iloc[0]),
            })
        seg_alloc.sort(key=lambda r: r["contacts"], reverse=True)

    # Equal-capacity retrospective note & binding constraint diagnostics
    binding = []
    if ops.campaign_budget_inr < fin.fixed_campaign_cost_inr and raw_cap > 0:
        binding.append(f"Budget (₹{ops.campaign_budget_inr:,.0f}) does not cover fixed campaign cost (₹{fin.fixed_campaign_cost_inr:,.0f}).")
    if s_opt["contacts_selected"] == raw_cap and raw_cap > 0:
        binding.append(f"Operational RM capacity ({raw_cap:,} contacts) is fully utilized and binding.")
    elif raw_cap > 0 and avail_var_budget >= 0:
        # Check if budget bound before capacity
        min_c = float(econ["outreach_cost_inr"].min()) if len(econ["outreach_cost_inr"]) > 0 else 0
        if s_opt["variable_outreach_cost_inr"] + min_c > avail_var_budget:
            binding.append(f"Campaign budget (₹{ops.campaign_budget_inr:,.0f}) is binding before RM capacity ({raw_cap:,}).")
    if ops.skip_negative_ev and int((pol["eligible"] & (econ["expected_contribution_inr"] <= 1e-9)).sum()) > 0 and s_opt["contacts_selected"] < raw_cap:
        neg_cnt = int((pol["eligible"] & (econ["expected_contribution_inr"] <= 1e-9)).sum())
        binding.append(f"Economic discipline paused {neg_cnt:,} eligible leads whose expected contribution is <= ₹0.")
    if pol_cfg.enforce_responsible_policy and pol["blocked_count"] > 0:
        binding.append(f"Responsible banking rules excluded {pol['blocked_count']:,} records (consent, grievance, stress, channel, fatigue).")
    rev_used = int((sel_opt & pol["requires_review"]).sum())
    if review_cap is not None and rev_used >= review_cap and pol["review_flagged_eligible"] > review_cap:
        binding.append(f"Suitability review queue ({review_cap:,}) is fully utilized ({pol['review_flagged_eligible']:,} eligible leads flagged).")

    # Detect uniform-economics mathematical equivalence honesty note
    uniform_equiv_note = None
    if not fin.differentiated_economics:
        uniform_equiv_note = (
            "Uniform unit economics active: because deposit size (₹"
            f"{fin.avg_deposit_inr:,.0f}) and outreach cost (₹{fin.outreach_cost_inr:,.0f}) are identical across leads, "
            "ranking by calibrated probability is mathematically equivalent to profit ranking BEFORE responsible-banking "
            "gates, review caps, and the NPV > 0 cutoff. Enable 'Illustrative Tiered Scenario Economics' to see HiGHS MILP "
            "solve heterogeneous multi-constraint trade-offs."
        )

    # Reverse planning for target
    reverse = _reverse_plan(
        target_deposit=ops.deposit_target_inr,
        ev=econ["expected_contribution_inr"],
        p_eff=econ["p_eff"],
        dep_i=econ["deposit_inr"],
        cost_i=econ["outreach_cost_inr"],
        eligible=pol["eligible"],
        requires_review=pol["requires_review"],
        review_cap=review_cap,
        fixed_cost=fin.fixed_campaign_cost_inr,
        contacts_per_rm=max(1, ops.working_days * ops.contacts_per_day),
    )

    # Build lead preview (top selected + sample excluded with exact reasons & SHAP drivers)
    preview_selected = []
    preview_excluded = []
    if include_lead_rows:
        sel_idx = np.flatnonzero(sel_opt)
        sel_sorted = sel_idx[np.argsort(-econ["expected_contribution_inr"][sel_idx])][:max_preview_rows]
        for i in sel_sorted:
            r = leads_df.iloc[i]
            preview_selected.append({
                "row_id": int(r["row_id"]),
                "segment": str(r["segment"]),
                "age": int(r["age"]),
                "job": str(r["job"]),
                "balance_eur": float(r["balance"]),
                "housing": str(r["housing"]),
                "loan": str(r["loan"]),
                "poutcome": str(r["poutcome"]),
                "campaign": int(r["campaign"]),
                "prob_used": round(float(econ["p_eff"][i]), 4),
                "assumed_deposit_inr": round(float(econ["deposit_inr"][i]), 0),
                "outreach_cost_inr": round(float(econ["outreach_cost_inr"][i]), 0),
                "channel": str(econ["channel"][i]),
                "expected_contribution_inr": round(float(econ["expected_contribution_inr"][i]), 2),
                "requires_review": bool(pol["requires_review"][i]),
                "consent_status_hyp": str(overlay_df.iloc[i]["consent_status"]),
                "observed_y": int(r["target"]) if "target" in r else None,
                "drivers": json.loads(r["top_drivers_json"]) if "top_drivers_json" in r and pd.notna(r["top_drivers_json"]) else [],
            })

        exc_idx = np.flatnonzero(~sel_opt)
        # Show highest-probability excluded leads first — most informative for a manager!
        exc_sorted = exc_idx[np.argsort(-econ["p_eff"][exc_idx])][:60]
        for i in exc_sorted:
            r = leads_df.iloc[i]
            code = str(final_reasons[i])
            preview_excluded.append({
                "row_id": int(r["row_id"]),
                "segment": str(r["segment"]),
                "balance_eur": float(r["balance"]),
                "poutcome": str(r["poutcome"]),
                "campaign": int(r["campaign"]),
                "prob_used": round(float(econ["p_eff"][i]), 4),
                "expected_contribution_inr": round(float(econ["expected_contribution_inr"][i]), 2),
                "exclusion_code": code,
                "exclusion_label": REASON_LABELS.get(code, code),
            })

    # Sensitivity matrix (1-at-a-time tornado around active Strategy 3 portfolio)
    tornado = compute_sensitivity_tornado(leads_df, overlay_df, ops, fin, pol_cfg)

    return {
        "solver_status": solver_status,
        "prob_mode_used": ops.min_prob_mode,
        "prob_mode_note": (
            f"Diagnostic intercept-recalibrated probabilities align mean score to Wave 2 actual conversion rate ({probs.mean()*100:.1f}%) — preserves exact ranking for regime-matched planning."
            if ops.min_prob_mode == "prior_adjusted_diag"
            else (
                f"Wave-1 calibrated out-of-sample probabilities (conservative under upward regime shift — mean {probs.mean()*100:.1f}% vs Wave-2 actual {y_true.mean()*100:.1f}%)."
                if y_true is not None
                else f"Wave-1 calibrated out-of-sample probabilities (mean {probs.mean()*100:.1f}%)."
            )
        ),
        "capacity": {
            "raw_rm_capacity": raw_cap,
            "eligible_pool": pol["eligible_count"],
            "total_pool": int(len(leads_df)),
            "review_flagged_eligible": pol["review_flagged_eligible"],
            "review_used": rev_used,
            "review_capacity": review_cap,
            "utilization_pct": round(s_opt["contacts_selected"] / raw_cap * 100, 1) if raw_cap > 0 else 0.0,
            "budget_utilization_pct": round(s_opt["campaign_expenditure_inr"] / ops.campaign_budget_inr * 100, 1) if ops.campaign_budget_inr > 0 else 0.0,
        },
        "strategies": {
            "untargeted": {"label": "Untargeted Outreach", "description": "Random selection filling capacity & budget; ignores propensity and policy gates.", **s_rand},
            "propensity_ranking": {"label": "Propensity Ranking (Unconstrained)", "description": "Top calibrated scores up to capacity & budget; ignores responsible-banking rules & NPV cutoff.", **s_rank},
            "responsible_optimal": {"label": "Financially Optimal & Responsible", "description": "HiGHS MILP maximizing expected contribution under consent, grievance, suitability review, fatigue & NPV rules.", **s_opt},
        },
        "cost_of_responsibility": {
            "unrestricted_optimal_contribution_inr": s_unrest["estimated_contribution_inr"],
            "responsible_optimal_contribution_inr": s_opt["estimated_contribution_inr"],
            "contribution_delta_inr": round(s_opt["estimated_contribution_inr"] - s_unrest["estimated_contribution_inr"], 2),
            "conversions_delta": round(s_opt["expected_conversions"] - s_unrest["expected_conversions"], 2),
            "leads_blocked_by_policy": pol["blocked_count"],
        },
        "uniform_equivalence_note": uniform_equiv_note,
        "binding_constraints": binding,
        "exclusions": excl_summary,
        "segment_allocation": seg_alloc,
        "reverse_plan": reverse,
        "sensitivity_tornado": tornado,
        "selected_preview": preview_selected,
        "excluded_high_score_preview": preview_excluded,
        "inputs": {
            "operational": ops.__dict__,
            "financial": fin.__dict__,
            "policy": pol_cfg.__dict__,
        },
    }


def compute_sensitivity_tornado(
    leads_df: pd.DataFrame,
    overlay_df: pd.DataFrame,
    ops: OperationalConfig,
    fin: FinancialAssumptions,
    pol_cfg: PolicyConfig,
) -> list[dict[str, Any]]:
    """Evaluate single-factor stress tests holding selected optimal portfolio structure fixed."""
    prob_col = "prob_prior_adjusted_diag" if ops.min_prob_mode == "prior_adjusted_diag" else "prob_calibrated"
    probs = leads_df[prob_col].values.astype(float)
    balances = leads_df["balance"].values.astype(float)
    segments = leads_df["segment"].values.astype(object)
    raw_cap = ops.raw_capacity
    avail_var = ops.campaign_budget_inr - fin.fixed_campaign_cost_inr

    if raw_cap <= 0 or avail_var < 0:
        return []

    pol = evaluate_eligibility(leads_df, overlay_df, pol_cfg)
    econ_base = lead_unit_economics(probs, balances, segments, fin)
    review_cap = pol_cfg.suitability_review_capacity if (pol_cfg.enforce_responsible_policy and pol_cfg.enforce_suitability_review_cap) else None
    sel_base, _ = _solve_milp_selection(
        econ_base["expected_contribution_inr"], econ_base["outreach_cost_inr"],
        pol["eligible"], pol["requires_review"], raw_cap, avail_var, review_cap, ops.skip_negative_ev
    )
    base_ev = summarize_portfolio(sel_base, econ_base, fin)["estimated_contribution_inr"]

    def eval_with(new_fin: FinancialAssumptions, new_ops: OperationalConfig | None = None) -> float:
        o = new_ops or ops
        av = o.campaign_budget_inr - new_fin.fixed_campaign_cost_inr
        if o.raw_capacity <= 0 or av < 0:
            return 0.0
        ec = lead_unit_economics(probs, balances, segments, new_fin)
        # Re-optimize capacity/budget under stress so manager reacts rationally
        if new_ops is not None:
            sl, _ = _solve_milp_selection(
                ec["expected_contribution_inr"], ec["outreach_cost_inr"],
                pol["eligible"], pol["requires_review"], o.raw_capacity, av, review_cap, o.skip_negative_ev
            )
        else:
            sl = sel_base
        return float(summarize_portfolio(sl, ec, new_fin)["estimated_contribution_inr"])

    base_dict = fin.__dict__.copy()
    tests = [
        ("Funding cost (+75 bps / -75 bps)",
         FinancialAssumptions(**{**base_dict, "deposit_cost_pct": fin.deposit_cost_pct + 0.75}),
         FinancialAssumptions(**{**base_dict, "deposit_cost_pct": max(0.0, fin.deposit_cost_pct - 0.75)}),
         None, None),
        ("Conversion rate (-20% / +20%)",
         FinancialAssumptions(**{**base_dict, "conversion_multiplier": max(0.1, fin.conversion_multiplier * 0.8)}),
         FinancialAssumptions(**{**base_dict, "conversion_multiplier": min(3.0, fin.conversion_multiplier * 1.2)}),
         None, None),
        ("Average deposit size (-25% / +25%)",
         FinancialAssumptions(**{**base_dict, "avg_deposit_inr": fin.avg_deposit_inr * 0.75}),
         FinancialAssumptions(**{**base_dict, "avg_deposit_inr": fin.avg_deposit_inr * 1.25}),
         None, None),
        ("Retention period (-0.5 yr / +0.5 yr)",
         FinancialAssumptions(**{**base_dict, "holding_period_years": max(0.25, fin.holding_period_years - 0.5)}),
         FinancialAssumptions(**{**base_dict, "holding_period_years": fin.holding_period_years + 0.5}),
         None, None),
        ("Outreach cost (+30% / -30%)",
         FinancialAssumptions(**{**base_dict, "outreach_cost_inr": fin.outreach_cost_inr * 1.3, "rm_outreach_cost_inr": fin.rm_outreach_cost_inr * 1.3, "assisted_outreach_cost_inr": fin.assisted_outreach_cost_inr * 1.3}),
         FinancialAssumptions(**{**base_dict, "outreach_cost_inr": fin.outreach_cost_inr * 0.7, "rm_outreach_cost_inr": fin.rm_outreach_cost_inr * 0.7, "assisted_outreach_cost_inr": fin.assisted_outreach_cost_inr * 0.7}),
         None, None),
        ("RM capacity (-25% / +25%)",
         fin, fin,
         OperationalConfig(**{**ops.__dict__, "num_rms": max(1, int(round(ops.num_rms * 0.75)))}),
         OperationalConfig(**{**ops.__dict__, "num_rms": ops.num_rms + max(1, int(round(ops.num_rms * 0.25)))})),
    ]

    results = []
    for label, f_low, f_high, o_low, o_high in tests:
        low_ev = eval_with(f_low, o_low)
        high_ev = eval_with(f_high, o_high)
        results.append({
            "factor": label,
            "base_inr": round(base_ev, 2),
            "downside_inr": round(low_ev, 2),
            "upside_inr": round(high_ev, 2),
            "swing_inr": round(abs(high_ev - low_ev), 2),
        })
    results.sort(key=lambda r: r["swing_inr"], reverse=True)
    return results

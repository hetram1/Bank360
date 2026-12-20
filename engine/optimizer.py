"""Campaign Optimization Engine (Virtual Bank Manager).

Key correctness guarantees (post-audit):
1. Fair strategy comparison: Traditional Outreach, Targeted Outreach, and Optimized Campaign
   ALL obey identical mandatory customer-protection eligibility, review-queue capacity,
   team capacity, campaign budget, and financial assumptions.
   Any unrestricted (policy-off) comparison is kept strictly in a separate diagnostic section.
2. Honest solver status & optimality gap:
   - Only labels a solution "Optimal" when mathematically proven (exact ranking, exact MILP
     for small problems, or LP relaxation with zero fractional variables / zero integrality gap).
   - For large heterogeneous problems with fractional LP vertices, runs boundary MILP repair
     and explicitly labels the solution "Near-optimal (LP-guided)" with exact LP upper-bound gap %.
3. Dynamic management recommendation derived purely from active scenario outputs.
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
    campaign_budget_inr: float = 1_500_000.0
    deposit_target_inr: float = 80_000_000.0   # ₹8 crore achievable base target under Wave-1 baseline scores
    min_prob_mode: str = "calibrated"          # Default: unshifted Wave-1 scores (NO holdout peeking!)
    skip_negative_ev: bool = True
    strategy_compare_seed: int = 42

    @property
    def raw_capacity(self) -> int:
        return max(0, int(self.num_rms) * int(self.working_days) * int(self.contacts_per_day))

    def validate(self) -> None:
        if self.num_rms < 0 or self.working_days < 0 or self.contacts_per_day < 0:
            raise ValueError("Operational counts cannot be negative.")
        if self.campaign_budget_inr < 0:
            raise ValueError("Campaign budget cannot be negative.")
        if self.deposit_target_inr < 0:
            raise ValueError("Deposit target cannot be negative.")
        if self.min_prob_mode not in ("calibrated", "prior_adjusted_diag"):
            raise ValueError("Invalid probability mode.")


def _solve_selection_with_gap(
    ev: np.ndarray,
    costs: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
    skip_negative_ev: bool,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Return feasible 0-1 selection plus exact solver status, proof flag, and LP optimality gap."""
    n = len(ev)
    selected = np.zeros(n, dtype=bool)
    meta = {"status": "empty", "label": "No contacts selected", "proven_optimal": True, "lp_upper_bound_inr": 0.0, "optimality_gap_pct": 0.0}

    if max_contacts <= 0 or available_var_budget < 0:
        return selected, {**meta, "status": "zero_capacity_or_budget", "label": "Zero feasible capacity"}

    cand_mask = eligible.copy()
    if skip_negative_ev:
        cand_mask &= (ev > 1e-9)
    cand_idx = np.flatnonzero(cand_mask)

    if len(cand_idx) == 0:
        return selected, {**meta, "status": "no_positive_ev_eligible", "label": "No positive-value prospects"}

    ev_c = ev[cand_idx]
    cost_c = costs[cand_idx]
    rev_c = requires_review[cand_idx].astype(float)
    m = len(cand_idx)

    # Exact fast path: uniform cost & non-binding review constraint -> sorting is provably optimal!
    all_same_cost = float(cost_c.max() - cost_c.min()) < 1e-9
    review_nonbinding = (review_cap is None) or (int(rev_c.sum()) <= review_cap)
    if all_same_cost and review_nonbinding:
        unit_cost = float(cost_c[0])
        budget_k = int(available_var_budget // unit_cost) if unit_cost > 0 else max_contacts
        k_eff = min(m, max_contacts, budget_k)
        if k_eff > 0:
            order = np.argsort(-ev_c, kind="mergesort")
            selected[cand_idx[order[:k_eff]]] = True
        obj = float(ev[selected].sum())
        return selected, {
            "status": "optimal_exact_ranking",
            "label": "Optimal (exact ranking)",
            "proven_optimal": True,
            "lp_upper_bound_inr": round(obj, 2),
            "optimality_gap_pct": 0.0,
        }

    # Build sparse constraints
    rows_A = [np.ones(m, dtype=float), cost_c.astype(float)]
    lb_list = [0.0, 0.0]
    ub_list = [float(max_contacts), float(available_var_budget)]
    if review_cap is not None and rev_c.sum() > review_cap:
        rows_A.append(rev_c)
        lb_list.append(0.0)
        ub_list.append(float(max(0, review_cap)))

    A = csc_matrix(np.vstack(rows_A))
    ub = np.array(ub_list, dtype=float)
    cons = LinearConstraint(A, lb=np.array(lb_list, dtype=float), ub=ub)

    # Small problems (<= 250 candidates): solve true exact 0-1 MILP directly via HiGHS
    if m <= 250:
        res = milp(
            c=-ev_c,
            integrality=np.ones(m, dtype=int),
            bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
            constraints=cons,
            options={"time_limit": 2.0, "mip_rel_gap": 1e-6},
        )
        if res.x is not None and res.success:
            chosen = np.asarray(res.x) > 0.5
            selected[cand_idx[chosen]] = True
            obj = float(ev_c[chosen].sum())
            return selected, {
                "status": "optimal_milp_exact",
                "label": "Optimal (exact integer solution)",
                "proven_optimal": True,
                "lp_upper_bound_inr": round(obj, 2),
                "optimality_gap_pct": 0.0,
            }

    # Large problems: solve exact LP relaxation first to get a valid dual upper bound!
    res_lp = milp(
        c=-ev_c,
        integrality=np.zeros(m, dtype=int),
        bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
        constraints=cons,
    )
    if res_lp.x is not None and res_lp.success:
        x_lp = np.asarray(res_lp.x, dtype=float)
        lp_ub = float(-res_lp.fun)
        frac_mask = (x_lp > 1e-6) & (x_lp < 1.0 - 1e-6)
        n_frac = int(frac_mask.sum())

        if n_frac == 0:
            chosen = x_lp >= 0.5
            selected[cand_idx[chosen]] = True
            return selected, {
                "status": "optimal_lp_integral",
                "label": "Optimal (integral LP solution)",
                "proven_optimal": True,
                "lp_upper_bound_inr": round(lp_ub, 2),
                "optimality_gap_pct": 0.0,
            }

        # Fractional vertex: repair integer feasibility with boundary neighborhood MILP
        # Never blindly claim Optimal unless integer objective matches lp_ub!
        fixed_ones = x_lp >= 1.0 - 1e-6
        chosen = fixed_ones.copy()
        rem_ub = np.maximum(0.0, ub - (A @ fixed_ones.astype(float)))

        # Include all fractional variables plus top 40 zero-valued items with highest EV/cost ratio
        # to give the boundary repair real swap room while staying sub-second.
        frac_idx = np.flatnonzero(frac_mask)
        zero_idx = np.flatnonzero(x_lp <= 1e-6)
        if len(zero_idx) > 0:
            z_ratio = ev_c[zero_idx] / np.maximum(cost_c[zero_idx], 1.0)
            extra = zero_idx[np.argsort(-z_ratio)[:40]]
            sub_idx = np.unique(np.concatenate([frac_idx, extra]))
        else:
            sub_idx = frac_idx

        if len(sub_idx) <= 120:
            res_sub = milp(
                c=-ev_c[sub_idx],
                integrality=np.ones(len(sub_idx), dtype=int),
                bounds=Bounds(lb=np.zeros(len(sub_idx)), ub=np.ones(len(sub_idx))),
                constraints=LinearConstraint(A[:, sub_idx], lb=np.zeros_like(rem_ub), ub=rem_ub),
                options={"time_limit": 0.8},
            )
            if res_sub.x is not None and res_sub.success:
                chosen[sub_idx[np.asarray(res_sub.x) > 0.5]] = True

        int_obj = float(ev_c[chosen].sum())
        gap_pct = max(0.0, (lp_ub - int_obj) / max(1.0, abs(lp_ub)) * 100.0)
        is_exact = gap_pct < 1e-4
        selected[cand_idx[chosen]] = True
        return selected, {
            "status": "optimal_lp_integral" if is_exact else "near_optimal_lp_guided",
            "label": "Optimal (zero gap)" if is_exact else f"Near-optimal (gap ≤ {gap_pct:.2f}%)",
            "proven_optimal": is_exact,
            "lp_upper_bound_inr": round(lp_ub, 2),
            "optimality_gap_pct": round(gap_pct, 4),
        }

    # Greedy fallback if solver fails
    ratio = ev_c / np.maximum(cost_c, 1e-6)
    order = np.argsort(-ratio)
    spent = 0.0
    cnt = 0
    rev_cnt = 0
    for idx in order:
        if cnt >= max_contacts or spent + cost_c[idx] > available_var_budget + 1e-9:
            continue
        if review_cap is not None and rev_c[idx] > 0.5 and rev_cnt >= review_cap:
            continue
        selected[cand_idx[idx]] = True
        spent += cost_c[idx]
        cnt += 1
        if rev_c[idx] > 0.5:
            rev_cnt += 1
    return selected, {
        "status": "heuristic_greedy",
        "label": "Heuristic (greedy ratio)",
        "proven_optimal": False,
        "lp_upper_bound_inr": None,
        "optimality_gap_pct": None,
    }


def _select_eligible_random(
    eligible: np.ndarray,
    requires_review: np.ndarray,
    costs: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
    seed: int = 42,
) -> np.ndarray:
    """Traditional Outreach: random selection strictly WITHIN identical eligibility & review rules."""
    selected = np.zeros(len(eligible), dtype=bool)
    if max_contacts <= 0 or available_var_budget < 0:
        return selected
    pool = np.flatnonzero(eligible)
    if len(pool) == 0:
        return selected
    rng = np.random.default_rng(seed)
    perm = rng.permutation(pool)
    spent = 0.0
    cnt = 0
    rev_cnt = 0
    for idx in perm:
        if cnt >= max_contacts:
            break
        if spent + costs[idx] > available_var_budget + 1e-9:
            continue
        if review_cap is not None and requires_review[idx] and rev_cnt >= review_cap:
            continue
        selected[idx] = True
        spent += costs[idx]
        cnt += 1
        if requires_review[idx]:
            rev_cnt += 1
    return selected


def _select_eligible_targeted(
    probs: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    costs: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
) -> np.ndarray:
    """Targeted Outreach: ranks by propensity strictly WITHIN identical eligibility & review rules (no EV cutoff)."""
    selected = np.zeros(len(probs), dtype=bool)
    if max_contacts <= 0 or available_var_budget < 0:
        return selected
    pool = np.flatnonzero(eligible)
    if len(pool) == 0:
        return selected
    order = pool[np.argsort(-probs[pool], kind="mergesort")]
    spent = 0.0
    cnt = 0
    rev_cnt = 0
    for idx in order:
        if cnt >= max_contacts:
            break
        if spent + costs[idx] > available_var_budget + 1e-9:
            continue
        if review_cap is not None and requires_review[idx] and rev_cnt >= review_cap:
            continue
        selected[idx] = True
        spent += costs[idx]
        cnt += 1
        if requires_review[idx]:
            rev_cnt += 1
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


def _required_resources(
    target_deposit: float,
    p_eff: np.ndarray,
    dep_i: np.ndarray,
    cost_i: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    review_cap: int | None,
    fixed_cost: float,
    contacts_per_rm: int,
) -> dict[str, Any]:
    if target_deposit <= 0:
        return {"achievable": True, "required_contacts": 0, "required_rms": 0, "required_budget_inr": 0.0}
    cand_idx = np.flatnonzero(eligible)
    if len(cand_idx) == 0:
        return {"achievable": False, "max_achievable_deposit_inr": 0.0, "reason": "No eligible prospects remain under active protection rules."}
    exp_dep = p_eff[cand_idx] * dep_i[cand_idx]
    rev_c = requires_review[cand_idx]
    order = np.argsort(-exp_dep, kind="mergesort")
    cum_dep = 0.0
    cum_cost = fixed_cost
    cnt = 0
    rev_cnt = 0
    for loc in order:
        if review_cap is not None and rev_c[loc] and rev_cnt >= review_cap:
            continue
        cum_dep += float(exp_dep[loc])
        cum_cost += float(cost_i[cand_idx[loc]])
        cnt += 1
        if rev_c[loc]:
            rev_cnt += 1
        if cum_dep >= target_deposit:
            return {
                "achievable": True,
                "required_contacts": cnt,
                "required_rms": int(np.ceil(cnt / max(1, contacts_per_rm))),
                "required_budget_inr": round(cum_cost, 2),
                "projected_deposit_at_plan_inr": round(cum_dep, 2),
            }
    return {
        "achievable": False,
        "max_achievable_deposit_inr": round(cum_dep, 2),
        "shortfall_inr": round(target_deposit - cum_dep, 2),
        "contacts_at_max": cnt,
        "budget_at_max_inr": round(cum_cost, 2),
        "reason": f"All {cnt:,} eligible prospects reach ₹{cum_dep / 1e7:.2f} crore, short of target by ₹{(target_deposit - cum_dep) / 1e7:.2f} crore.",
    }


def _fmt_inr_prose(val: float) -> str:
    sign = "-" if val < 0 else ""
    av = abs(val)
    if av >= 1e7:
        return f"{sign}₹{av / 1e7:.2f} crore"
    if av >= 1e5:
        return f"{sign}₹{av / 1e5:.2f} lakh"
    return f"{sign}₹{round(av):,.0f}"


def _build_recommendation(
    opt: dict[str, Any],
    trad: dict[str, Any],
    targ: dict[str, Any],
    rev: dict[str, Any],
    ops: OperationalConfig,
    fin: FinancialAssumptions,
    binding: list[str],
    uniform_equiv: bool,
) -> dict[str, str]:
    if opt["contacts_selected"] == 0:
        return {
            "headline": "Pause launch until resources or economics are adjusted.",
            "body": "No contacts are feasible or value-positive under the current budget, team capacity, or spread assumptions.",
        }
    target_ok = opt["target_achieved"]
    delta_vs_trad = opt["estimated_contribution_inr"] - trad["estimated_contribution_inr"]
    delta_vs_targ = opt["estimated_contribution_inr"] - targ["estimated_contribution_inr"]

    if uniform_equiv and abs(delta_vs_targ) < 1.0:
        best_label = "Targeted Outreach or Optimized Campaign (identical under uniform assumptions)"
    elif delta_vs_targ > 1.0:
        best_label = "Optimized Campaign"
    else:
        best_label = "Targeted Outreach"

    if target_ok:
        headline = f"Target achievable with {best_label}."
    elif rev["achievable"]:
        headline = f"Target short by {_fmt_inr_prose(opt['target_gap_inr'])} — add team capacity or budget."
    else:
        headline = f"Target exceeds eligible pool capacity ({_fmt_inr_prose(rev.get('max_achievable_deposit_inr', 0))} max)."

    delta_str = ("+" if delta_vs_trad > 0 else "") + _fmt_inr_prose(delta_vs_trad)
    parts = [
        f"Reaching {opt['contacts_selected']:,} eligible prospects yields an estimated {_fmt_inr_prose(opt['expected_deposit_mobilization_inr'])} in deposits "
        f"and {_fmt_inr_prose(opt['estimated_contribution_inr'])} net contribution over {fin.holding_period_years:g} yrs "
        f"({delta_str} vs. Traditional Outreach under the same protection rules)."
    ]
    if not target_ok and rev["achievable"]:
        parts.append(
            f"Meeting {_fmt_inr_prose(ops.deposit_target_inr)} requires at least {rev['required_contacts']:,} contacts "
            f"(~{rev['required_rms']} RMs) and {_fmt_inr_prose(rev['required_budget_inr'])} budget."
        )
    elif binding:
        parts.append(binding[0])
    return {"headline": headline, "body": " ".join(parts)}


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
        sel_trad = sel_targ = sel_opt = empty
        solver_meta = {
            "status": "zero_capacity_or_insufficient_fixed_budget",
            "label": "Insufficient capacity or fixed budget",
            "proven_optimal": True,
            "lp_upper_bound_inr": 0.0,
            "optimality_gap_pct": 0.0,
        }
    else:
        # ALL THREE primary strategies share identical protection rules, capacity & budget!
        sel_trad = _select_eligible_random(
            pol["eligible"], pol["requires_review"], econ["outreach_cost_inr"],
            raw_cap, avail_var_budget, review_cap, seed=ops.strategy_compare_seed,
        )
        sel_targ = _select_eligible_targeted(
            econ["p_eff"], pol["eligible"], pol["requires_review"], econ["outreach_cost_inr"],
            raw_cap, avail_var_budget, review_cap,
        )
        sel_opt, solver_meta = _solve_selection_with_gap(
            ev=econ["expected_contribution_inr"],
            costs=econ["outreach_cost_inr"],
            eligible=pol["eligible"],
            requires_review=pol["requires_review"],
            max_contacts=raw_cap,
            available_var_budget=avail_var_budget,
            review_cap=review_cap,
            skip_negative_ev=ops.skip_negative_ev,
        )

    s_trad = summarize_portfolio(sel_trad, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_targ = summarize_portfolio(sel_targ, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_opt = summarize_portfolio(sel_opt, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)

    # Separate diagnostic only: how many records are protected & how do protection rules shape the reachable pool?
    rev_used = int((sel_opt & pol["requires_review"]).sum())
    if can_launch:
        sel_diag_unrest, _ = _solve_selection_with_gap(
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
        sel_diag_unrest = np.zeros(len(leads_df), dtype=bool)
    s_diag_unrest = summarize_portfolio(sel_diag_unrest, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)

    final_reasons = _assign_final_exclusion_reasons(sel_opt, pol, econ["expected_contribution_inr"], ops.skip_negative_ev, review_cap)
    excl_summary = []
    for code, label in REASON_LABELS.items():
        if code == "ELIGIBLE":
            continue
        cnt = int((final_reasons == code).sum())
        if cnt > 0:
            excl_summary.append({"code": code, "label": label, "count": cnt})
    excl_summary.sort(key=lambda r: r["count"], reverse=True)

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

    # Binding constraints
    binding: list[str] = []
    if ops.campaign_budget_inr < fin.fixed_campaign_cost_inr and raw_cap > 0:
        binding.append(f"Budget ({_fmt_inr_prose(ops.campaign_budget_inr)}) is below fixed setup cost ({_fmt_inr_prose(fin.fixed_campaign_cost_inr)}).")
    if s_opt["contacts_selected"] == raw_cap and raw_cap > 0:
        binding.append(f"Team capacity ({raw_cap:,} contacts) is fully used.")
    elif raw_cap > 0 and avail_var_budget >= 0:
        min_c = float(econ["outreach_cost_inr"].min()) if len(econ["outreach_cost_inr"]) > 0 else 0
        if s_opt["variable_outreach_cost_inr"] + min_c > avail_var_budget:
            binding.append(f"Budget ({_fmt_inr_prose(ops.campaign_budget_inr)}) limits outreach before team capacity ({raw_cap:,}).")
    neg_cnt = int((pol["eligible"] & (econ["expected_contribution_inr"] <= 1e-9)).sum())
    if ops.skip_negative_ev and neg_cnt > 0 and s_opt["contacts_selected"] < raw_cap:
        binding.append(f"{neg_cnt:,} eligible prospects paused because expected contribution is below ₹0.")
    if review_cap is not None and rev_used >= review_cap and pol["review_flagged_eligible"] > review_cap:
        binding.append(f"Review queue ({review_cap:,}) is full ({pol['review_flagged_eligible']:,} eligible prospects flagged).")

    uniform_equiv = not fin.differentiated_economics
    uniform_equiv_note = (
        "Under uniform ticket size and contact cost, Targeted Outreach and Optimized Campaign select the same "
        "eligible prospects (except any paused below break-even). Enable tiered economics in Financial Assumptions "
        "to evaluate cost- and balance-differentiated trade-offs."
        if uniform_equiv else None
    )

    rev = _required_resources(
        ops.deposit_target_inr, econ["p_eff"], econ["deposit_inr"], econ["outreach_cost_inr"],
        pol["eligible"], pol["requires_review"], review_cap, fin.fixed_campaign_cost_inr,
        max(1, ops.working_days * ops.contacts_per_day),
    )

    # Dynamic resource savings vs. Traditional and Targeted strategies (never hardcoded!)
    def _pct_delta(opt_v: float, ref_v: float) -> float | None:
        if ref_v <= 0:
            return None
        return round((ref_v - opt_v) / ref_v * 100.0, 1)

    savings_vs_traditional = {
        "contacts_saved": int(s_trad["contacts_selected"] - s_opt["contacts_selected"]),
        "contacts_saved_pct": _pct_delta(s_opt["contacts_selected"], s_trad["contacts_selected"]),
        "campaign_spend_saved_inr": round(s_trad["campaign_expenditure_inr"] - s_opt["campaign_expenditure_inr"], 2),
        "campaign_spend_saved_pct": _pct_delta(s_opt["campaign_expenditure_inr"], s_trad["campaign_expenditure_inr"]),
        "total_spend_saved_inr": round(s_trad["total_all_in_cost_inr"] - s_opt["total_all_in_cost_inr"], 2),
        "contribution_gain_inr": round(s_opt["estimated_contribution_inr"] - s_trad["estimated_contribution_inr"], 2),
        "deposit_diff_inr": round(s_opt["expected_deposit_mobilization_inr"] - s_trad["expected_deposit_mobilization_inr"], 2),
    }
    savings_vs_targeted = {
        "contacts_saved": int(s_targ["contacts_selected"] - s_opt["contacts_selected"]),
        "contacts_saved_pct": _pct_delta(s_opt["contacts_selected"], s_targ["contacts_selected"]),
        "campaign_spend_saved_inr": round(s_targ["campaign_expenditure_inr"] - s_opt["campaign_expenditure_inr"], 2),
        "campaign_spend_saved_pct": _pct_delta(s_opt["campaign_expenditure_inr"], s_targ["campaign_expenditure_inr"]),
        "contribution_gain_inr": round(s_opt["estimated_contribution_inr"] - s_targ["estimated_contribution_inr"], 2),
        "deposit_diff_inr": round(s_opt["expected_deposit_mobilization_inr"] - s_targ["expected_deposit_mobilization_inr"], 2),
    }

    # Build concise, accurate recommendation (distinguishing maximizing contribution vs. deposits!)
    rec = _build_recommendation(s_opt, s_trad, s_targ, rev, ops, fin, binding, uniform_equiv)
    if savings_vs_targeted["contacts_saved"] > 0 and savings_vs_targeted["deposit_diff_inr"] < -1.0:
        rec["tradeoff"] = (
            f"Maximizing net contribution uses {s_opt['contacts_selected']:,} calls "
            f"({savings_vs_targeted['contacts_saved_pct']:.1f}% fewer than Targeted Outreach, saving "
            f"{_fmt_inr_prose(savings_vs_targeted['campaign_spend_saved_inr'])} in campaign spend) "
            f"and gains {_fmt_inr_prose(savings_vs_targeted['contribution_gain_inr'])} net contribution. "
            f"Maximizing deposit volume via Targeted Outreach reaches {_fmt_inr_prose(s_targ['expected_deposit_mobilization_inr'])} "
            f"({ _fmt_inr_prose(abs(savings_vs_targeted['deposit_diff_inr'])) } more deposits) but calls prospects below break-even."
        )
    else:
        rec["tradeoff"] = ""

    if rev_used > 0:
        rec["conditional_note"] = (
            f"Totals include {rev_used:,} prospects awaiting manual review — outcomes are conditional on review completion, not pre-authorized."
        )
    else:
        rec["conditional_note"] = ""

    # Determine explicit counts of eligible, review-required-within-eligible, and blocked records
    ready_eligible_count = int(pol["eligible"].sum()) - int(pol["requires_review"].sum())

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
                "balance_eur": float(r["balance"]),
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
                "drivers": [
                    {**d, "value": "Not previously contacted"} if d.get("feature") == "pdays_clean" and ("pdays" in r and int(r["pdays"]) == -1) else d
                    for d in (json.loads(r["top_drivers_json"]) if "top_drivers_json" in r and pd.notna(r["top_drivers_json"]) else [])
                ],
            })

        exc_idx = np.flatnonzero(~sel_opt)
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

    tornado = compute_sensitivity_tornado(leads_df, overlay_df, ops, fin, pol_cfg)

    return {
        "solver_status": solver_meta["status"],
        "solver_label": solver_meta["label"],
        "solver_proven_optimal": solver_meta["proven_optimal"],
        "lp_upper_bound_inr": solver_meta["lp_upper_bound_inr"],
        "optimality_gap_pct": solver_meta["optimality_gap_pct"],
        "prob_mode_used": ops.min_prob_mode,
        "prob_mode_note": (
            f"Historical adjustment aligned to Wave 2 actual rate ({probs.mean()*100:.1f}%) — retrospective diagnostic only."
            if ops.min_prob_mode == "prior_adjusted_diag"
            else f"Baseline model scores trained on Wave 1 (mean {probs.mean()*100:.1f}% across evaluation pool)."
        ),
        "recommendation": rec,
        "savings_vs_traditional": savings_vs_traditional,
        "savings_vs_targeted": savings_vs_targeted,
        "capacity": {
            "raw_rm_capacity": raw_cap,
            "eligible_pool": pol["eligible_count"],
            "ready_eligible_pool": ready_eligible_count,
            "total_pool": int(len(leads_df)),
            "review_flagged_eligible": pol["review_flagged_eligible"],
            "review_used": rev_used,
            "review_capacity": review_cap,
            "utilization_pct": round(s_opt["contacts_selected"] / raw_cap * 100, 1) if raw_cap > 0 else 0.0,
            "budget_utilization_pct": round(s_opt["campaign_expenditure_inr"] / ops.campaign_budget_inr * 100, 1) if ops.campaign_budget_inr > 0 else 0.0,
        },
        "strategies": {
            "untargeted": {"label": "Traditional Outreach", "description": "Random selection among eligible prospects.", **s_trad},
            "propensity_ranking": {"label": "Targeted Outreach", "description": "Highest-score eligible prospects first.", **s_targ},
            "responsible_optimal": {"label": "Optimized Campaign", "description": "Balances expected value, cost, budget & review queue.", **s_opt},
        },
        "customer_protection_impact": {
            "leads_protected_or_paused": pol["blocked_count"],
            "review_flagged_eligible": pol["review_flagged_eligible"],
            "review_used": rev_used,
            "review_capacity": review_cap,
            "eligible_pool": pol["eligible_count"],
            "total_pool": int(len(leads_df)),
            "unrestricted_diagnostic_contacts": s_diag_unrest["contacts_selected"],
            "unrestricted_diagnostic_contribution_inr": s_diag_unrest["estimated_contribution_inr"],
            "note": (
                "Mandatory customer-protection rules apply equally to all three strategies above. "
                "The unrestricted figure is shown strictly as a diagnostic to illustrate how consent, "
                "grievance holds, review queues, and contact limits shape the reachable pool."
            ),
        },
        "uniform_equivalence_note": uniform_equiv_note,
        "binding_constraints": binding,
        "exclusions": excl_summary,
        "segment_allocation": seg_alloc,
        "reverse_plan": rev,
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
    sel_base, _ = _solve_selection_with_gap(
        econ_base["expected_contribution_inr"], econ_base["outreach_cost_inr"],
        pol["eligible"], pol["requires_review"], raw_cap, avail_var, review_cap, ops.skip_negative_ev,
    )
    base_ev = summarize_portfolio(sel_base, econ_base, fin)["estimated_contribution_inr"]

    def eval_with(new_fin: FinancialAssumptions, new_ops: OperationalConfig | None = None) -> float:
        o = new_ops or ops
        av = o.campaign_budget_inr - new_fin.fixed_campaign_cost_inr
        if o.raw_capacity <= 0 or av < 0:
            return 0.0
        ec = lead_unit_economics(probs, balances, segments, new_fin)
        if new_ops is not None:
            sl, _ = _solve_selection_with_gap(
                ec["expected_contribution_inr"], ec["outreach_cost_inr"],
                pol["eligible"], pol["requires_review"], o.raw_capacity, av, review_cap, o.skip_negative_ev,
            )
        else:
            sl = sel_base
        return float(summarize_portfolio(sl, ec, new_fin)["estimated_contribution_inr"])

    base_dict = fin.__dict__.copy()
    tests = [
        ("Deposit funding cost (±75 bps)",
         FinancialAssumptions(**{**base_dict, "deposit_cost_pct": fin.deposit_cost_pct + 0.75}),
         FinancialAssumptions(**{**base_dict, "deposit_cost_pct": max(0.0, fin.deposit_cost_pct - 0.75)}),
         None, None),
        ("Subscription rate (±20%)",
         FinancialAssumptions(**{**base_dict, "conversion_multiplier": max(0.1, fin.conversion_multiplier * 0.8)}),
         FinancialAssumptions(**{**base_dict, "conversion_multiplier": min(3.0, fin.conversion_multiplier * 1.2)}),
         None, None),
        ("Average deposit size (±25%)",
         FinancialAssumptions(**{**base_dict, "avg_deposit_inr": fin.avg_deposit_inr * 0.75}),
         FinancialAssumptions(**{**base_dict, "avg_deposit_inr": fin.avg_deposit_inr * 1.25}),
         None, None),
        ("Holding period (±0.5 yr)",
         FinancialAssumptions(**{**base_dict, "holding_period_years": max(0.25, fin.holding_period_years - 0.5)}),
         FinancialAssumptions(**{**base_dict, "holding_period_years": fin.holding_period_years + 0.5}),
         None, None),
        ("Outreach cost (±30%)",
         FinancialAssumptions(**{**base_dict, "outreach_cost_inr": fin.outreach_cost_inr * 1.3, "rm_outreach_cost_inr": fin.rm_outreach_cost_inr * 1.3, "assisted_outreach_cost_inr": fin.assisted_outreach_cost_inr * 1.3}),
         FinancialAssumptions(**{**base_dict, "outreach_cost_inr": fin.outreach_cost_inr * 0.7, "rm_outreach_cost_inr": fin.rm_outreach_cost_inr * 0.7, "assisted_outreach_cost_inr": fin.assisted_outreach_cost_inr * 0.7}),
         None, None),
        ("Team capacity (±25%)",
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

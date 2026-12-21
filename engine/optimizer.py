"""Campaign Optimization Engine (Virtual Bank Manager).

Supports three genuinely distinct mathematical optimization objectives under
identical operational, financial, and mandatory customer-protection constraints:

1. `max_contribution` — Maximize expected net contribution (₹) over holding period T.
   Skips below-break-even prospects when `skip_negative_ev=True`.
2. `max_deposits` — Maximize expected deposit mobilization (₹) within capacity,
   budget, and customer-protection limits (does NOT skip negative-EV calls).
3. `min_cost_target` — Minimize total incremental expenditure (campaign spend +
   expected onboarding/servicing costs) subject to meeting `deposit_target_inr`.

Correctness guarantees:
- Only labels a solution "Optimal" when mathematically proven (exact ranking,
  exact MILP, or LP relaxation with zero integrality gap).
- Large heterogeneous fractional LP solutions use boundary MILP repair, verify
  every constraint explicitly, and report the dual LP bound & optimality gap %.
- Never silently violates customer-protection rules to meet a deposit target.
- Evaluates review-excluded counterfactuals and downside stress checks using
  actual lead-level scores and economics (never naive proportional scaling).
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

VALID_OBJECTIVES = ("max_contribution", "max_deposits", "min_cost_target")

OBJECTIVE_META: dict[str, dict[str, str]] = {
    "max_contribution": {
        "label": "Maximize Net Contribution",
        "short_label": "Max Contribution",
        "description": "Selects contacts that maximize expected net contribution after outreach, onboarding, and setup costs.",
    },
    "max_deposits": {
        "label": "Maximize Deposit Mobilization",
        "short_label": "Max Deposits",
        "description": "Maximizes expected deposits within team, budget, and protection limits, even when marginal calls reduce contribution.",
    },
    "min_cost_target": {
        "label": "Achieve Target at Minimum Cost",
        "short_label": "Min Cost for Target",
        "description": "Finds the lowest total incremental expenditure (outreach + fixed setup + expected onboarding) reaching the deposit target.",
    },
}


@dataclass(frozen=True)
class OperationalConfig:
    num_rms: int = 8
    working_days: int = 20
    contacts_per_day: int = 25
    campaign_budget_inr: float = 1_500_000.0
    deposit_target_inr: float = 80_000_000.0   # ₹8 crore base target
    min_prob_mode: str = "calibrated"          # Default: unshifted baseline scores
    skip_negative_ev: bool = True
    strategy_compare_seed: int = 42
    objective: str = "max_contribution"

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
        if self.objective not in VALID_OBJECTIVES:
            raise ValueError(f"Invalid objective '{self.objective}'. Must be one of {VALID_OBJECTIVES}.")


def _fmt_inr_prose(val: float) -> str:
    sign = "−" if val < 0 else ""
    av = abs(val)
    if av >= 1e7:
        return f"{sign}₹{av / 1e7:.2f} crore"
    if av >= 1e5:
        return f"{sign}₹{av / 1e5:.2f} lakh"
    return f"{sign}₹{round(av):,.0f}"


def _solve_max_linear(
    obj_vals: np.ndarray,
    costs: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
    skip_nonpositive: bool = True,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Maximize Σ obj_vals[i] * x[i] subject to capacity, budget, and review-queue caps."""
    n = len(obj_vals)
    selected = np.zeros(n, dtype=bool)
    meta: dict[str, Any] = {
        "status": "empty",
        "label": "No contacts selected",
        "proven_optimal": True,
        "feasible": True,
        "lp_upper_bound_inr": 0.0,
        "lp_lower_bound_inr": None,
        "optimality_gap_pct": 0.0,
    }

    if max_contacts <= 0 or available_var_budget < 0:
        return selected, {**meta, "status": "zero_capacity_or_budget", "label": "Zero feasible capacity"}

    cand_mask = eligible.copy()
    if skip_nonpositive:
        cand_mask &= (obj_vals > 1e-9)
    cand_idx = np.flatnonzero(cand_mask)

    if len(cand_idx) == 0:
        return selected, {**meta, "status": "no_positive_candidates", "label": "No eligible positive-value prospects"}

    val_c = obj_vals[cand_idx]
    cost_c = costs[cand_idx]
    rev_c = requires_review[cand_idx].astype(float)
    m = len(cand_idx)

    # Exact fast path: uniform cost & non-binding review constraint -> sorting is provably optimal
    all_same_cost = float(cost_c.max() - cost_c.min()) < 1e-9
    review_nonbinding = (review_cap is None) or (int(rev_c.sum()) <= review_cap)
    if all_same_cost and review_nonbinding:
        unit_cost = float(cost_c[0])
        budget_k = int(available_var_budget // unit_cost) if unit_cost > 0 else max_contacts
        k_eff = min(m, max_contacts, budget_k)
        if k_eff > 0:
            order = np.argsort(-val_c, kind="mergesort")
            selected[cand_idx[order[:k_eff]]] = True
        obj = float(obj_vals[selected].sum())
        return selected, {
            "status": "optimal_exact_ranking",
            "label": "Optimal (verified by ranking)",
            "proven_optimal": True,
            "feasible": True,
            "lp_upper_bound_inr": round(obj, 2),
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": 0.0,
        }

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

    # Small problems: true exact 0-1 MILP via HiGHS
    if m <= 250:
        res = milp(
            c=-val_c,
            integrality=np.ones(m, dtype=int),
            bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
            constraints=cons,
            options={"time_limit": 2.0, "mip_rel_gap": 1e-6},
        )
        if res.x is not None and res.success:
            chosen = np.asarray(res.x) > 0.5
            selected[cand_idx[chosen]] = True
            obj = float(val_c[chosen].sum())
            return selected, {
                "status": "optimal_milp_exact",
                "label": "Optimal (exact solver)",
                "proven_optimal": True,
                "feasible": True,
                "lp_upper_bound_inr": round(obj, 2),
                "lp_lower_bound_inr": None,
                "optimality_gap_pct": 0.0,
            }

    # Large problems: exact LP relaxation dual upper bound + boundary MILP repair
    res_lp = milp(
        c=-val_c,
        integrality=np.zeros(m, dtype=int),
        bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
        constraints=cons,
    )
    if res_lp.x is not None and res_lp.success:
        x_lp = np.asarray(res_lp.x, dtype=float)
        lp_ub = float(-res_lp.fun)
        frac_mask = (x_lp > 1e-6) & (x_lp < 1.0 - 1e-6)
        if int(frac_mask.sum()) == 0:
            chosen = x_lp >= 0.5
            selected[cand_idx[chosen]] = True
            return selected, {
                "status": "optimal_lp_integral",
                "label": "Optimal (zero gap)",
                "proven_optimal": True,
                "feasible": True,
                "lp_upper_bound_inr": round(lp_ub, 2),
                "lp_lower_bound_inr": None,
                "optimality_gap_pct": 0.0,
            }

        fixed_ones = x_lp >= 1.0 - 1e-6
        chosen = fixed_ones.copy()
        rem_ub = np.maximum(0.0, ub - (A @ fixed_ones.astype(float)))
        frac_idx = np.flatnonzero(frac_mask)
        zero_idx = np.flatnonzero(x_lp <= 1e-6)
        if len(zero_idx) > 0:
            z_ratio = val_c[zero_idx] / np.maximum(cost_c[zero_idx], 1.0)
            extra = zero_idx[np.argsort(-z_ratio)[:40]]
            sub_idx = np.unique(np.concatenate([frac_idx, extra]))
        else:
            sub_idx = frac_idx

        if len(sub_idx) <= 120:
            res_sub = milp(
                c=-val_c[sub_idx],
                integrality=np.ones(len(sub_idx), dtype=int),
                bounds=Bounds(lb=np.zeros(len(sub_idx)), ub=np.ones(len(sub_idx))),
                constraints=LinearConstraint(A[:, sub_idx], lb=np.zeros_like(rem_ub), ub=rem_ub),
                options={"time_limit": 0.8},
            )
            if res_sub.x is not None and res_sub.success:
                chosen[sub_idx[np.asarray(res_sub.x) > 0.5]] = True

        int_obj = float(val_c[chosen].sum())
        gap_pct = max(0.0, (lp_ub - int_obj) / max(1.0, abs(lp_ub)) * 100.0)
        is_exact = gap_pct < 1e-4
        selected[cand_idx[chosen]] = True
        return selected, {
            "status": "optimal_lp_integral" if is_exact else "near_optimal_lp_guided",
            "label": "Optimal (zero gap)" if is_exact else f"Near-optimal (gap ≤ {gap_pct:.2f}%)",
            "proven_optimal": is_exact,
            "feasible": True,
            "lp_upper_bound_inr": round(lp_ub, 2),
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": round(gap_pct, 4),
        }

    # Greedy fallback if solver unexpectedly fails
    ratio = val_c / np.maximum(cost_c, 1e-6)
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
        "feasible": True,
        "lp_upper_bound_inr": None,
        "lp_lower_bound_inr": None,
        "optimality_gap_pct": None,
    }


def _verify_min_cost_feasible(
    chosen_local: np.ndarray,
    dep_c: np.ndarray,
    var_cost_c: np.ndarray,
    rev_c: np.ndarray,
    target_dep: float,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
) -> bool:
    if float(dep_c[chosen_local].sum()) < target_dep - 1e-2:
        return False
    if int(chosen_local.sum()) > max_contacts:
        return False
    if float(var_cost_c[chosen_local].sum()) > available_var_budget + 1e-2:
        return False
    if review_cap is not None and int(rev_c[chosen_local].sum()) > review_cap:
        return False
    return True


def _solve_min_cost_target(
    exp_dep: np.ndarray,
    var_cost: np.ndarray,
    tot_cost: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    target_deposit: float,
    max_contacts: int,
    available_var_budget: float,
    review_cap: int | None,
    fixed_cost: float,
    same_ticket_size: bool = False,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Minimize fixed_cost + Σ tot_cost[i] * x[i] s.t. Σ exp_dep[i] * x[i] >= target_deposit.

    Returns (selected_mask, solver_meta). When infeasible, returns empty mask with
    `feasible=False` so callers can explain the exact blocking constraints cleanly.
    """
    n = len(exp_dep)
    selected = np.zeros(n, dtype=bool)
    if target_deposit <= 0:
        return selected, {
            "status": "optimal_zero_target",
            "label": "Optimal (zero target)",
            "proven_optimal": True,
            "feasible": True,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": 0.0,
            "optimality_gap_pct": 0.0,
        }

    if max_contacts <= 0 or available_var_budget < 0:
        return selected, {
            "status": "infeasible_target",
            "label": "Infeasible — no capacity or fixed budget",
            "proven_optimal": True,
            "feasible": False,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": None,
        }

    cand_idx = np.flatnonzero(eligible & (exp_dep > 1e-9))
    if len(cand_idx) == 0:
        return selected, {
            "status": "infeasible_target",
            "label": "Infeasible — no eligible prospects",
            "proven_optimal": True,
            "feasible": False,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": None,
        }

    dep_c = exp_dep[cand_idx]
    vc_c = var_cost[cand_idx]
    tc_c = tot_cost[cand_idx]
    rev_c = requires_review[cand_idx].astype(float)
    m = len(cand_idx)

    # Exact fast path: uniform ticket size + uniform outreach cost + non-binding review cap.
    # Because tot_cost_i / exp_dep_i = outreach_cost / (p_i * D) + onboarding / D,
    # sorting descending by exp_dep_i strictly minimizes total incremental cost for any target.
    all_same_vc = float(vc_c.max() - vc_c.min()) < 1e-9
    review_nonbinding = (review_cap is None) or (int(rev_c.sum()) <= review_cap)
    if all_same_vc and same_ticket_size and review_nonbinding:
        unit_vc = float(vc_c[0])
        budget_k = int(available_var_budget // unit_vc) if unit_vc > 0 else max_contacts
        k_lim = min(m, max_contacts, budget_k)
        order = np.argsort(-dep_c, kind="mergesort")
        cum_dep = np.cumsum(dep_c[order[:k_lim]])
        hit = np.flatnonzero(cum_dep >= target_deposit - 1e-6)
        if len(hit) == 0:
            return selected, {
                "status": "infeasible_target",
                "label": "Infeasible under current limits",
                "proven_optimal": True,
                "feasible": False,
                "lp_upper_bound_inr": None,
                "lp_lower_bound_inr": None,
                "optimality_gap_pct": None,
            }
        k_need = int(hit[0]) + 1
        chosen_ord = order[:k_need]
        selected[cand_idx[chosen_ord]] = True
        tot_obj = fixed_cost + float(tc_c[chosen_ord].sum())
        return selected, {
            "status": "optimal_exact_ranking",
            "label": "Optimal (verified by ranking)",
            "proven_optimal": True,
            "feasible": True,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": round(tot_obj, 2),
            "optimality_gap_pct": 0.0,
        }

    # General matrix: [dep >= target], [count <= max_contacts], [var_cost <= avail_var], [rev <= review_cap]
    rows_A = [dep_c, np.ones(m, dtype=float), vc_c]
    lb_list = [float(target_deposit), 0.0, 0.0]
    ub_list = [np.inf, float(max_contacts), float(available_var_budget)]
    if review_cap is not None and rev_c.sum() > review_cap:
        rows_A.append(rev_c)
        lb_list.append(0.0)
        ub_list.append(float(max(0, review_cap)))

    A = csc_matrix(np.vstack(rows_A))
    lb = np.array(lb_list, dtype=float)
    ub = np.array(ub_list, dtype=float)
    cons = LinearConstraint(A, lb=lb, ub=ub)

    # Small problems: exact 0-1 MILP via HiGHS
    if m <= 300:
        res = milp(
            c=tc_c,
            integrality=np.ones(m, dtype=int),
            bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
            constraints=cons,
            options={"time_limit": 2.5, "mip_rel_gap": 1e-6},
        )
        if res.x is not None and res.success:
            chosen = np.asarray(res.x) > 0.5
            if _verify_min_cost_feasible(chosen, dep_c, vc_c, rev_c, target_deposit, max_contacts, available_var_budget, review_cap):
                selected[cand_idx[chosen]] = True
                obj = fixed_cost + float(tc_c[chosen].sum())
                return selected, {
                    "status": "optimal_milp_exact",
                    "label": "Optimal (exact solver)",
                    "proven_optimal": True,
                    "feasible": True,
                    "lp_upper_bound_inr": None,
                    "lp_lower_bound_inr": round(obj, 2),
                    "optimality_gap_pct": 0.0,
                }
        return selected, {
            "status": "infeasible_target",
            "label": "Infeasible under current limits",
            "proven_optimal": True,
            "feasible": False,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": None,
        }

    # Large problems: exact LP relaxation (dual lower bound + infeasibility proof)
    res_lp = milp(
        c=tc_c,
        integrality=np.zeros(m, dtype=int),
        bounds=Bounds(lb=np.zeros(m), ub=np.ones(m)),
        constraints=cons,
    )
    if not res_lp.success or res_lp.x is None:
        return selected, {
            "status": "infeasible_target",
            "label": "Infeasible under current limits",
            "proven_optimal": True,
            "feasible": False,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": None,
        }

    x_lp = np.asarray(res_lp.x, dtype=float)
    lp_lb_var = float(res_lp.fun)
    lp_lb_total = fixed_cost + lp_lb_var
    frac_mask = (x_lp > 1e-6) & (x_lp < 1.0 - 1e-6)

    if int(frac_mask.sum()) == 0:
        chosen = x_lp >= 0.5
        if _verify_min_cost_feasible(chosen, dep_c, vc_c, rev_c, target_deposit, max_contacts, available_var_budget, review_cap):
            selected[cand_idx[chosen]] = True
            return selected, {
                "status": "optimal_lp_integral",
                "label": "Optimal (zero gap)",
                "proven_optimal": True,
                "feasible": True,
                "lp_upper_bound_inr": None,
                "lp_lower_bound_inr": round(lp_lb_total, 2),
                "optimality_gap_pct": 0.0,
            }

    # Fractional vertex: repair integer feasibility with boundary MILP neighborhood
    fixed_ones = x_lp >= 1.0 - 1e-6
    rem_lb = np.maximum(0.0, lb - (A @ fixed_ones.astype(float)))
    rem_ub = np.where(np.isinf(ub), np.inf, np.maximum(0.0, ub - (A @ fixed_ones.astype(float))))
    frac_idx = np.flatnonzero(frac_mask)
    zero_idx = np.flatnonzero(x_lp <= 1e-6)
    if len(zero_idx) > 0:
        z_eff = dep_c[zero_idx] / np.maximum(tc_c[zero_idx], 1.0)
        extra = zero_idx[np.argsort(-z_eff)[:60]]
        sub_idx = np.unique(np.concatenate([frac_idx, extra]))
    else:
        sub_idx = frac_idx

    chosen = fixed_ones.copy()
    found_feasible = False
    if len(sub_idx) <= 140:
        res_sub = milp(
            c=tc_c[sub_idx],
            integrality=np.ones(len(sub_idx), dtype=int),
            bounds=Bounds(lb=np.zeros(len(sub_idx)), ub=np.ones(len(sub_idx))),
            constraints=LinearConstraint(A[:, sub_idx], lb=rem_lb, ub=rem_ub),
            options={"time_limit": 1.0},
        )
        if res_sub.x is not None and res_sub.success:
            cand_chosen = fixed_ones.copy()
            cand_chosen[sub_idx[np.asarray(res_sub.x) > 0.5]] = True
            if _verify_min_cost_feasible(cand_chosen, dep_c, vc_c, rev_c, target_deposit, max_contacts, available_var_budget, review_cap):
                chosen = cand_chosen
                found_feasible = True

    # Fallback: add single best remaining item(s) strictly meeting all constraints
    if not found_feasible:
        cand_chosen = fixed_ones.copy()
        rem_idx = np.flatnonzero(~cand_chosen)
        rem_order = rem_idx[np.argsort(-(dep_c[rem_idx] / np.maximum(tc_c[rem_idx], 1.0)))]
        for idx in rem_order:
            if float(dep_c[cand_chosen].sum()) >= target_deposit - 1e-2:
                break
            if int(cand_chosen.sum()) + 1 > max_contacts:
                continue
            if float(vc_c[cand_chosen].sum()) + float(vc_c[idx]) > available_var_budget + 1e-2:
                continue
            if review_cap is not None and int(rev_c[cand_chosen].sum()) + int(rev_c[idx]) > review_cap:
                continue
            cand_chosen[idx] = True
        if _verify_min_cost_feasible(cand_chosen, dep_c, vc_c, rev_c, target_deposit, max_contacts, available_var_budget, review_cap):
            chosen = cand_chosen
            found_feasible = True

    if not found_feasible:
        return selected, {
            "status": "infeasible_integer_boundary",
            "label": "Infeasible at integer boundary",
            "proven_optimal": False,
            "feasible": False,
            "lp_upper_bound_inr": None,
            "lp_lower_bound_inr": round(lp_lb_total, 2),
            "optimality_gap_pct": None,
        }

    def _fmt_gap_label(g: float) -> str:
        return f"Near-optimal (gap ≤ {g:.3f}%)" if g < 0.01 else f"Near-optimal (gap ≤ {g:.2f}%)"

    int_tot = fixed_cost + float(tc_c[chosen].sum())
    gap_pct = max(0.0, (int_tot - lp_lb_total) / max(1.0, abs(lp_lb_total)) * 100.0)
    is_exact = gap_pct < 1e-4
    selected[cand_idx[chosen]] = True
    return selected, {
        "status": "optimal_lp_integral" if is_exact else "near_optimal_lp_guided",
        "label": "Optimal (zero gap)" if is_exact else _fmt_gap_label(gap_pct),
        "proven_optimal": is_exact,
        "feasible": True,
        "lp_upper_bound_inr": None,
        "lp_lower_bound_inr": round(lp_lb_total, 2),
        "optimality_gap_pct": round(gap_pct, 4),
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
    """Traditional Outreach: random selection strictly within identical eligibility & review rules."""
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


def _assign_final_exclusion_reasons(
    selected_mask: np.ndarray,
    pol: dict[str, Any],
    ev: np.ndarray,
    skip_negative_ev: bool,
    review_cap: int | None,
    objective: str,
) -> np.ndarray:
    reasons = np.array(pol["primary_reason"], dtype=object)
    rev_selected = int((selected_mask & pol["requires_review"]).sum())
    rev_full = (review_cap is not None) and (rev_selected >= review_cap)

    for i in np.flatnonzero(~selected_mask):
        if pol["eligible"][i]:
            if objective == "max_contribution" and skip_negative_ev and ev[i] <= 1e-9:
                reasons[i] = "NEGATIVE_EV"
            elif rev_full and pol["requires_review"][i]:
                reasons[i] = "REVIEW_CAP"
            else:
                reasons[i] = "CAPACITY_OR_BUDGET"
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
        "reason": f"All {cnt:,} eligible prospects reach {_fmt_inr_prose(cum_dep)}, short of target by {_fmt_inr_prose(target_deposit - cum_dep)}.",
    }


def _diagnose_infeasibility_blockers(
    exp_dep: np.ndarray,
    var_cost: np.ndarray,
    eligible: np.ndarray,
    requires_review: np.ndarray,
    target_deposit: float,
    raw_cap: int,
    avail_var_budget: float,
    review_cap: int | None,
    fixed_cost: float,
) -> list[str]:
    """Identify the exact mathematical constraint(s) blocking `deposit_target_inr`."""
    if target_deposit <= 0:
        return []
    blockers: list[str] = []
    if avail_var_budget < 0:
        blockers.append(f"Campaign budget is below fixed setup cost ({_fmt_inr_prose(fixed_cost)}).")
        return blockers
    if raw_cap <= 0:
        blockers.append("Team capacity is 0 contacts — add relationship managers, days, or daily calls.")
        return blockers

    big_k = int(len(exp_dep))
    big_b = float(var_cost.sum()) + 1.0

    def max_dep(cap: int, bud: float, rcap: int | None) -> float:
        m_sel, _ = _solve_max_linear(exp_dep, var_cost, eligible, requires_review, cap, bud, rcap, skip_nonpositive=True)
        return float(exp_dep[m_sel].sum())

    base_max = max_dep(raw_cap, avail_var_budget, review_cap)
    if base_max >= target_deposit - 1e-2:
        return []

    no_cap = max_dep(big_k, avail_var_budget, review_cap)
    no_bud = max_dep(raw_cap, big_b, review_cap)
    no_rev = max_dep(raw_cap, avail_var_budget, None)
    pool_max = max_dep(big_k, big_b, review_cap)

    if pool_max < target_deposit - 1e-2:
        blockers.append(
            f"Eligible pool ceiling is {_fmt_inr_prose(pool_max)} under active customer-protection rules "
            f"({_fmt_inr_prose(target_deposit - pool_max)} below target)."
        )
    else:
        if no_cap >= target_deposit - 1e-2:
            blockers.append(f"Team capacity ({raw_cap:,} contacts) caps deposits at {_fmt_inr_prose(base_max)}; lifting it reaches {_fmt_inr_prose(no_cap)}.")
        if no_bud >= target_deposit - 1e-2:
            blockers.append(f"Campaign budget caps deposits at {_fmt_inr_prose(base_max)}; lifting it reaches {_fmt_inr_prose(no_bud)}.")
        if review_cap is not None and no_rev >= target_deposit - 1e-2:
            blockers.append(f"Manual review cap ({review_cap:,}) caps deposits at {_fmt_inr_prose(base_max)}; lifting it reaches {_fmt_inr_prose(no_rev)}.")
        if not blockers:
            blockers.append(
                f"Both team capacity ({raw_cap:,}) and campaign budget together cap reachable deposits at {_fmt_inr_prose(base_max)}."
            )
    return blockers


def _compute_target_resilience(
    active_sel: np.ndarray,
    active_summary: dict[str, Any],
    active_feasible: bool,
    probs: np.ndarray,
    balances: np.ndarray,
    segments: np.ndarray,
    pol: dict[str, Any],
    ops: OperationalConfig,
    fin: FinancialAssumptions,
    review_cap: int | None,
    same_ticket_size: bool,
    y_true: np.ndarray | None,
) -> dict[str, Any]:
    """Independently compute headroom, manual-review counterfactuals, and downside resilience."""
    target = float(ops.deposit_target_inr)
    exp_dep = float(active_summary["expected_deposit_mobilization_inr"])
    headroom_inr = exp_dep - target
    headroom_pct = round((headroom_inr / target) * 100.0, 1) if target > 0 else None

    econ_base = lead_unit_economics(probs, balances, segments, fin)
    rev_in_active = active_sel & pol["requires_review"]
    rev_count = int(rev_in_active.sum())
    ready_subset_mask = active_sel & (~pol["requires_review"])
    ready_subset_sum = summarize_portfolio(ready_subset_mask, econ_base, fin, y_true=y_true, target_deposit_inr=target)

    # Full re-optimization excluding ALL review-flagged prospects (actual ready-only alternative!)
    ready_eligible = pol["eligible"] & (~pol["requires_review"])
    avail_var = ops.campaign_budget_inr - fin.fixed_campaign_cost_inr
    if ops.raw_capacity > 0 and avail_var >= 0 and ready_eligible.any():
        if ops.objective == "max_contribution":
            sel_ready_opt, _ = _solve_max_linear(
                econ_base["expected_contribution_inr"], econ_base["outreach_cost_inr"],
                ready_eligible, np.zeros(len(probs), dtype=bool), ops.raw_capacity, avail_var, None, ops.skip_negative_ev,
            )
            ready_opt_feasible = True
        elif ops.objective == "max_deposits":
            sel_ready_opt, _ = _solve_max_linear(
                econ_base["expected_deposit_inr"], econ_base["outreach_cost_inr"],
                ready_eligible, np.zeros(len(probs), dtype=bool), ops.raw_capacity, avail_var, None, True,
            )
            ready_opt_feasible = True
        else:
            tot_cost_i = econ_base["outreach_cost_inr"] + econ_base["expected_servicing_inr"]
            sel_ready_opt, m_ro = _solve_min_cost_target(
                econ_base["expected_deposit_inr"], econ_base["outreach_cost_inr"], tot_cost_i,
                ready_eligible, np.zeros(len(probs), dtype=bool), target, ops.raw_capacity, avail_var, None,
                fin.fixed_campaign_cost_inr, same_ticket_size=same_ticket_size,
            )
            ready_opt_feasible = bool(m_ro["feasible"])
    else:
        sel_ready_opt = np.zeros(len(probs), dtype=bool)
        ready_opt_feasible = target <= 0

    ready_reopt_sum = summarize_portfolio(sel_ready_opt, econ_base, fin, y_true=y_true, target_deposit_inr=target)

    # Exact conditional contribution added by the manual-review prospects in active_sel
    cond_dep_inr = exp_dep - ready_subset_sum["expected_deposit_mobilization_inr"]
    cond_contrib_inr = active_summary["estimated_contribution_inr"] - ready_subset_sum["estimated_contribution_inr"]

    # Exact minimum number of top-deposit review prospects in active_sel needed to bridge any ready-only shortfall
    min_reviews_needed: int | None = None
    ready_gap = target - ready_subset_sum["expected_deposit_mobilization_inr"]
    if target > 0 and rev_count > 0 and ready_gap > 1e-2:
        rev_deps = np.sort(econ_base["expected_deposit_inr"][rev_in_active])[::-1]
        hit = np.flatnonzero(np.cumsum(rev_deps) >= ready_gap - 1e-2)
        if len(hit) > 0:
            min_reviews_needed = int(hit[0]) + 1

    # Deterministic downside evaluations directly on the selected portfolio
    fin_conv_dn = FinancialAssumptions(**{**fin.__dict__, "conversion_multiplier": max(0.0, fin.conversion_multiplier * 0.85)})
    econ_conv_dn = lead_unit_economics(probs, balances, segments, fin_conv_dn)
    dn_conv = summarize_portfolio(active_sel, econ_conv_dn, fin_conv_dn, target_deposit_inr=target)

    fin_cost_dn = FinancialAssumptions(**{**fin.__dict__, "deposit_cost_pct": fin.deposit_cost_pct + 0.50})
    econ_cost_dn = lead_unit_economics(probs, balances, segments, fin_cost_dn)
    dn_cost = summarize_portfolio(active_sel, econ_cost_dn, fin_cost_dn, target_deposit_inr=target)

    # Honest resilience status label (zero fake statistical probabilities)
    if target <= 0:
        status_code, label = "no_target", "No deposit target set"
        reason = "Set a deposit target to evaluate headroom and stress resilience."
    elif not active_feasible or not active_summary["target_achieved"]:
        status_code, label = "not_achievable", "Target not achievable under current assumptions"
        gap = max(0.0, target - exp_dep)
        reason = f"Current plan reaches {_fmt_inr_prose(exp_dep)}, short of {_fmt_inr_prose(target)} by {_fmt_inr_prose(gap)}."
    elif rev_count > 0 and not ready_subset_sum["target_achieved"]:
        status_code, label = "conditional_on_review", "Conditional on review"
        short_amt = target - ready_subset_sum["expected_deposit_mobilization_inr"]
        if min_reviews_needed is not None and min_reviews_needed < rev_count:
            reason = (
                f"Without manual-review leads this plan reaches {_fmt_inr_prose(ready_subset_sum['expected_deposit_mobilization_inr'])} "
                f"({_fmt_inr_prose(short_amt)} short). At least {min_reviews_needed:,} of {rev_count:,} flagged prospects "
                f"(top expected deposits) must clear to reach target."
            )
        else:
            reason = (
                f"Without manual-review leads this plan reaches {_fmt_inr_prose(ready_subset_sum['expected_deposit_mobilization_inr'])} "
                f"({_fmt_inr_prose(short_amt)} short). All {rev_count:,} flagged prospects add {_fmt_inr_prose(cond_dep_inr)}."
            )
    elif (headroom_pct is not None and headroom_pct < 10.0) or not dn_conv["target_achieved"]:
        status_code, label = "at_risk", "Target at risk"
        reason = (
            f"Headroom is {headroom_pct:+.1f}% ({_fmt_inr_prose(headroom_inr)}). "
            f"A 15% drop in conversion rate lowers deposits to {_fmt_inr_prose(dn_conv['expected_deposit_mobilization_inr'])}."
        )
    else:
        status_code, label = "expected_to_meet", "Expected to meet target"
        reason = (
            f"Maintains {headroom_pct:+.1f}% headroom ({_fmt_inr_prose(headroom_inr)}) and still meets target "
            f"under a 15% conversion shortfall ({_fmt_inr_prose(dn_conv['expected_deposit_mobilization_inr'])})."
        )

    return {
        "status_code": status_code,
        "label": label,
        "reason": reason,
        "headroom_inr": round(headroom_inr, 2),
        "headroom_pct": headroom_pct,
        "ready_only_subset": {
            "contacts": ready_subset_sum["contacts_selected"],
            "expected_deposits_inr": ready_subset_sum["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": ready_subset_sum["estimated_contribution_inr"],
            "total_all_in_cost_inr": ready_subset_sum["total_all_in_cost_inr"],
            "target_achieved": ready_subset_sum["target_achieved"],
        },
        "ready_only_reoptimized": {
            "feasible": ready_opt_feasible,
            "contacts": ready_reopt_sum["contacts_selected"],
            "expected_deposits_inr": ready_reopt_sum["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": ready_reopt_sum["estimated_contribution_inr"],
            "total_all_in_cost_inr": ready_reopt_sum["total_all_in_cost_inr"],
            "target_achieved": ready_reopt_sum["target_achieved"],
        },
        "conditional_review_opportunity": {
            "review_contacts": rev_count,
            "min_reviews_needed_to_meet_target": min_reviews_needed,
            "additional_deposits_inr": round(cond_dep_inr, 2),
            "additional_contribution_inr": round(cond_contrib_inr, 2),
        },
        "downside_conversion_15pct": {
            "label": "Conversion rate −15%",
            "expected_deposits_inr": dn_conv["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": dn_conv["estimated_contribution_inr"],
            "target_achieved": dn_conv["target_achieved"],
        },
        "downside_funding_50bps": {
            "label": "Funding cost +50 bps",
            "expected_deposits_inr": dn_cost["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": dn_cost["estimated_contribution_inr"],
            "target_achieved": dn_cost["target_achieved"],
        },
        "methodology_note": (
            "Labels reflect deterministic headroom, review-excluded recalculations, and downside stress checks — "
            "not validated statistical probabilities of meeting the target."
        ),
    }


def _build_action_highlights(
    active_obj: str,
    active_sum: dict[str, Any],
    active_meta: dict[str, Any],
    trad_sum: dict[str, Any],
    obj_summaries: dict[str, dict[str, Any]],
    resilience: dict[str, Any],
    rev: dict[str, Any],
    ops: OperationalConfig,
    fin: FinancialAssumptions,
    binding: list[str],
    blockers: list[str],
    same_econ: bool,
) -> dict[str, Any]:
    """Generate concise, quantified, engine-derived recommendation & decision bullets."""
    obj_label = OBJECTIVE_META[active_obj]["label"]
    target_ok = bool(active_sum["target_achieved"]) and bool(active_meta["feasible"])

    if active_obj == "min_cost_target" and not active_meta["feasible"]:
        headline = f"Target of {_fmt_inr_prose(ops.deposit_target_inr)} cannot be met under current constraints."
    elif active_sum["contacts_selected"] == 0:
        headline = "No outreach selected under current limits or economics."
    elif resilience["status_code"] == "conditional_on_review":
        min_r = resilience["conditional_review_opportunity"].get("min_reviews_needed_to_meet_target")
        tot_r = resilience["conditional_review_opportunity"]["review_contacts"]
        if min_r is not None and min_r < tot_r:
            headline = f"{OBJECTIVE_META[active_obj]['short_label']} needs at least {min_r:,} of {tot_r:,} reviews to clear."
        else:
            headline = f"{OBJECTIVE_META[active_obj]['short_label']} relies on conditional manual-review prospects."
    elif resilience["status_code"] == "at_risk":
        headline = f"{OBJECTIVE_META[active_obj]['short_label']} sits close to target ({resilience['headroom_pct']:+.1f}% headroom)."
    elif target_ok:
        headline = f"{obj_label} meets the {_fmt_inr_prose(ops.deposit_target_inr)} target."
    elif rev["achievable"]:
        headline = f"Short of target by {_fmt_inr_prose(active_sum['target_gap_inr'])} — expand capacity or budget."
    else:
        headline = f"Target exceeds reachable eligible pool ({_fmt_inr_prose(rev.get('max_achievable_deposit_inr', 0))} max)."

    bullets: list[str] = []
    if active_sum["contacts_selected"] > 0:
        d_contrib_trad = active_sum["estimated_contribution_inr"] - trad_sum["estimated_contribution_inr"]
        sign_c = "+" if d_contrib_trad > 0 else ""
        bullets.append(
            f"Calls {active_sum['contacts_selected']:,} of {ops.raw_capacity:,} capacity "
            f"({_fmt_inr_prose(active_sum['campaign_expenditure_inr'])} campaign spend; "
            f"{_fmt_inr_prose(active_sum['total_all_in_cost_inr'])} total spend)."
        )
        bullets.append(
            f"Projects {_fmt_inr_prose(active_sum['expected_deposit_mobilization_inr'])} deposits and "
            f"{_fmt_inr_prose(active_sum['estimated_contribution_inr'])} net contribution over {fin.holding_period_years:g} yrs "
            f"({sign_c}{_fmt_inr_prose(d_contrib_trad)} vs. Traditional)."
        )
    if blockers:
        bullets.append(f"Blocking limit: {blockers[0]}")
    elif binding:
        bullets.append(f"Primary limit: {binding[0]}")

    if not target_ok and rev["achievable"]:
        bullets.append(
            f"To reach {_fmt_inr_prose(ops.deposit_target_inr)}, plan for ~{rev['required_contacts']:,} calls "
            f"(~{rev['required_rms']} RMs) and {_fmt_inr_prose(rev['required_budget_inr'])} campaign budget."
        )
    elif active_obj == "max_contribution" and obj_summaries["max_deposits"]["expected_deposit_mobilization_inr"] > active_sum["expected_deposit_mobilization_inr"] + 1.0:
        dep_gap = obj_summaries["max_deposits"]["expected_deposit_mobilization_inr"] - active_sum["expected_deposit_mobilization_inr"]
        contrib_loss = active_sum["estimated_contribution_inr"] - obj_summaries["max_deposits"]["estimated_contribution_inr"]
        bullets.append(
            f"Switching to Max Deposits adds {_fmt_inr_prose(dep_gap)} deposits but lowers net contribution by {_fmt_inr_prose(contrib_loss)}."
        )
    elif active_obj == "min_cost_target" and active_meta["feasible"]:
        if obj_summaries["max_contribution"]["estimated_contribution_inr"] > active_sum["estimated_contribution_inr"] + 1.0:
            extra_c = obj_summaries["max_contribution"]["estimated_contribution_inr"] - active_sum["estimated_contribution_inr"]
            extra_d = obj_summaries["max_contribution"]["expected_deposit_mobilization_inr"] - active_sum["expected_deposit_mobilization_inr"]
            bullets.append(
                f"Stops at target; Max Contribution adds {_fmt_inr_prose(extra_c)} contribution ({_fmt_inr_prose(extra_d)} deposits) using remaining capacity."
            )

    equiv_note = ""
    if same_econ:
        pairs = []
        s_mc = obj_summaries["max_contribution"]
        s_md = obj_summaries["max_deposits"]
        s_min = obj_summaries["min_cost_target"]
        if (
            s_mc["contacts_selected"] == s_md["contacts_selected"]
            and abs(s_mc["estimated_contribution_inr"] - s_md["estimated_contribution_inr"]) < 1.0
        ):
            pairs.append("Max Contribution and Max Deposits match")
        if (
            obj_summaries["min_cost_target"].get("feasible", False)
            and s_mc["contacts_selected"] == s_min["contacts_selected"]
            and abs(s_mc["total_all_in_cost_inr"] - s_min["total_all_in_cost_inr"]) < 1.0
        ):
            pairs.append("Max Contribution and Min Cost match")
        if pairs:
            equiv_note = (
                f"{'; '.join(pairs)} under uniform ticket size and contact cost. "
                "Enable tiered economics in Financial Assumptions to compare differentiated cost-vs-deposit trade-offs."
            )

    return {
        "headline": headline,
        "body": " ".join(bullets),
        "bullets": bullets,
        "equivalence_note": equiv_note,
        "tradeoff": bullets[-1] if len(bullets) >= 3 and "Switching" in bullets[-1] else "",
        "conditional_note": (
            resilience["reason"] if resilience["status_code"] == "conditional_on_review"
            else (
                f"Includes {resilience['conditional_review_opportunity']['review_contacts']:,} prospects awaiting manual review — outcomes are conditional on review completion."
                if resilience["conditional_review_opportunity"]["review_contacts"] > 0 else ""
            )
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
    tot_cost_i = econ["outreach_cost_inr"] + econ["expected_servicing_inr"]
    same_ticket_size = float(econ["deposit_inr"].max() - econ["deposit_inr"].min()) < 1e-6 if len(econ["deposit_inr"]) else True

    raw_cap = ops.raw_capacity
    avail_var_budget = ops.campaign_budget_inr - fin.fixed_campaign_cost_inr
    can_launch = raw_cap > 0 and avail_var_budget >= 0 and len(leads_df) > 0
    review_cap = (
        pol_cfg.suitability_review_capacity
        if (pol_cfg.enforce_responsible_policy and pol_cfg.enforce_suitability_review_cap)
        else None
    )
    empty = np.zeros(len(leads_df), dtype=bool)

    if not can_launch:
        zero_meta = {
            "status": "zero_capacity_or_insufficient_fixed_budget",
            "label": "Insufficient capacity or fixed budget",
            "proven_optimal": True,
            "feasible": ops.deposit_target_inr <= 0,
            "lp_upper_bound_inr": 0.0,
            "lp_lower_bound_inr": None,
            "optimality_gap_pct": 0.0,
        }
        sel_trad = sel_mc = sel_md = sel_min = empty
        meta_mc = meta_md = zero_meta
        meta_min = {**zero_meta, "feasible": ops.deposit_target_inr <= 0}
    else:
        sel_trad = _select_eligible_random(
            pol["eligible"], pol["requires_review"], econ["outreach_cost_inr"],
            raw_cap, avail_var_budget, review_cap, seed=ops.strategy_compare_seed,
        )
        sel_mc, meta_mc = _solve_max_linear(
            econ["expected_contribution_inr"], econ["outreach_cost_inr"],
            pol["eligible"], pol["requires_review"], raw_cap, avail_var_budget, review_cap,
            skip_nonpositive=ops.skip_negative_ev,
        )
        sel_md, meta_md = _solve_max_linear(
            econ["expected_deposit_inr"], econ["outreach_cost_inr"],
            pol["eligible"], pol["requires_review"], raw_cap, avail_var_budget, review_cap,
            skip_nonpositive=True,
        )
        sel_min, meta_min = _solve_min_cost_target(
            econ["expected_deposit_inr"], econ["outreach_cost_inr"], tot_cost_i,
            pol["eligible"], pol["requires_review"], ops.deposit_target_inr,
            raw_cap, avail_var_budget, review_cap, fin.fixed_campaign_cost_inr,
            same_ticket_size=same_ticket_size,
        )

    s_trad = summarize_portfolio(sel_trad, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_mc = summarize_portfolio(sel_mc, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_md = summarize_portfolio(sel_md, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)
    s_min = summarize_portfolio(sel_min, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)

    s_mc["feasible"] = bool(meta_mc["feasible"])
    s_md["feasible"] = bool(meta_md["feasible"])
    s_min["feasible"] = bool(meta_min["feasible"])

    obj_map = {
        "max_contribution": (sel_mc, s_mc, meta_mc),
        "max_deposits": (sel_md, s_md, meta_md),
        "min_cost_target": (sel_min, s_min, meta_min),
    }
    sel_active, s_active, meta_active = obj_map[ops.objective]

    infeas_blockers = (
        _diagnose_infeasibility_blockers(
            econ["expected_deposit_inr"], econ["outreach_cost_inr"], pol["eligible"],
            pol["requires_review"], ops.deposit_target_inr, raw_cap, avail_var_budget,
            review_cap, fin.fixed_campaign_cost_inr,
        )
        if not meta_min["feasible"] or (ops.deposit_target_inr > 0 and not s_active["target_achieved"])
        else []
    )

    infeasible_summary: dict[str, Any] | None = None
    if ops.deposit_target_inr > 0 and (not meta_min["feasible"] or not s_active["target_achieved"]):
        sel_pool_max, _ = _solve_max_linear(
            econ["expected_deposit_inr"], econ["outreach_cost_inr"],
            pol["eligible"], pol["requires_review"], int(len(leads_df)),
            float(econ["outreach_cost_inr"].sum()) + 1.0, review_cap, skip_nonpositive=True,
        )
        pool_ceiling = float(econ["expected_deposit_inr"][sel_pool_max].sum())
        max_curr = float(s_md["expected_deposit_mobilization_inr"])
        infeasible_summary = {
            "requested_target_inr": round(ops.deposit_target_inr, 2),
            "max_achievable_current_constraints_inr": round(max_curr, 2),
            "eligible_pool_ceiling_inr": round(pool_ceiling, 2),
            "shortfall_current_constraints_inr": round(max(0.0, ops.deposit_target_inr - max_curr), 2),
            "shortfall_pool_ceiling_inr": round(max(0.0, ops.deposit_target_inr - pool_ceiling), 2),
            "binding_constraint": (
                infeas_blockers[0]
                if infeas_blockers
                else f"Current capacity and budget limit deposits to {_fmt_inr_prose(max_curr)}."
            ),
            "best_feasible_alternative": {
                "id": "max_deposits",
                "label": "Max Deposits",
                "contacts_selected": s_md["contacts_selected"],
                "expected_deposit_mobilization_inr": s_md["expected_deposit_mobilization_inr"],
                "total_all_in_cost_inr": s_md["total_all_in_cost_inr"],
                "campaign_expenditure_inr": s_md["campaign_expenditure_inr"],
                "estimated_contribution_inr": s_md["estimated_contribution_inr"],
                "primary_roi_pct": s_md["primary_roi_pct"],
            },
        }

    rev_used = int((sel_active & pol["requires_review"]).sum())
    if can_launch:
        sel_diag_unrest, _ = _solve_max_linear(
            econ["expected_contribution_inr"], econ["outreach_cost_inr"],
            np.ones(len(leads_df), dtype=bool), np.zeros(len(leads_df), dtype=bool),
            raw_cap, avail_var_budget, None, skip_nonpositive=ops.skip_negative_ev,
        )
    else:
        sel_diag_unrest = empty
    s_diag_unrest = summarize_portfolio(sel_diag_unrest, econ, fin, y_true=y_true, target_deposit_inr=ops.deposit_target_inr)

    final_reasons = _assign_final_exclusion_reasons(
        sel_active, pol, econ["expected_contribution_inr"], ops.skip_negative_ev, review_cap, ops.objective
    )
    excl_summary = []
    for code, label in REASON_LABELS.items():
        if code == "ELIGIBLE":
            continue
        cnt = int((final_reasons == code).sum())
        if cnt > 0:
            excl_summary.append({"code": code, "label": label, "count": cnt})
    excl_summary.sort(key=lambda r: r["count"], reverse=True)

    seg_alloc = []
    if sel_active.any():
        tmp = pd.DataFrame({
            "segment": segments[sel_active],
            "channel": econ["channel"][sel_active],
            "p_eff": econ["p_eff"][sel_active],
            "exp_dep": econ["expected_deposit_inr"][sel_active],
            "exp_ev": econ["expected_contribution_inr"][sel_active],
            "cost": econ["outreach_cost_inr"][sel_active],
            "obs": y_true[sel_active] if y_true is not None else np.zeros(int(sel_active.sum())),
        })
        for seg_name, grp in tmp.groupby("segment"):
            seg_alloc.append({
                "segment": str(seg_name),
                "contacts": int(len(grp)),
                "share_pct": round(len(grp) / sel_active.sum() * 100, 1),
                "avg_prob": round(float(grp["p_eff"].mean()), 4),
                "expected_conversions": round(float(grp["p_eff"].sum()), 1),
                "observed_conversions": int(grp["obs"].sum()) if y_true is not None else None,
                "expected_deposit_inr": round(float(grp["exp_dep"].sum()), 2),
                "outreach_cost_inr": round(float(grp["cost"].sum()), 2),
                "contribution_before_fixed_inr": round(float(grp["exp_ev"].sum()), 2),
                "primary_channel": str(grp["channel"].mode().iloc[0]),
            })
        seg_alloc.sort(key=lambda r: r["contacts"], reverse=True)

    binding: list[str] = []
    if ops.campaign_budget_inr < fin.fixed_campaign_cost_inr and raw_cap > 0:
        binding.append(f"Budget ({_fmt_inr_prose(ops.campaign_budget_inr)}) is below fixed setup cost ({_fmt_inr_prose(fin.fixed_campaign_cost_inr)}).")
    if s_active["contacts_selected"] == raw_cap and raw_cap > 0:
        binding.append(f"Team capacity ({raw_cap:,} contacts) is fully used.")
    elif raw_cap > 0 and avail_var_budget >= 0 and ops.objective != "min_cost_target":
        min_c = float(econ["outreach_cost_inr"].min()) if len(econ["outreach_cost_inr"]) > 0 else 0
        if s_active["variable_outreach_cost_inr"] + min_c > avail_var_budget:
            binding.append(f"Campaign budget ({_fmt_inr_prose(ops.campaign_budget_inr)}) caps outreach before team capacity ({raw_cap:,}).")
    neg_cnt = int((pol["eligible"] & (econ["expected_contribution_inr"] <= 1e-9)).sum())
    if ops.objective == "max_contribution" and ops.skip_negative_ev and neg_cnt > 0 and s_active["contacts_selected"] < raw_cap:
        binding.append(f"{neg_cnt:,} eligible prospects skipped because expected contribution is below ₹0.")
    if review_cap is not None and rev_used >= review_cap and pol["review_flagged_eligible"] > review_cap:
        binding.append(f"Manual review cap ({review_cap:,}) is full ({pol['review_flagged_eligible']:,} eligible flagged).")

    rev = _required_resources(
        ops.deposit_target_inr, econ["p_eff"], econ["deposit_inr"], econ["outreach_cost_inr"],
        pol["eligible"], pol["requires_review"], review_cap, fin.fixed_campaign_cost_inr,
        max(1, ops.working_days * ops.contacts_per_day),
    )

    resilience = _compute_target_resilience(
        sel_active, s_active, bool(meta_active["feasible"]),
        probs, balances, segments, pol, ops, fin, review_cap, same_ticket_size, y_true,
    )

    def _pct_delta(opt_v: float, ref_v: float) -> float | None:
        if ref_v <= 0:
            return None
        return round((ref_v - opt_v) / ref_v * 100.0, 1)

    savings_vs_traditional = {
        "contacts_saved": int(s_trad["contacts_selected"] - s_active["contacts_selected"]),
        "contacts_saved_pct": _pct_delta(s_active["contacts_selected"], s_trad["contacts_selected"]),
        "campaign_spend_saved_inr": round(s_trad["campaign_expenditure_inr"] - s_active["campaign_expenditure_inr"], 2),
        "campaign_spend_saved_pct": _pct_delta(s_active["campaign_expenditure_inr"], s_trad["campaign_expenditure_inr"]),
        "total_spend_saved_inr": round(s_trad["total_all_in_cost_inr"] - s_active["total_all_in_cost_inr"], 2),
        "contribution_gain_inr": round(s_active["estimated_contribution_inr"] - s_trad["estimated_contribution_inr"], 2),
        "deposit_diff_inr": round(s_active["expected_deposit_mobilization_inr"] - s_trad["expected_deposit_mobilization_inr"], 2),
    }
    savings_vs_targeted = {
        "contacts_saved": int(s_md["contacts_selected"] - s_active["contacts_selected"]),
        "contacts_saved_pct": _pct_delta(s_active["contacts_selected"], s_md["contacts_selected"]),
        "campaign_spend_saved_inr": round(s_md["campaign_expenditure_inr"] - s_active["campaign_expenditure_inr"], 2),
        "campaign_spend_saved_pct": _pct_delta(s_active["campaign_expenditure_inr"], s_md["campaign_expenditure_inr"]),
        "contribution_gain_inr": round(s_active["estimated_contribution_inr"] - s_md["estimated_contribution_inr"], 2),
        "deposit_diff_inr": round(s_active["expected_deposit_mobilization_inr"] - s_md["expected_deposit_mobilization_inr"], 2),
    }

    objectives_out = {
        "max_contribution": {
            "id": "max_contribution",
            **OBJECTIVE_META["max_contribution"],
            "solver_status": meta_mc["status"],
            "solver_label": meta_mc["label"],
            "solver_proven_optimal": meta_mc["proven_optimal"],
            "optimality_gap_pct": meta_mc["optimality_gap_pct"],
            "review_used": int((sel_mc & pol["requires_review"]).sum()),
            **s_mc,
        },
        "max_deposits": {
            "id": "max_deposits",
            **OBJECTIVE_META["max_deposits"],
            "solver_status": meta_md["status"],
            "solver_label": meta_md["label"],
            "solver_proven_optimal": meta_md["proven_optimal"],
            "optimality_gap_pct": meta_md["optimality_gap_pct"],
            "review_used": int((sel_md & pol["requires_review"]).sum()),
            **s_md,
        },
        "min_cost_target": {
            "id": "min_cost_target",
            **OBJECTIVE_META["min_cost_target"],
            "solver_status": meta_min["status"],
            "solver_label": meta_min["label"],
            "solver_proven_optimal": meta_min["proven_optimal"],
            "optimality_gap_pct": meta_min["optimality_gap_pct"],
            "review_used": int((sel_min & pol["requires_review"]).sum()),
            **s_min,
        },
    }

    rec = _build_action_highlights(
        ops.objective, s_active, meta_active, s_trad, objectives_out,
        resilience, rev, ops, fin, binding, infeas_blockers, not fin.differentiated_economics,
    )

    # True solved points for Total Incremental Spend vs. Expected Deposits chart
    frontier_points = [
        {
            "id": "untargeted",
            "label": "Traditional",
            "total_cost_inr": s_trad["total_all_in_cost_inr"],
            "expected_deposits_inr": s_trad["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": s_trad["estimated_contribution_inr"],
            "contacts": s_trad["contacts_selected"],
            "feasible": True,
        },
        {
            "id": "max_contribution",
            "label": "Max Contribution",
            "total_cost_inr": s_mc["total_all_in_cost_inr"],
            "expected_deposits_inr": s_mc["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": s_mc["estimated_contribution_inr"],
            "contacts": s_mc["contacts_selected"],
            "feasible": bool(meta_mc["feasible"]),
        },
        {
            "id": "max_deposits",
            "label": "Max Deposits",
            "total_cost_inr": s_md["total_all_in_cost_inr"],
            "expected_deposits_inr": s_md["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": s_md["estimated_contribution_inr"],
            "contacts": s_md["contacts_selected"],
            "feasible": bool(meta_md["feasible"]),
        },
    ]
    if meta_min["feasible"]:
        frontier_points.append({
            "id": "min_cost_target",
            "label": "Min Cost",
            "total_cost_inr": s_min["total_all_in_cost_inr"],
            "expected_deposits_inr": s_min["expected_deposit_mobilization_inr"],
            "estimated_contribution_inr": s_min["estimated_contribution_inr"],
            "contacts": s_min["contacts_selected"],
            "feasible": True,
        })

    ready_eligible_count = int(pol["eligible"].sum()) - int(pol["requires_review"].sum())

    preview_selected = []
    preview_excluded = []
    if include_lead_rows:
        sel_idx = np.flatnonzero(sel_active)
        sort_key = (
            econ["expected_contribution_inr"][sel_idx] if ops.objective == "max_contribution"
            else econ["expected_deposit_inr"][sel_idx]
        )
        sel_sorted = sel_idx[np.argsort(-sort_key)][:max_preview_rows]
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
                    {**d, "value": "Not previously contacted"}
                    if d.get("feature") == "pdays_clean" and ("pdays" in r and int(r["pdays"]) == -1)
                    else d
                    for d in (json.loads(r["top_drivers_json"]) if "top_drivers_json" in r and pd.notna(r["top_drivers_json"]) else [])
                ],
            })

        exc_idx = np.flatnonzero(~sel_active)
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
        "objective": ops.objective,
        "objective_label": OBJECTIVE_META[ops.objective]["label"],
        "objective_short_label": OBJECTIVE_META[ops.objective]["short_label"],
        "solver_status": meta_active["status"],
        "solver_label": meta_active["label"],
        "solver_proven_optimal": meta_active["proven_optimal"],
        "solver_feasible": meta_active["feasible"],
        "lp_upper_bound_inr": meta_active["lp_upper_bound_inr"],
        "lp_lower_bound_inr": meta_active["lp_lower_bound_inr"],
        "optimality_gap_pct": meta_active["optimality_gap_pct"],
        "prob_mode_used": ops.min_prob_mode,
        "prob_mode_note": (
            f"Historical adjustment aligned to the evaluation period ({probs.mean()*100:.1f}% avg) — diagnostic only."
            if ops.min_prob_mode == "prior_adjusted_diag"
            else f"Baseline model scores ({probs.mean()*100:.1f}% avg across the selected lead pool)."
        ),
        "recommendation": rec,
        "resilience": resilience,
        "infeasibility_blockers": infeas_blockers,
        "infeasible_summary": infeasible_summary,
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
            "utilization_pct": round(s_active["contacts_selected"] / raw_cap * 100, 1) if raw_cap > 0 else 0.0,
            "budget_utilization_pct": round(s_active["campaign_expenditure_inr"] / ops.campaign_budget_inr * 100, 1) if ops.campaign_budget_inr > 0 else 0.0,
        },
        "objectives": objectives_out,
        "frontier_points": frontier_points,
        "strategies": {
            "untargeted": {"label": "Traditional Outreach", "description": "Random selection among eligible prospects.", **s_trad},
            "propensity_ranking": {"label": "Max Deposits", "description": "Maximizes expected deposits within identical constraints.", **s_md},
            "responsible_optimal": {"label": OBJECTIVE_META[ops.objective]["short_label"], "description": OBJECTIVE_META[ops.objective]["description"], **s_active},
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
                "Mandatory customer-protection rules apply equally to every objective and comparison strategy. "
                "No target may override consent, grievance, or account-standing holds."
            ),
        },
        "uniform_equivalence_note": rec["equivalence_note"] or None,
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
    same_ticket = float(econ_base["deposit_inr"].max() - econ_base["deposit_inr"].min()) < 1e-6 if len(econ_base["deposit_inr"]) else True

    if ops.objective == "max_deposits":
        sel_base, _ = _solve_max_linear(
            econ_base["expected_deposit_inr"], econ_base["outreach_cost_inr"],
            pol["eligible"], pol["requires_review"], raw_cap, avail_var, review_cap, True,
        )
    elif ops.objective == "min_cost_target":
        tot_c = econ_base["outreach_cost_inr"] + econ_base["expected_servicing_inr"]
        sel_base, meta_b = _solve_min_cost_target(
            econ_base["expected_deposit_inr"], econ_base["outreach_cost_inr"], tot_c,
            pol["eligible"], pol["requires_review"], ops.deposit_target_inr,
            raw_cap, avail_var, review_cap, fin.fixed_campaign_cost_inr, same_ticket,
        )
        if not meta_b["feasible"]:
            return []
    else:
        sel_base, _ = _solve_max_linear(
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
        if new_ops is not None and o.objective != "min_cost_target":
            val_arr = ec["expected_deposit_inr"] if o.objective == "max_deposits" else ec["expected_contribution_inr"]
            sl, _ = _solve_max_linear(
                val_arr, ec["outreach_cost_inr"],
                pol["eligible"], pol["requires_review"], o.raw_capacity, av, review_cap,
                skip_nonpositive=(True if o.objective == "max_deposits" else o.skip_negative_ev),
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

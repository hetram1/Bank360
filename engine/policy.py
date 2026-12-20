"""Responsible Banking Policy Engine (RBI Charter of Customer Rights overlay).

IMPORTANT:
The UCI Bank Marketing dataset does NOT include real consent, DNC registry, or grievance fields.
Bank360 builds a SEPARATE, deterministically seeded, clearly labelled HYPOTHETICAL policy overlay
so managers can inspect how fair treatment, transparency, suitability, privacy, and grievance
redress constrain actual campaign decisions — even when they reduce short-term sales volume.

Missing consent is NEVER treated as approval.
Simulated eligibility is NEVER represented as actual customer authorization.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd

RBI_CHARTER_PILLARS = [
    {
        "right": "Right to Fair Treatment",
        "bank360_control": "Segments exclude protected demographic attributes; credit-stress records are shielded from aggressive deposit lock-in pitches.",
        "source_status": "Observed balance/default + policy rule",
    },
    {
        "right": "Right to Transparency, Fair & Honest Dealing",
        "bank360_control": "Every prioritized lead shows plain-language propensity drivers, uncertainty caveats, and required pre-call disclosures (tenure/penalty).",
        "source_status": "Model SHAP attribution + disclosure checklist",
    },
    {
        "right": "Right to Suitability",
        "bank360_control": "High-balance borrowers, senior-age profiles (75+), and missing-profile records route to human suitability review capped by review capacity.",
        "source_status": "Observed loan/age/unknown fields + review cap",
    },
    {
        "right": "Right to Privacy",
        "bank360_control": "Explicit synthetic consent gate: ONLY 'granted' passes. 'missing' and 'withdrawn_dnc' are strictly blocked (missing ≠ approval).",
        "source_status": "Hypothetical simulated overlay (NOT real authorization)",
    },
    {
        "right": "Right to Grievance Redress & Compensation",
        "bank360_control": "Simulated open complaints and excessive historical contact frequency (> cap) trigger mandatory outreach pause / cooling-off.",
        "source_status": "Hypothetical complaint flag + observed 'campaign' count",
    },
]


@dataclass(frozen=True)
class PolicyConfig:
    enforce_responsible_policy: bool = True
    require_explicit_consent: bool = True
    block_credit_stress: bool = True
    block_open_grievance: bool = True
    block_unknown_channel: bool = True
    enforce_fatigue_cap: bool = True
    max_campaign_contacts: int = 5
    enforce_suitability_review_cap: bool = True
    suitability_review_capacity: int = 1200


def build_hypothetical_policy_overlay(df: pd.DataFrame, seed: int = 2026) -> pd.DataFrame:
    """Create a deterministic, clearly labelled synthetic policy overlay aligned by row_id.

    Never alters observed UCI columns; stored separately in memory/table.
    """
    n = len(df)
    rng = np.random.default_rng(seed)

    # Synthetic privacy/consent status — deterministic & independent of target y!
    consent_draw = rng.random(n)
    consent_status = np.where(
        consent_draw < 0.78, "granted",
        np.where(consent_draw < 0.90, "missing", "withdrawn_dnc"),
    )

    # Synthetic open grievance / cooling-off (~2.5% open complaint, ~4% cooling-off)
    open_grievance = rng.random(n) < 0.025
    cooling_off = rng.random(n) < 0.04

    # Human suitability review flag driven by OBSERVED banking caution indicators
    requires_review = (
        (df["segment"].values == "High-Balance Borrowers")
        | (df["age"].values >= 75)
        | (df["education"].values == "unknown")
        | ((df["poutcome"].values == "failure") & (df["campaign"].values >= 4))
    )

    return pd.DataFrame({
        "row_id": df["row_id"].values,
        "consent_status": consent_status,
        "open_grievance": open_grievance,
        "cooling_off": cooling_off,
        "requires_suitability_review": requires_review,
        "is_hypothetical_policy": True,
    })


def evaluate_eligibility(
    df: pd.DataFrame,
    overlay: pd.DataFrame,
    cfg: PolicyConfig,
) -> dict[str, Any]:
    """Evaluate hard eligibility, review requirement, and primary exclusion reason per lead."""
    n = len(df)
    assert len(overlay) == n

    if not cfg.enforce_responsible_policy:
        return {
            "eligible": np.ones(n, dtype=bool),
            "requires_review": np.zeros(n, dtype=bool),
            "primary_reason": np.full(n, "ELIGIBLE", dtype=object),
            "reason_counts": {},
            "eligible_count": n,
            "review_flagged_eligible": 0,
            "blocked_count": 0,
        }

    consent = overlay["consent_status"].values
    grievance = overlay["open_grievance"].values
    cooling = overlay["cooling_off"].values
    review_flag = overlay["requires_suitability_review"].values

    is_stress = (df["default"].values == "yes") | (df["balance"].values < 0)
    is_unk_contact = df["contact"].values == "unknown"
    is_fatigued = df["campaign"].values > cfg.max_campaign_contacts

    reasons = np.full(n, "ELIGIBLE", dtype=object)

    # Order from most severe customer-protection barrier to least severe
    def block(mask: np.ndarray, code: str) -> None:
        update = mask & (reasons == "ELIGIBLE")
        reasons[update] = code

    if cfg.require_explicit_consent:
        block(consent == "withdrawn_dnc", "CONSENT_WITHDRAWN_DNC")
        block(consent == "missing", "CONSENT_MISSING_BLOCKED")
    if cfg.block_open_grievance:
        block(grievance, "OPEN_GRIEVANCE_HOLD")
        block(cooling, "COOLING_OFF_PERIOD")
    if cfg.block_credit_stress:
        block(is_stress, "CREDIT_STRESS_SHIELD")
    if cfg.block_unknown_channel:
        block(is_unk_contact, "UNVERIFIED_CHANNEL")
    if cfg.enforce_fatigue_cap:
        block(is_fatigued, "HIGH_CONTACT_FATIGUE")

    eligible = reasons == "ELIGIBLE"
    review_eligible = eligible & review_flag

    unique, counts = np.unique(reasons[~eligible], return_counts=True)
    reason_counts = {str(u): int(c) for u, c in zip(unique, counts)}

    return {
        "eligible": eligible,
        "requires_review": review_eligible,
        "primary_reason": reasons,
        "reason_counts": reason_counts,
        "eligible_count": int(eligible.sum()),
        "review_flagged_eligible": int(review_eligible.sum()),
        "blocked_count": int((~eligible).sum()),
    }


REASON_LABELS = {
    "ELIGIBLE": "Eligible for outreach",
    "CONSENT_WITHDRAWN_DNC": "Consent withdrawn / DNC (hypothetical overlay)",
    "CONSENT_MISSING_BLOCKED": "Consent missing — never treated as approval (hypothetical)",
    "OPEN_GRIEVANCE_HOLD": "Open customer grievance hold (hypothetical)",
    "COOLING_OFF_PERIOD": "Post-contact cooling-off period (hypothetical)",
    "CREDIT_STRESS_SHIELD": "Observed negative balance or default (fair treatment)",
    "UNVERIFIED_CHANNEL": "Unknown/unverified contact channel (observed)",
    "HIGH_CONTACT_FATIGUE": "Historical wave contacts exceed fatigue cap (observed)",
    "REVIEW_CAPACITY_LIMIT": "Needs suitability review; review queue full",
    "NEGATIVE_EXPECTED_CONTRIBUTION": "Expected contribution <= ₹0 under scenario economics",
    "BUDGET_OR_CAPACITY_LIMIT": "Lower marginal contribution than selected portfolio",
}

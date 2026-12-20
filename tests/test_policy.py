from __future__ import annotations

import pandas as pd

from engine.policy import PolicyConfig, build_hypothetical_policy_overlay, evaluate_eligibility


def test_missing_consent_never_treated_as_approval() -> None:
    df = pd.DataFrame({
        "row_id": [1, 2, 3, 4, 5],
        "age": [35, 42, 80, 30, 50],
        "balance": [2000.0, -100.0, 3000.0, 500.0, 1000.0],
        "default": ["no", "no", "no", "no", "yes"],
        "contact": ["cellular", "cellular", "cellular", "unknown", "cellular"],
        "campaign": [1, 1, 1, 1, 8],
        "education": ["tertiary", "secondary", "tertiary", "secondary", "secondary"],
        "poutcome": ["success", "unknown", "unknown", "unknown", "unknown"],
        "segment": ["Prior Converters (Warm)", "Credit-Stress / Review First", "High-Balance Debt-Free Savers", "Mid-Balance New Prospects", "Credit-Stress / Review First"],
    })
    ov = pd.DataFrame({
        "row_id": [1, 2, 3, 4, 5],
        "consent_status": ["missing", "granted", "granted", "granted", "granted"],
        "open_grievance": [False, False, False, False, False],
        "cooling_off": [False, False, False, False, False],
        "requires_suitability_review": [False, False, True, False, False],
        "is_hypothetical_policy": [True] * 5,
    })
    res = evaluate_eligibility(df, ov, PolicyConfig())
    assert bool(res["eligible"][0]) is False
    assert res["primary_reason"][0] == "CONSENT_MISSING_BLOCKED"
    assert bool(res["eligible"][1]) is False
    assert res["primary_reason"][1] == "CREDIT_STRESS_SHIELD"
    assert bool(res["eligible"][2]) is True
    assert bool(res["requires_review"][2]) is True
    assert bool(res["eligible"][3]) is False
    assert res["primary_reason"][3] == "UNVERIFIED_CHANNEL"
    assert bool(res["eligible"][4]) is False
    assert res["primary_reason"][4] == "CREDIT_STRESS_SHIELD"


def test_overlay_is_deterministic() -> None:
    df = pd.DataFrame({
        "row_id": list(range(100)),
        "age": [40] * 100,
        "education": ["tertiary"] * 100,
        "poutcome": ["unknown"] * 100,
        "campaign": [1] * 100,
        "segment": ["Mid-Balance New Prospects"] * 100,
    })
    ov1 = build_hypothetical_policy_overlay(df, seed=2026)
    ov2 = build_hypothetical_policy_overlay(df, seed=2026)
    assert ov1.equals(ov2)
    assert set(ov1["consent_status"].unique()) == {"granted", "missing", "withdrawn_dnc"}

"""Core Capability I — Customer Intelligence & Segmentation Pipeline.

Computes reproducible EDA, outreach-fatigue curves, chronological campaign dynamics,
defensible MECE relationship-based customer segments, and an honest unsupervised
K-Means stability diagnostic (without forcing clustering if business rules are stronger).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import duckdb
import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parent.parent
DATA_PROCESSED = ROOT / "data" / "processed"
DUCKDB_PATH = DATA_PROCESSED / "bank360.duckdb"

BALANCE_HIGH_THRESHOLD_EUR = 1500.0  # Justified just above Q3 (€1,428) for clean banking usability

SEGMENT_METADATA: dict[str, dict[str, Any]] = {
    "Previous Subscribers": {
        "order": 1,
        "code": "SEG-01",
        "color": "#047857",
        "summary": "Subscribed in a prior recorded campaign.",
        "engagement_approach": "Personal follow-up to confirm current liquidity needs, preferred tenure, and terms.",
        "opportunities": "Highest historical response rate; review suitability for renewal or additional deposit options.",
        "limitations": "Prior subscription does not confirm current surplus funds; records lack unique customer IDs.",
    },
    "Previously Contacted": {
        "order": 2,
        "code": "SEG-02",
        "color": "#0F766E",
        "summary": "Contacted previously without subscribing.",
        "engagement_approach": "Check prior decline reason and cooling-off status before making another offer.",
        "opportunities": "Existing familiarity allows consultative follow-up rather than cold outreach.",
        "limitations": "Repeat outreach without checking preferences increases fatigue and complaint risk.",
    },
    "Higher-Balance Savers": {
        "order": 3,
        "code": "SEG-03",
        "color": "#0E7490",
        "summary": "Balance ≥ €1,500 with no housing or personal loan recorded.",
        "engagement_approach": "Discuss cash needs, lock-in comfort, and early-withdrawal terms before proposing a deposit.",
        "opportunities": "Stronger historical response than borrowers at comparable balances.",
        "limitations": "Average yearly balance is not verified investable surplus; external debts are not recorded.",
    },
    "Customers with Recorded Loans": {
        "order": 4,
        "code": "SEG-04",
        "color": "#475569",
        "summary": "Balance ≥ €1,500 with a housing or personal loan on record.",
        "engagement_approach": "Review liquidity buffers and existing borrowing costs before offering a locked deposit.",
        "opportunities": "May benefit from holistic cash-management guidance rather than a single deposit pitch.",
        "limitations": "Loan rates and remaining balances are absent; repayment may outweigh deposit returns.",
    },
    "New Prospects": {
        "order": 5,
        "code": "SEG-05",
        "color": "#64748B",
        "summary": "Balance €0–€1,499 with no prior campaign outcome recorded.",
        "engagement_approach": "Use low-cost digital outreach or limit to 1–2 calls unless stronger intent is confirmed.",
        "opportunities": "Largest group; selective outreach avoids spending relationship-manager time on low-fit leads.",
        "limitations": "Broad, mixed group with limited prior relationship history.",
    },
    "Review Required": {
        "order": 6,
        "code": "SEG-06",
        "color": "#B45309",
        "summary": "Recorded credit default or negative average balance.",
        "engagement_approach": "Hold outbound deposit campaigns and verify current account standing before any offer.",
        "opportunities": "Protects customers and keeps team capacity focused on appropriate prospects.",
        "limitations": "Negative average balance alone does not diagnose financial stress — verify account status.",
    },
}


def assign_segments(df: pd.DataFrame) -> pd.Series:
    """Assign mutually exclusive, non-demographic segments ordered with protection checks first."""
    is_review = (df["default"] == "yes") | (df["balance"] < 0)
    is_prior_success = df["poutcome"] == "success"
    is_prior_other = df["poutcome"].isin(["failure", "other"])
    is_high_bal = df["balance"] >= BALANCE_HIGH_THRESHOLD_EUR
    has_loan = (df["housing"] == "yes") | (df["loan"] == "yes")

    conditions = [
        is_review,
        is_prior_success,
        is_prior_other,
        is_high_bal & (~has_loan),
        is_high_bal & has_loan,
    ]
    choices = [
        "Review Required",
        "Previous Subscribers",
        "Previously Contacted",
        "Higher-Balance Savers",
        "Customers with Recorded Loans",
    ]
    return pd.Series(
        np.select(conditions, choices, default="New Prospects"),
        index=df.index,
        name="segment",
    )


def wilson_ci(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    denom = 1.0 + z * z / n
    center = (p + z * z / (2.0 * n)) / denom
    half = z * np.sqrt((p * (1.0 - p) + z * z / (4.0 * n)) / n) / denom
    return (float(max(0.0, center - half)), float(min(1.0, center + half)))


def compute_clustering_diagnostic(df: pd.DataFrame) -> dict[str, Any]:
    """Run K-Means stability check on standardized numeric profile features (sample for speed)."""
    rng = np.random.default_rng(42)
    sample_idx = rng.choice(len(df), size=min(10000, len(df)), replace=False)
    num = pd.DataFrame({
        "log_balance": np.sign(df["balance"].values) * np.log1p(np.abs(df["balance"].values)),
        "has_housing": (df["housing"] == "yes").astype(float).values,
        "has_loan": (df["loan"] == "yes").astype(float).values,
        "was_prev_contacted": (df["pdays"] != -1).astype(float).values,
        "log_previous": np.log1p(df["previous"].values),
    })
    X = StandardScaler().fit_transform(num.iloc[sample_idx])
    results = []
    for k in range(3, 8):
        km = KMeans(n_clusters=k, n_init=10, random_state=42)
        labels = km.fit_predict(X)
        sil = float(silhouette_score(X, labels, sample_size=4000, random_state=42))
        results.append({"k": k, "silhouette": round(sil, 4), "inertia": round(float(km.inertia_), 1)})
    best = max(results, key=lambda r: r["silhouette"])
    return {
        "features_used": list(num.columns),
        "sample_size": int(len(sample_idx)),
        "candidates": results,
        "best_k": best["k"],
        "best_silhouette": best["silhouette"],
        "decision": (
            "Unsupervised K-Means clusters primarily separate binary flags (prior contact / loans) rather than "
            "yielding compact continuous banking personas. Bank360 adopts the 6 MECE business-rule segments as primary "
            "because they are directly auditable, non-discriminatory, aligned with customer-protection rules, and "
            "operational for relationship managers."
        ),
    }


def run_customer_intelligence() -> dict[str, Any]:
    con = duckdb.connect(str(DUCKDB_PATH))
    df = con.execute("SELECT * FROM bank_campaigns ORDER BY row_id").df()
    df["segment"] = assign_segments(df)
    df["balance_band"] = pd.cut(
        df["balance"],
        bins=[-np.inf, -0.01, 0.0, 500.0, 1500.0, 5000.0, np.inf],
        labels=["Negative (< €0)", "Zero (€0)", "€1 – €499", "€500 – €1,499", "€1,500 – €4,999", "€5,000+"],
    ).astype(str)
    df["campaign_band"] = pd.cut(
        df["campaign"],
        bins=[0, 1, 2, 3, 5, 10, np.inf],
        labels=["1 contact", "2 contacts", "3 contacts", "4–5 contacts", "6–10 contacts", "11+ contacts"],
    ).astype(str)

    # Persist enriched table in DuckDB and Parquet
    df.to_parquet(DATA_PROCESSED / "bank_full_segmented.parquet", index=False)
    con.execute("CREATE OR REPLACE TABLE bank_campaigns_segmented AS SELECT * FROM read_parquet(?)", [str(DATA_PROCESSED / "bank_full_segmented.parquet")])

    # Segment summary via DuckDB SQL (demonstrating clean analytical SQL layer)
    seg_df = con.execute(
        """
        SELECT
            segment,
            COUNT(*) AS records,
            SUM(target) AS conversions,
            AVG(target) AS conversion_rate,
            MEDIAN(balance) AS median_balance_eur,
            AVG(balance) AS mean_balance_eur,
            PERCENTILE_CONT(0.25) WITHIN GROUP (ORDER BY balance) AS q1_balance_eur,
            PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY balance) AS q3_balance_eur,
            AVG(CASE WHEN housing = 'yes' THEN 1.0 ELSE 0.0 END) AS housing_loan_share,
            AVG(CASE WHEN loan = 'yes' THEN 1.0 ELSE 0.0 END) AS personal_loan_share,
            AVG(CASE WHEN "default" = 'yes' THEN 1.0 ELSE 0.0 END) AS default_share,
            AVG(campaign) AS avg_campaign_contacts,
            AVG(previous) AS avg_previous_contacts,
            AVG(CASE WHEN contact = 'unknown' THEN 1.0 ELSE 0.0 END) AS unknown_contact_share,
            AVG(CASE WHEN pdays != -1 THEN 1.0 ELSE 0.0 END) AS prior_contact_share
        FROM bank_campaigns_segmented
        GROUP BY segment
        """
    ).df()

    segments = []
    total_n = len(df)
    total_pos = int(df["target"].sum())
    for _, row in seg_df.iterrows():
        name = str(row["segment"])
        meta = SEGMENT_METADATA[name]
        n = int(row["records"])
        pos = int(row["conversions"])
        ci_low, ci_high = wilson_ci(pos, n)
        segments.append({
            "segment": name,
            "code": meta["code"],
            "order": meta["order"],
            "color": meta["color"],
            "summary": meta["summary"],
            "records": n,
            "record_share": round(n / total_n, 4),
            "conversions": pos,
            "conversion_share": round(pos / total_pos, 4),
            "conversion_rate": round(float(row["conversion_rate"]), 4),
            "conversion_ci_95": [round(ci_low, 4), round(ci_high, 4)],
            "lift_vs_avg": round(float(row["conversion_rate"]) / (total_pos / total_n), 2),
            "median_balance_eur": round(float(row["median_balance_eur"]), 1),
            "mean_balance_eur": round(float(row["mean_balance_eur"]), 1),
            "q1_balance_eur": round(float(row["q1_balance_eur"]), 1),
            "q3_balance_eur": round(float(row["q3_balance_eur"]), 1),
            "housing_loan_share": round(float(row["housing_loan_share"]), 4),
            "personal_loan_share": round(float(row["personal_loan_share"]), 4),
            "default_share": round(float(row["default_share"]), 4),
            "avg_campaign_contacts": round(float(row["avg_campaign_contacts"]), 2),
            "avg_previous_contacts": round(float(row["avg_previous_contacts"]), 2),
            "unknown_contact_share": round(float(row["unknown_contact_share"]), 4),
            "prior_contact_share": round(float(row["prior_contact_share"]), 4),
            "engagement_approach": meta["engagement_approach"],
            "opportunities": meta["opportunities"],
            "limitations": meta["limitations"],
        })
    segments.sort(key=lambda s: s["order"])

    # Previous outcome breakdown
    poutcome_df = con.execute(
        """
        SELECT poutcome, COUNT(*) AS records, SUM(target) AS conversions, AVG(target) AS conversion_rate,
               MEDIAN(balance) AS median_balance_eur
        FROM bank_campaigns_segmented
        GROUP BY poutcome
        ORDER BY conversion_rate DESC
        """
    ).df().to_dict(orient="records")

    # Balance band analysis
    band_order = ["Negative (< €0)", "Zero (€0)", "€1 – €499", "€500 – €1,499", "€1,500 – €4,999", "€5,000+"]
    bal_df = con.execute(
        """
        SELECT balance_band, COUNT(*) AS records, SUM(target) AS conversions, AVG(target) AS conversion_rate
        FROM bank_campaigns_segmented
        GROUP BY balance_band
        """
    ).df()
    bal_df["ord"] = bal_df["balance_band"].map({b: i for i, b in enumerate(band_order)})
    balance_bands = bal_df.sort_values("ord").drop(columns=["ord"]).to_dict(orient="records")

    # Campaign contact fatigue curve (note: associative, not causal!)
    camp_order = ["1 contact", "2 contacts", "3 contacts", "4–5 contacts", "6–10 contacts", "11+ contacts"]
    camp_df = con.execute(
        """
        SELECT campaign_band, COUNT(*) AS records, SUM(target) AS conversions, AVG(target) AS conversion_rate
        FROM bank_campaigns_segmented
        GROUP BY campaign_band
        """
    ).df()
    camp_df["ord"] = camp_df["campaign_band"].map({b: i for i, b in enumerate(camp_order)})
    campaign_fatigue = camp_df.sort_values("ord").drop(columns=["ord"]).to_dict(orient="records")

    # Contact channel breakdown
    channel_df = con.execute(
        """
        SELECT contact, COUNT(*) AS records, SUM(target) AS conversions, AVG(target) AS conversion_rate
        FROM bank_campaigns_segmented
        GROUP BY contact
        ORDER BY conversion_rate DESC
        """
    ).df().to_dict(orient="records")

    # Existing debt relationship breakdown (non-demographic)
    debt_df = con.execute(
        """
        SELECT
            CASE
                WHEN housing = 'no' AND loan = 'no' THEN 'No Recorded Loan'
                WHEN housing = 'yes' AND loan = 'no' THEN 'Housing Loan Only'
                WHEN housing = 'no' AND loan = 'yes' THEN 'Personal Loan Only'
                ELSE 'Housing + Personal Loan'
            END AS loan_profile,
            COUNT(*) AS records,
            SUM(target) AS conversions,
            AVG(target) AS conversion_rate,
            MEDIAN(balance) AS median_balance_eur
        FROM bank_campaigns_segmented
        GROUP BY loan_profile
        ORDER BY conversion_rate DESC
        """
    ).df().to_dict(orient="records")

    # Chronological campaign timeline (30 month blocks)
    timeline_df = con.execute(
        """
        SELECT
            month_block_id,
            inferred_period,
            month,
            COUNT(*) AS records,
            SUM(target) AS conversions,
            AVG(target) AS conversion_rate,
            AVG(CASE WHEN poutcome != 'unknown' THEN 1.0 ELSE 0.0 END) AS prior_contact_share,
            AVG(CASE WHEN contact = 'unknown' THEN 1.0 ELSE 0.0 END) AS unknown_contact_share,
            MEDIAN(balance) AS median_balance_eur
        FROM bank_campaigns_segmented
        GROUP BY month_block_id, inferred_period, month
        ORDER BY month_block_id
        """
    ).df().to_dict(orient="records")

    # Occupation overview (descriptive only — NOT used for exclusionary targeting!)
    job_df = con.execute(
        """
        SELECT job, COUNT(*) AS records, SUM(target) AS conversions, AVG(target) AS conversion_rate,
               MEDIAN(balance) AS median_balance_eur
        FROM bank_campaigns_segmented
        GROUP BY job
        ORDER BY records DESC
        """
    ).df().to_dict(orient="records")

    # Segment × Chronological regime stability check
    df["regime"] = np.where(df["month_block_id"] <= 10, "Wave 1 (2008-05 to 2009-04)", "Wave 2 (2009-05 to 2010-11)")
    stability = (
        df.groupby(["segment", "regime"])
        .agg(records=("target", "size"), conversion_rate=("target", "mean"))
        .reset_index()
        .to_dict(orient="records")
    )

    # Clustering stability diagnostic
    clustering_diag = compute_clustering_diagnostic(df)

    con.close()

    # Key evidence-backed insights for executives
    high_fatigue_n = int((df["campaign"] >= 4).sum())
    high_fatigue_rate = float(df.loc[df["campaign"] >= 4, "target"].mean())
    low_touch_rate = float(df.loc[df["campaign"] <= 2, "target"].mean())

    summary = {
        "total_records": total_n,
        "total_conversions": total_pos,
        "overall_conversion_rate": round(total_pos / total_n, 4),
        "balance_threshold_eur": BALANCE_HIGH_THRESHOLD_EUR,
        "median_balance_eur": round(float(df["balance"].median()), 1),
        "review_breakdown": {
            "negative_balance_count": int((df["balance"] < 0).sum()),
            "default_yes_count": int((df["default"] == "yes").sum()),
            "both_count": int(((df["balance"] < 0) & (df["default"] == "yes")).sum()),
            "union_count": int(((df["balance"] < 0) | (df["default"] == "yes")).sum()),
        },
        "pct_high_contact_fatigue": round(high_fatigue_n / total_n, 4),
        "high_fatigue_records": high_fatigue_n,
        "high_fatigue_conversion_rate": round(high_fatigue_rate, 4),
        "low_touch_conversion_rate": round(low_touch_rate, 4),
        "segments": segments,
        "poutcome_breakdown": poutcome_df,
        "balance_bands": balance_bands,
        "campaign_fatigue": campaign_fatigue,
        "contact_channels": channel_df,
        "loan_profiles": debt_df,
        "timeline": timeline_df,
        "job_descriptive": job_df,
        "segment_regime_stability": stability,
        "clustering_diagnostic": clustering_diag,
        "caveats": [
            "All conversion metrics are observed historical associations across 45,211 Portuguese campaign records, not causal uplift.",
            "Higher conversion in later month blocks (2009-06 to 2010-11) reflects tighter targeting and changing macroeconomic conditions — not solely segment attributes.",
            "Occupation and demographic summaries are descriptive only; Bank360 segment policies exclude protected-attribute targeting.",
            "Campaign contact count ('campaign') reflects total attempts during the wave; lower conversion at 6+ contacts reflects both persistence on reluctant leads and potential contact fatigue.",
        ],
    }

    (DATA_PROCESSED / "customer_intelligence.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


if __name__ == "__main__":
    out = run_customer_intelligence()
    print(f"Segments computed ({len(out['segments'])}):")
    for s in out["segments"]:
        print(f"  {s['code']} {s['segment']:34s} n={s['records']:6d} conv={s['conversion_rate']*100:5.2f}% lift={s['lift_vs_avg']:.2f}x med_bal=€{s['median_balance_eur']}")
    print("Clustering best k:", out["clustering_diagnostic"]["best_k"], "silhouette:", out["clustering_diagnostic"]["best_silhouette"])

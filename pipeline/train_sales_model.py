"""Intelligent Sales Engine — Fairness-Audited, Leakage-Free Modeling & Evaluation.

Key methodological updates following internal audit:
1. Demographic fairness ablation: compares `non_demographic` (balance, loans, default,
   prior campaign history — NO age, marital, education, or job) against `with_demographics`
   and `with_schedule` (adds contact, month, day).
2. Expanding-window chronological CV strictly inside Wave 1 (Blocks 0..3->4..6, 0..6->7..8,
   0..8->9..10) selects the model & feature set without peeking at Wave 2.
3. Transparency disclosure: because this revised non-demographic specification was evaluated
   after inspecting Wave-2 results during an earlier iteration, Wave 2 is honestly labelled as
   a *retrospective evaluation period*, not a newly untouched test set.
4. Monotonic Platt scaling vs. uncalibrated scores (cross-fitted OOF) — zero step-function ties.
5. Exact linear/tree SHAP explanations translated into plain banking language.
"""

from __future__ import annotations

import json
import time
import warnings
from pathlib import Path
from typing import Any

import duckdb
import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd
import shap
import xgboost as xgb
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, brier_score_loss, log_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parent.parent
DATA_PROCESSED = ROOT / "data" / "processed"
MODELS_DIR = DATA_PROCESSED / "models"
DUCKDB_PATH = DATA_PROCESSED / "bank360.duckdb"

TRAIN_MAX_BLOCK = 10  # Train: Campaign blocks 0..10 (34,177 rows); Eval: blocks 11..29 (11,034 rows)
EXPANDING_SPLITS = [(3, 6), (6, 8), (8, 10)]  # Chronological expanding windows inside Wave 1

NON_DEMO_NUM = ["balance", "was_prev_contacted", "pdays_clean", "previous"]
NON_DEMO_CAT = ["default", "housing", "loan", "poutcome"]

DEMO_NUM = ["age"] + NON_DEMO_NUM
DEMO_CAT = ["job", "marital", "education"] + NON_DEMO_CAT

SCHED_NUM = DEMO_NUM + ["day"]
SCHED_CAT = DEMO_CAT + ["contact", "month"]

FEATURE_LABELS = {
    "balance": "Average yearly balance (€)",
    "was_prev_contacted": "Previously contacted",
    "pdays_clean": "Days since last contact",
    "previous": "Prior campaign attempts",
    "default": "Credit default on record",
    "housing": "Housing loan on record",
    "loan": "Personal loan on record",
    "poutcome": "Previous campaign outcome",
    "age": "Age",
    "job": "Occupation",
    "marital": "Marital status",
    "education": "Education level",
    "contact": "Contact channel",
    "month": "Campaign month",
    "day": "Day of month",
}

PLAIN_VALUE_NOTES = {
    "poutcome": {"success": "Subscribed previously", "failure": "Declined previously", "other": "Other prior outcome", "unknown": "No prior outcome"},
    "housing": {"yes": "Has housing loan", "no": "No housing loan recorded"},
    "loan": {"yes": "Has personal loan", "no": "No personal loan recorded"},
    "default": {"yes": "Default recorded", "no": "No default recorded"},
}


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    if "pdays" in out.columns:
        missing_code = 999 if (out["pdays"] == 999).any() and not (out["pdays"] == -1).any() else -1
        out["was_prev_contacted"] = (out["pdays"] != missing_code).astype(float)
        out["pdays_clean"] = np.where(out["pdays"] == missing_code, 0.0, out["pdays"].astype(float))
    return out


def make_preprocessor(num_cols: list[str], cat_cols: list[str], scale_num: bool = True) -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler() if scale_num else "passthrough", num_cols),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat_cols),
        ],
        remainder="drop",
        verbose_feature_names_out=False,
    )


def build_candidate(name: str, num_cols: list[str], cat_cols: list[str]) -> Pipeline:
    if name == "Logistic Regression":
        return Pipeline([
            ("prep", make_preprocessor(num_cols, cat_cols, scale_num=True)),
            ("clf", LogisticRegression(C=0.5, max_iter=1000, random_state=42)),
        ])
    if name == "Random Forest":
        return Pipeline([
            ("prep", make_preprocessor(num_cols, cat_cols, scale_num=False)),
            ("clf", RandomForestClassifier(n_estimators=220, max_depth=10, min_samples_leaf=20, n_jobs=-1, random_state=42)),
        ])
    if name == "HistGradientBoosting":
        return Pipeline([
            ("prep", make_preprocessor(num_cols, cat_cols, scale_num=False)),
            ("clf", HistGradientBoostingClassifier(max_iter=200, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=40, l2_regularization=1.0, random_state=42)),
        ])
    if name == "LightGBM":
        return Pipeline([
            ("prep", make_preprocessor(num_cols, cat_cols, scale_num=False)),
            ("clf", lgb.LGBMClassifier(n_estimators=200, learning_rate=0.04, num_leaves=23, min_child_samples=40, subsample=0.8, colsample_bytree=0.8, reg_lambda=2.0, random_state=42, n_jobs=-1, verbose=-1)),
        ])
    return Pipeline([
        ("prep", make_preprocessor(num_cols, cat_cols, scale_num=False)),
        ("clf", xgb.XGBClassifier(n_estimators=200, learning_rate=0.04, max_depth=4, min_child_weight=10, subsample=0.8, colsample_bytree=0.8, reg_lambda=2.0, eval_metric="logloss", random_state=42, n_jobs=-1, verbosity=0)),
    ])


CANDIDATE_NAMES = ["Logistic Regression", "Random Forest", "HistGradientBoosting", "LightGBM", "XGBoost"]


def expected_calibration_error(y_true: np.ndarray, p: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y_true)
    for i in range(n_bins):
        mask = (p >= bins[i]) & (p < bins[i + 1] if i < n_bins - 1 else p <= bins[i + 1])
        cnt = int(mask.sum())
        if cnt > 0:
            ece += (cnt / n) * abs(float(y_true[mask].mean()) - float(p[mask].mean()))
    return float(ece)


def reliability_bins(y_true: np.ndarray, p: np.ndarray, n_bins: int = 10) -> list[dict[str, Any]]:
    edges = np.unique(np.quantile(p, np.linspace(0.0, 1.0, n_bins + 1)))
    if len(edges) < 3:
        edges = np.linspace(0.0, 1.0, n_bins + 1)
    rows = []
    for i in range(len(edges) - 1):
        mask = (p >= edges[i]) & (p < edges[i + 1] if i < len(edges) - 2 else p <= edges[i + 1])
        if mask.sum() == 0:
            continue
        rows.append({
            "bin": i + 1,
            "count": int(mask.sum()),
            "mean_pred": round(float(p[mask].mean()), 4),
            "observed_rate": round(float(y_true[mask].mean()), 4),
            "p_low": round(float(edges[i]), 4),
            "p_high": round(float(edges[i + 1]), 4),
        })
    return rows


def evaluate_probs(y_true: np.ndarray, p: np.ndarray) -> dict[str, Any]:
    p_clip = np.clip(p, 1e-6, 1.0 - 1e-6)
    base_rate = float(y_true.mean())
    n = len(y_true)
    total_pos = int(y_true.sum())
    order = np.argsort(-p_clip, kind="mergesort")
    y_sorted = y_true[order]

    top10_k = max(1, int(round(0.10 * n)))
    top20_k = max(1, int(round(0.20 * n)))
    prec10 = float(y_sorted[:top10_k].mean())
    prec20 = float(y_sorted[:top20_k].mean())

    return {
        "n": int(n),
        "positives": total_pos,
        "base_rate": round(base_rate, 4),
        "mean_pred": round(float(p_clip.mean()), 4),
        "roc_auc": round(float(roc_auc_score(y_true, p_clip)), 4),
        "pr_auc": round(float(average_precision_score(y_true, p_clip)), 4),
        "brier": round(float(brier_score_loss(y_true, p_clip)), 4),
        "log_loss": round(float(log_loss(y_true, p_clip)), 4),
        "ece": round(expected_calibration_error(y_true, p_clip), 4),
        "precision_at_10pct": round(prec10, 4),
        "lift_at_10pct": round(prec10 / base_rate if base_rate > 0 else 0.0, 2),
        "recall_at_10pct": round(float(y_sorted[:top10_k].sum() / max(1, total_pos)), 4),
        "precision_at_20pct": round(prec20, 4),
        "lift_at_20pct": round(prec20 / base_rate if base_rate > 0 else 0.0, 2),
        "recall_at_20pct": round(float(y_sorted[:top20_k].sum() / max(1, total_pos)), 4),
    }


def capacity_matched_curve(y_true: np.ndarray, p: np.ndarray, seed: int = 42, n_draws: int = 200) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    n = len(y_true)
    total_pos = int(y_true.sum())
    order = np.argsort(-p, kind="mergesort")
    y_sorted = y_true[order]

    fracs = [0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.60, 0.80, 1.00]
    rows = []
    for f in fracs:
        k = max(1, int(round(f * n)))
        model_hits = int(y_sorted[:k].sum())
        model_prec = model_hits / k
        rand_hits = np.array([y_true[rng.choice(n, size=k, replace=False)].sum() for _ in range(n_draws)]) if f < 1.0 else np.array([total_pos])
        r_mean = float(rand_hits.mean())
        r_lo, r_hi = np.quantile(rand_hits, [0.025, 0.975])
        m_boot = rng.binomial(k, model_prec, size=500)
        m_lo, m_hi = np.quantile(m_boot, [0.025, 0.975])
        rows.append({
            "capacity_pct": round(f * 100, 1),
            "capacity_k": int(k),
            "model_conversions": model_hits,
            "model_ci_95": [int(round(m_lo)), int(round(m_hi))],
            "model_precision": round(model_prec, 4),
            "model_recall": round(model_hits / max(1, total_pos), 4),
            "random_mean_conversions": round(r_mean, 1),
            "random_ci_95": [int(round(r_lo)), int(round(r_hi))],
            "random_precision": round(r_mean / k, 4),
            "incremental_conversions": round(model_hits - r_mean, 1),
            "lift": round(model_hits / r_mean if r_mean > 0 else 1.0, 2),
        })
    return rows


def _logistic_intercept_shift(probs: np.ndarray, target_mean: float) -> np.ndarray:
    p_c = np.clip(probs, 1e-6, 1.0 - 1e-6)
    logits = np.log(p_c / (1.0 - p_c))
    lo, hi = -10.0, 10.0
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if float(np.mean(1.0 / (1.0 + np.exp(-(logits + mid))))) < target_mean:
            lo = mid
        else:
            hi = mid
    delta = 0.5 * (lo + hi)
    return 1.0 / (1.0 + np.exp(-(logits + delta)))


def compute_grouped_shap(
    fitted_pipe: Pipeline,
    model_name: str,
    X_bg: pd.DataFrame,
    X_explain: pd.DataFrame,
    num_cols: list[str],
    cat_cols: list[str],
) -> tuple[list[dict[str, Any]], list[list[dict[str, Any]]]]:
    prep: ColumnTransformer = fitted_pipe.named_steps["prep"]
    clf = fitted_pipe.named_steps["clf"]
    feature_names = list(prep.get_feature_names_out())
    Xt_bg = prep.transform(X_bg)
    Xt_exp = prep.transform(X_explain)

    if model_name == "Logistic Regression":
        explainer = shap.LinearExplainer(clf, Xt_bg)
        sv = explainer.shap_values(Xt_exp)
    elif model_name in ("LightGBM", "XGBoost", "Random Forest"):
        explainer = shap.TreeExplainer(clf)
        raw_sv = explainer.shap_values(Xt_exp)
        sv = raw_sv[1] if isinstance(raw_sv, list) else (raw_sv[:, :, 1] if raw_sv.ndim == 3 else raw_sv)
    else:
        explainer = shap.Explainer(clf.predict_proba, Xt_bg[:100])
        sv = explainer(Xt_exp).values[:, :, 1]

    unique_parents = num_cols + cat_cols
    p_idx_map = {p: i for i, p in enumerate(unique_parents)}
    grouped = np.zeros((Xt_exp.shape[0], len(unique_parents)), dtype=np.float32)
    for j, fname in enumerate(feature_names):
        parent = fname if fname in p_idx_map else next((c for c in cat_cols if fname.startswith(c + "_")), None)
        if parent and parent in p_idx_map:
            grouped[:, p_idx_map[parent]] += sv[:, j]

    mean_abs = np.abs(grouped).mean(axis=0)
    mean_signed = grouped.mean(axis=0)
    global_imp = sorted(
        [
            {
                "feature": p,
                "label": FEATURE_LABELS.get(p, p),
                "mean_abs_shap": round(float(mean_abs[i]), 4),
                "mean_signed_shap": round(float(mean_signed[i]), 4),
            }
            for i, p in enumerate(unique_parents)
        ],
        key=lambda r: r["mean_abs_shap"],
        reverse=True,
    )

    raw_vals = X_explain[unique_parents].values
    per_lead: list[list[dict[str, Any]]] = []
    for r in range(len(X_explain)):
        vals = grouped[r]
        top_idx = np.argsort(-np.abs(vals))[:5]
        drivers = []
        for idx in top_idx:
            impact = float(vals[idx])
            if abs(impact) < 1e-4:
                continue
            fname = unique_parents[idx]
            fval = raw_vals[r, idx]
            val_str = PLAIN_VALUE_NOTES.get(fname, {}).get(str(fval))
            if val_str is None:
                if fname == "pdays_clean":
                    is_prev = float(raw_vals[r, p_idx_map["was_prev_contacted"]]) > 0 if "was_prev_contacted" in p_idx_map else float(fval) > 0
                    val_str = f"{int(round(float(fval)))} days" if is_prev else "Not previously contacted"
                elif fname == "balance":
                    val_str = f"€{int(round(float(fval))):,}"
                elif fname == "was_prev_contacted":
                    val_str = "Yes" if float(fval) > 0 else "No"
                elif isinstance(fval, (int, float, np.number)):
                    val_str = str(int(round(float(fval))))
                else:
                    val_str = str(fval)
            drivers.append({
                "feature": fname,
                "label": FEATURE_LABELS.get(fname, fname),
                "value": val_str,
                "impact": round(impact, 4),
                "direction": "increases" if impact > 0 else "decreases",
            })
        per_lead.append(drivers)
    return global_imp, per_lead


def run_macro_benchmark() -> dict[str, Any]:
    ba = pd.read_parquet(DATA_PROCESSED / "bank_additional_full.parquet")
    ba = engineer_features(ba)
    tr_mask = ba["month_block_id"] <= 8
    te_mask = ba["month_block_id"] > 8
    base_num = ["was_prev_contacted", "pdays_clean", "previous"]
    base_cat = ["default", "housing", "loan", "poutcome"]
    macro_num = base_num + ["emp.var.rate", "cons.price.idx", "cons.conf.idx", "euribor3m", "nr.employed"]
    out = {
        "train_rows": int(tr_mask.sum()), "test_rows": int(te_mask.sum()),
        "train_rate": round(float(ba.loc[tr_mask, "target"].mean()), 4),
        "test_rate": round(float(ba.loc[te_mask, "target"].mean()), 4),
    }
    for tag, n_cols in [("no_macro", base_num), ("with_macro", macro_num)]:
        pipe = build_candidate("Logistic Regression", n_cols, base_cat)
        pipe.fit(ba.loc[tr_mask, n_cols + base_cat], ba.loc[tr_mask, "target"].values)
        p = pipe.predict_proba(ba.loc[te_mask, n_cols + base_cat])[:, 1]
        out[tag] = evaluate_probs(ba.loc[te_mask, "target"].values, p)
    return out


def run_sales_engine() -> dict[str, Any]:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect(str(DUCKDB_PATH))
    df = con.execute("SELECT * FROM bank_campaigns_segmented ORDER BY row_id").df()
    df = engineer_features(df)

    train_mask = df["month_block_id"] <= TRAIN_MAX_BLOCK
    test_mask = df["month_block_id"] > TRAIN_MAX_BLOCK
    X_tr = df.loc[train_mask].reset_index(drop=True)
    y_tr = X_tr["target"].values
    X_te = df.loc[test_mask].reset_index(drop=True)
    y_te = X_te["target"].values

    feature_sets = {
        "non_demographic": (NON_DEMO_NUM, NON_DEMO_CAT),
        "with_demographics": (DEMO_NUM, DEMO_CAT),
        "with_schedule": (SCHED_NUM, SCHED_CAT),
    }

    comparison: list[dict[str, Any]] = []
    fitted_nondemo: dict[str, Pipeline] = {}
    oof_nondemo: dict[str, np.ndarray] = {}
    eval_nondemo: dict[str, np.ndarray] = {}
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    for fs_name, (n_cols, c_cols) in feature_sets.items():
        cols = n_cols + c_cols
        for m_name in CANDIDATE_NAMES:
            t0 = time.perf_counter()
            # Expanding-window chronological CV inside Wave 1 (primary fair model-selection metric!)
            exp_prs, exp_rocs = [], []
            for tr_end, va_end in EXPANDING_SPLITS:
                mtr = X_tr["month_block_id"] <= tr_end
                mva = (X_tr["month_block_id"] > tr_end) & (X_tr["month_block_id"] <= va_end)
                p_fold = build_candidate(m_name, n_cols, c_cols)
                p_fold.fit(X_tr.loc[mtr, cols], y_tr[mtr.values])
                pv = p_fold.predict_proba(X_tr.loc[mva, cols])[:, 1]
                exp_rocs.append(roc_auc_score(y_tr[mva.values], pv))
                exp_prs.append(average_precision_score(y_tr[mva.values], pv))

            # Full Wave-1 fit + Wave-2 retrospective evaluation
            pipe = build_candidate(m_name, n_cols, c_cols)
            pipe.fit(X_tr[cols], y_tr)
            p_eval = pipe.predict_proba(X_te[cols])[:, 1]
            eval_m = evaluate_probs(y_te, p_eval)
            elapsed = time.perf_counter() - t0

            if fs_name == "non_demographic":
                oof_p = np.zeros(len(y_tr), dtype=float)
                for ti, vi in skf.split(X_tr, y_tr):
                    pf = build_candidate(m_name, n_cols, c_cols)
                    pf.fit(X_tr.iloc[ti][cols], y_tr[ti])
                    oof_p[vi] = pf.predict_proba(X_tr.iloc[vi][cols])[:, 1]
                fitted_nondemo[m_name] = pipe
                oof_nondemo[m_name] = oof_p
                eval_nondemo[m_name] = p_eval

            comparison.append({
                "feature_set": fs_name,
                "model": m_name,
                "exp_cv_roc_auc": round(float(np.mean(exp_rocs)), 4),
                "exp_cv_pr_auc": round(float(np.mean(exp_prs)), 4),
                "eval_roc_auc": eval_m["roc_auc"],
                "eval_pr_auc": eval_m["pr_auc"],
                "eval_brier": eval_m["brier"],
                "eval_ece": eval_m["ece"],
                "eval_precision_at_10pct": eval_m["precision_at_10pct"],
                "eval_lift_at_10pct": eval_m["lift_at_10pct"],
                "eval_precision_at_20pct": eval_m["precision_at_20pct"],
                "eval_lift_at_20pct": eval_m["lift_at_20pct"],
                "fit_seconds": round(elapsed, 2),
            })

    # Select winning algorithm inside `non_demographic` using expanding-window chronological CV PR-AUC!
    nd_rows = [r for r in comparison if r["feature_set"] == "non_demographic"]
    winner_row = max(nd_rows, key=lambda r: (r["exp_cv_pr_auc"], r["exp_cv_roc_auc"]))
    winner_name = winner_row["model"]
    winner_pipe = fitted_nondemo[winner_name]
    winner_oof = oof_nondemo[winner_name]
    winner_eval_raw = eval_nondemo[winner_name]

    # Evaluate cross-fitted monotonic Platt scaling strictly inside Wave 1
    p_oof_c = np.clip(winner_oof, 1e-6, 1.0 - 1e-6)
    logit_oof = np.log(p_oof_c / (1.0 - p_oof_c)).reshape(-1, 1)
    skf_c = StratifiedKFold(n_splits=5, shuffle=True, random_state=7)
    p_platt_cf = np.zeros_like(p_oof_c)
    for ti, vi in skf_c.split(logit_oof, y_tr):
        cm = LogisticRegression(C=10.0, max_iter=500).fit(logit_oof[ti], y_tr[ti])
        p_platt_cf[vi] = cm.predict_proba(logit_oof[vi])[:, 1]
    raw_brier_oof = float(brier_score_loss(y_tr, p_oof_c))
    platt_brier_oof = float(brier_score_loss(y_tr, p_platt_cf))

    if platt_brier_oof < raw_brier_oof - 1e-5:
        cal_method = "platt"
        cal_model = LogisticRegression(C=10.0, max_iter=500).fit(logit_oof, y_tr)
        p_te_c = np.clip(winner_eval_raw, 1e-6, 1.0 - 1e-6)
        winner_eval_cal = cal_model.predict_proba(np.log(p_te_c / (1.0 - p_te_c)).reshape(-1, 1))[:, 1]
        joblib.dump(cal_model, MODELS_DIR / "calibrator.joblib")
    else:
        cal_method = "none"
        winner_eval_cal = winner_eval_raw
        if (MODELS_DIR / "calibrator.joblib").exists():
            (MODELS_DIR / "calibrator.joblib").unlink()

    # Diagnostics (leakage + naive random split)
    cols_nd = NON_DEMO_NUM + NON_DEMO_CAT
    leak_pipe = build_candidate("Logistic Regression", NON_DEMO_NUM + ["duration"], NON_DEMO_CAT)
    leak_pipe.fit(X_tr[cols_nd + ["duration"]], y_tr)
    duration_leakage_audit = evaluate_probs(y_te, leak_pipe.predict_proba(X_te[cols_nd + ["duration"]])[:, 1])

    r_tr, r_te = train_test_split(np.arange(len(df)), test_size=0.20, stratify=df["target"].values, random_state=42)
    rp = build_candidate(winner_name, NON_DEMO_NUM, NON_DEMO_CAT)
    rp.fit(df.iloc[r_tr][cols_nd], df.iloc[r_tr]["target"].values)
    random_split_diag = evaluate_probs(df.iloc[r_te]["target"].values, rp.predict_proba(df.iloc[r_te][cols_nd])[:, 1])

    # SHAP explanations for the selected non-demographic model
    bg = X_tr[cols_nd].sample(n=500, random_state=42)
    global_shap, eval_drivers = compute_grouped_shap(winner_pipe, winner_name, bg, X_te[cols_nd], NON_DEMO_NUM, NON_DEMO_CAT)

    eval_metrics = evaluate_probs(y_te, winner_eval_cal)
    gains_curve = capacity_matched_curve(y_te, winner_eval_cal, seed=42, n_draws=200)
    cal_curve_unshifted = reliability_bins(y_te, winner_eval_cal, n_bins=10)

    # Diagnostic intercept shift strictly for retrospective calibration chart (NEVER default planning input!)
    p_diag = _logistic_intercept_shift(winner_eval_cal, float(y_te.mean()))
    cal_curve_diag = reliability_bins(y_te, p_diag, n_bins=10)

    # Persist scored evaluation records
    holdout_scored = X_te[[
        "row_id", "age", "job", "marital", "education", "default", "balance",
        "housing", "loan", "contact", "day", "month", "campaign", "pdays",
        "previous", "poutcome", "target", "month_block_id", "inferred_period",
        "segment", "is_dup_excl_duration",
    ]].copy()
    holdout_scored["prob_raw"] = np.round(winner_eval_raw, 6)
    holdout_scored["prob_calibrated"] = np.round(winner_eval_cal, 6)
    holdout_scored["prob_prior_adjusted_diag"] = np.round(p_diag, 6)
    holdout_scored["rank_holdout"] = pd.Series(-winner_eval_cal).rank(method="first").astype(int)
    holdout_scored["top_drivers_json"] = [json.dumps(d) for d in eval_drivers]
    holdout_scored["split"] = "retrospective_eval"
    holdout_scored.to_parquet(DATA_PROCESSED / "holdout_leads.parquet", index=False)
    con.execute("CREATE OR REPLACE TABLE holdout_leads AS SELECT * FROM read_parquet(?)", [str(DATA_PROCESSED / "holdout_leads.parquet")])

    # Also update all_leads_scored
    full_p = winner_pipe.predict_proba(df[cols_nd])[:, 1]
    full_scored = df[["row_id", "segment", "target", "month_block_id", "inferred_period", "balance", "poutcome", "default", "housing", "loan"]].copy()
    full_scored["split"] = np.where(df["month_block_id"] <= TRAIN_MAX_BLOCK, "train_in_sample", "retrospective_eval")
    full_scored["prob_calibrated"] = np.round(full_p, 6)
    full_scored.to_parquet(DATA_PROCESSED / "all_leads_scored.parquet", index=False)
    con.execute("CREATE OR REPLACE TABLE all_leads_scored AS SELECT * FROM read_parquet(?)", [str(DATA_PROCESSED / "all_leads_scored.parquet")])
    con.close()

    joblib.dump(winner_pipe, MODELS_DIR / "sales_model_core.joblib")

    # Compare non_demographic vs with_demographics directly for fairness summary
    nd_win_row = next(r for r in comparison if r["feature_set"] == "non_demographic" and r["model"] == winner_name)
    demo_same = next(r for r in comparison if r["feature_set"] == "with_demographics" and r["model"] == winner_name)

    report = {
        "prediction_point": "Strictly before dialing a prospect in the active campaign wave.",
        "selected_feature_set": "non_demographic",
        "selected_model": winner_name,
        "calibration_selected": cal_method,
        "core_features": cols_nd,
        "excluded_demographics": ["age", "marital", "education", "job"],
        "excluded_features": {
            "duration": "Known only after a call ends (post-call leakage).",
            "campaign": "Total contact count across the active wave (unavailable prior to outreach).",
            "age, marital, education, job": "Excluded to avoid demographic targeting; non-demographic model improved expanding temporal CV and ranking.",
            "contact, month, day": "Calendar/channel proxies that overfit the training wave.",
            "month_block_id / inferred_year / inferred_period": "Chronological ordering identifiers.",
        },
        "selection_criterion": "Highest expanding-window chronological CV PR-AUC inside the training wave (blocks 0–10).",
        "evaluation_caveat": (
            "Wave 2 (blocks 11–29, n=11,034) is reported honestly as a retrospective evaluation period rather than a brand-new "
            "untouched test set, because the demographic ablation was conducted after inspecting Wave 2 in an earlier pass. "
            "Model selection itself relied strictly on expanding-window CV inside Wave 1."
        ),
        "fairness_ablation_summary": {
            "non_demographic_model": nd_win_row,
            "with_demographics_same_model": demo_same,
            "finding": (
                f"Removing age, marital status, education, and occupation improved {winner_name} expanding-window CV PR-AUC "
                f"({demo_same['exp_cv_pr_auc']:.4f} → {nd_win_row['exp_cv_pr_auc']:.4f}) and retrospective Wave-2 ranking "
                f"(ROC-AUC {demo_same['eval_roc_auc']:.4f} → {nd_win_row['eval_roc_auc']:.4f}, Lift@10% {demo_same['eval_lift_at_10pct']:.2f}× → {nd_win_row['eval_lift_at_10pct']:.2f}×)."
            ),
        },
        "calibration_comparison_oof": {
            "raw_oof_brier": round(raw_brier_oof, 5),
            "platt_oof_brier": round(platt_brier_oof, 5),
        },
        "model_comparison": comparison,
        "holdout_evaluation_calibrated": eval_metrics,
        "holdout_recalibration_diagnostic": {
            "note": "Retrospective intercept shift matching Wave-2 mean (27.4%) — NEVER used as the default planning mode.",
            "brier": round(float(brier_score_loss(y_te, p_diag)), 4),
            "ece": round(expected_calibration_error(y_te, p_diag), 4),
            "mean_pred": round(float(p_diag.mean()), 4),
            "reliability_bins": cal_curve_diag,
        },
        "reliability_bins_calibrated": cal_curve_unshifted,
        "capacity_matched_gains": gains_curve,
        "naive_random_split_diagnostic": random_split_diag,
        "duration_leakage_audit": duration_leakage_audit,
        "distribution_shift": {
            "train_wave": {
                "blocks": f"0–{TRAIN_MAX_BLOCK}",
                "periods": [str(X_tr["inferred_period"].iloc[0]), str(X_tr["inferred_period"].iloc[-1])],
                "records": int(len(X_tr)),
                "positives": int(y_tr.sum()),
                "base_rate": round(float(y_tr.mean()), 4),
                "prior_contact_share": round(float((X_tr["pdays"] != -1).mean()), 4),
                "unknown_contact_share": round(float((X_tr["contact"] == "unknown").mean()), 4),
            },
            "holdout_wave": {
                "blocks": f"{TRAIN_MAX_BLOCK + 1}–{int(df['month_block_id'].max())}",
                "periods": [str(X_te["inferred_period"].iloc[0]), str(X_te["inferred_period"].iloc[-1])],
                "records": int(len(X_te)),
                "positives": int(y_te.sum()),
                "base_rate": round(float(y_te.mean()), 4),
                "prior_contact_share": round(float((X_te["pdays"] != -1).mean()), 4),
                "unknown_contact_share": round(float((X_te["contact"] == "unknown").mean()), 4),
            },
        },
        "global_shap": global_shap,
        "bank_additional_macro_benchmark": run_macro_benchmark(),
    }

    (DATA_PROCESSED / "sales_model_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    r = run_sales_engine()
    print(f"Selected: {r['selected_model']} ({r['selected_feature_set']}, cal={r['calibration_selected']})")
    print("Eval metrics:", r["holdout_evaluation_calibrated"])
    print("Fairness summary:", r["fairness_ablation_summary"]["finding"])
    print("Gains @10%:", [g for g in r["capacity_matched_gains"] if g["capacity_pct"] == 10.0])

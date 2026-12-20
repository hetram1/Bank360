# Bank360 — Analytical & Financial Methodology

## 1. Customer Segmentation (`pipeline/eda_and_segments.py`)

Bank360 evaluates both unsupervised clustering (K-Means across `k=3..7`, best silhouette = `0.6071`, driven mostly by binary loan/contact flags) and interpretable MECE business rules. It selects **6 mutually exclusive, collectively exhaustive (MECE), non-demographic segments**, prioritizing customer protection first:

1. `SEG-06` Credit-Stress / Review First (`default == "yes"` or `balance < €0`) — evaluated first to shield financially stressed records (including 17 prior-success edge cases) from outbound lock-in pitches.
2. `SEG-01` Prior Converters (Warm) (`poutcome == "success"`).
3. `SEG-02` Previously Engaged (Unconverted) (`poutcome in {"failure", "other"}`).
4. `SEG-03` High-Balance Debt-Free Savers (`balance >= €1,500`, above Q3 `€1,428`, no active housing/personal loan).
5. `SEG-04` High-Balance Borrowers (`balance >= €1,500`, active housing or personal loan).
6. `SEG-05` Mid-Balance New Prospects (remaining records: `€0 <= balance < €1,500`, no prior campaign outcome).

## 2. Predictive Sales Engine (`pipeline/train_sales_model.py`)

- **Prediction Point:** Strictly **prior to dialing** a prospect in the active campaign wave.
- **Leakage Audit (Excluded):**
  - `duration`: post-call leakage (inflates LR holdout ROC-AUC from `0.7302` to `0.8375`).
  - `campaign`: total wave attempts (unavailable before outreach begins).
  - `month_block_id`, `inferred_year`, `inferred_period`: chronological identifiers.
- **Feature-Set Audit:**
  - `core` (12 raw fields): `age`, `balance`, `was_prev_contacted`, `pdays_clean`, `previous`, `job`, `marital`, `education`, `default`, `housing`, `loan`, `poutcome`.
  - `core_plus_schedule`: adds `contact`, `month`, `day` — **rejected** because schedule features boost Wave-1 CV (`LightGBM` `0.1383` → `0.2537`) yet degrade untouched Wave-2 holdout (`PR-AUC 0.4672` → `0.4671`, `Lift@10% 2.02×` → `1.86×`, `Brier 0.1976` → `0.2087`).
- **Validation Protocol:**
  - Strict chronological block split (zero intra-month bleed): Train = Blocks `0–10` (`2008-05` to `2009-04`, `n=34,177`, conversion `6.64%`); Holdout = Blocks `11–29` (`2009-05` to `2010-11`, `n=11,034`, conversion `27.36%`).
  - Model selected strictly via 5-fold stratified CV PR-AUC **inside the training wave** (zero holdout peeking): `XGBoost` selected (`CV PR-AUC = 0.1463`).
  - Calibration: cross-fitted strictly monotonic Platt scaling vs. raw scores (isotonic shown only as diagnostic to avoid step-function ties degrading top-K ranking). Raw XGBoost achieved lowest cross-fitted OOF Brier.
  - Honest note on regime shift: Under the severe `6.64% → 27.36%` base-rate shift, `Logistic Regression` achieved stronger holdout linear extrapolation (`PR-AUC = 0.5225`, `Lift@10% = 2.51×`) than `XGBoost` (`PR-AUC = 0.4852`, `Lift@10% = 2.06×`). Standard banking calibration-in-the-large (logistic intercept shift matching Wave-2 mean) is provided strictly as a labelled diagnostic mode alongside unshifted Wave-1 scores.
- **Explainability:** Exact TreeSHAP log-odds contributions aggregated across one-hot columns back to business features for both global ranking and per-lead inspection.

## 3. Financial & FTP Scenario Model (`engine/finance.py`)

Single authoritative implementation shared by optimization, API, UI, and reports:

- **Effective FTP Credit Rate** (when `use_ftp_model=True`):
  `FTP = crr_pct * 0 + slr_pct * slr_yield_pct + (1 - slr_pct - crr_pct) * loan_yield_pct`
- **Annual Net Funding Spread:**
  `net_spread = FTP - deposit_cost_pct - risk_ops_drag_pct`
- **Per-Lead Expected Scenario Contribution:**
  `EV_i = p_i * (D_i * net_spread * T - s_i) - c_i`
- **Portfolio Aggregates:**
  - `Expected deposit mobilization = sum(x_i * p_i * D_i)` (balance-sheet **liability**, not profit)
  - `Campaign expenditure = sum(x_i * c_i) + fixed_cost` (0 if 0 leads selected)
  - `Estimated contribution = sum(x_i * p_i * D_i * net_spread * T) - sum(x_i * p_i * s_i) - campaign_expenditure`
  - `Break-even probability = c_i / (D_i * net_spread * T - s_i)`
- **Default Contextual Inputs (ICICI FY26 MD&A reference, NOT customer-level Portuguese data):** `loan_yield = 9.19%`, `slr = 18.0%`, `slr_yield = 7.07%`, `crr = 4.0%` (illustrative), `deposit_cost = 6.41%`, `risk_ops_drag = 0.50%` → **effective FTP credit `8.44%`, net funding spread `1.53% p.a.`**

## 4. Strategy Optimization (`engine/optimizer.py`)

Binary decision variable `x_i ∈ {0, 1}` maximizes `sum(x_i * EV_i)` subject to:
1. `sum(x_i) <= RMs × working_days × contacts_per_day`
2. `sum(c_i * x_i) <= max(0, budget - fixed_cost)`
3. `x_i = 0` for policy-blocked leads (consent missing/withdrawn, open grievance, cooling-off, credit stress, unknown channel, fatigue cap)
4. `sum_{i ∈ review_set} x_i <= suitability_review_capacity`
5. `x_i = 0` when `EV_i <= 0` (when economic cutoff enabled)

**Algorithmic Efficiency & Optimality:**
- When all leads have uniform `D_i` and `c_i` and the review cap does not bind, exact ranking is mathematically optimal — Bank360 explicitly notes this equivalence rather than manufacturing artificial differences.
- For small heterogeneous problems (`m <= 250`), full exact HiGHS `0-1` MILP runs directly.
- For large heterogeneous portfolios (`m > 250`, e.g., `6,865` candidates), solving the exact HiGHS LP relaxation (`~235 ms`) avoids branch-and-bound symmetry stalls and typically returns an integral optimal vertex (`0` fractional variables); if `<= 80` fractional variables occur, Bank360 runs an exact HiGHS MILP repair strictly on the fractional boundary to guarantee integer feasibility and near-exact/exact optimality.

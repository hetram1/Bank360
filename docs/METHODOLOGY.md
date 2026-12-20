# Bank360 — Analytical & Financial Methodology

## 1. Customer Segmentation (`pipeline/eda_and_segments.py`)

Six mutually exclusive, non-demographic segments ordered with review checks first:

1. `SEG-06` **Review Required** (`default == "yes"` or `balance < €0`) — `4,141` records (`3,766` negative balance, `815` default, `440` overlap). Negative average balance alone does not diagnose financial stress; accounts are held pending standing verification.
2. `SEG-01` **Previous Subscribers** (`poutcome == "success"`).
3. `SEG-02` **Previously Contacted** (`poutcome in {"failure", "other"}`).
4. `SEG-03` **Higher-Balance Savers** (`balance >= €1,500`, above Q3 `€1,428`, no housing or personal loan recorded — not described as "debt-free").
5. `SEG-04` **Customers with Recorded Loans** (`balance >= €1,500`, housing or personal loan recorded).
6. `SEG-05` **New Prospects** (`€0 <= balance < €1,500`, no prior campaign outcome).

## 2. Predictive Model (`pipeline/train_sales_model.py`)

- **Prediction Point:** Strictly prior to dialing a prospect.
- **Demographic Fairness Ablation & Model Selection:**
  - Three feature sets compared inside Wave 1 (`blocks 0–10`, `n = 34,177`, `6.64%` conversion rate) using **expanding-window chronological CV** (`0–3 → 4–6`, `0–6 → 7–8`, `0–8 → 9–10`):
    - `non_demographic` (`balance`, `was_prev_contacted`, `pdays_clean`, `previous`, `default`, `housing`, `loan`, `poutcome`)
    - `with_demographics` (adds `age`, `job`, `marital`, `education`)
    - `with_schedule` (adds `contact`, `month`, `day`)
  - **Winner:** `Logistic Regression` on `non_demographic` features (`exp_cv_pr_auc = 0.1931`, outperforming `with_demographics` LR `0.1871` and XGBoost `0.1913`).
  - **Honest evaluation label:** Because this demographic ablation was executed after an earlier inspection of Wave 2 (`blocks 11–29`, `n = 11,034`, `27.36%` conversion rate), Wave 2 is reported as a **retrospective evaluation period**, not a brand-new untouched test set.
  - **Calibration:** Cross-fitted monotonic Platt scaling did not improve Wave-1 OOF Brier over raw L2 Logistic Regression, so raw unshifted Wave-1 scores (`mean 9.9%` on Wave 2) are the **default** Campaign Planner input. Wave-2 intercept shift (`mean 27.4%`) is disabled by default and reserved strictly for retrospective diagnostics.

## 3. Financial Model (`engine/finance.py`)

- `FTP_credit = crr * 0 + slr * slr_yield + (1 - slr - crr) * loan_yield`
- `annual_net_spread = FTP_credit - deposit_cost - risk_ops_drag`
- `EV_i = p_i * (D_i * annual_net_spread * T - onboarding_cost) - outreach_cost_i`
- **Single Primary ROI Metric (`All-in ROI`):**
  - `total_incremental_expenditure = campaign_expenditure + expected_onboarding_cost`
  - `campaign_expenditure = total_outreach_cost + fixed_campaign_cost` (this is what the **Campaign Budget** cap controls)
  - `primary_roi_pct = net_contribution / total_incremental_expenditure` (multi-period scenario return over the selected holding period `T`; annualized ROI and spend-only ROI are intentionally omitted from the interface and reports because deposit cash flows are not modeled as compounding reinvestment streams).
- Default marginal inputs (`₹350` outreach, `₹650` onboarding, `₹1,00,000` fixed, `T = 1.5` yrs) are illustrative scenario inputs informed by FY2026 Indian banking public rates; fixed RM salaries and corporate overhead are excluded unless added by the manager.

## 4. Optimization Correctness (`engine/optimizer.py`)

- **Fair strategy comparison:** Traditional Outreach, Targeted Outreach, and Optimized Campaign ALL enforce identical mandatory customer-protection eligibility, review-queue capacity, team capacity, budget, and financial assumptions.
- **Conditional approval status:** Any expected financial outcomes that include prospects flagged for manual suitability review are explicitly labelled conditional on manual review completion — review flags never imply completed customer authorization.
- **Exactness proof vs. LP-guided approximation:** An internal audit across 25 random heterogeneous knapsacks showed naive fractional-boundary LP repair missed the exact integer optimum in 10/25 trials (max gap `2.90%`). Accordingly:
  - Bank360 reports **`Optimal`** only when mathematically proven (`optimal_exact_ranking`, `optimal_milp_exact` for `m <= 250`, or `optimal_lp_integral` with zero fractional variables / zero integrality gap).
  - Larger heterogeneous problems with fractional LP vertices run boundary neighborhood repair (fractional vars + top 40 zero-valued ratio neighbors), compute the exact dual **LP upper bound**, and report **`Near-optimal (gap ≤ X.XX%)`**.

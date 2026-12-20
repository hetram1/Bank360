# Bank360

Banking decision-support platform for deposit campaign prioritization, team capacity planning, and Indian banking market research.

Bank360 turns public banking data into clear, financially defensible plans that respect customer-protection rules. It is an independent research application — not affiliated with any bank — and never initiates real customer outreach.

---

## Screenshots

| Overview | Campaign Planner |
| :---: | :---: |
| ![Overview](screenshots/01_overview.png) | ![Campaign Planner](screenshots/03_campaign_planner.png) |

| Customers | Lead Details |
| :---: | :---: |
| ![Customers](screenshots/02_customers.png) | ![Lead Details](screenshots/02b_lead_detail.png) |

| Market Insights | Data & Methodology |
| :---: | :---: |
| ![Market Insights](screenshots/04_market_insights.png) | ![Methodology](screenshots/05_methodology_drawer.png) |

---

## What Bank360 Does

1. **Overview** — Communicates the core historical finding in seconds: targeted vs. traditional outreach at equal call capacity, top customer segments, and a snapshot of Indian banking deposits.
2. **Customers** — Groups 45,211 historical campaign records into six non-demographic segments (`Previous Subscribers`, `Previously Contacted`, `Higher-Balance Savers`, `Customers with Recorded Loans`, `New Prospects`, `Review Required`), with a searchable Lead Explorer and plain-language detail panel.
3. **Campaign Planner** — Lets managers set a deposit target, budget, team size, working days, and daily contact capacity, then compares **Traditional Outreach**, **Targeted Outreach**, and **Optimized Campaign** under identical customer-protection rules, financial assumptions, and reporting horizons. Includes editable assumptions, sensitivity analysis, customer-protection impact, required-resource estimation, and PDF report export.
4. **Market Insights** — Compares 36 Indian states and union territories using RBI BSR 1 & 2 statistics (via Economic Survey Table 3.3, end-March 2020–2025) alongside publicly reported ICICI Bank standalone annual financials (FY2022–FY2026).
5. **Data & Methodology** — Unobtrusive secondary drawer containing data sources, full model comparisons, demographic fairness audit, calibration/shift charts, leakage checks, and customer-protection controls.

---

## Key Verified Findings

- **Customer segments (`bank-full.csv`, `n = 45,211`, 11.7% overall historical subscription rate):**
  - `Previous Subscribers`: **64.9%** (`1,494` records)
  - `Higher-Balance Savers` (balance ≥ €1,500, no recorded loan): **17.7%** (`4,033` records)
  - `Previously Contacted`: **14.3%** (`6,248` records)
  - `New Prospects`: **8.5%** (`24,783` records)
  - `Customers with Recorded Loans` (balance ≥ €1,500 with housing/personal loan): **8.2%** (`4,512` records)
  - `Review Required` (recorded default or negative average balance): **5.7%** (`4,141` records — `3,766` negative balance, `815` default, `440` overlap)
- **Non-demographic predictive model (`Logistic Regression`, selected via Wave-1 expanding-window CV PR-AUC `0.1931`):**
  - Excludes `duration`, `campaign`, `contact`, `month`, `day`, and demographic attributes (`age`, `marital`, `education`, `job`).
  - Removing demographics improved expanding-window CV PR-AUC (`0.1871` → `0.1931`) and retrospective Wave-2 ranking (`ROC-AUC 0.7302` → `0.7417`, `Lift@10% 2.51×` → `2.53×`).
  - **10% outreach capacity (`1,103` calls):** **`765`** historical subscriptions (`69.4%` precision, **`2.53×`** lift) vs. **`303`** random baseline (**`+462`** additional subscriptions).
  - **20% outreach capacity (`2,207` calls):** **`1,228`** vs. **`606`** random (**`+622`**, `2.03×` lift).
  - Unshifted Wave-1 baseline probabilities are used by default in the Campaign Planner; Wave-2 rate-adjusted probabilities are disabled by default and kept strictly as a retrospective diagnostic.
- **Fair default Campaign Planner scenario (`₹8 crore` target, `₹15 lakh` campaign budget, 8 RMs × 20 days × 25 calls/day, 1.5-year retention, `1.53%` annual net spread; baseline Wave-1 scores):**
  - **Traditional Outreach** (`4,000` calls, `₹15.00 lakh` campaign spend, `₹17.69 lakh` total spend\*): `413` expected subs, `₹8.27 crore` deposits, `₹1.30 lakh` net contribution (`7.3%` All-in ROI)
  - **Targeted Outreach** (`4,000` calls, `₹15.00 lakh` campaign spend, `₹18.85 lakh` total spend\*): `592` expected subs, `₹11.85 crore` deposits, `₹8.35 lakh` net contribution (`44.3%` All-in ROI)
  - **Optimized Campaign** (`1,690` calls — **`57.8%` fewer**, `₹6.92 lakh` campaign spend — **`53.9%` lower**, `₹9.61 lakh` total spend\*): `415` expected subs, `₹8.29 crore` deposits, **`₹9.43 lakh` net contribution** (**`98.2%` All-in ROI**, `+₹8.14 lakh` vs. Traditional; skips below-break-even calls; includes `168` prospects conditional on manual review)
  - \*Campaign budget covers outreach and fixed setup costs only. **Total spend** adds expected onboarding & servicing costs and serves as the sole denominator for **All-in ROI** (multi-period over `1.5` years; annualized ROI is intentionally omitted).
- **Indian Banking Market (end-March 2025, RBI BSR 1 & 2):** Aggregate deposits **₹234.52 lakh crore** (`+10.3%` YoY), outstanding credit **₹187.87 lakh crore** (`+11.1%` YoY), C-D ratio **80.1%** (sanction basis — does not directly measure local credit demand).
- **ICICI Bank FY2026 (standalone annual):** Deposits **₹17.95 lakh crore** (`+11.4%`), PAT **₹50,147 crore**, NIM **4.32%**, average CASA **38.9%**, Gross NPA **1.40%** (derived), Net NPA **0.33%**, CAR **17.18%**.

---

## Data Sources

- **UCI Bank Marketing (`bank-full.csv`, CC BY 4.0):** Moro, S., Cortez, P., & Rita, P. (2014), *Decision Support Systems*, DOI `10.1016/j.dss.2014.03.001`.
- **Economic Survey of India Statistical Appendix (sourced from RBI):** Tables 3.1, 3.2, and 3.3 downloaded from `indiabudget.gov.in`.
- **ICICI Bank Annual Reports (FY2025-26 & FY2024-25 MD&A):** Public standalone annual disclosures from `icici.bank.in`.
- **RBI Charter of Customer Rights:** Reference framework for the simulated customer-protection controls.

See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) and [docs/METHODOLOGY.md](docs/METHODOLOGY.md) for full provenance, definitions, and mathematical notes.

---

## Quick Start

```powershell
# 1. Install Python dependencies
pip install -r requirements.txt

# 2. (Optional) Rebuild processed data and model
python -m pipeline.run_all

# 3. Run automated tests (16 tests)
python -m pytest -v

# 4. Run Bank360 (serves API + built web UI offline)
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000**.

To modify the frontend:
```powershell
pnpm --dir frontend install
pnpm --dir frontend run build
```

---

## Important Limitations

- Campaign records originate from historical **Portuguese** banking campaigns (inferred May 2008 – November 2010), not Indian or ICICI Bank customers, and lack unique customer identifiers or actual deposit amounts.
- Because the demographic ablation ran after an earlier review of Wave 2, Wave 2 is reported as a **retrospective evaluation period** rather than a brand-new untouched test set.
- Significant base-rate shift exists between Wave 1 (`6.6%`) and Wave 2 (`27.4%`); predicted likelihoods should not be treated as live banking forecasts without recalibration on active campaign outcomes.
- Consent, grievance, and cooling-off attributes are **simulated** for demonstration and never represent actual customer authorization. Expected outcomes that include manual-review prospects are conditional on completing review.
- Missing prior contact history (`pdays = -1` in the source CSV) is displayed as *Not previously contacted* rather than `0` days.
- Mobilized deposits are balance-sheet **liabilities**, not profit. Scenario contribution is an illustrative spread estimate excluding fixed RM salaries, corporate overhead, and tax unless added manually.
- Large heterogeneous optimizations report exact LP dual upper bounds and optimality gaps; Bank360 displays `Optimal` only when mathematically proven.

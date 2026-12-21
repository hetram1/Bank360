# Bank360

Banking decision-support application for deposit campaign planning, customer opportunity research, and Indian banking market analysis.

Bank360 combines historical campaign analytics, multi-objective optimization, financial resilience testing, and public Indian banking statistics inside one workspace. It is an independent public-data research tool — not affiliated with any bank — and never initiates real customer outreach.

---

## Screenshots

| Overview | Campaign Planner |
| :---: | :---: |
| ![Overview](screenshots/01_overview.png) | ![Campaign Planner](screenshots/03_planner_strategy.png) |

| Customers | Lead Details |
| :---: | :---: |
| ![Customers](screenshots/02_customers.png) | ![Lead Details](screenshots/02b_lead_detail.png) |

| Financial Analysis | Infeasible Target Diagnostics |
| :---: | :---: |
| ![Financial Analysis](screenshots/03b_planner_financial.png) | ![Infeasible Target](screenshots/03d_planner_infeasible.png) |

| Market Insights (India Map) | Data & Methodology |
| :---: | :---: |
| ![Market Insights](screenshots/04_market_map.png) | ![Methodology](screenshots/05_methodology_drawer.png) |

---

## What Bank360 Does

1. **Overview** — Interactive capacity explorer comparing ranked vs. random outreach (`5%`–`50%` call volume) on historical campaign records, true `0–100%` segment response bars, and Indian banking market scale.
2. **Customers** — Master–detail opportunity research workspace grouping 45,211 historical campaign records into six non-demographic segments, displaying each segment's own contact-attempt response curve against the overall dataset baseline, with status filters, sorting, pagination, and a lead detail drawer separating model scores from post-call outcomes.
3. **Campaign Planner** — Two-column workspace with persistent controls and contextual tabs (**Strategy Comparison**, **Financial Analysis**, **Campaign Plan**). Solves three distinct mathematical objectives — **Maximize Contribution**, **Maximize Deposits**, and **Minimum Cost for Target** — under identical capacity, budget, and customer-protection constraints. Includes exact infeasible diagnostics distinguishing current operational limits from the eligible pool ceiling, independent manual-review counterfactuals (`min reviews needed`), contribution waterfall, diverging sensitivity tornado, exclusion reasons, and PDF/Markdown brief export.
4. **Market Insights** — Interactive 36-state/UT **India banking map** (`Deposits`, `Deposit YoY`, `Credit YoY`, `C-D Ratio`) with toggle to **Growth Matrix**, 5-year deposit/credit trajectories, transparent research screen index components, regional C-D comparison, and standalone ICICI Bank annual disclosures (FY2022–FY2026).
5. **Data & Methodology** — Secondary drawer containing data sources, model comparisons, demographic fairness audit, calibration/shift charts, and simulated customer-protection rules.

---

## Verified Key Findings

- **Historical targeting evaluation (`11,034` records, `27.4%` base positive rate; not proven live uplift):**
  - **10% capacity (`1,103` calls):** **`765`** subscriptions (`69.4%` positive rate, **`2.53×`** lift) vs. **`303`** random (`27.5%`, `+462` additional).
  - **20% capacity (`2,207` calls):** **`1,228`** subscriptions (`55.6%`) vs. **`606`** random (`27.5%`, `2.03×` lift).
  - Selected model: non-demographic `Logistic Regression` (Wave-1 expanding-window CV PR-AUC `0.1931`; excludes `duration`, `campaign`, `contact`, `month`, `day`, `age`, `marital`, `education`, and `job`).
- **Default Campaign Planner (`₹8 crore` target, `₹15 lakh` campaign budget, 8 RMs × 20 days × 25 calls/day, 1.5-yr retention, `1.53%` net spread):**
  - **Traditional Outreach** (`4,000` calls): `₹8.27 crore` deposits, `₹15.00 lakh` campaign spend, `₹17.69 lakh` total spend\*, `₹1.30 lakh` net contribution (`7.3%` All-in ROI).
  - **Maximize Contribution** (`1,690` calls — `57.8%` fewer): `₹8.29 crore` deposits (`+3.7%` headroom), `₹6.92 lakh` campaign spend (`53.9%` lower), `₹9.61 lakh` total spend\*, **`₹9.43 lakh` net contribution** (**`98.2%` All-in ROI**). Status: **`Conditional on review`** — without manual-review leads it reaches `₹7.48 crore` (`₹52.23 lakh` short), so **at least `64` of `168`** flagged prospects (top expected deposits) must clear to meet target.
  - **Maximize Deposits** (`4,000` calls): `₹11.85 crore` deposits, `₹15.00 lakh` campaign spend, `₹18.85 lakh` total spend\*, `₹8.35 lakh` net contribution (`44.3%` All-in ROI).
  - **Minimum Cost for Target** (`1,528` calls): `₹8.00 crore` deposits, `₹6.35 lakh` campaign spend, **`₹8.95 lakh` total spend\***, `₹9.42 lakh` net contribution (`105.3%` All-in ROI).
  - **Infeasible `₹20 crore` example:** Max achievable under current team & budget is **`₹11.85 crore`** (`₹8.15 crore` shortfall); eligible pool ceiling ignoring team & budget is **`₹14.52 crore`** (`₹5.48 crore` shortfall). Customer-protection rules are never relaxed.
  - \*Campaign budget covers outreach and fixed setup only. **Total spend** adds expected onboarding & servicing costs and serves as the sole denominator of **All-in ROI** (multi-period over `1.5` years; annualized ROI is omitted).
- **Indian Banking Market (end-March 2025, RBI BSR 1 & 2):** Deposits **₹234.52 lakh crore** (`+10.3%` YoY), credit **₹187.87 lakh crore** (`+11.1%` YoY), C-D ratio **80.1%** (sanction basis — does not directly measure local credit demand).
- **ICICI Bank FY2026 (standalone annual):** Deposits **₹17.95 lakh crore** (`+11.4%`), PAT **₹50,147 crore**, NIM **4.32%**, avg CASA **38.9%**, Gross NPA **1.40%** (derived), Net NPA **0.33%**, CAR **17.18%**.

---

## Data Sources

- **UCI Bank Marketing (`bank-full.csv`, CC BY 4.0):** Moro, S., Cortez, P., & Rita, P. (2014), *Decision Support Systems*, DOI `10.1016/j.dss.2014.03.001`.
- **Economic Survey of India Statistical Appendix (RBI-sourced):** Tables 3.1, 3.2, and 3.3 from `indiabudget.gov.in`.
- **India State Boundaries (`frontend/src/data/india_states.json`):** Simplified from Data{Meet} India community `maps/States/Admin2.shp` (MIT / CC BY 4.0, [github.com/datameet/maps](https://github.com/datameet/maps)), covering all 36 current Indian states and union territories.
- **ICICI Bank Annual Reports (FY2025-26 & FY2024-25 MD&A):** Standalone Indian GAAP filings from `icici.bank.in`.
- **RBI Charter of Customer Rights:** Reference framework for simulated customer-protection controls.

See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) and [docs/METHODOLOGY.md](docs/METHODOLOGY.md) for full provenance and mathematical definitions.

---

## Quick Start

```powershell
# 1. Install Python dependencies
pip install -r requirements.txt

# 2. (Optional) Rebuild processed data and model
python -m pipeline.run_all

# 3. Run automated tests (18 tests)
python -m pytest -v

# 4. Run Bank360 locally (API + compiled web app)
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000**.

To rebuild the frontend after edits:
```powershell
pnpm --dir frontend install
pnpm --dir frontend run build
```

---

## Important Limitations

- Campaign records come from historical **Portuguese** campaigns (inferred May 2008 – November 2010), not Indian or ICICI Bank customers, and lack unique customer IDs and actual deposit sizes.
- Portuguese campaign records and Indian banking statistics are strictly separated and never merged.
- Significant conversion-rate shift exists between training (`6.6%`) and evaluation (`27.4%`); predicted scores are not validated forecasts for live Indian campaigns.
- Consent, grievance, cooling-off, and review attributes are **simulated** and never represent actual customer authorization.
- Missing prior contact history (`pdays = -1`) is displayed as *Not previously contacted* rather than `0` days.
- Mobilized deposits are balance-sheet **liabilities**, not profit. Target resilience labels reflect deterministic headroom and stress checks rather than statistical probabilities.
- Large heterogeneous optimizations report exact LP dual bounds and optimality gaps; `Optimal` is shown only when mathematically proven.

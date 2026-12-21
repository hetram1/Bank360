# Bank360

**Banking decision support for deposit mobilization, customer opportunity research, and Indian banking market analysis.**

Bank360 helps banking teams explore customer segments, compare deposit campaign strategies, allocate outreach capacity, and assess financial trade-offs under budget and customer-protection constraints.

It combines historical campaign analytics, mathematical optimization, financial scenario analysis, and public Indian banking statistics in a single workspace.

Bank360 is an independent research application. It is not affiliated with any bank and does not initiate real customer outreach.

---

## Screenshots

| Overview | Campaign Planner |
| :---: | :---: |
| ![Overview](screenshots/01_overview.png) | ![Campaign Planner](screenshots/03_planner_strategy.png) |

| Customers | Lead Details |
| :---: | :---: |
| ![Customers](screenshots/02_customers.png) | ![Lead Details](screenshots/02b_lead_detail.png) |

| Financial Analysis | Infeasible Target Analysis |
| :---: | :---: |
| ![Financial Analysis](screenshots/03b_planner_financial.png) | ![Infeasible Target Analysis](screenshots/03d_planner_infeasible.png) |

| Market Insights | Data & Methodology |
| :---: | :---: |
| ![Market Insights](screenshots/04_market_map.png) | ![Data and Methodology](screenshots/05_methodology_drawer.png) |

---

## Core Features

| Workspace | Capabilities |
| --- | --- |
| **Overview** | Historical outreach performance, ranked versus random selection, customer segment response rates, and Indian banking market indicators. |
| **Customers** | Six business-driven segments across 45,211 historical campaign records, individual opportunity scores, explainable score drivers, engagement recommendations, and simulated customer-protection status. |
| **Campaign Planner** | Three optimization objectives, budget and team-capacity planning, strategy comparison, financial sensitivity analysis, target feasibility, manual-review requirements, contact queues, and PDF/Markdown management briefs. |
| **Market Insights** | Interactive India banking map covering 36 states and union territories, deposit and credit trends, regional comparisons, growth screening, and ICICI Bank standalone financial disclosures. |
| **Data & Methodology** | Data provenance, model evaluation, calibration, fairness analysis, optimization methodology, and simulated protection rules. |

---

## Historical Campaign Performance

Bank360 uses logistic regression to rank historical term-deposit campaign records. Demographic attributes and unavailable current-campaign information, including call duration, are excluded from scoring.

The retrospective evaluation contains 11,034 records, with an observed subscription rate of approximately 27.4%.

| Outreach capacity | Records selected | Random selection* | Model-ranked selection | Historical lift |
| --- | ---: | ---: | ---: | ---: |
| 10% | 1,103 | 303 | 765 | 2.53× |
| 20% | 2,207 | 606 | 1,228 | 2.03× |

\*Expected historical subscriptions under random selection, rounded to whole records.

**Model evaluation:**

| Metric | Result |
| --- | ---: |
| ROC-AUC | 0.7417 |
| PR-AUC | 0.5305 |
| Brier Score | 0.2057 |
| Evaluation Records | 11,034 |
| Lift at 10% Capacity | 2.53× |

At 10% outreach capacity, ranked selection captured 462 more observed historical subscriptions than the random baseline. This measures retrospective ranking performance, not causal campaign uplift or a validated live conversion forecast.

---

## Campaign Planning and Financial Optimization

The planner solves three distinct business objectives:

- **Maximize Contribution:** Maximize estimated net financial contribution after incremental costs.
- **Maximize Deposits:** Maximize expected deposit mobilization within operational constraints.
- **Minimum Cost for Target:** Minimize total incremental expenditure while meeting an expected deposit target, when feasible.

### Illustrative Campaign Scenario

| Parameter | Assumption |
| --- | ---: |
| Deposit Target | ₹8 crore |
| Campaign Budget | ₹15 lakh |
| Relationship Managers | 8 |
| Working Days | 20 |
| Daily Calls per Manager | 25 |
| Total Outreach Capacity | 4,000 |
| Average Deposit Amount | ₹2 lakh |
| Holding Period | 1.5 years |
| Annual Net Funding Spread | 1.53% |

### Strategy Comparison

| Strategy | Contacts | Expected Deposits | Campaign Spend | Total Spend | Net Contribution | All-in ROI |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Traditional Outreach | 4,000 | ₹8.27 Cr | ₹15.00 L | ₹17.69 L | ₹1.30 L | 7.3% |
| Maximize Contribution | 1,690 | ₹8.29 Cr | ₹6.92 L | ₹9.61 L | ₹9.43 L | 98.2% |
| Maximize Deposits | 4,000 | ₹11.85 Cr | ₹15.00 L | ₹18.85 L | ₹8.35 L | 44.3% |
| Minimum Cost for Target | 1,528 | ₹8.00 Cr | ₹6.35 L | ₹8.95 L | ₹9.42 L | 105.3% |

*Cr = crore; L = lakh. All results are hypothetical scenario estimates.*

Under these assumptions, the maximum-contribution strategy achieves:

- **57.8% fewer customer contacts**
- **53.9% lower campaign expenditure**
- **45.7% lower total incremental expenditure**
- **₹9.43 lakh estimated net financial contribution**
- **98.2% modeled all-in ROI**

The strategy remains conditional on manual-review clearance. Without review-dependent records, expected deposits fall to ₹7.48 crore. At least 64 of the 168 flagged records, assuming clearance of those with the highest expected deposits, must clear review to reach the target.

Campaign spend covers outreach and fixed setup. Total spend also includes expected onboarding and servicing costs.

All-in ROI is calculated as net contribution divided by total spend over the modeled holding period. It is not an annualized return.

### Target Feasibility and Customer Protection

For a ₹20 crore target under the default team and budget assumptions, the planner identifies:

| Feasibility Indicator | Amount |
| --- | ---: |
| Requested Target | ₹20.00 crore |
| Maximum Deposits Under Current Constraints | ₹11.85 crore |
| Operational Shortfall | ₹8.15 crore |
| Policy-Adjusted Eligible Pool Ceiling | ₹14.52 crore |
| Shortfall Against Pool Ceiling | ₹5.48 crore |

These ceilings are conditional on applicable review requirements and scenario assumptions.

The planner offers the maximum-deposits strategy as an alternative without relaxing customer-protection constraints.

### Financial Sensitivity Analysis

Bank360 evaluates the financial impact of changes in:

- Subscription rates
- Average deposit amounts
- Deposit funding costs
- Deposit holding periods
- Customer outreach costs
- Relationship manager capacity

The financial workspace includes contribution breakdowns, sensitivity charts, target resilience analysis, exclusion reasons, and manual-review counterfactuals.

---

## Customer Intelligence

Bank360 organizes historical campaign records into six interpretable business segments.

| Customer Segment | Records | Historical Subscription Rate |
| --- | ---: | ---: |
| Previous Subscribers | 1,494 | 64.9% |
| Higher-Balance Savers | 4,033 | 17.6% |
| Previously Contacted | 6,248 | 14.3% |
| New Prospects | 24,783 | 8.5% |
| Customers with Recorded Loans | 4,512 | 8.2% |
| Review Required | 4,141 | 5.7% |
| **Total** | **45,211** | **11.7%** |

The customer workspace provides:

- Segment-specific historical response patterns
- Interactive lead exploration and filtering
- Individual opportunity scores
- Explainable model score drivers
- Suggested customer engagement approaches
- Simulated consent and customer-protection checks

Historical records are not assumed to represent unique customers, and recorded account balances are not treated as verified investable funds.

---

## Indian Banking Market

Market Insights provides state-level banking statistics for March 2020–March 2025 and standalone ICICI Bank financial statistics for FY2022–FY2026.

### Indian Banking Indicators

| Indicator | March 2025 |
| --- | ---: |
| Aggregate Scheduled Commercial Bank Deposits | ₹234.52 lakh crore |
| Annual Deposit Growth | 10.3% |
| Outstanding Bank Credit | ₹187.87 lakh crore |
| Annual Credit Growth | 11.1% |
| Credit-to-Deposit Ratio | 80.1% |
| States and Union Territories Covered | 36 |

The interactive India banking map supports comparisons across deposit volumes, deposit growth, credit growth, and credit-to-deposit ratios.

The credit figures are on a sanction basis and do not directly measure local credit demand. The regional screening index is a comparative research indicator, not a profitability forecast.

### ICICI Bank Financial Performance

Publicly reported standalone FY2026 financial indicators included in Bank360:

| Financial Indicator | FY2026 |
| --- | ---: |
| Total Deposits | ₹17.95 lakh crore |
| Deposit Growth | 11.4% |
| Profit After Tax | ₹50,147 crore |
| Net Interest Margin | 4.32% |
| Average CASA Ratio | 38.9% |
| Gross NPA Ratio (Derived) | 1.40% |
| Net NPA Ratio | 0.33% |
| Capital Adequacy Ratio | 17.18% |

Indian banking statistics and historical Portuguese campaign records are maintained as separate analytical datasets.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, ECharts |
| Backend | Python, FastAPI |
| Data Processing | DuckDB |
| Predictive Modeling | Scikit-learn, Logistic Regression |
| Benchmark Models | XGBoost, LightGBM, Random Forest, Histogram Gradient Boosting |
| Mathematical Optimization | HiGHS |
| Automated Testing | pytest |
| Browser Testing | Playwright |

---

## Data Sources

- [UCI Bank Marketing Dataset](https://archive.ics.uci.edu/dataset/222/bank+marketing) — Historical Portuguese term-deposit campaigns (`bank-full.csv`, CC BY 4.0).

- [Economic Survey of India](https://www.indiabudget.gov.in/) — RBI-sourced banking statistics, Statistical Appendix tables 3.1, 3.2 and 3.3.

- [Reserve Bank of India](https://www.rbi.org.in/) — Charter of Customer Rights, used as a reference for simulated customer-protection controls.

- [ICICI Bank](https://www.icici.bank.in/) — Public standalone annual financial disclosures.

- [Data{Meet} India Maps](https://github.com/datameet/maps) — State boundary data adapted from `maps/States/Admin2.shp`. Attribution and licensing details are documented in the project data sources.

### Research Reference

Moro, S., Cortez, P., & Rita, P. (2014). A data-driven approach to predict the success of bank telemarketing. *Decision Support Systems*, 62, 22–31.

https://doi.org/10.1016/j.dss.2014.03.001

For detailed data provenance, assumptions, and mathematical definitions, see:

- [Data Sources](docs/DATA_SOURCES.md)
- [Methodology](docs/METHODOLOGY.md)

---

## Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/hetram1/Bank360.git
cd Bank360
```

### 2. Install Python Dependencies

```bash
pip install -r requirements.txt
```

### 3. Run the Application

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

### Optional: Rebuild Processed Data and Model

```bash
python -m pipeline.run_all
```

### Run Automated Tests

```bash
python -m pytest -v
```

### Rebuild the Frontend

Requires Node.js and pnpm.

```bash
pnpm --dir frontend install
pnpm --dir frontend run build
```

---

## Testing and Validation

The latest reported implementation has been validated through:

- 18 passing automated backend tests
- Successful production frontend build
- Browser testing at 1366×768, 1440×900, and 1920×1080
- Campaign optimization objective testing
- Infeasible-target scenario testing
- Customer filtering and lead exploration
- Interactive map and chart testing
- Management report export testing

---

## Limitations

- Campaign records originate from historical Portuguese banking campaigns, not Indian or ICICI Bank customers. They lack unique customer identifiers and observed deposit subscription amounts.

- Portuguese campaign data and Indian banking statistics are maintained separately and are not merged into customer-level predictions.

- Distribution shift is substantial: the training conversion rate was approximately 6.6%, compared with 27.4% in the retrospective evaluation. Mean predicted scores were 9.9% on the evaluation period.

- The retrospective evaluation period was inspected during development and is not an untouched test set.

- Model scores are not validated current Indian conversion probabilities. Financial projections rely on hypothetical scenario assumptions and do not establish actual commercial savings or profit.

- Consent, grievances, cooling-off periods, and manual-review attributes are simulated. They do not represent real customer authorization.

- Excluding demographic features does not independently establish model fairness.

- Deposits are balance-sheet liabilities, not revenue or profit. Target resilience represents scenario-based checks, not statistical guarantees.

- Optimization results depend on the modeled assumptions and constraints. Optimality is claimed only when mathematically established; applicable solver bounds and optimality gaps are reported.

---

Bank360 is an independent public-data research and decision-support application. It is not affiliated with ICICI Bank, the Reserve Bank of India, or any other financial institution.
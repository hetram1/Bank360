# Bank360

**Banking Strategy, Customer Intelligence & Business Decision Optimization**  
*Acquire Smarter. Serve Better. Grow Responsibly.*

Bank360 is an independent public-data research and decision-support platform designed for banking managers responsible for deposit mobilization, relationship-manager (RM) allocation, campaign profitability, and responsible customer engagement. It combines customer segmentation, leakage-free propensity modeling, exact mixed-integer optimization, Funds Transfer Pricing (FTP) scenario economics, and verified Indian banking market intelligence into a single offline-capable web application.

> Bank360 is **not** affiliated with, endorsed by, or an official application of any bank. It never initiates real customer communications.

---

## Five Business Questions Bank360 Answers

1. **Which customer opportunities deserve priority?** — 6 MECE, non-discriminatory relationship segments and a searchable holdout Lead Explorer with per-lead SHAP drivers.
2. **How can banking campaigns become more efficient?** — Strictly pre-call propensity ranking audited against duration leakage, calendar overfitting, naive random splits, and severe temporal regime shift.
3. **How should limited relationship management capacity be allocated?** — An interactive Virtual Bank Manager using SciPy HiGHS optimization across RM hours, campaign budget, suitability-review capacity, and responsible-banking rules.
4. **What financial value could a proposed business strategy generate?** — An authoritative FTP-aware net funding spread model separating deposits (balance-sheet liabilities) from scenario contribution, with sensitivity tornado stress tests and reverse target planning.
5. **Which Indian banking markets deserve further strategic investigation?** — State-wise and regional banking intelligence across all 36 States/UTs (RBI BSR 1 & 2 via Economic Survey Table 3.3, end-March 2020–2025), system and sectoral aggregates (Tables 3.1 & 3.2), and ICICI Bank FY2022–FY2026 standalone annual disclosures as business context.

---

## Screenshots

| Executive Overview | Strategy Optimizer (Flagship) |
| :---: | :---: |
| ![Executive Overview](screenshots/01_executive_overview.png) | ![Strategy Optimizer](screenshots/04_strategy_optimizer_base.png) |

| Customer Intelligence | Lead SHAP Detail Drawer |
| :---: | :---: |
| ![Customer Intelligence](screenshots/02_customer_intelligence.png) | ![Lead SHAP Drawer](screenshots/02b_lead_shap_drawer.png) |

| Sales Intelligence | Indian Market Intelligence |
| :---: | :---: |
| ![Sales Intelligence](screenshots/03_sales_intelligence.png) | ![Indian Market Intelligence](screenshots/05_indian_market_intelligence.png) |

---

## Actual Measured Findings

### 1. Customer Intelligence (`bank-full.csv`, `n = 45,211`, base conversion `11.70%`)

| Code | Segment | Records | Share | Conv. Rate | Lift vs. Avg | Median Bal. (€) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `SEG-01` | Prior Converters (Warm) | 1,494 | 3.3% | **64.93%** | 5.55× | €935 |
| `SEG-03` | High-Balance Debt-Free Savers | 4,033 | 8.9% | **17.65%** | 1.51× | €3,234 |
| `SEG-02` | Previously Engaged (Unconverted) | 6,248 | 13.8% | **14.29%** | 1.22× | €643 |
| `SEG-05` | Mid-Balance New Prospects | 24,783 | 54.8% | 8.52% | 0.73× | €293 |
| `SEG-04` | High-Balance Borrowers | 4,512 | 10.0% | 8.16% | 0.70× | €2,987 |
| `SEG-06` | Credit-Stress / Review First | 4,141 | 9.2% | 5.65% | 0.48× | −€202 |

- Existing loan obligations reduce conversion sharply even at similar balances (`17.65%` debt-free vs. `8.16%` borrowers).
- `4,141` records with negative balance or credit default (including 17 prior-success records) are shielded from outbound term-deposit pitches.

### 2. Intelligent Sales Engine (Strict Chronological Holdout: `n = 11,034`, May 2009 – Nov 2010)

- **Prediction point:** Strictly before dialing (`duration`, `campaign`, and chronological indices excluded).
- **Selected model (by Wave-1 5-fold CV PR-AUC, zero holdout peeking):** **XGBoost** (`core` pre-call features, raw scores beat cross-fitted Platt on OOF Brier).
- **Out-of-sample holdout (`base rate = 27.36%` vs. Wave-1 train `6.64%`):**
  - ROC-AUC: **`0.7200`** | PR-AUC: **`0.4852`** | Brier: **`0.1950`**
  - **Capacity-matched @ 10% (1,103 calls):** **`622`** historical conversions (**56.4%** precision, **2.06×** lift) vs. **`301.9`** untargeted random average (**`+320` incremental conversions**).
  - **Capacity-matched @ 20% (2,207 calls):** **`1,125`** historical conversions (**51.0%** precision, **1.87×** lift) vs. **`602.8`** random average (**`+522` incremental conversions**).
- **Key methodological audits:**
  - Excluding post-call `duration` prevented an artificial **`+11.8 pp`** ROC-AUC boost (`0.7200` vs. `0.8375` leakage LR).
  - Adding `contact`, `month`, and `day` inflated Wave-1 CV (`LightGBM` PR-AUC `0.1383` → `0.2537`) but degraded holdout Brier (`0.1976` → `0.2087`) and Lift@10% (`2.02×` → `1.86×`).
  - Under the severe `6.64% → 27.36%` temporal regime shift, `Logistic Regression` extrapolated more smoothly (`Test PR-AUC = 0.5225`, `Lift@10% = 2.51×`); both are reported transparently.
  - Separate `bank-additional-full.csv` benchmark (`41,188` rows, never merged): linear macro features collapsed chronological ROC-AUC (`0.6984` → `0.5121`) due to out-of-distribution Euribor shift (`4.9%` → `0.7%`).

### 3. Indian Banking Market Intelligence (Verified Official Sources)

- **All-India SCBs (end-March 2025, RBI BSR 1 & 2 via Economic Survey Table 3.3):** Deposits **₹2,34,51,838 Cr** (+10.3% YoY), Credit **₹1,87,86,865 Cr** (+11.1% YoY), C-D ratio **80.1%**.
- **Top markets by deposit scale:** Maharashtra (`₹52.34 L Cr`, C-D `98.1%`), Delhi (`₹20.71 L Cr`, C-D `91.8%`), Uttar Pradesh (`₹19.10 L Cr`, C-D `50.9%`), Karnataka (`₹18.89 L Cr`, C-D `67.8%`), Tamil Nadu (`₹14.63 L Cr`, C-D `115.4%`).
- **ICICI Bank Standalone FY2026 Reference (Annual Report 2025-26 MD&A):** Deposits `₹17,946.25B` (+11.4%), Advances `₹15,538.93B` (+15.8%), PAT `₹501.47B`, NIM `4.32%`, avg CASA `38.9%` (period-end `41.4%`), Gross NPA `1.40%` (derived), Net NPA `0.33%`, CAR `17.18%`, Term Deposit cost `6.41%` vs. CASA cost `1.80%` (461 bps gap).

---

## Architecture

```text
Bank360/
├── data/
│   ├── raw/                  # Official Economic Survey XLSXs & UCI CSVs (gitignored zips/pdfs)
│   └── processed/            # DuckDB store, Parquet tables, trained models, verified JSONs
├── pipeline/                 # Reproducible offline data, EDA, modeling & Indian markets pipeline
├── engine/                   # Authoritative finance (FTP), policy (RBI Charter), HiGHS optimizer & PDF/MD reports
├── backend/                  # FastAPI server serving /api/* + built frontend from frontend/dist
├── frontend/                 # React 19 + TypeScript + Tailwind CSS v4 + Apache ECharts + Lucide
├── tests/                    # pytest suite (data integrity, hand-verified finance, MILP, policy, API)
├── docs/                     # DATA_SOURCES.md & METHODOLOGY.md
└── screenshots/              # Verified headless Edge UI captures (1440×900, 2x DPR)
```

---

## Quick Start (Windows / Offline After Setup)

### 1. Install dependencies
```powershell
pip install -r requirements.txt
```
*(Optional if modifying the UI: `pnpm --dir frontend install && pnpm --dir frontend run build`)*

### 2. Run the reproducible data & model pipeline
```powershell
python -m pipeline.run_all
```
*(Pass `--download` only if raw files are absent.)*

### 3. Run automated verification tests
```powershell
python -m pytest -v
```
All 14 tests cover data integrity, leakage prevention, hand-calculated FTP/contribution formulas, exact knapsack MILP verification, responsible-banking consent blocking, edge cases, and live API/PDF export checks.

### 4. Launch Bank360
```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
Open **http://127.0.0.1:8000** in your browser. Both the API and the compiled React interface are served from a single offline process with no paid APIs or GPU required.

---

## Key Limitations & Responsible-Use Boundaries

- **Geographic separation:** Lead-level models reflect historical Portuguese campaigns (2008–2010), never Indian or ICICI Bank customers.
- **Unobserved deposit size & customer IDs:** `bank-full.csv` lacks unique customer identifiers and actual deposit ticket amounts; INR tickets in the Strategy Optimizer are explicit scenario assumptions.
- **Hypothetical policy overlay:** Consent, DNC, and grievance flags are deterministically simulated in a separate table to demonstrate RBI Charter controls — never real customer authorizations. Missing consent is never treated as approval.
- **Financial discipline:** Mobilized deposits are liabilities, not profit. Estimated contribution represents net funding spread minus costs, not audited bank profit.
- **Non-causal predictions:** Propensity scores measure historical association, not guaranteed incremental sales or product suitability.
- **No regulatory claim:** Bank360 demonstrates responsible-banking principles but does not claim legal or regulatory certification.

See [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) and [docs/METHODOLOGY.md](docs/METHODOLOGY.md) for complete source references, retrieval dates, and mathematical details.

# Bank360 — Data Sources, Attribution & Provenance

Bank360 is an independent public-data research and decision-support platform. It is **not** affiliated with, endorsed by, or an official application of any bank.

## 1. UCI Bank Marketing (`bank-full.csv` — Primary Campaign Dataset)

- **Official URL:** https://archive.ics.uci.edu/dataset/222/bank+marketing
- **DOI:** https://doi.org/10.24432/C5K306
- **License / Attribution:** CC BY 4.0 (public academic research). Primary citation: Moro, S., Cortez, P., & Rita, P. (2014). *A Data-Driven Approach to Predict the Success of Bank Telemarketing*. Decision Support Systems, 62, 22–31. https://doi.org/10.1016/j.dss.2014.03.001
- **Variant Selected:** `bank-full.csv` (45,211 records, 17 attributes, May 2008 – November 2010, semicolon-delimited, ordered by date).
- **Why `bank-full.csv` over `bank-additional-full.csv`:** Contains average yearly account balance (`balance`, EUR), larger sample size (45,211 vs. 41,188), far fewer duplicate rows excluding `duration` (16 vs. 1,784), and stronger prior-contact history (18.3% vs. 3.7%).
- **Secondary Variant Usage:** `bank-additional-full.csv` (41,188 rows, 21 attributes, includes 5 macroeconomic indicators) is retained strictly as an independent macro-context benchmark (`bank_additional_benchmark` table in DuckDB) and is **never merged** with `bank-full.csv`.
- **Retrieval Date:** 2026-12-20
- **Key Limitations:**
  - Portuguese banking institution (2008–2010), **not** Indian or ICICI Bank customers.
  - No unique customer identifier — records cannot be deduplicated to unique households.
  - Actual subscribed term deposit principal amounts are unobserved.
  - `balance` is average yearly balance in EUR and cannot be assumed to equal investable surplus.
  - Calendar year is inferred strictly from sequential month rollovers in the date-ordered file.

## 2. Indian Banking Aggregate Statistics (Economic Survey / RBI BSR)

Direct automated fetching of `rbidocs.rbi.org.in` triggered a bot challenge gate, which Bank360 did not bypass. Instead, official Government of India **Economic Survey Statistical Appendix** Excel workbooks (sourced directly from Reserve Bank of India returns) were downloaded verbatim from https://www.indiabudget.gov.in/economicsurvey/:

- **Table 3.1 (`economic_survey_tab3_1.xlsx`):** Scheduled Commercial Banks — Outstanding Sources & Uses (end-March FY2011-12 to FY2024-25; ₹ lakh crore; RBI Form 'A' Section 42(2) return). December 15, 2025 interim snapshot is displayed separately and never mixed into annual YoY comparisons.
- **Table 3.2 (`economic_survey_tab3_2.xlsx`):** Deployment of Gross Bank Credit by Major Sectors (FY2015-16 to FY2024-25; ₹ lakh crore; RBI SIBC return). Includes footnote caveat on non-bank merger (post-July 2023) and May 2024 gold-loan reclassification.
- **Table 3.3 (`economic_survey_tab3_3.xlsx`):** State-wise Deposit and Bank Credit of Scheduled Commercial Banks (end-March 2020 to end-March 2025; ₹ crore; RBI BSR 1 & 2 Annual; place of sanction; deposits exclude inter-bank deposits; Dadra & Nagar Haveli includes Daman & Diu from 2020 onwards).
- **State Boundary GeoJSON (`frontend/src/data/india_states.json`):** Simplified from Data{Meet} India community `maps/States/Admin2.shp` (MIT License / CC BY 4.0, https://github.com/datameet/maps), covering all 36 current Indian states and union territories including Ladakh, Jammu & Kashmir, and Dadra & Nagar Haveli and Daman & Diu.
- **Retrieval Date:** 2026-12-20
- **Boundary:** Aggregate state/regional data identify areas for further market research only — never linked to Portuguese customer records or claimed to prove branch profitability.

## 3. ICICI Bank Public Financial Disclosures (Contextual Reference)

- **Official URL:** https://www.icici.bank.in/about-us/annual/2026
- **Documents Verified:** ICICI Bank Annual Report 2025-26 Management's Discussion & Analysis (standalone Indian GAAP, FY ended March 31, 2026), cross-checked against FY2024-25 MD&A (https://www.icici.bank.in/about-us/annual/2025).
- **Scope:** Strictly **standalone, annual, Indian GAAP** figures (FY2022–FY2026). Period-end CASA (41.4% at March 31, 2026) is explicitly distinguished from full-year average CASA (38.9%) and Q4 average CASA (38.6%).
- **Derived Check:** Gross NPA % is verified directly as `Gross NPA / (Net Customer Assets + Gross NPA − Net NPA)` (`230.52 / 16,514.95 = 1.40%` for FY2026; `1.67%` FY2025; `2.16%` FY2024).
- **Boundary:** Used strictly as Indian banking business context (e.g., yield/cost-of-funds spread context), never as customer-level data.

## 4. Responsible Banking Principles

- **Source:** Reserve Bank of India — *Charter of Customer Rights* (Five Basic Rights: Fair Treatment; Transparency, Fair & Honest Dealing; Suitability; Privacy; Grievance Redress & Compensation). Official press release: https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=32746
- **Disclaimer:** Bank360 does not claim legal or regulatory certification. Because the UCI dataset lacks operational consent/DNC/grievance attributes, Bank360 uses a separate, deterministically seeded **hypothetical policy overlay** (`engine/policy.py`, seed `2026`). Missing consent is never treated as approval.

## 5. Evidence Separation Layers

1. Observed historical data (`bank-full.csv`)
2. Official reported statistics (RBI BSR via Economic Survey Tables 3.1–3.3, ICICI Bank MD&A)
3. Derived analytical results (non-demographic customer segments, YoY/CAGR, C-D ratios, factor attributions)
4. Model predictions (non-demographic Wave-1 pre-call likelihood scores)
5. Financial assumptions (INR deposit tickets, retention tenure, SLR/CRR drag, outreach costs)
6. Hypothetical policy & simulated scenarios (synthetic consent/DNC/grievance overlay, virtual manager plans)

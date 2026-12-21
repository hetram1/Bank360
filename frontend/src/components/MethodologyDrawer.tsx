import React, { useMemo, useState } from 'react'
import { X, ChevronDown, ChevronRight } from 'lucide-react'
import { EChart } from './EChart'
import { Pill } from './UI'
import { fmtNum, fmtPct } from '../utils/format'

interface Props {
  open: boolean
  onClose: () => void
  sales: any
  quality: any
  policy: any
}

export const MethodologyDrawer: React.FC<Props> = ({ open, onClose, sales, quality, policy }) => {
  const [section, setSection] = useState<'sources' | 'model' | 'fairness' | 'policy'>('sources')

  const gainOpt = useMemo(() => {
    if (!sales) return {}
    return {
      tooltip: { trigger: 'axis', backgroundColor: '#0F172A', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
      legend: { top: 0, left: 'center', textStyle: { fontSize: 10.5, color: '#475569' } },
      grid: { top: 48, right: 18, bottom: 32, left: 50 },
      xAxis: { type: 'category', data: sales.capacity_matched_gains.map((g: any) => `${g.capacity_pct}%`), axisLabel: { color: '#64748B', fontSize: 10.5 } },
      yAxis: { type: 'value', name: 'Subs', nameGap: 8, nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      series: [
        { name: sales.selected_model, type: 'line', smooth: true, symbolSize: 5, data: sales.capacity_matched_gains.map((g: any) => g.model_conversions), lineStyle: { color: '#065F46', width: 2 }, itemStyle: { color: '#065F46' } },
        { name: 'Random baseline', type: 'line', symbol: 'none', lineStyle: { color: '#94A3B8', type: 'dashed', width: 1.5 }, data: sales.capacity_matched_gains.map((g: any) => g.random_mean_conversions) },
      ],
    }
  }, [sales])

  const calOpt = useMemo(() => {
    if (!sales) return {}
    return {
      tooltip: { trigger: 'item', backgroundColor: '#0F172A', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
      legend: { top: 0, left: 'center', itemWidth: 8, itemGap: 8, textStyle: { fontSize: 10, color: '#475569' } },
      grid: { top: 48, right: 18, bottom: 36, left: 48 },
      xAxis: { type: 'value', min: 0, max: 0.9, name: 'Predicted', nameLocation: 'middle', nameGap: 20, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%`, fontSize: 10, color: '#64748B' }, splitLine: { lineStyle: { color: '#F1F5F9' } } },
      yAxis: { type: 'value', min: 0, max: 0.9, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%`, fontSize: 10, color: '#64748B' }, splitLine: { lineStyle: { color: '#F1F5F9' } } },
      series: [
        { name: 'Ideal', type: 'line', symbol: 'none', lineStyle: { color: '#CBD5E1', type: 'dashed' }, data: [[0, 0], [0.9, 0.9]] },
        { name: 'Unshifted model', type: 'scatter', symbolSize: 8, itemStyle: { color: '#B45309' }, data: sales.reliability_bins_calibrated.map((b: any) => [b.mean_pred, b.observed_rate]) },
        { name: 'Retrospective shift', type: 'line', symbolSize: 6, itemStyle: { color: '#065F46' }, lineStyle: { color: '#065F46', width: 2 }, data: sales.holdout_recalibration_diagnostic.reliability_bins.map((b: any) => [b.mean_pred, b.observed_rate]) },
      ],
    }
  }, [sales])

  if (!open) return null

  const ev = sales?.holdout_evaluation_calibrated
  const fa = sales?.fairness_ablation_summary

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[1px]" onClick={onClose}>
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-white shadow-2xl border-l border-[#E5E7EB]" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5E7EB] bg-white px-6 py-4">
          <div>
            <h2 className="text-[16px] font-semibold text-[#0F172A]">Data Sources &amp; Methodology</h2>
            <p className="text-[12px] text-[#64748B]">Technical evaluation, data boundaries, and modeling assumptions.</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-[#E5E7EB] px-6 flex gap-6 text-[13px] font-medium">
          {([
            ['sources', 'Data Sources'],
            ['model', 'Model Evaluation'],
            ['fairness', 'Fairness & Audit'],
            ['policy', 'Protection Rules'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSection(id)}
              className={`border-b-2 py-3 transition cursor-pointer ${
                section === id ? 'border-[#065F46] text-[#0D1117]' : 'border-transparent text-[#5A6577] hover:text-[#0D1117]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-6 space-y-5 text-[13px] leading-relaxed text-[#334155]">
          {section === 'sources' && (
            <>
              <div className="space-y-4">
                <div className="border-b border-[#F1F5F9] pb-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-[#0F172A]">Historical Campaign Records (UCI Bank Marketing)</h3>
                    <Pill>Portugal · CC BY 4.0</Pill>
                  </div>
                  <p className="mt-1.5 text-[#475569]">
                    45,211 records from direct term-deposit phone campaigns (<code className="text-[12px]">bank-full.csv</code>, Moro, Cortez &amp; Rita, 2014). Calendar years (May 2008 – November 2010) are inferred from sequential month rollovers in the ordered file, not stored as explicit date columns.
                  </p>
                  <p className="mt-1.5 text-[12px] text-[#64748B]">
                    Limitations: Not Indian or ICICI Bank customers. No unique customer ID exists. Actual deposit amounts are unavailable. Account balance is an average yearly balance in EUR and is not guaranteed investable cash.
                  </p>
                </div>

                <div className="border-b border-[#F1F5F9] pb-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-[#0F172A]">Indian Banking Aggregates (RBI BSR via Economic Survey)</h3>
                    <Pill>End-March 2020–2025</Pill>
                  </div>
                  <p className="mt-1.5 text-[#475569]">
                    Official Economic Survey Statistical Appendix Excel tables (indiabudget.gov.in): Table 3.1 (SCBs Form 'A'), Table 3.2 (Sectoral Gross Bank Credit), and Table 3.3 (State-wise Deposits &amp; Credit, RBI BSR 1 &amp; 2, place of sanction, excluding inter-bank deposits).
                  </p>
                  <p className="mt-1.5 text-[12px] text-[#64748B]">
                    Never merged with the Portuguese campaign records. Interim snapshots (Dec 15, 2025) are separated from annual fiscal-year series.
                  </p>
                </div>

                <div className="border-b border-[#F1F5F9] pb-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-[#0F172A]">ICICI Bank Annual Disclosures</h3>
                    <Pill>Standalone · FY2022–FY2026</Pill>
                  </div>
                  <p className="mt-1.5 text-[#475569]">
                    Publicly reported standalone Indian GAAP figures from the FY2025-26 and FY2024-25 Management's Discussion &amp; Analysis reports. Provided strictly for Indian banking business context, never as campaign assumptions or customer data.
                  </p>
                </div>

                <div>
                  <h3 className="font-semibold text-[#0F172A]">Evidence Distinction</h3>
                  <ul className="mt-2 space-y-1 text-[12.5px] text-[#475569] list-disc pl-5">
                    <li>Observed historical outcomes vs. predicted model likelihoods.</li>
                    <li>Official reported bank/RBI statistics vs. derived ratios and screens.</li>
                    <li>Hypothetical INR campaign assumptions (ticket size, retention, costs) vs. actual audited bank economics.</li>
                    <li>Simulated consent, grievance, and cooling-off attributes vs. real customer authorizations.</li>
                  </ul>
                </div>
              </div>
              {quality?.primary_dataset && (
                <div className="rounded-lg bg-[#F8FAFC] p-4 text-[12px] text-[#64748B]">
                  Dataset checksum verified · {fmtNum(quality.primary_dataset.rows)} rows · {quality.primary_dataset.exact_duplicates_excl_duration} duplicates excluding call duration · {quality.primary_dataset.null_cells} null cells.
                </div>
              )}
            </>
          )}

          {section === 'model' && sales && (
            <>
              <div className="rounded-lg bg-[#F8FAFC] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-[#0F172A]">{sales.selected_model} (Non-Demographic Features)</div>
                  <Pill tone="emerald">Selected via Wave-1 expanding CV</Pill>
                </div>
                <p className="mt-1.5 text-[12px] text-[#475569]">{sales.evaluation_caveat}</p>
                <div className="mt-3 grid grid-cols-4 gap-3 text-[12px]">
                  <div><span className="text-[#64748B] block">Eval ROC-AUC</span><b className="text-[#0F172A] tabular-nums">{ev.roc_auc.toFixed(4)}</b></div>
                  <div><span className="text-[#64748B] block">Eval PR-AUC</span><b className="text-[#0F172A] tabular-nums">{ev.pr_auc.toFixed(4)}</b></div>
                  <div><span className="text-[#64748B] block">Brier Score</span><b className="text-[#0F172A] tabular-nums">{ev.brier.toFixed(4)}</b></div>
                  <div><span className="text-[#64748B] block">Mean Pred vs Actual</span><b className="text-[#0F172A] tabular-nums">{fmtPct(ev.mean_pred)} / {fmtPct(ev.base_rate)}</b></div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A] mb-1">Cumulative Gains vs Random</div>
                  <EChart option={gainOpt} height={210} />
                </div>
                <div>
                  <div className="text-[12px] font-semibold text-[#0F172A] mb-1">Calibration &amp; Distribution Shift</div>
                  <EChart option={calOpt} height={210} />
                </div>
              </div>

              <div className="overflow-x-auto border border-[#E5E7EB] rounded-lg">
                <table className="w-full text-[11.5px]">
                  <thead className="bg-[#F8FAFC] text-[#64748B]">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Feature Set</th>
                      <th className="px-2 py-2 text-left font-medium">Model</th>
                      <th className="px-2 py-2 text-right font-medium">Exp. CV PR</th>
                      <th className="px-2 py-2 text-right font-medium">Eval ROC</th>
                      <th className="px-2 py-2 text-right font-medium">Eval PR</th>
                      <th className="px-3 py-2 text-right font-medium">Lift@10%</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {sales.model_comparison.map((r: any) => {
                      const active = r.feature_set === sales.selected_feature_set && r.model === sales.selected_model
                      return (
                        <tr key={`${r.feature_set}-${r.model}`} className={active ? 'bg-emerald-50/60 font-medium' : ''}>
                          <td className="px-3 py-1.5 text-[#475569]">{r.feature_set.replace('_', ' ')}</td>
                          <td className="px-2 py-1.5 text-[#0F172A]">{r.model}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{r.exp_cv_pr_auc.toFixed(4)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{r.eval_roc_auc.toFixed(4)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{r.eval_pr_auc.toFixed(4)}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">{r.eval_lift_at_10pct.toFixed(2)}×</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {section === 'fairness' && sales && (
            <>
              <div className="rounded-lg bg-emerald-50/70 border border-emerald-200/60 p-4">
                <h3 className="font-semibold text-[#065F46]">Demographic Feature Audit</h3>
                <p className="mt-1 text-[12.5px] text-[#065F46]">{fa.finding}</p>
                <p className="mt-1.5 text-[12px] text-[#047857]">
                  Active model uses only financial and relationship history: average balance, credit default flag, housing/personal loan flags, and prior campaign outcomes. Age, marital status, education, and occupation are excluded.
                </p>
              </div>

              <div className="space-y-3">
                <h3 className="font-semibold text-[#0F172A]">Excluded Variables &amp; Leakage Checks</h3>
                {Object.entries(sales.excluded_features).map(([k, v]) => (
                  <div key={k} className="flex items-start justify-between gap-4 border-b border-[#F1F5F9] pb-2.5 text-[12.5px]">
                    <span className="font-medium text-[#0F172A] shrink-0">{k}</span>
                    <span className="text-[#64748B] text-right">{String(v)}</span>
                  </div>
                ))}
                <div className="rounded-lg bg-[#F8FAFC] p-3.5 text-[12px] text-[#475569]">
                  <b>Post-call duration check:</b> Including call duration inflated Logistic Regression ROC-AUC to{' '}
                  <b>{sales.duration_leakage_audit.roc_auc.toFixed(4)}</b> (vs. <b>{ev.roc_auc.toFixed(4)}</b> pre-call). Excluded completely.
                  <br />
                  <b>Macroeconomic benchmark (separate dataset):</b> Adding linear rate indicators to <code className="text-[11.5px]">bank-additional-full.csv</code> lowered chronological ROC-AUC from{' '}
                  <b>{sales.bank_additional_macro_benchmark.no_macro.roc_auc.toFixed(3)}</b> to{' '}
                  <b>{sales.bank_additional_macro_benchmark.with_macro.roc_auc.toFixed(3)}</b> due to out-of-distribution Euribor shift.
                </div>
              </div>
            </>
          )}

          {section === 'policy' && policy && (
            <>
              <p className="text-[12.5px] text-[#475569]">{policy.overlay_disclaimer}</p>
              <div className="space-y-3">
                {policy.pillars.map((p: any) => (
                  <div key={p.right} className="border-b border-[#F1F5F9] pb-3">
                    <div className="font-semibold text-[#0F172A]">{p.right}</div>
                    <p className="mt-0.5 text-[12.5px] text-[#475569]">{p.bank360_control}</p>
                    <p className="mt-0.5 text-[11.5px] text-[#64748B]">Source: {p.source_status}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

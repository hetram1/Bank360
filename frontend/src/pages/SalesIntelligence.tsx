import React, { useMemo, useState } from 'react'
import { AlertTriangle, ShieldCheck } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Badge, KpiTile, SectionCard } from '../components/UI'
import { fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
}

export const SalesIntelligence: React.FC<Props> = ({ data }) => {
  const [fsFilter, setFsFilter] = useState<'all' | 'core' | 'core_plus_schedule'>('all')
  const cal = data.holdout_evaluation_calibrated
  const recal = data.holdout_recalibration_diagnostic
  const shift = data.distribution_shift
  const g10 = data.capacity_matched_gains.find((g: any) => g.capacity_pct === 10.0) || data.capacity_matched_gains[0]

  const gainsOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#0F2342',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
      formatter: (params: any) => {
        const idx = params[0].dataIndex
        const g = data.capacity_matched_gains[idx]
        return `<div style="font-weight:600;margin-bottom:4px">Capacity ${g.capacity_pct}% (${g.capacity_k.toLocaleString()} calls)</div>
          <div>Model conversions: <b>${g.model_conversions}</b> [95% CI: ${g.model_ci_95[0]}–${g.model_ci_95[1]}]</div>
          <div>Random baseline: <b>${g.random_mean_conversions}</b> [95% CI: ${g.random_ci_95[0]}–${g.random_ci_95[1]}]</div>
          <div>Incremental: <b>+${Math.round(g.incremental_conversions)}</b> &nbsp;|&nbsp; Lift: <b>${g.lift.toFixed(2)}×</b></div>`
      },
    },
    legend: { top: 0, left: 'center', textStyle: { fontSize: 11, color: '#475569' } },
    grid: { top: 48, right: 24, bottom: 38, left: 60 },
    xAxis: { type: 'category', name: 'Outreach Capacity %', nameLocation: 'middle', nameGap: 24, data: data.capacity_matched_gains.map((g: any) => `${g.capacity_pct}%`), axisLabel: { color: '#475569', fontSize: 11 } },
    yAxis: { type: 'value', name: 'Conversions', nameGap: 10, nameTextStyle: { color: '#64748B', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 11 } },
    series: [
      { name: `${data.selected_model} Captured`, type: 'line', smooth: true, symbolSize: 7, data: data.capacity_matched_gains.map((g: any) => g.model_conversions), lineStyle: { color: '#0F2342', width: 2.5 }, itemStyle: { color: '#0F2342' }, areaStyle: { color: 'rgba(15, 35, 66, 0.08)' } },
      { name: 'Untargeted Random (200 draws avg)', type: 'line', symbol: 'none', lineStyle: { color: '#94A3B8', width: 2, type: 'dashed' }, data: data.capacity_matched_gains.map((g: any) => g.random_mean_conversions) },
    ],
  }), [data])

  const calOpt = useMemo(() => ({
    tooltip: { trigger: 'item', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    legend: { top: 0, left: 'center', itemWidth: 12, textStyle: { fontSize: 10.5, color: '#475569' } },
    grid: { top: 48, right: 24, bottom: 42, left: 54 },
    xAxis: { type: 'value', name: 'Mean Predicted Probability', nameLocation: 'middle', nameGap: 26, min: 0, max: 0.9, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%`, color: '#475569', fontSize: 11 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
    yAxis: { type: 'value', name: 'Observed %', nameGap: 10, min: 0, max: 0.9, axisLabel: { formatter: (v: number) => `${Math.round(v * 100)}%`, color: '#475569', fontSize: 11 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
    series: [
      { name: 'Perfect Calibration', type: 'line', symbol: 'none', lineStyle: { color: '#94A3B8', type: 'dashed', width: 1.5 }, data: [[0, 0], [0.9, 0.9]] },
      { name: 'Wave-1 Score (Unshifted)', type: 'scatter', symbolSize: 10, itemStyle: { color: '#B45309' }, data: data.reliability_bins_calibrated.map((b: any) => [b.mean_pred, b.observed_rate]) },
      { name: 'Intercept-Recalibrated (Diag.)', type: 'line', smooth: false, symbolSize: 7, itemStyle: { color: '#0F766E' }, lineStyle: { color: '#0F766E', width: 2 }, data: recal.reliability_bins.map((b: any) => [b.mean_pred, b.observed_rate]) },
    ],
  }), [data, recal])

  const shapOpt = useMemo(() => {
    const items = data.global_shap.slice(0, 10)
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
      grid: { top: 14, right: 54, bottom: 40, left: 175 },
      xAxis: { type: 'value', name: 'Mean |SHAP| (log-odds)', nameLocation: 'middle', nameGap: 24, nameTextStyle: { color: '#64748B', fontSize: 10.5 }, axisLabel: { color: '#64748B', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
      yAxis: { type: 'category', inverse: true, data: items.map((s: any) => s.label), axisLabel: { color: '#1E293B', fontSize: 11 } },
      series: [{
        type: 'bar',
        barWidth: 16,
        data: items.map((s: any) => ({ value: s.mean_abs_shap, itemStyle: { color: '#1E3A5F', borderRadius: [0, 3, 3, 0] } })),
        label: { show: true, position: 'right', fontFamily: 'IBM Plex Mono', fontSize: 10.5, color: '#0F2342' },
      }],
    }
  }, [data])

  const modelsShown = data.model_comparison.filter((r: any) => fsFilter === 'all' || r.feature_set === fsFilter)
  const macro = data.bank_additional_macro_benchmark

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label="Selected Core Model" value={data.selected_model} sub={`Calibration: ${data.calibration_selected} (selected on Train CV PR-AUC)`} badge="Pre-Call Only" badgeTone="navy" accent="#0F2342" />
        <KpiTile label="Chronological Holdout PR-AUC" value={cal.pr_auc.toFixed(4)} sub={`ROC-AUC: ${cal.roc_auc.toFixed(4)} · Base rate: ${fmtPct(cal.base_rate)} (n=${fmtNum(cal.n)})`} badge="Untouched" badgeTone="teal" accent="#0F766E" />
        <KpiTile label="Precision & Lift @ 10%" value={`${fmtPct(g10.model_precision)}`} sub={`${g10.lift.toFixed(2)}× vs random · +${Math.round(g10.incremental_conversions)} extra conversions in ${fmtNum(g10.capacity_k)} calls`} accent="#B45309" />
        <KpiTile label="Duration Leakage Audit" value={`ROC ${data.duration_leakage_audit.roc_auc.toFixed(3)}`} sub={`Excluded post-call leakage (+${((data.duration_leakage_audit.roc_auc - cal.roc_auc) * 100).toFixed(1)} pts artificial boost)`} badge="Blocked" badgeTone="crimson" accent="#991B1B" />
      </div>

      {/* Distribution Shift Warning */}
      <div className="flex items-start gap-3 rounded-md border border-amber-300/70 bg-[#FFFBEB] px-4 py-3 text-[12.5px] text-[#92400E]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div>
          <span className="font-semibold">Severe Temporal Regime Shift Detected:</span>{' '}
          Training wave ({shift.train_wave.periods[0]} to {shift.train_wave.periods[1]}, n={fmtNum(shift.train_wave.records)}) had a{' '}
          <b>{fmtPct(shift.train_wave.base_rate)}</b> conversion rate and <b>{fmtPct(shift.train_wave.prior_contact_share)}</b> prior contacts,
          while holdout wave ({shift.holdout_wave.periods[0]} to {shift.holdout_wave.periods[1]}, n={fmtNum(shift.holdout_wave.records)}) shifted to{' '}
          <b>{fmtPct(shift.holdout_wave.base_rate)}</b> and <b>{fmtPct(shift.holdout_wave.prior_contact_share)}</b>. Raw scores under-predict Wave-2 levels
          (mean {fmtPct(cal.mean_pred)} vs {fmtPct(cal.base_rate)}) even though ranking lift remains strong. Logistic Regression also demonstrated
          superior linear extrapolation under shift (Test PR-AUC 0.5225, Lift@10% 2.51×) — reported candidly below.
        </div>
      </div>

      {/* Gains & Calibration */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <SectionCard title="Cumulative Gains: Model vs. Random Baseline" subtitle="Out-of-sample chronological holdout across outreach capacities (95% CI in tooltip).">
          <EChart option={gainsOpt} height={280} />
        </SectionCard>
        <SectionCard title="Calibration Reliability & Regime Recalibration" subtitle={`Wave-1 ECE ${cal.ece.toFixed(3)} / Brier ${cal.brier.toFixed(3)} vs. intercept-recalibrated diagnostic ECE ${recal.ece.toFixed(3)}.`}>
          <EChart option={calOpt} height={280} />
        </SectionCard>
      </div>

      {/* Model Comparison Table */}
      <SectionCard
        title="Model Comparison Matrix (Core vs. Schedule-Audited Features)"
        subtitle="Model selected strictly on Wave-1 5-fold CV PR-AUC — never peeking at holdout. Schedule features (month, day, contact) overfit Wave-1."
        right={
          <div className="flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11.5px]">
            {(['all', 'core', 'core_plus_schedule'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setFsFilter(k)}
                className={`rounded px-2.5 py-1 font-medium transition cursor-pointer ${fsFilter === k ? 'bg-[#0F2342] text-white' : 'text-slate-600 hover:text-[#0F2342]'}`}
              >
                {k === 'all' ? 'All (10)' : k === 'core' ? 'Core Pre-Call' : '+ Schedule Audit'}
              </button>
            ))}
          </div>
        }
        bodyClassName="p-0 overflow-x-auto"
      >
        <table className="w-full min-w-[900px] text-[12px]">
          <thead>
            <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
              <th className="px-4 py-2.5 text-left">Feature Set</th>
              <th className="px-3 py-2.5 text-left">Algorithm</th>
              <th className="px-3 py-2.5 text-right">Train CV PR</th>
              <th className="px-3 py-2.5 text-right">Holdout ROC</th>
              <th className="px-3 py-2.5 text-right">Holdout PR</th>
              <th className="px-3 py-2.5 text-right">Lift @ 10%</th>
              <th className="px-3 py-2.5 text-right">Lift @ 20%</th>
              <th className="px-3 py-2.5 text-right">Brier</th>
              <th className="px-4 py-2.5 text-right">Fit Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6]">
            {modelsShown.map((r: any) => {
              const isWinner = r.feature_set === 'core' && r.model === data.selected_model
              return (
                <tr key={`${r.feature_set}-${r.model}`} className={isWinner ? 'bg-[#ECFDF5]/60 font-medium' : 'hover:bg-[#F8FAFC]'}>
                  <td className="px-4 py-2.5">
                    <Badge tone={r.feature_set === 'core' ? 'navy' : 'amber'}>{r.feature_set === 'core' ? 'Core' : '+ Schedule'}</Badge>
                  </td>
                  <td className="px-3 py-2.5 text-[#0F2342]">
                    {r.model} {isWinner && <Badge tone="teal" className="ml-1">Selected</Badge>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.train_cv_pr_auc.toFixed(4)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.holdout_roc_auc.toFixed(4)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-[#0F2342]">{r.holdout_pr_auc.toFixed(4)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.holdout_lift_at_10pct.toFixed(2)}×</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.holdout_lift_at_20pct.toFixed(2)}×</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{r.holdout_brier.toFixed(4)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">{r.fit_seconds.toFixed(1)}s</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </SectionCard>

      {/* SHAP & Methodological Audits */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard title="Global Feature Importance (Exact TreeSHAP)" subtitle="Aggregated mean |SHAP| in log-odds on the 11,034 untouched holdout records." className="xl:col-span-7">
          <EChart option={shapOpt} height={270} />
        </SectionCard>

        <SectionCard title="Methodological & Leakage Audits" subtitle="Separating genuine pre-call value from common modeling pitfalls." className="xl:col-span-5" bodyClassName="space-y-3 p-5 text-[12px]">
          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="flex items-center gap-1.5 font-semibold text-[#0F2342]">
              <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
              Excluded Post-Call &amp; Regime Fields
            </div>
            <ul className="mt-1.5 space-y-1 text-[11.5px] text-slate-600">
              {Object.entries(data.excluded_features).map(([k, v]) => (
                <li key={k}><span className="font-mono font-semibold text-slate-800">{k}</span>: {String(v)}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="font-semibold text-[#0F2342]">Naive Random 80/20 Split vs. Chronological Holdout</div>
            <p className="mt-1 text-[11.5px] text-slate-600">
              Random split ROC-AUC: <b className="font-mono">{data.naive_random_split_diagnostic.roc_auc.toFixed(4)}</b> vs. chronological holdout:{' '}
              <b className="font-mono">{cal.roc_auc.toFixed(4)}</b>. Random splits blend 2008 &amp; 2010 regimes and overstate prospective deployment readiness.
            </p>
          </div>

          <div className="rounded-md border border-amber-200 bg-[#FFFBEB] p-3">
            <div className="font-semibold text-[#92400E]">Independent Macro Benchmark (bank-additional-full.csv)</div>
            <p className="mt-1 text-[11.5px] text-[#92400E]">
              Evaluated separately (never merged): adding macro rates (<code className="font-mono text-[10.5px]">euribor3m</code>, <code className="font-mono text-[10.5px]">emp.var.rate</code>, <code className="font-mono text-[10.5px]">nr.employed</code>) in a linear model
              collapsed chronological ROC-AUC from <b className="font-mono">{macro.no_macro.roc_auc.toFixed(3)}</b> →{' '}
              <b className="font-mono">{macro.with_macro.roc_auc.toFixed(3)}</b> due to out-of-distribution rate extrapolation (4.9% → 0.7% Euribor).
            </p>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

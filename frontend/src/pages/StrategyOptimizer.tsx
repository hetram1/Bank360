import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Info,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react'
import { EChart } from '../components/EChart'
import { Badge, KpiTile, LoadingPanel, SectionCard } from '../components/UI'
import { downloadReport, fetchJson, type OptimizePayload } from '../utils/api'
import { fmtEUR, fmtINR, fmtNum, fmtPct } from '../utils/format'

const DEFAULT_PAYLOAD: OptimizePayload = {
  num_rms: 8,
  working_days: 20,
  contacts_per_day: 25,
  campaign_budget_inr: 1_000_000,
  deposit_target_inr: 150_000_000,
  min_prob_mode: 'prior_adjusted_diag',
  skip_negative_ev: true,
  avg_deposit_inr: 200_000,
  holding_period_years: 1.5,
  use_ftp_model: true,
  loan_yield_pct: 9.19,
  slr_pct: 18.0,
  slr_yield_pct: 7.07,
  crr_pct: 4.0,
  deposit_cost_pct: 6.41,
  risk_ops_drag_pct: 0.50,
  direct_net_spread_pct: 1.50,
  outreach_cost_inr: 250,
  onboarding_cost_inr: 450,
  fixed_campaign_cost_inr: 50_000,
  differentiated_economics: false,
  rm_outreach_cost_inr: 350,
  assisted_outreach_cost_inr: 180,
  digital_outreach_cost_inr: 45,
  conversion_multiplier: 1.0,
  enforce_responsible_policy: true,
  require_explicit_consent: true,
  block_credit_stress: true,
  block_open_grievance: true,
  block_unknown_channel: true,
  enforce_fatigue_cap: true,
  max_campaign_contacts: 5,
  enforce_suitability_review_cap: true,
  suitability_review_capacity: 1200,
}

const PRESETS: Record<string, { label: string; patch: Partial<OptimizePayload> }> = {
  conservative: {
    label: 'Conservative',
    patch: {
      avg_deposit_inr: 150_000,
      holding_period_years: 1.0,
      deposit_cost_pct: 6.91,
      loan_yield_pct: 9.0,
      risk_ops_drag_pct: 0.6,
      outreach_cost_inr: 300,
      onboarding_cost_inr: 500,
      conversion_multiplier: 0.85,
    },
  },
  base: {
    label: 'Base (FY26)',
    patch: {
      avg_deposit_inr: 200_000,
      holding_period_years: 1.5,
      deposit_cost_pct: 6.41,
      loan_yield_pct: 9.19,
      risk_ops_drag_pct: 0.5,
      outreach_cost_inr: 250,
      onboarding_cost_inr: 450,
      conversion_multiplier: 1.0,
    },
  },
  optimistic: {
    label: 'Optimistic',
    patch: {
      avg_deposit_inr: 275_000,
      holding_period_years: 2.0,
      deposit_cost_pct: 6.0,
      loan_yield_pct: 9.35,
      risk_ops_drag_pct: 0.4,
      outreach_cost_inr: 210,
      onboarding_cost_inr: 400,
      conversion_multiplier: 1.15,
    },
  },
}

const SliderRow: React.FC<{
  label: string
  display: string
  value: number
  min: number
  max: number
  step: number
  hint?: string
  onChange: (v: number) => void
}> = ({ label, display, value, min, max, step, hint, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11.5px]">
      <span className="font-medium text-slate-700">{label}</span>
      <span className="font-mono font-semibold tabular-nums text-[#0F2342]">{display}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="bank-slider w-full"
    />
    {hint && <p className="text-[10.5px] text-slate-400 leading-tight">{hint}</p>}
  </div>
)

const ToggleRow: React.FC<{
  label: string
  checked: boolean
  sub?: string
  onChange: (v: boolean) => void
}> = ({ label, checked, sub, onChange }) => (
  <label className="flex items-start justify-between gap-3 cursor-pointer py-1">
    <div>
      <div className="text-[11.5px] font-medium text-slate-800">{label}</div>
      {sub && <div className="text-[10.5px] text-slate-400 leading-tight">{sub}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition cursor-pointer ${
        checked ? 'bg-[#0F2342]' : 'bg-slate-300'
      }`}
    >
      <span
        className={`block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  </label>
)

export const StrategyOptimizer: React.FC<{ policyPillars: any[] }> = ({ policyPillars }) => {
  const [cfg, setCfg] = useState<OptimizePayload>(DEFAULT_PAYLOAD)
  const [controlTab, setControlTab] = useState<'ops' | 'fin' | 'policy'>('ops')
  const [planTab, setPlanTab] = useState<'selected' | 'excluded'>('selected')
  const [preset, setPreset] = useState<string>('base')
  const [result, setResult] = useState<any | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)

  const update = useCallback(<K extends keyof OptimizePayload>(k: K, v: OptimizePayload[K]) => {
    setPreset('custom')
    setCfg((prev) => ({ ...prev, [k]: v }))
  }, [])

  useEffect(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      setBusy(true)
      setErr(null)
      fetchJson<any>('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg),
      })
        .then((res) => setResult(res))
        .catch((e) => setErr(String(e)))
        .finally(() => setBusy(false))
    }, 180)
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current)
    }
  }, [cfg])

  const handleExport = async (kind: 'pdf' | 'markdown' | 'json') => {
    setExporting(kind)
    try {
      const ext = kind === 'markdown' ? 'md' : kind
      await downloadReport(`/api/report/${kind}`, cfg, `bank360_decision_brief.${ext}`)
    } catch (e) {
      setErr(String(e))
    } finally {
      setExporting(null)
    }
  }

  const stratOpt = useMemo(() => {
    if (!result) return {}
    const st = result.strategies
    const keys = ['untargeted', 'propensity_ranking', 'responsible_optimal']
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: '#475569' } },
      grid: { top: 32, right: 20, bottom: 28, left: 68 },
      xAxis: { type: 'category', data: keys.map((k) => st[k].label.replace(' (Unconstrained)', '\n(Unconstrained)').replace(' & Responsible', '\n& Responsible')), axisLabel: { color: '#334155', fontSize: 10.5 } },
      yAxis: { type: 'value', name: '₹ Lakhs', nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10.5 } },
      series: [
        {
          name: 'Estimated Contribution (₹ L)',
          type: 'bar',
          barWidth: 34,
          data: keys.map((k, i) => ({
            value: +(st[k].estimated_contribution_inr / 1e5).toFixed(2),
            itemStyle: { color: i === 2 ? '#0F766E' : i === 1 ? '#1E3A5F' : '#94A3B8', borderRadius: [3, 3, 0, 0] },
          })),
          label: { show: true, position: 'top', formatter: (p: any) => `₹${p.value}L`, fontFamily: 'IBM Plex Mono', fontSize: 11, color: '#0F2342' },
        },
        {
          name: 'Campaign Spend (₹ L)',
          type: 'bar',
          barWidth: 22,
          data: keys.map((k) => +(st[k].campaign_expenditure_inr / 1e5).toFixed(2)),
          itemStyle: { color: '#D97706', borderRadius: [3, 3, 0, 0] },
        },
      ],
    }
  }, [result])

  const waterfallOpt = useMemo(() => {
    if (!result) return {}
    const o = result.strategies.responsible_optimal
    const gm = o.expected_gross_spread_margin_inr / 1e5
    const serv = o.incremental_servicing_cost_inr / 1e5
    const vc = o.variable_outreach_cost_inr / 1e5
    const fc = o.fixed_campaign_cost_inr / 1e5
    const net = o.estimated_contribution_inr / 1e5
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0F2342',
        borderWidth: 0,
        textStyle: { color: '#fff', fontSize: 12 },
        formatter: (params: any) => {
          const p = params[1]
          return `<b>${p.name}</b>: ₹${Number(p.value).toFixed(2)} L`
        },
      },
      grid: { top: 34, right: 20, bottom: 42, left: 56 },
      xAxis: { type: 'category', data: ['Gross Spread\nMargin', 'Onboarding\nServicing', 'Variable\nOutreach', 'Fixed\nCampaign', 'Est. Net\nContribution'], axisLabel: { color: '#334155', fontSize: 10 } },
      yAxis: { type: 'value', name: '₹ Lakhs', nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10.5 } },
      series: [
        {
          name: 'Base',
          type: 'bar',
          stack: 'wf',
          silent: true,
          itemStyle: { color: 'transparent' },
          data: [0, Math.max(0, gm - serv), Math.max(0, gm - serv - vc), Math.max(0, net), 0],
        },
        {
          name: 'Amount',
          type: 'bar',
          stack: 'wf',
          barWidth: 32,
          data: [
            { value: +gm.toFixed(2), itemStyle: { color: '#1E3A5F' } },
            { value: +serv.toFixed(2), itemStyle: { color: '#D97706' } },
            { value: +vc.toFixed(2), itemStyle: { color: '#B45309' } },
            { value: +fc.toFixed(2), itemStyle: { color: '#991B1B' } },
            { value: +net.toFixed(2), itemStyle: { color: net >= 0 ? '#0F766E' : '#991B1B' } },
          ],
          label: { show: true, position: 'top', formatter: (p: any) => `${Number(p.value).toFixed(1)}L`, fontFamily: 'IBM Plex Mono', fontSize: 10.5, color: '#0F2342' },
        },
      ],
    }
  }, [result])

  const tornadoOpt = useMemo(() => {
    if (!result || !result.sensitivity_tornado?.length) return {}
    const rows = result.sensitivity_tornado
    const baseL = +(rows[0].base_inr / 1e5).toFixed(2)
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0F2342',
        borderWidth: 0,
        textStyle: { color: '#fff', fontSize: 11.5 },
        formatter: (params: any) => {
          const i = params[0].dataIndex
          const r = rows[i]
          return `<b>${r.factor}</b><br/>Downside: <b>${fmtINR(r.downside_inr)}</b><br/>Base: <b>${fmtINR(r.base_inr)}</b><br/>Upside: <b>${fmtINR(r.upside_inr)}</b>`
        },
      },
      legend: { top: 0, left: 'center', textStyle: { fontSize: 10.5, color: '#475569' } },
      grid: { top: 44, right: 32, bottom: 40, left: 190 },
      xAxis: { type: 'value', splitNumber: 4, name: 'Est. Contribution (₹ L)', nameLocation: 'middle', nameGap: 26, axisLabel: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
      yAxis: { type: 'category', inverse: true, data: rows.map((r: any) => r.factor), axisLabel: { color: '#1E293B', fontSize: 10.5 } },
      series: [
        {
          name: 'Downside',
          type: 'bar',
          barGap: '-100%',
          barWidth: 14,
          data: rows.map((r: any) => +(r.downside_inr / 1e5).toFixed(2)),
          itemStyle: { color: '#991B1B', opacity: 0.75 },
        },
        {
          name: 'Upside',
          type: 'bar',
          barWidth: 14,
          data: rows.map((r: any) => +(r.upside_inr / 1e5).toFixed(2)),
          itemStyle: { color: '#0F766E', opacity: 0.85 },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#0F2342', width: 2 },
            label: { formatter: `Base ₹${baseL}L`, fontSize: 10, color: '#0F2342' },
            data: [{ xAxis: baseL }],
          },
        },
      ],
    }
  }, [result])

  const exclOpt = useMemo(() => {
    if (!result || !result.exclusions?.length) return {}
    const ex = result.exclusions
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 11.5 } },
      grid: { top: 10, right: 48, bottom: 24, left: 235 },
      xAxis: { type: 'value', splitNumber: 4, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      yAxis: { type: 'category', inverse: true, data: ex.map((e: any) => e.label.replace(' (hypothetical overlay)', ' (hyp.)').replace(' (hypothetical)', ' (hyp.)').replace(' — never treated as approval', '')), axisLabel: { color: '#334155', fontSize: 10.5, width: 225, overflow: 'truncate' } },
      series: [{
        type: 'bar',
        barWidth: 13,
        data: ex.map((e: any) => ({ value: e.count, itemStyle: { color: e.code.includes('CONSENT') || e.code.includes('STRESS') || e.code.includes('GRIEVANCE') ? '#991B1B' : '#64748B', borderRadius: [0, 2, 2, 0] } })),
        label: { show: true, position: 'right', fontFamily: 'IBM Plex Mono', fontSize: 10.5, color: '#0F2342' },
      }],
    }
  }, [result])

  const opt = result?.strategies?.responsible_optimal
  const cor = result?.cost_of_responsibility
  const rev = result?.reverse_plan
  const cap = result?.capacity

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[316px_1fr] items-start">
      {/* LEFT: Virtual Bank Manager Control Console */}
      <aside className="xl:sticky xl:top-20 rounded-md border border-[#E2E8F0] bg-white overflow-hidden">
        <div className="bg-[#0F2342] px-4 py-3.5 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-amber-400" />
            <div>
              <div className="text-[13px] font-semibold leading-tight">Virtual Bank Manager</div>
              <div className="text-[10.5px] text-slate-300">Live constraints · HiGHS optimization</div>
            </div>
          </div>
          {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-400 border-t-transparent" />}
        </div>

        {/* Scenario Presets */}
        <div className="border-b border-[#EEF2F6] bg-[#F8FAFC] px-4 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500 mb-1.5">Scenario Presets</div>
          <div className="grid grid-cols-3 gap-1.5">
            {Object.entries(PRESETS).map(([k, p]) => (
              <button
                key={k}
                onClick={() => { setPreset(k); setCfg((prev) => ({ ...prev, ...p.patch })) }}
                className={`rounded border px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                  preset === k
                    ? 'border-[#0F2342] bg-[#0F2342] text-white'
                    : 'border-[#CBD5E1] bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Control Section Tabs */}
        <div className="grid grid-cols-3 border-b border-[#EEF2F6] text-[11.5px] font-semibold">
          {([
            ['ops', 'Operations'],
            ['fin', 'Financials'],
            ['policy', 'Policy & Ethics'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setControlTab(id)}
              className={`py-2.5 transition cursor-pointer border-b-2 ${
                controlTab === id
                  ? 'border-amber-600 text-[#0F2342] bg-white'
                  : 'border-transparent text-slate-500 bg-[#F8FAFC] hover:text-[#0F2342]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="p-4 space-y-4 max-h-[68vh] overflow-y-auto">
          {controlTab === 'ops' && (
            <>
              <SliderRow label="Relationship Managers" display={`${cfg.num_rms} RMs`} value={cfg.num_rms} min={0} max={25} step={1} onChange={(v) => update('num_rms', v)} />
              <SliderRow label="Working Days" display={`${cfg.working_days} days`} value={cfg.working_days} min={1} max={30} step={1} onChange={(v) => update('working_days', v)} />
              <SliderRow label="Daily Contact Capacity / RM" display={`${cfg.contacts_per_day}/day`} value={cfg.contacts_per_day} min={5} max={60} step={1} hint={`Raw RM capacity: ${(cfg.num_rms * cfg.working_days * cfg.contacts_per_day).toLocaleString()} contacts`} onChange={(v) => update('contacts_per_day', v)} />
              <SliderRow label="Campaign Budget (₹)" display={fmtINR(cfg.campaign_budget_inr)} value={cfg.campaign_budget_inr} min={0} max={3_000_000} step={25_000} onChange={(v) => update('campaign_budget_inr', v)} />
              <SliderRow label="Deposit Mobilization Target" display={fmtINR(cfg.deposit_target_inr)} value={cfg.deposit_target_inr} min={0} max={500_000_000} step={5_000_000} onChange={(v) => update('deposit_target_inr', v)} />

              <div className="border-t border-[#EEF2F6] pt-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">Probability Calibration Mode</div>
                <div className="space-y-1.5 text-[11.5px]">
                  <label className="flex items-start gap-2 rounded border border-[#E2E8F0] p-2 cursor-pointer hover:bg-[#F8FAFC]">
                    <input type="radio" checked={cfg.min_prob_mode === 'prior_adjusted_diag'} onChange={() => update('min_prob_mode', 'prior_adjusted_diag')} className="mt-0.5" />
                    <div>
                      <div className="font-semibold text-[#0F2342]">Wave-2 Recalibrated (Diagnostic)</div>
                      <div className="text-[10.5px] text-slate-500">Intercept-shifted to Wave-2 mean (27.4%) for regime-matched planning.</div>
                    </div>
                  </label>
                  <label className="flex items-start gap-2 rounded border border-[#E2E8F0] p-2 cursor-pointer hover:bg-[#F8FAFC]">
                    <input type="radio" checked={cfg.min_prob_mode === 'calibrated'} onChange={() => update('min_prob_mode', 'calibrated')} className="mt-0.5" />
                    <div>
                      <div className="font-semibold text-[#0F2342]">Wave-1 Raw Calibrated (Conservative)</div>
                      <div className="text-[10.5px] text-slate-500">Unshifted Wave-1 scores (mean ~14.8% vs 27.4% actual).</div>
                    </div>
                  </label>
                </div>
                <ToggleRow
                  label="Pause Negative-Contribution Leads"
                  sub="Exclude leads with expected contribution ≤ ₹0 instead of blindly filling capacity."
                  checked={cfg.skip_negative_ev}
                  onChange={(v) => update('skip_negative_ev', v)}
                />
              </div>
            </>
          )}

          {controlTab === 'fin' && (
            <>
              <div className="rounded border border-amber-200 bg-[#FFFBEB] px-3 py-2 text-[10.5px] text-[#92400E]">
                All INR amounts are <b>hypothetical scenario assumptions</b> (UCI data has no deposit sizes). Yields/costs default to ICICI FY26 standalone MD&amp;A disclosures as Indian context only.
              </div>
              <SliderRow label="Avg Assumed Deposit Ticket" display={fmtINR(cfg.avg_deposit_inr)} value={cfg.avg_deposit_inr} min={50_000} max={1_000_000} step={25_000} onChange={(v) => update('avg_deposit_inr', v)} />
              <SliderRow label="Effective Retention Period (T)" display={`${cfg.holding_period_years.toFixed(2)} yrs`} value={cfg.holding_period_years} min={0.5} max={5.0} step={0.25} onChange={(v) => update('holding_period_years', v)} />
              <SliderRow label="Conversion Stress Multiplier" display={`${cfg.conversion_multiplier.toFixed(2)}×`} value={cfg.conversion_multiplier} min={0.4} max={1.5} step={0.05} onChange={(v) => update('conversion_multiplier', v)} />

              <div className="border-t border-[#EEF2F6] pt-3 space-y-3">
                <ToggleRow label="Use FTP Reserve-Adjusted Model" sub="Deducts SLR & CRR drag before computing deployable loan yield." checked={cfg.use_ftp_model} onChange={(v) => update('use_ftp_model', v)} />
                {cfg.use_ftp_model ? (
                  <>
                    <SliderRow label="Loan / Advances Yield" display={`${cfg.loan_yield_pct.toFixed(2)}%`} value={cfg.loan_yield_pct} min={6} max={14} step={0.05} onChange={(v) => update('loan_yield_pct', v)} />
                    <SliderRow label="Term Deposit Cost" display={`${cfg.deposit_cost_pct.toFixed(2)}%`} value={cfg.deposit_cost_pct} min={4} max={9.5} step={0.05} onChange={(v) => update('deposit_cost_pct', v)} />
                    <SliderRow label="SLR Reserve % / Yield" display={`${cfg.slr_pct.toFixed(0)}% @ ${cfg.slr_yield_pct.toFixed(2)}%`} value={cfg.slr_pct} min={0} max={30} step={1} onChange={(v) => update('slr_pct', v)} />
                    <SliderRow label="CRR Cash Reserve (0% yield)" display={`${cfg.crr_pct.toFixed(1)}%`} value={cfg.crr_pct} min={0} max={10} step={0.5} onChange={(v) => update('crr_pct', v)} />
                    <SliderRow label="Credit / Ops / Pre-closure Drag" display={`${Math.round(cfg.risk_ops_drag_pct * 100)} bps`} value={cfg.risk_ops_drag_pct} min={0} max={2.0} step={0.05} onChange={(v) => update('risk_ops_drag_pct', v)} />
                  </>
                ) : (
                  <SliderRow label="Direct Annual Net Spread" display={`${cfg.direct_net_spread_pct.toFixed(2)}%`} value={cfg.direct_net_spread_pct} min={-1} max={5} step={0.1} onChange={(v) => update('direct_net_spread_pct', v)} />
                )}
              </div>

              <div className="border-t border-[#EEF2F6] pt-3 space-y-3">
                <ToggleRow
                  label="Illustrative Tiered Scenario Economics"
                  sub="Hypothetical balance-band ticket multipliers & channel costs (activates heterogeneous MILP knapsack)."
                  checked={cfg.differentiated_economics}
                  onChange={(v) => update('differentiated_economics', v)}
                />
                {!cfg.differentiated_economics ? (
                  <SliderRow label="Uniform Outreach Cost / Call" display={fmtINR(cfg.outreach_cost_inr, false)} value={cfg.outreach_cost_inr} min={0} max={1000} step={10} onChange={(v) => update('outreach_cost_inr', v)} />
                ) : (
                  <>
                    <SliderRow label="High-Touch RM Cost" display={fmtINR(cfg.rm_outreach_cost_inr, false)} value={cfg.rm_outreach_cost_inr} min={50} max={1000} step={10} onChange={(v) => update('rm_outreach_cost_inr', v)} />
                    <SliderRow label="Assisted Phone Cost" display={fmtINR(cfg.assisted_outreach_cost_inr, false)} value={cfg.assisted_outreach_cost_inr} min={20} max={600} step={10} onChange={(v) => update('assisted_outreach_cost_inr', v)} />
                    <SliderRow label="Digital Nudge Cost" display={fmtINR(cfg.digital_outreach_cost_inr, false)} value={cfg.digital_outreach_cost_inr} min={5} max={200} step={5} onChange={(v) => update('digital_outreach_cost_inr', v)} />
                  </>
                )}
                <SliderRow label="Onboarding Cost / Conversion" display={fmtINR(cfg.onboarding_cost_inr, false)} value={cfg.onboarding_cost_inr} min={0} max={2000} step={25} onChange={(v) => update('onboarding_cost_inr', v)} />
                <SliderRow label="Fixed Campaign Cost" display={fmtINR(cfg.fixed_campaign_cost_inr)} value={cfg.fixed_campaign_cost_inr} min={0} max={300_000} step={5_000} onChange={(v) => update('fixed_campaign_cost_inr', v)} />
              </div>
            </>
          )}

          {controlTab === 'policy' && (
            <>
              <div className="rounded border border-[#0F2342]/20 bg-[#F8FAFC] px-3 py-2 text-[10.5px] text-slate-600">
                <b>Hypothetical RBI Charter Overlay:</b> Consent, DNC, and grievance flags are synthetically seeded for governance demonstration — NEVER real customer authorization.
              </div>
              <ToggleRow label="Enforce Responsible Banking Policy" checked={cfg.enforce_responsible_policy} onChange={(v) => update('enforce_responsible_policy', v)} />
              <div className={cfg.enforce_responsible_policy ? 'space-y-2.5 pl-1 border-l-2 border-[#0F2342]/15' : 'space-y-2.5 opacity-45 pointer-events-none'}>
                <ToggleRow label="Require Explicit Consent" sub="Missing consent is strictly blocked (missing ≠ approval)." checked={cfg.require_explicit_consent} onChange={(v) => update('require_explicit_consent', v)} />
                <ToggleRow label="Shield Credit-Stress / Neg. Balance" sub="Blocks observed default='yes' or balance < €0." checked={cfg.block_credit_stress} onChange={(v) => update('block_credit_stress', v)} />
                <ToggleRow label="Hold Open Grievances & Cooling-Off" sub="Simulated complaint / 30-day pause." checked={cfg.block_open_grievance} onChange={(v) => update('block_open_grievance', v)} />
                <ToggleRow label="Block Unverified Contact Channel" sub="Excludes observed contact='unknown'." checked={cfg.block_unknown_channel} onChange={(v) => update('block_unknown_channel', v)} />
                <ToggleRow label="Enforce Contact Fatigue Cap" checked={cfg.enforce_fatigue_cap} onChange={(v) => update('enforce_fatigue_cap', v)} />
                {cfg.enforce_fatigue_cap && (
                  <SliderRow label="Max Wave Attempts Allowed" display={`${cfg.max_campaign_contacts} calls`} value={cfg.max_campaign_contacts} min={1} max={12} step={1} onChange={(v) => update('max_campaign_contacts', v)} />
                )}
                <ToggleRow label="Cap Suitability Review Queue" sub="Applies to borrowers, 75+, missing education, repeat declines." checked={cfg.enforce_suitability_review_cap} onChange={(v) => update('enforce_suitability_review_cap', v)} />
                {cfg.enforce_suitability_review_cap && (
                  <SliderRow label="Review Officer Queue Capacity" display={fmtNum(cfg.suitability_review_capacity)} value={cfg.suitability_review_capacity} min={0} max={4000} step={100} onChange={(v) => update('suitability_review_capacity', v)} />
                )}
              </div>

              <div className="border-t border-[#EEF2F6] pt-3 space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">RBI Charter Alignment</div>
                {policyPillars.map((p: any) => (
                  <div key={p.right} className="rounded border border-[#EEF2F6] bg-[#F8FAFC] p-2 text-[10.5px]">
                    <div className="font-semibold text-[#0F2342]">{p.right}</div>
                    <div className="text-slate-500 mt-0.5">{p.bank360_control}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Report Export Bar */}
        <div className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500 mb-2">Export Live Decision Brief</div>
          <div className="grid grid-cols-3 gap-1.5">
            <button disabled={!!exporting} onClick={() => handleExport('pdf')} className="inline-flex items-center justify-center gap-1 rounded bg-[#0F2342] px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1E3A5F] disabled:opacity-50 cursor-pointer">
              <Download className="h-3.5 w-3.5" /> {exporting === 'pdf' ? '…' : 'PDF'}
            </button>
            <button disabled={!!exporting} onClick={() => handleExport('markdown')} className="inline-flex items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-[11px] font-medium text-[#0F2342] hover:bg-slate-50 disabled:opacity-50 cursor-pointer">
              <FileText className="h-3.5 w-3.5" /> MD
            </button>
            <button disabled={!!exporting} onClick={() => handleExport('json')} className="inline-flex items-center justify-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-1.5 text-[11px] font-medium text-[#0F2342] hover:bg-slate-50 disabled:opacity-50 cursor-pointer">
              <FileJson className="h-3.5 w-3.5" /> JSON
            </button>
          </div>
        </div>
      </aside>

      {/* RIGHT: Live Analytical Workspace */}
      <div className="min-w-0 space-y-5">
        {err && (
          <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-red-800">{err}</div>
        )}

        {!result ? (
          <LoadingPanel label="Solving HiGHS optimization & financial stress tests…" />
        ) : (
          <>
            {/* Top KPI Row */}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <KpiTile
                label="Selected Contacts"
                value={`${fmtNum(opt.contacts_selected)} / ${fmtNum(cap.raw_rm_capacity)}`}
                sub={`Eligible pool: ${fmtNum(cap.eligible_pool)} · Capacity util: ${cap.utilization_pct.toFixed(1)}% · Budget util: ${cap.budget_utilization_pct.toFixed(1)}%`}
                badge={result.solver_status.includes('optimal') ? 'Optimal' : result.solver_status}
                badgeTone="navy"
                accent="#0F2342"
              />
              <KpiTile
                label="Expected Deposit Mob."
                value={fmtINR(opt.expected_deposit_mobilization_inr)}
                sub={`Liability (not profit!) · ${opt.expected_conversions.toFixed(1)} exp. conv. · Target ${fmtINR(opt.target_deposit_inr)}`}
                badge={opt.target_achieved ? 'Target Met' : 'Shortfall'}
                badgeTone={opt.target_achieved ? 'teal' : 'crimson'}
                accent={opt.target_achieved ? '#0F766E' : '#991B1B'}
              />
              <KpiTile
                label="Est. Scenario Contribution"
                value={fmtINR(opt.estimated_contribution_inr)}
                sub={`Net spread ${opt.spread_breakdown.annual_net_spread_pct.toFixed(2)}% p.a. · ROI ${opt.scenario_roi_pct !== null ? `${opt.scenario_roi_pct.toFixed(1)}%` : '—'} · CAC ${fmtINR(opt.cost_per_conversion_inr)}`}
                badge={opt.estimated_contribution_inr >= 0 ? 'Positive' : 'Negative'}
                badgeTone={opt.estimated_contribution_inr >= 0 ? 'teal' : 'crimson'}
                accent="#B45309"
              />
            </div>

            {/* Analytical Notes: Uniform Economics Honesty + Cost of Responsibility + Reverse Plan */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F2342]">
                    <ShieldCheck className="h-4 w-4 text-[#0F766E]" />
                    Cost of Responsible Banking
                  </span>
                  <Badge tone={cor.contribution_delta_inr < 0 ? 'amber' : 'teal'}>
                    {fmtINR(cor.contribution_delta_inr)}
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-slate-600">
                  Policy rules blocked <b>{fmtNum(cor.leads_blocked_by_policy)}</b> records from outreach ({cor.conversions_delta >= 0 ? '+' : ''}{cor.conversions_delta.toFixed(1)} conv. delta vs. unrestricted optimum of {fmtINR(cor.unrestricted_optimal_contribution_inr)}). Protecting customer rights is surfaced explicitly, never hidden.
                </p>
              </div>

              <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#0F2342]">
                    <TrendingUp className="h-4 w-4 text-amber-700" />
                    Reverse Planning for Target
                  </span>
                  <Badge tone={rev.achievable ? 'teal' : 'crimson'}>
                    {rev.achievable ? 'Feasible' : 'Pool-Limited'}
                  </Badge>
                </div>
                <p className="mt-1.5 text-[11.5px] leading-snug text-slate-600">
                  {rev.achievable ? (
                    <>To mobilize <b>{fmtINR(opt.target_deposit_inr)}</b>, minimum feasible outreach is <b>{fmtNum(rev.required_contacts)} contacts</b> (<b>{rev.required_rms} RMs</b>) and <b>{fmtINR(rev.required_budget_inr)}</b> budget under active policy limits.</>
                  ) : (
                    rev.reason
                  )}
                </p>
              </div>
            </div>

            {result.uniform_equivalence_note && (
              <div className="flex items-start gap-2.5 rounded-md border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-[11.5px] text-[#1E3A5F]">
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#2B5486]" />
                <span>{result.uniform_equivalence_note}</span>
              </div>
            )}

            {result.binding_constraints?.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-[#FFFBEB] px-4 py-2.5 text-[11.5px] text-[#92400E]">
                <div className="flex items-center gap-1.5 font-semibold mb-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Binding Constraints Detected
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {result.binding_constraints.map((b: string) => <li key={b}>{b}</li>)}
                </ul>
              </div>
            )}

            {/* 3-Strategy Comparison */}
            <SectionCard
              title="Three-Strategy Comparison (Identical Population & Assumptions)"
              subtitle={`Active probability basis: ${result.prob_mode_note}`}
              bodyClassName="space-y-4 p-5"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                      <th className="px-2.5 py-2 text-left">Strategy</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Calls</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Exp.</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Hist.</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Deposits</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Spend</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Contrib.</th>
                      <th className="px-2.5 py-2 text-right whitespace-nowrap">ROI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {(['untargeted', 'propensity_ranking', 'responsible_optimal'] as const).map((k) => {
                      const s = result.strategies[k]
                      const isBest = k === 'responsible_optimal'
                      return (
                        <tr key={k} className={isBest ? 'bg-[#ECFDF5]/60 font-semibold' : ''}>
                          <td className="px-2.5 py-2.5 text-[#0F2342] max-w-[215px]">
                            <div>{s.label}</div>
                            <div className="text-[10px] font-normal leading-tight text-slate-500">{s.description}</div>
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">{fmtNum(s.contacts_selected)}</td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">{s.expected_conversions.toFixed(0)}</td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">{fmtNum(s.observed_historical_conversions)}</td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">{fmtINR(s.expected_deposit_mobilization_inr)}</td>
                          <td className="px-2 py-2.5 text-right font-mono tabular-nums text-amber-800 whitespace-nowrap">{fmtINR(s.campaign_expenditure_inr)}</td>
                          <td className={`px-2 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${s.estimated_contribution_inr >= 0 ? 'text-[#0F766E]' : 'text-[#991B1B]'}`}>
                            {fmtINR(s.estimated_contribution_inr)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">{s.scenario_roi_pct !== null ? `${s.scenario_roi_pct.toFixed(0)}%` : '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <EChart option={stratOpt} height={240} />
            </SectionCard>

            {/* Financial Waterfall + Sensitivity Tornado */}
            <div className="grid grid-cols-1 gap-5">
              <SectionCard
                title="FTP Scenario Contribution Waterfall"
                subtitle={`FTP credit ${opt.spread_breakdown.effective_ftp_credit_pct.toFixed(2)}% − Deposit ${opt.spread_breakdown.deposit_cost_pct.toFixed(2)}% − Risk/Ops ${opt.spread_breakdown.risk_ops_drag_pct.toFixed(2)}% = ${opt.spread_breakdown.annual_net_spread_pct.toFixed(2)}% p.a.`}
              >
                <EChart option={waterfallOpt} height={240} />
                <div className="mt-2 text-[10.5px] text-slate-500">{opt.accounting_notes}</div>
              </SectionCard>

              <SectionCard
                title="Sensitivity & Stress Testing (Tornado)"
                subtitle="Single-factor downside vs. upside impact on estimated contribution (₹ L)."
              >
                <EChart option={tornadoOpt} height={250} />
              </SectionCard>
            </div>

            {/* Segment Allocation + Exclusions */}
            <div className="grid grid-cols-1 gap-5">
              <SectionCard title="Optimal Allocation by Segment" subtitle="How capacity distributes across eligible segments." bodyClassName="p-0 overflow-x-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                      <th className="px-4 py-2 text-left">Segment</th>
                      <th className="px-3 py-2 text-right">Calls</th>
                      <th className="px-3 py-2 text-right">Share</th>
                      <th className="px-3 py-2 text-right">Avg Prob.</th>
                      <th className="px-3 py-2 text-right">Exp. Deposit</th>
                      <th className="px-4 py-2 text-right">Contrib.*</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {result.segment_allocation.length === 0 ? (
                      <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">Zero leads selected under active constraints.</td></tr>
                    ) : result.segment_allocation.map((s: any) => (
                      <tr key={s.segment}>
                        <td className="px-4 py-2 font-medium text-[#0F2342]">
                          {s.segment}
                          <div className="text-[10.5px] font-normal text-slate-400">{s.primary_channel}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtNum(s.contacts)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">{s.share_pct}%</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtPct(s.avg_prob, 1)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{fmtINR(s.expected_deposit_inr)}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-[#0F766E]">{fmtINR(s.contribution_before_fixed_inr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="border-t border-[#EEF2F6] px-4 py-2 text-[10.5px] text-slate-400">*Contribution before fixed campaign cost ({fmtINR(cfg.fixed_campaign_cost_inr)}).</div>
              </SectionCard>

              <SectionCard title="Why Opportunities Were Excluded" subtitle="Exact primary exclusion counts across the 11,034 holdout pool.">
                {result.exclusions?.length > 0 ? (
                  <EChart option={exclOpt} height={240} />
                ) : (
                  <div className="flex h-40 items-center justify-center text-[12px] text-slate-400">No leads excluded.</div>
                )}
              </SectionCard>
            </div>

            {/* Actionable Campaign Plan Preview */}
            <SectionCard
              title="Campaign Action Plan"
              subtitle="Inspect top prioritized leads or highest-propensity leads paused by policy/economics."
              right={
                <div className="flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-[11.5px]">
                  <button onClick={() => setPlanTab('selected')} className={`rounded px-2.5 py-1 font-medium cursor-pointer ${planTab === 'selected' ? 'bg-[#0F2342] text-white' : 'text-slate-600'}`}>
                    Selected Priority ({result.selected_preview.length} shown)
                  </button>
                  <button onClick={() => setPlanTab('excluded')} className={`rounded px-2.5 py-1 font-medium cursor-pointer ${planTab === 'excluded' ? 'bg-[#991B1B] text-white' : 'text-slate-600'}`}>
                    Excluded High-Score ({result.excluded_high_score_preview.length})
                  </button>
                </div>
              }
              bodyClassName="p-0 overflow-x-auto"
            >
              {planTab === 'selected' ? (
                <table className="w-full text-[11.5px]">
                  <thead>
                    <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                      <th className="px-3 py-2 text-left">Lead</th>
                      <th className="px-2 py-2 text-left">Segment / Channel</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Bal. (€)</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Prob.</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Deposit</th>
                      <th className="px-2 py-2 text-right whitespace-nowrap">Exp. EV</th>
                      <th className="px-3 py-2 text-left whitespace-nowrap">Review / Consent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {result.selected_preview.slice(0, 25).map((r: any) => (
                      <tr key={r.row_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2 font-mono text-[11px] text-[#0F2342] whitespace-nowrap">#{r.row_id}</td>
                        <td className="px-2 py-2">
                          <div className="font-medium text-slate-800">{r.segment}</div>
                          <div className="text-[10px] text-slate-400">{r.channel} · {fmtINR(r.outreach_cost_inr, false)}</div>
                        </td>
                        <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">{fmtEUR(r.balance_eur)}</td>
                        <td className="px-2 py-2 text-right font-mono font-semibold text-[#0F2342] whitespace-nowrap">{fmtPct(r.prob_used, 1)}</td>
                        <td className="px-2 py-2 text-right font-mono text-slate-600 whitespace-nowrap">{fmtINR(r.assumed_deposit_inr)}</td>
                        <td className="px-2 py-2 text-right font-mono font-semibold text-[#0F766E] whitespace-nowrap">{fmtINR(r.expected_contribution_inr, false)}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1 whitespace-nowrap">
                            {r.requires_review ? <Badge tone="amber">Review</Badge> : <Badge tone="teal"><CheckCircle2 className="h-3 w-3" /> Std</Badge>}
                            <Badge tone="slate">{r.consent_status_hyp}</Badge>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="w-full min-w-[760px] text-[12px]">
                  <thead>
                    <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                      <th className="px-4 py-2 text-left">Lead</th>
                      <th className="px-3 py-2 text-left">Segment</th>
                      <th className="px-3 py-2 text-right">Bal. (€)</th>
                      <th className="px-3 py-2 text-right">Prob.</th>
                      <th className="px-3 py-2 text-right">Hyp. EV</th>
                      <th className="px-4 py-2 text-left">Primary Exclusion Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2F6]">
                    {result.excluded_high_score_preview.slice(0, 25).map((r: any) => (
                      <tr key={r.row_id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-2 font-mono text-[11.5px] text-[#0F2342]">#{r.row_id}</td>
                        <td className="px-3 py-2 text-slate-800">{r.segment}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700">{fmtEUR(r.balance_eur)}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-[#0F2342]">{fmtPct(r.prob_used, 1)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{fmtINR(r.expected_contribution_inr, false)}</td>
                        <td className="px-4 py-2">
                          <Badge tone={r.exclusion_code.includes('CONSENT') || r.exclusion_code.includes('STRESS') || r.exclusion_code.includes('GRIEVANCE') ? 'crimson' : 'amber'}>
                            {r.exclusion_label}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </SectionCard>
          </>
        )}
      </div>
    </div>
  )
}

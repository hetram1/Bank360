import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Download, RotateCcw, ShieldCheck } from 'lucide-react'
import { EChart } from '../components/EChart'
import { MetricStat, PageLoader, Panel, Pill, ToggleSwitch } from '../components/UI'
import { downloadReport, fetchJson, type OptimizePayload } from '../utils/api'
import { fmtEUR, fmtINR, fmtNum, fmtPct } from '../utils/format'

const DEFAULT_CFG: OptimizePayload = {
  num_rms: 8,
  working_days: 20,
  contacts_per_day: 25,
  campaign_budget_inr: 1_500_000,
  deposit_target_inr: 80_000_000,
  min_prob_mode: 'calibrated',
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
  outreach_cost_inr: 350,
  onboarding_cost_inr: 650,
  fixed_campaign_cost_inr: 100_000,
  differentiated_economics: false,
  rm_outreach_cost_inr: 450,
  assisted_outreach_cost_inr: 220,
  digital_outreach_cost_inr: 60,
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
      outreach_cost_inr: 450,
      onboarding_cost_inr: 750,
      conversion_multiplier: 0.80,
    },
  },
  base: {
    label: 'Base case',
    patch: {
      avg_deposit_inr: 200_000,
      holding_period_years: 1.5,
      deposit_cost_pct: 6.41,
      loan_yield_pct: 9.19,
      risk_ops_drag_pct: 0.5,
      outreach_cost_inr: 350,
      onboarding_cost_inr: 650,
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
      outreach_cost_inr: 280,
      onboarding_cost_inr: 550,
      conversion_multiplier: 1.15,
    },
  },
}

const NumField: React.FC<{
  label: string
  unit?: string
  value: number
  min?: number
  max?: number
  step?: number
  scale?: number
  onChange: (raw: number) => void
}> = ({ label, unit, value, min = 0, max, step = 1, scale = 1, onChange }) => {
  const display = scale === 1 ? value : +(value / scale).toFixed(2)
  return (
    <label className="block">
      <div className="flex items-center justify-between text-[12px] font-medium text-[#475569] mb-1">
        <span>{label}</span>
        {unit && <span className="text-[11px] text-[#94A3B8]">{unit}</span>}
      </div>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={display}
        onChange={(e) => {
          const parsed = parseFloat(e.target.value)
          if (!Number.isNaN(parsed)) onChange(Math.max(min, parsed) * scale)
        }}
        className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-[13.5px] font-medium tabular-nums text-[#0F172A] outline-none transition focus:border-[#047857] focus:ring-2 focus:ring-emerald-500/15"
      />
    </label>
  )
}

export const CampaignPlanner: React.FC = () => {
  const [cfg, setCfg] = useState<OptimizePayload>(DEFAULT_CFG)
  const [preset, setPreset] = useState<string>('base')
  const [showFin, setShowFin] = useState(false)
  const [showPolicy, setShowPolicy] = useState(false)
  const [showMoreCharts, setShowMoreCharts] = useState(false)
  const [planTab, setPlanTab] = useState<'selected' | 'excluded'>('selected')
  const [planFilter, setPlanFilter] = useState<'all' | 'ready' | 'review'>('all')
  const [planPage, setPlanPage] = useState<number>(0)
  const PLAN_PAGE_SIZE = 15
  const [res, setRes] = useState<any | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const timerRef = useRef<number | null>(null)

  const setField = useCallback(<K extends keyof OptimizePayload>(k: K, v: OptimizePayload[K]) => {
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
        .then(setRes)
        .catch((e) => setErr(String(e)))
        .finally(() => setBusy(false))
    }, 180)
    return () => { if (timerRef.current) window.clearTimeout(timerRef.current) }
  }, [cfg])

  const handleExport = async () => {
    setExporting(true)
    try {
      await downloadReport('/api/report/pdf', cfg, 'bank360_campaign_report.pdf')
    } catch (e) {
      setErr(String(e))
    } finally {
      setExporting(false)
    }
  }

  const contribOpt = useMemo(() => {
    if (!res) return {}
    const o = res.strategies.responsible_optimal
    const gm = o.expected_gross_spread_margin_inr / 1e5
    const serv = o.incremental_servicing_cost_inr / 1e5
    const vc = o.variable_outreach_cost_inr / 1e5
    const fc = o.fixed_campaign_cost_inr / 1e5
    const net = o.estimated_contribution_inr / 1e5
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0F172A',
        borderWidth: 0,
        textStyle: { color: '#fff', fontSize: 12 },
        formatter: (params: any) => `${params[1].name}: <b>₹${Number(params[1].value).toFixed(2)} lakh</b>`,
      },
      grid: { top: 28, right: 16, bottom: 38, left: 52 },
      xAxis: {
        type: 'category',
        data: ['Spread\nmargin', 'Onboarding\ncosts', 'Outreach\ncosts', 'Fixed\nsetup', 'Net\ncontribution'],
        axisLabel: { color: '#475569', fontSize: 11 },
        axisLine: { lineStyle: { color: '#E5E7EB' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        name: '₹ lakh',
        nameGap: 8,
        nameTextStyle: { color: '#64748B', fontSize: 10.5 },
        splitNumber: 4,
        splitLine: { lineStyle: { color: '#F1F5F9' } },
        axisLabel: { color: '#64748B', fontSize: 11 },
      },
      series: [
        { type: 'bar', stack: 'wf', silent: true, itemStyle: { color: 'transparent' }, data: [0, Math.max(0, gm - serv), Math.max(0, gm - serv - vc), Math.max(0, net), 0] },
        {
          type: 'bar',
          stack: 'wf',
          barWidth: 36,
          data: [
            { value: +gm.toFixed(2), itemStyle: { color: '#0F172A', borderRadius: [4, 4, 0, 0] } },
            { value: +serv.toFixed(2), itemStyle: { color: '#CBD5E1', borderRadius: [4, 4, 0, 0] } },
            { value: +vc.toFixed(2), itemStyle: { color: '#94A3B8', borderRadius: [4, 4, 0, 0] } },
            { value: +fc.toFixed(2), itemStyle: { color: '#D97706', borderRadius: [4, 4, 0, 0] } },
            { value: +net.toFixed(2), itemStyle: { color: net >= 0 ? '#047857' : '#BE123C', borderRadius: [4, 4, 0, 0] } },
          ],
          label: { show: true, position: 'top', formatter: (p: any) => `${Number(p.value).toFixed(1)}L`, color: '#334155', fontSize: 11, fontWeight: 500 },
        },
      ],
    }
  }, [res])

  useEffect(() => {
    setPlanPage(0)
  }, [planTab, planFilter])

  const sensOpt = useMemo(() => {
    if (!res?.sensitivity_tornado?.length) return {}
    const rows = res.sensitivity_tornado
    const baseL = +(rows[0].base_inr / 1e5).toFixed(2)
    // True diverging tornado centered on baseL:
    // Downside interval = [min(downside, base), base] in rose, Upside = [base, max(upside, base)] in emerald.
    const lowVals = rows.map((r: any, i: number) => [i, +(r.downside_inr / 1e5).toFixed(2), baseL])
    const highVals = rows.map((r: any, i: number) => [i, baseL, +(r.upside_inr / 1e5).toFixed(2)])
    const allVals = rows.flatMap((r: any) => [r.downside_inr / 1e5, r.upside_inr / 1e5, baseL])
    const rawMin = Math.min(...allVals)
    const rawMax = Math.max(...allVals)
    const minX = Math.floor((rawMin - 1) / 5) * 5
    const maxX = Math.ceil((rawMax + 1) / 5) * 5

    const renderSeg = (color: string) => (params: any, api: any) => {
      const yIdx = api.value(0)
      const v0 = api.value(1)
      const v1 = api.value(2)
      const pStart = api.coord([Math.min(v0, v1), yIdx])
      const pEnd = api.coord([Math.max(v0, v1), yIdx])
      const barH = Math.min(18, api.size([0, 1])[1] * 0.56)
      return {
        type: 'rect',
        shape: { x: pStart[0], y: pStart[1] - barH / 2, width: Math.max(1.5, pEnd[0] - pStart[0]), height: barH, r: 2 },
        style: api.style({ fill: color }),
      }
    }

    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0F172A',
        borderWidth: 0,
        textStyle: { color: '#fff', fontSize: 12 },
        formatter: (params: any) => {
          const r = rows[params[0].dataIndex]
          return `<div style="font-weight:600;margin-bottom:4px">${r.factor}</div>
            <div style="color:#fda4af">Downside: <b>${fmtINR(r.downside_inr)}</b></div>
            <div>Base scenario: <b>${fmtINR(r.base_inr)}</b></div>
            <div style="color:#6ee7b7">Upside: <b>${fmtINR(r.upside_inr)}</b></div>`
        },
      },
      legend: { top: 0, left: 'center', itemWidth: 12, itemHeight: 10, textStyle: { fontSize: 11, color: '#475569' } },
      grid: { top: 48, right: 24, bottom: 38, left: 205 },
      xAxis: {
        type: 'value',
        min: minX,
        max: maxX,
        splitNumber: 4,
        name: 'Net contribution (₹ lakh)',
        nameLocation: 'middle',
        nameGap: 24,
        axisLabel: { color: '#64748B', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#F1F5F9' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((r: any) => r.factor),
        axisLabel: { color: '#334155', fontSize: 11, width: 192, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          name: 'Downside',
          type: 'custom',
          renderItem: renderSeg('#E11D48'),
          itemStyle: { color: '#E11D48' },
          encode: { x: [1, 2], y: 0 },
          data: lowVals,
        },
        {
          name: 'Upside',
          type: 'custom',
          renderItem: renderSeg('#047857'),
          itemStyle: { color: '#047857' },
          encode: { x: [1, 2], y: 0 },
          data: highVals,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#0F172A', width: 1.5, type: 'dashed' },
            label: { formatter: `Base ₹${baseL.toFixed(2)}L`, position: 'start', distance: 6, color: '#0F172A', fontSize: 10, fontWeight: 600 },
            data: [{ xAxis: baseL }],
          },
        },
      ],
    }
  }, [res])

  const exclOpt = useMemo(() => {
    if (!res?.exclusions?.length) return {}
    const ex = res.exclusions.slice(0, 8)
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0F172A', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
      grid: { top: 10, right: 48, bottom: 22, left: 225 },
      xAxis: { type: 'value', splitNumber: 4, splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#64748B', fontSize: 10.5 } },
      yAxis: {
        type: 'category',
        inverse: true,
        data: ex.map((e: any) => e.label.replace(' (simulated)', '')),
        axisLabel: { color: '#334155', fontSize: 11, width: 215, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        barWidth: 12,
        data: ex.map((e: any) => ({ value: e.count, itemStyle: { color: e.code.includes('CONSENT') || e.code.includes('STRESS') || e.code.includes('GRIEVANCE') ? '#D97706' : '#CBD5E1', borderRadius: [0, 3, 3, 0] } })),
        label: { show: true, position: 'right', color: '#334155', fontSize: 11, formatter: (p: any) => fmtNum(p.value) },
      }],
    }
  }, [res])

  const opt = res?.strategies?.responsible_optimal
  const prot = res?.customer_protection_impact
  const cap = res?.capacity
  const rawCap = cfg.num_rms * cfg.working_days * cfg.contacts_per_day

  const filteredSelected = useMemo(() => {
    if (!res?.selected_preview) return []
    if (planFilter === 'ready') return res.selected_preview.filter((r: any) => !r.requires_review)
    if (planFilter === 'review') return res.selected_preview.filter((r: any) => r.requires_review)
    return res.selected_preview
  }, [res, planFilter])

  return (
    <div className="space-y-6">
      {/* Page Header + Single Export Action */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-[#0F172A]">Campaign Planner</h1>
          <p className="mt-1 text-[14px] text-[#64748B]">
            Set your target, team, and budget to compare outreach strategies under customer-protection rules.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {busy && <span className="text-[12px] text-[#64748B]">Updating…</span>}
          <button
            onClick={() => { setPreset('base'); setCfg(DEFAULT_CFG) }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-3.5 py-2 text-[13px] font-medium text-[#334155] transition hover:bg-[#F8FAFC] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button
            disabled={exporting || !res}
            onClick={handleExport}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F172A] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#1E293B] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Preparing…' : 'Export report'}
          </button>
        </div>
      </div>

      {/* Step 1 & 2: Clean Horizontal Essential Controls + Expandable Advanced Sections */}
      <Panel bodyClassName="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-[#64748B] mr-1">Scenario:</span>
            {Object.entries(PRESETS).map(([k, p]) => (
              <button
                key={k}
                onClick={() => { setPreset(k); setCfg((prev) => ({ ...prev, ...p.patch })) }}
                className={`rounded-full px-3 py-1 text-[12px] font-medium transition cursor-pointer ${
                  preset === k ? 'bg-[#047857] text-white' : 'bg-[#F1F5F9] text-[#475569] hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <span className="text-[12px] text-[#64748B] tabular-nums">
            Team capacity: <b className="text-[#0F172A]">{fmtNum(rawCap)} contacts</b>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <NumField label="Deposit target" unit="₹ crore" scale={1e7} step={0.5} min={0} max={100} value={cfg.deposit_target_inr} onChange={(v) => setField('deposit_target_inr', v)} />
          <NumField label="Campaign budget*" unit="₹ lakh" scale={1e5} step={0.5} min={0} max={100} value={cfg.campaign_budget_inr} onChange={(v) => setField('campaign_budget_inr', v)} />
          <NumField label="Relationship managers" unit="people" step={1} min={0} max={200} value={cfg.num_rms} onChange={(v) => setField('num_rms', Math.round(v))} />
          <NumField label="Working days" unit="days" step={1} min={0} max={60} value={cfg.working_days} onChange={(v) => setField('working_days', Math.round(v))} />
          <NumField label="Daily contacts / RM" unit="calls" step={1} min={0} max={100} value={cfg.contacts_per_day} onChange={(v) => setField('contacts_per_day', Math.round(v))} />
        </div>
        <div className="text-[11.5px] text-[#475569]">
          *Campaign budget covers outreach and fixed setup costs only. Onboarding and servicing costs are tracked separately in Total spend (denominator of All-in ROI).
        </div>

        {/* Progressive disclosure: Financial Assumptions + Customer Protection */}
        <div className="flex flex-wrap gap-6 border-t border-[#F1F5F9] pt-3">
          <button onClick={() => setShowFin(!showFin)} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer">
            {showFin ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Financial assumptions ({cfg.holding_period_years} yr · ₹{(cfg.avg_deposit_inr / 1e5).toFixed(2)} lakh avg · {res ? `${res.strategies.responsible_optimal.spread_breakdown.annual_net_spread_pct.toFixed(2)}% net spread` : '…'})
          </button>
          <button onClick={() => setShowPolicy(!showPolicy)} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer">
            {showPolicy ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Customer protection ({cfg.enforce_responsible_policy ? 'Active' : 'Off'} · max {cfg.max_campaign_contacts} calls)
          </button>
        </div>

        {showFin && (
          <div className="rounded-lg bg-[#F8FAFC] p-4 space-y-4 border border-[#E5E7EB]">
            <p className="text-[12px] text-[#64748B]">
              Scenario inputs only — the historical dataset does not record actual deposit amounts or bank costs. Default rates reference ICICI Bank FY2026 disclosures solely as illustrative Indian context. Marginal outreach cost excludes fixed salaries unless entered above.
            </p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <NumField label="Avg. deposit size" unit="₹ lakh" scale={1e5} step={0.25} value={cfg.avg_deposit_inr} onChange={(v) => setField('avg_deposit_inr', v)} />
              <NumField label="Holding period" unit="years" step={0.25} min={0.25} max={10} value={cfg.holding_period_years} onChange={(v) => setField('holding_period_years', v)} />
              <NumField label="Outreach cost" unit="₹ / call" step={25} value={cfg.outreach_cost_inr} onChange={(v) => setField('outreach_cost_inr', v)} />
              <NumField label="Onboarding cost" unit="₹ / sub." step={50} value={cfg.onboarding_cost_inr} onChange={(v) => setField('onboarding_cost_inr', v)} />
              <NumField label="Fixed setup cost" unit="₹ lakh" scale={1e5} step={0.25} value={cfg.fixed_campaign_cost_inr} onChange={(v) => setField('fixed_campaign_cost_inr', v)} />
              <NumField label="Loan yield (ref.)" unit="%" step={0.1} value={cfg.loan_yield_pct} onChange={(v) => setField('loan_yield_pct', v)} />
              <NumField label="Deposit funding cost" unit="%" step={0.1} value={cfg.deposit_cost_pct} onChange={(v) => setField('deposit_cost_pct', v)} />
              <NumField label="Risk &amp; ops buffer" unit="%" step={0.05} value={cfg.risk_ops_drag_pct} onChange={(v) => setField('risk_ops_drag_pct', v)} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-[#E5E7EB] pt-3">
              <ToggleSwitch
                label="Tiered costs & deposit sizes"
                hint="Applies illustrative balance-band ticket sizes and channel costs (activates heterogeneous optimization)."
                checked={cfg.differentiated_economics}
                onChange={(v) => setField('differentiated_economics', v)}
              />
              <ToggleSwitch
                label="Skip below break-even leads"
                hint="Pauses eligible prospects whose expected contribution is ₹0 or less."
                checked={cfg.skip_negative_ev}
                onChange={(v) => setField('skip_negative_ev', v)}
              />
              <ToggleSwitch
                label="Apply retrospective Wave-2 rate shift"
                hint="Off by default. Diagnostic only — rescales scores to match Wave 2 historical average (27.4%)."
                checked={cfg.min_prob_mode === 'prior_adjusted_diag'}
                onChange={(v) => setField('min_prob_mode', v ? 'prior_adjusted_diag' : 'calibrated')}
              />
              <div className="flex items-center justify-between gap-4 py-1">
                <span className="text-[12.5px] font-medium text-[#0F172A]">Response sensitivity ({cfg.conversion_multiplier.toFixed(2)}×)</span>
                <input type="range" min={0.4} max={1.5} step={0.05} value={cfg.conversion_multiplier} onChange={(e) => setField('conversion_multiplier', parseFloat(e.target.value))} className="clean-slider w-36" />
              </div>
            </div>
          </div>
        )}

        {showPolicy && (
          <div className="rounded-lg bg-[#F8FAFC] p-4 space-y-3 border border-[#E5E7EB]">
            <p className="text-[12px] text-[#64748B]">
              Applied equally across all three strategies in the comparison. Consent, DNC, and grievance fields are simulated for demonstration and never represent real customer authorization.
            </p>
            <div className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
              <ToggleSwitch label="Require explicit consent" hint="Missing consent is held — never treated as approval." checked={cfg.require_explicit_consent} onChange={(v) => setField('require_explicit_consent', v)} />
              <ToggleSwitch label="Hold recorded default or negative balance" hint="Routes to account review before deposit pitches." checked={cfg.block_credit_stress} onChange={(v) => setField('block_credit_stress', v)} />
              <ToggleSwitch label="Honor open grievances & cooling-off" hint="Simulated holds pause outbound contact." checked={cfg.block_open_grievance} onChange={(v) => setField('block_open_grievance', v)} />
              <ToggleSwitch label="Block unverified contact channels" hint="Excludes records marked unknown." checked={cfg.block_unknown_channel} onChange={(v) => setField('block_unknown_channel', v)} />
              <div className="flex items-center justify-between gap-4 py-1">
                <span className="text-[13px] font-medium text-[#0F172A]">Max prior attempts</span>
                <input type="number" min={1} max={20} value={cfg.max_campaign_contacts} onChange={(e) => setField('max_campaign_contacts', Math.max(1, parseInt(e.target.value || '5', 10)))} className="w-20 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-right text-[13px] tabular-nums" />
              </div>
              <div className="flex items-center justify-between gap-4 py-1">
                <span className="text-[13px] font-medium text-[#0F172A]">Manual review queue limit</span>
                <input type="number" min={0} max={5000} step={100} value={cfg.suitability_review_capacity} onChange={(e) => setField('suitability_review_capacity', Math.max(0, parseInt(e.target.value || '1200', 10)))} className="w-24 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-right text-[13px] tabular-nums" />
              </div>
            </div>
          </div>
        )}
      </Panel>

      {err && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">{err}</div>}
      {!res ? (
        <PageLoader label="Calculating campaign plan…" />
      ) : (
        <>
          {/* Essential Outputs — single consistent primary All-in ROI metric */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-[#E5E7EB] py-5 sm:grid-cols-3 lg:grid-cols-6">
            <MetricStat label="Recommended contacts" value={fmtNum(opt.contacts_selected)} detail={`${cap.utilization_pct.toFixed(0)}% of ${fmtNum(cap.raw_rm_capacity)} capacity`} />
            <MetricStat label="Expected subscriptions" value={fmtNum(opt.expected_conversions, 0)} detail={prot.review_used > 0 ? `Conditional · ${fmtNum(prot.review_used)} need review` : `Avg. ${fmtPct(opt.avg_predicted_prob)} likelihood`} />
            <MetricStat label="Expected deposits" value={fmtINR(opt.expected_deposit_mobilization_inr)} detail={`Liability · over ${cfg.holding_period_years} yrs`} />
            <MetricStat label="Campaign expenditure" value={fmtINR(opt.campaign_expenditure_inr)} detail={`Total spend ${fmtINR(opt.total_all_in_cost_inr)}`} />
            <MetricStat
              label={`Net contribution (${cfg.holding_period_years} yr)`}
              value={fmtINR(opt.estimated_contribution_inr)}
              detail={opt.primary_roi_pct !== null ? `All-in ROI ${opt.primary_roi_pct.toFixed(0)}%` : 'No spend'}
              tone={opt.estimated_contribution_inr >= 0 ? 'emerald' : 'rose'}
            />
            <MetricStat
              label="Target status"
              value={opt.target_achieved ? 'On target' : 'Shortfall'}
              detail={opt.target_achieved ? `Target ${fmtINR(opt.target_deposit_inr)}` : `${fmtINR(opt.target_gap_inr)} below target`}
              tone={opt.target_achieved ? 'emerald' : 'amber'}
            />
          </div>

          {/* Dynamic Management Recommendation with live % resource savings + trade-off */}
          <div className={`rounded-xl border px-6 py-4 space-y-2.5 ${
            opt.target_achieved
              ? 'border-emerald-200/80 bg-emerald-50/45'
              : 'border-amber-200/80 bg-amber-50/45'
          }`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-semibold text-[#0F172A]">{res.recommendation.headline}</span>
                <Pill tone={res.solver_proven_optimal ? 'emerald' : 'amber'}>{res.solver_label}</Pill>
              </div>
              {res.savings_vs_traditional?.contacts_saved > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#047857] tabular-nums">
                  <Pill tone="emerald">
                    {res.savings_vs_traditional.contacts_saved_pct?.toFixed(1)}% fewer calls vs. Traditional
                  </Pill>
                  <Pill tone="emerald">
                    {res.savings_vs_traditional.campaign_spend_saved_pct?.toFixed(1)}% lower campaign spend
                  </Pill>
                </div>
              )}
            </div>
            <p className="text-[13px] leading-relaxed text-[#334155]">{res.recommendation.body}</p>
            {res.recommendation.tradeoff && (
              <p className="text-[12.5px] leading-relaxed text-[#475569]">{res.recommendation.tradeoff}</p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#475569]">
              <span>{res.prob_mode_note}</span>
              {res.recommendation.conditional_note && <span className="font-medium text-[#92400E]">{res.recommendation.conditional_note}</span>}
            </div>
          </div>

          {/* Step 3: Fair 3-Strategy Comparison (all obey identical protection rules!) */}
          <Panel
            title="Strategy Comparison"
            description="All three strategies apply the exact same customer-protection rules, team capacity, budget, and financial assumptions."
            bodyClassName="pt-3 pb-2 overflow-x-auto"
          >
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-y border-[#F1F5F9] bg-[#F8FAFC] text-[11.5px] font-medium text-[#64748B]">
                  <th className="px-6 py-2.5 text-left">Strategy</th>
                  <th className="px-3 py-2.5 text-right">Contacts</th>
                  <th className="px-3 py-2.5 text-right">Expected subs</th>
                  <th className="px-3 py-2.5 text-right">Deposits</th>
                  <th className="px-3 py-2.5 text-right">Campaign spend</th>
                  <th className="px-3 py-2.5 text-right">Total spend*</th>
                  <th className="px-3 py-2.5 text-right">Net contribution</th>
                  <th className="px-6 py-2.5 text-right">All-in ROI*</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {(['untargeted', 'propensity_ranking', 'responsible_optimal'] as const).map((k) => {
                  const s = res.strategies[k]
                  const best = k === 'responsible_optimal'
                  return (
                    <tr key={k} className={best ? 'bg-emerald-50/40 font-medium' : ''}>
                      <td className="px-6 py-3">
                        <div className="font-semibold text-[#0F172A]">{s.label}</div>
                        <div className="text-[11.5px] font-normal text-[#475569]">{s.description}</div>
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#334155]">{fmtNum(s.contacts_selected)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#334155]">{fmtNum(s.expected_conversions, 0)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#334155]">{fmtINR(s.expected_deposit_mobilization_inr)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#475569]">{fmtINR(s.campaign_expenditure_inr)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#475569]">{fmtINR(s.total_all_in_cost_inr)}</td>
                      <td className={`px-3 py-3 text-right font-semibold tabular-nums ${s.estimated_contribution_inr >= 0 ? 'text-[#047857]' : 'text-[#BE123C]'}`}>
                        {fmtINR(s.estimated_contribution_inr)}
                      </td>
                      <td className="px-6 py-3 text-right tabular-nums text-[#0F172A] font-medium">
                        {s.primary_roi_pct !== null ? `${s.primary_roi_pct.toFixed(0)}%` : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div className="px-6 py-2.5 text-[11.5px] text-[#475569] space-y-1">
              <div>*Total spend = Campaign spend (outreach + fixed setup) + expected onboarding &amp; servicing. All-in ROI = Net contribution ÷ Total spend over {cfg.holding_period_years} years. Deposits are balance-sheet liabilities, not profit.</div>
              {res.uniform_equivalence_note && <div>{res.uniform_equivalence_note}</div>}
            </div>
          </Panel>

          {/* Step 4: Clean Contribution Breakdown + Sensitivity */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Panel
              title="Campaign Contribution"
              description={`Scenario breakdown over ${cfg.holding_period_years} yrs (${opt.spread_breakdown.annual_net_spread_pct.toFixed(2)}% annual net spread).`}
              bodyClassName="px-5 pb-4 pt-3"
            >
              <EChart option={contribOpt} height={250} />
            </Panel>
            <Panel
              title="Sensitivity to Key Assumptions"
              description="How single-factor shifts affect estimated net contribution (₹ lakh)."
              bodyClassName="px-5 pb-4 pt-3"
            >
              <EChart option={sensOpt} height={250} />
            </Panel>
          </div>

          {/* Customer Protection Impact (concise, respectful framing) */}
          <div className="rounded-xl border border-[#E5E7EB] bg-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-[#047857] shrink-0 mt-0.5" />
              <div>
                <div className="text-[14px] font-semibold text-[#0F172A]">Customer Protection Impact</div>
                <p className="mt-0.5 text-[12.5px] text-[#475569]">
                  <b>{fmtNum(cap.ready_eligible_pool)}</b> ready (simulated) · <b>{fmtNum(prot.review_flagged_eligible)}</b> require manual review (<b>{fmtNum(prot.review_used)}</b> included conditionally) · <b>{fmtNum(prot.leads_protected_or_paused)}</b> blocked by protection rules.
                </p>
              </div>
            </div>
            <button onClick={() => setShowMoreCharts(!showMoreCharts)} className="text-[12.5px] font-medium text-[#047857] hover:underline cursor-pointer">
              {showMoreCharts ? 'Hide exclusion breakdown' : 'View exclusion breakdown'}
            </button>
          </div>

          {showMoreCharts && (
            <Panel title="Reasons prospects were held or excluded" description="Simulated consent, grievance, review queue, and contact limits." bodyClassName="px-5 pb-4 pt-2">
              <EChart option={exclOpt} height={230} />
            </Panel>
          )}

          {/* Step 5: Filterable Recommended Outreach Plan */}
          <Panel
            title="Recommended Campaign Plan"
            description="Review proposed contacts or inspect high-scoring records held by active rules."
            action={
              <div className="flex items-center gap-2">
                {planTab === 'selected' && (
                  <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value as any)} className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] text-[#334155]">
                    <option value="all">All selected</option>
                    <option value="ready">Ready (scenario)</option>
                    <option value="review">Needs review</option>
                  </select>
                )}
                <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5 text-[12px] font-medium">
                  <button onClick={() => setPlanTab('selected')} className={`rounded-md px-3 py-1 cursor-pointer ${planTab === 'selected' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}>
                    Selected ({fmtNum(filteredSelected.length)})
                  </button>
                  <button onClick={() => setPlanTab('excluded')} className={`rounded-md px-3 py-1 cursor-pointer ${planTab === 'excluded' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#64748B]'}`}>
                    Held ({fmtNum(res.excluded_high_score_preview.length)})
                  </button>
                </div>
              </div>
            }
            bodyClassName="pt-3 pb-1 overflow-x-auto"
          >
            {planTab === 'selected' ? (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-y border-[#F1F5F9] bg-[#F8FAFC] text-[11.5px] font-medium text-[#64748B]">
                    <th className="px-6 py-2.5 text-left">Record</th>
                    <th className="px-3 py-2.5 text-left">Segment</th>
                    <th className="px-3 py-2.5 text-right">Balance</th>
                    <th className="px-3 py-2.5 text-right">Likelihood</th>
                    <th className="px-3 py-2.5 text-right">Est. value</th>
                    <th className="px-6 py-2.5 text-right">Action status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredSelected.slice(planPage * PLAN_PAGE_SIZE, (planPage + 1) * PLAN_PAGE_SIZE).map((r: any) => (
                    <tr key={r.row_id} className="hover:bg-[#F8FAFC]">
                      <td className="px-6 py-2.5 font-medium tabular-nums text-[#0F172A]">#{r.row_id}</td>
                      <td className="px-3 py-2.5 text-[#334155]">{r.segment}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#475569]">{fmtEUR(r.balance_eur)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">{fmtPct(r.prob_used, 1)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#047857]">{fmtINR(r.expected_contribution_inr, 'exact')}</td>
                      <td className="px-6 py-2.5 text-right">
                        {r.requires_review ? <Pill tone="amber">Manual review</Pill> : <Pill tone="emerald">Ready (sim.)</Pill>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-y border-[#F1F5F9] bg-[#F8FAFC] text-[11.5px] font-medium text-[#64748B]">
                    <th className="px-6 py-2.5 text-left">Record</th>
                    <th className="px-3 py-2.5 text-left">Segment</th>
                    <th className="px-3 py-2.5 text-right">Balance</th>
                    <th className="px-3 py-2.5 text-right">Likelihood</th>
                    <th className="px-6 py-2.5 text-right">Reason held</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {res.excluded_high_score_preview.slice(planPage * PLAN_PAGE_SIZE, (planPage + 1) * PLAN_PAGE_SIZE).map((r: any) => (
                    <tr key={r.row_id} className="hover:bg-[#F8FAFC]">
                      <td className="px-6 py-2.5 font-medium tabular-nums text-[#0F172A]">#{r.row_id}</td>
                      <td className="px-3 py-2.5 text-[#334155]">{r.segment}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-[#475569]">{fmtEUR(r.balance_eur)}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">{fmtPct(r.prob_used, 1)}</td>
                      <td className="px-6 py-2.5 text-right"><Pill tone="amber">{r.exclusion_label}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {(() => {
              const total = planTab === 'selected' ? filteredSelected.length : res.excluded_high_score_preview.length
              const pages = Math.max(1, Math.ceil(total / PLAN_PAGE_SIZE))
              if (pages <= 1) return null
              return (
                <div className="flex items-center justify-between border-t border-[#F1F5F9] px-6 py-2.5 text-[12px] text-[#475569]">
                  <span className="tabular-nums">
                    Showing {planPage * PLAN_PAGE_SIZE + 1}–{Math.min(total, (planPage + 1) * PLAN_PAGE_SIZE)} of {total} preview rows
                  </span>
                  <div className="flex items-center gap-2">
                    <button disabled={planPage === 0} onClick={() => setPlanPage((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer">
                      <ChevronLeft className="h-3.5 w-3.5" /> Prev
                    </button>
                    <span className="tabular-nums">{planPage + 1} / {pages}</span>
                    <button disabled={planPage + 1 >= pages} onClick={() => setPlanPage((p) => Math.min(pages - 1, p + 1))} className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer">
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )
            })()}
          </Panel>
        </>
      )}
    </div>
  )
}

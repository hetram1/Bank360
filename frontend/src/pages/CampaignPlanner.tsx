import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react'
import { EChart } from '../components/EChart'
import { MetricStat, Panel, Pill, SectionEyebrow, ToggleSwitch } from '../components/UI'
import { downloadReport, fetchJson } from '../utils/api'
import { fmtEUR, fmtINR, fmtNum, fmtPct } from '../utils/format'

type ObjectiveId = 'max_contribution' | 'max_deposits' | 'min_cost_target'
type WorkspaceTab = 'strategy' | 'financial' | 'plan'

const OBJECTIVES: { id: ObjectiveId; title: string; subtitle: string }[] = [
  { id: 'max_contribution', title: 'Maximize Contribution', subtitle: 'Best net value after all costs' },
  { id: 'max_deposits', title: 'Maximize Deposits', subtitle: 'Highest deposits under limits' },
  { id: 'min_cost_target', title: 'Minimum Cost for Target', subtitle: 'Lowest total spend to hit target' },
]

const DEFAULT_CFG = {
  objective: 'max_contribution' as ObjectiveId,
  num_rms: 8,
  working_days: 20,
  contacts_per_day: 25,
  campaign_budget_inr: 1_500_000,
  deposit_target_inr: 80_000_000,
  min_prob_mode: 'calibrated' as 'calibrated' | 'prior_adjusted_diag',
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

const SCENARIO_PRESETS: Record<string, { label: string; patch: Partial<typeof DEFAULT_CFG> }> = {
  conservative: {
    label: 'Conservative',
    patch: { deposit_cost_pct: 6.91, conversion_multiplier: 0.85, holding_period_years: 1.0, outreach_cost_inr: 420 },
  },
  base: {
    label: 'Base',
    patch: { deposit_cost_pct: 6.41, conversion_multiplier: 1.0, holding_period_years: 1.5, outreach_cost_inr: 350 },
  },
  optimistic: {
    label: 'Optimistic',
    patch: { deposit_cost_pct: 6.00, conversion_multiplier: 1.2, holding_period_years: 2.0, outreach_cost_inr: 300 },
  },
}

const PLAN_PAGE_SIZE = 12

const NumField: React.FC<{
  label: string
  value: number
  unit?: string
  step?: number
  min?: number
  max?: number
  scale?: number
  onChange: (v: number) => void
}> = ({ label, value, unit, step = 1, min = 0, max, scale = 1, onChange }) => {
  const displayVal = Number((value / scale).toFixed(4))
  return (
    <label className="block min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-1">
        <span className="text-[11px] font-medium text-[#344054] truncate">{label}</span>
        {unit && <span className="text-[10px] text-[#667085] shrink-0">{unit}</span>}
      </div>
      <input
        type="number"
        value={displayVal}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const n = parseFloat(e.target.value)
          if (!Number.isNaN(n)) onChange(Math.max(min, n) * scale)
        }}
        className="w-full rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-[13px] font-semibold tabular-nums text-[#0D1117] outline-none transition focus:border-[#065F46] focus:ring-2 focus:ring-[#065F46]/15"
      />
    </label>
  )
}

export const CampaignPlanner: React.FC = () => {
  const [cfg, setCfg] = useState(DEFAULT_CFG)
  const [preset, setPreset] = useState<string>('base')
  const [res, setRes] = useState<any | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [wsTab, setWsTab] = useState<WorkspaceTab>('strategy')
  const [showAssumptions, setShowAssumptions] = useState(false)
  const [showPolicy, setShowPolicy] = useState(false)
  const [planTab, setPlanTab] = useState<'selected' | 'held'>('selected')
  const [planFilter, setPlanFilter] = useState<'all' | 'ready' | 'review'>('all')
  const [planPage, setPlanPage] = useState(0)
  const [exporting, setExporting] = useState(false)

  const patch = (p: Partial<typeof DEFAULT_CFG>, customPreset = 'custom') => {
    setPreset(customPreset)
    setCfg((prev) => ({ ...prev, ...p }))
  }

  useEffect(() => {
    const t = setTimeout(() => {
      setLoading(true)
      setErr(null)
      fetchJson<any>('/api/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg),
      })
        .then((d) => setRes(d))
        .catch((e) => setErr(String(e)))
        .finally(() => setLoading(false))
    }, 170)
    return () => clearTimeout(t)
  }, [cfg])

  useEffect(() => {
    setPlanPage(0)
  }, [planTab, planFilter, cfg.objective])

  const handleExportPdf = async () => {
    setExporting(true)
    try {
      await downloadReport('/api/report/pdf', cfg, 'bank360_campaign_report.pdf')
    } finally {
      setExporting(false)
    }
  }

  const frontierOpt = useMemo(() => {
    if (!res?.frontier_points?.length) return {}
    const pts: any[] = res.frontier_points
    const targetCr = cfg.deposit_target_inr / 1e7
    const colorMap: Record<string, string> = {
      untargeted: '#98A2B3',
      max_contribution: '#065F46',
      max_deposits: '#1D4ED8',
      min_cost_target: '#B45309',
    }
    const maxY = Math.max(targetCr * 1.15, ...pts.map((p) => p.expected_deposits_inr / 1e7)) * 1.08
    const maxX = Math.max(...pts.map((p) => p.total_cost_inr / 1e5)) * 1.18
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: '#0C1118',
        borderWidth: 0,
        textStyle: { color: '#F5F6F8', fontSize: 12 },
        formatter: (params: any) => {
          const p = params.data.raw
          return `<div style="font-weight:600;margin-bottom:3px">${p.label}</div>
            <div>Expected deposits: <b>${fmtINR(p.expected_deposits_inr)}</b></div>
            <div>Total spend: <b>${fmtINR(p.total_cost_inr)}</b></div>
            <div>Net contribution: <b>${fmtINR(p.estimated_contribution_inr)}</b></div>
            <div>Contacts: <b>${fmtNum(p.contacts)}</b></div>`
        },
      },
      grid: { top: 24, right: 20, bottom: 38, left: 48 },
      xAxis: {
        type: 'value',
        min: 0,
        max: Math.ceil(maxX / 5) * 5,
        name: 'Total spend (₹ lakh)',
        nameLocation: 'middle',
        nameGap: 24,
        nameTextStyle: { color: '#5A6577', fontSize: 10.5 },
        axisLabel: { color: '#667085', fontSize: 10 },
        splitLine: { lineStyle: { color: '#EFF1F5' } },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: +(maxY.toFixed(1)),
        name: '₹ cr',
        nameGap: 8,
        nameTextStyle: { color: '#5A6577', fontSize: 10 },
        axisLabel: { color: '#667085', fontSize: 10 },
        splitLine: { lineStyle: { color: '#EFF1F5' } },
      },
      series: [
        {
          type: 'scatter',
          data: pts.map((p) => {
            const isAct = p.id === cfg.objective
            return {
              value: [+(p.total_cost_inr / 1e5).toFixed(2), +(p.expected_deposits_inr / 1e7).toFixed(2)],
              raw: p,
              symbolSize: isAct ? 17 : 12,
              itemStyle: {
                color: colorMap[p.id] || '#344054',
                borderColor: isAct ? '#0D1117' : '#FFFFFF',
                borderWidth: isAct ? 2.5 : 1.5,
              },
              label: {
                show: true,
                position: p.id === 'min_cost_target' || p.id === 'untargeted' ? 'bottom' : 'top',
                distance: 6,
                formatter: p.label,
                fontSize: 10.5,
                fontWeight: isAct ? 700 : 500,
                color: isAct ? '#0D1117' : '#475467',
                backgroundColor: '#FFFFFF',
                padding: [1, 3],
                borderRadius: 2,
              },
            }
          }),
          z: 10,
          markLine: targetCr > 0 ? {
            silent: true,
            symbol: 'none',
            z: 1,
            lineStyle: { color: '#B45309', type: 'dashed', width: 1.2 },
            label: {
              formatter: `Target ₹${targetCr.toFixed(1)} Cr`,
              position: 'insideStartTop',
              distance: 4,
              color: '#B45309',
              fontSize: 9.5,
              fontWeight: 600,
              backgroundColor: '#FFFFFF',
              padding: [1, 3],
            },
            data: [{ yAxis: targetCr }],
          } : undefined,
        },
      ],
    }
  }, [res, cfg.deposit_target_inr, cfg.objective])

  const waterfallOpt = useMemo(() => {
    if (!res?.strategies?.responsible_optimal) return {}
    const s = res.strategies.responsible_optimal
    const spreadM = s.expected_gross_spread_margin_inr / 1e5
    const onb = s.incremental_servicing_cost_inr / 1e5
    const out = s.variable_outreach_cost_inr / 1e5
    const fix = s.fixed_campaign_cost_inr / 1e5
    const net = s.estimated_contribution_inr / 1e5
    const afterOnb = spreadM - onb
    const afterOut = afterOnb - out
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0C1118',
        borderWidth: 0,
        textStyle: { color: '#F5F6F8', fontSize: 12 },
        formatter: (params: any) => {
          const i = params[0].dataIndex
          const labels = ['Spread margin', 'Onboarding', 'Outreach', 'Fixed setup', 'Net contribution']
          const vals = [spreadM, -onb, -out, -fix, net]
          return `<b>${labels[i]}</b>: ${vals[i] >= 0 ? '' : '−'}₹${Math.abs(vals[i]).toFixed(2)} lakh`
        },
      },
      grid: { top: 28, right: 14, bottom: 38, left: 46 },
      xAxis: {
        type: 'category',
        data: ['Spread\nmargin', 'Onboarding\ncosts', 'Outreach\ncosts', 'Fixed\nsetup', 'Net\ncontrib.'],
        axisLabel: { color: '#344054', fontSize: 11, lineHeight: 14 },
        axisLine: { lineStyle: { color: '#E4E7EC' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        name: '₹ lakh',
        nameGap: 8,
        nameTextStyle: { color: '#5A6577', fontSize: 10 },
        splitLine: { lineStyle: { color: '#EFF1F5' } },
        axisLabel: { color: '#667085', fontSize: 10.5 },
      },
      series: [
        { type: 'bar', stack: 'wf', silent: true, itemStyle: { color: 'transparent' }, data: [0, Math.max(0, afterOnb), Math.max(0, afterOut), Math.max(0, net), 0] },
        {
          type: 'bar',
          stack: 'wf',
          barWidth: 30,
          label: { show: true, position: 'top', fontSize: 10.5, fontWeight: 600, color: '#0D1117', formatter: (p: any) => `${Number(p.value).toFixed(1)}L` },
          data: [
            { value: +spreadM.toFixed(2), itemStyle: { color: '#0D1117', borderRadius: [3, 3, 0, 0] } },
            { value: +onb.toFixed(2), itemStyle: { color: '#CBD5E1', borderRadius: [2, 2, 2, 2] } },
            { value: +out.toFixed(2), itemStyle: { color: '#94A3B8', borderRadius: [2, 2, 2, 2] } },
            { value: +fix.toFixed(2), itemStyle: { color: '#D97706', borderRadius: [2, 2, 2, 2] } },
            { value: +Math.max(0, net).toFixed(2), itemStyle: { color: net >= 0 ? '#065F46' : '#BE123C', borderRadius: [3, 3, 0, 0] } },
          ],
        },
      ],
    }
  }, [res])

  const tornadoOpt = useMemo(() => {
    if (!res?.sensitivity_tornado?.length) return {}
    const rows = res.sensitivity_tornado
    const baseL = rows[0].base_inr / 1e5
    const lowVals = rows.map((r: any, i: number) => [i, +(r.downside_inr / 1e5).toFixed(2), baseL])
    const highVals = rows.map((r: any, i: number) => [i, baseL, +(r.upside_inr / 1e5).toFixed(2)])
    const allVals = rows.flatMap((r: any) => [r.downside_inr / 1e5, r.upside_inr / 1e5, baseL])
    const minX = Math.floor((Math.min(...allVals) - 1) / 5) * 5
    const maxX = Math.ceil((Math.max(...allVals) + 1) / 5) * 5

    const renderSeg = (color: string) => (_params: any, api: any) => {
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
        backgroundColor: '#0C1118',
        borderWidth: 0,
        textStyle: { color: '#F5F6F8', fontSize: 12 },
        formatter: (params: any) => {
          const r = rows[params[0].dataIndex]
          return `<div style="font-weight:600;margin-bottom:4px">${r.factor}</div>
            <div style="color:#FDA4AF">Downside: <b>${fmtINR(r.downside_inr)}</b></div>
            <div>Base: <b>${fmtINR(r.base_inr)}</b></div>
            <div style="color:#6EE7B7">Upside: <b>${fmtINR(r.upside_inr)}</b></div>`
        },
      },
      legend: { top: 0, left: 'center', itemWidth: 11, itemHeight: 9, textStyle: { fontSize: 11, color: '#475467' } },
      grid: { top: 44, right: 20, bottom: 38, left: 192 },
      xAxis: {
        type: 'value',
        min: minX,
        max: maxX,
        splitNumber: 4,
        name: 'Net contribution (₹ lakh)',
        nameLocation: 'middle',
        nameGap: 24,
        nameTextStyle: { color: '#5A6577', fontSize: 10.5 },
        axisLabel: { color: '#667085', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#EFF1F5' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((r: any) => r.factor),
        axisLabel: { color: '#344054', fontSize: 11, width: 182, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        { name: 'Downside', type: 'custom', renderItem: renderSeg('#BE123C'), itemStyle: { color: '#BE123C' }, encode: { x: [1, 2], y: 0 }, data: lowVals },
        {
          name: 'Upside',
          type: 'custom',
          renderItem: renderSeg('#065F46'),
          itemStyle: { color: '#065F46' },
          encode: { x: [1, 2], y: 0 },
          data: highVals,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#0D1117', width: 1.5, type: 'dashed' },
            label: { formatter: `Base ₹${baseL.toFixed(2)}L`, position: 'start', distance: 6, color: '#0D1117', fontSize: 10, fontWeight: 600 },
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
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0C1118', borderWidth: 0, textStyle: { color: '#F5F6F8', fontSize: 12 } },
      grid: { top: 8, right: 50, bottom: 22, left: 222 },
      xAxis: { type: 'value', splitNumber: 4, splitLine: { lineStyle: { color: '#EFF1F5' } }, axisLabel: { color: '#667085', fontSize: 10.5 } },
      yAxis: {
        type: 'category',
        inverse: true,
        data: ex.map((e: any) => e.label.replace(' (simulated)', '')),
        axisLabel: { color: '#344054', fontSize: 11, width: 212, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        barWidth: 12,
        data: ex.map((e: any) => ({ value: e.count, itemStyle: { color: e.code.includes('CONSENT') || e.code.includes('STRESS') || e.code.includes('GRIEVANCE') ? '#D97706' : '#CBD5E1', borderRadius: [0, 3, 3, 0] } })),
        label: { show: true, position: 'right', color: '#344054', fontSize: 11, formatter: (p: any) => fmtNum(p.value) },
      }],
    }
  }, [res])

  const opt = res?.strategies?.responsible_optimal
  const resil = res?.resilience
  const inf = res?.infeasible_summary
  const cap = res?.capacity
  const prot = res?.customer_protection_impact
  const rawCap = cfg.num_rms * cfg.working_days * cfg.contacts_per_day
  const showInfeasibleView = Boolean(res && !res.solver_feasible && inf)

  const filteredSelected = useMemo(() => {
    if (!res?.selected_preview) return []
    if (planFilter === 'ready') return res.selected_preview.filter((r: any) => !r.requires_review)
    if (planFilter === 'review') return res.selected_preview.filter((r: any) => r.requires_review)
    return res.selected_preview
  }, [res, planFilter])

  const resilAccent =
    resil?.status_code === 'expected_to_meet'
      ? { border: 'border-l-[#065F46]', pill: 'emerald' as const, icon: CheckCircle2 }
      : resil?.status_code === 'not_achievable'
        ? { border: 'border-l-[#BE123C]', pill: 'rose' as const, icon: AlertTriangle }
        : { border: 'border-l-[#B45309]', pill: 'amber' as const, icon: AlertTriangle }
  const ResilIcon = resilAccent.icon

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[#0D1117] leading-tight">Campaign Planner</h1>
          <p className="mt-0.5 text-[13px] text-[#5A6577]">
            Test objectives, team limits, and financial sensitivity under active customer-protection rules.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setCfg(DEFAULT_CFG); setPreset('base') }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D0D5DD] bg-white px-3 py-1.5 text-[12px] font-medium text-[#344054] transition hover:bg-[#F9FAFB] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button
            onClick={handleExportPdf}
            disabled={!res || exporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D1117] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#065F46] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> {exporting ? 'Exporting…' : 'Export brief'}
          </button>
        </div>
      </div>

      {/* Focused Two-Column Planning Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[288px_minmax(0,1fr)] gap-5 items-start">
        {/* Persistent Left Control Rail */}
        <aside className="rounded-xl border border-[#E4E7EC] bg-white p-4 space-y-4 lg:sticky lg:top-6">
          <div>
            <SectionEyebrow>Business objective</SectionEyebrow>
            <div className="mt-2 space-y-1.5" role="radiogroup" aria-label="Optimization objective">
              {OBJECTIVES.map((o) => {
                const active = cfg.objective === o.id
                return (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => patch({ objective: o.id }, preset)}
                    className={`relative w-full rounded-lg px-3 py-2 text-left transition cursor-pointer ${
                      active
                        ? 'bg-[#0D1117] text-white'
                        : 'bg-[#F5F6F8] text-[#344054] hover:bg-[#EAECEF]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-semibold leading-tight">{o.title}</span>
                      {active && <span className="h-2 w-2 rounded-full bg-[#10B981] shrink-0" />}
                    </div>
                    <div className={`mt-0.5 text-[10.5px] leading-tight ${active ? 'text-[#9CA3AF]' : 'text-[#667085]'}`}>{o.subtitle}</div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="border-t border-[#EFF1F5] pt-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <SectionEyebrow>Scenario</SectionEyebrow>
              <span className="text-[11px] tabular-nums text-[#5A6577]">Cap: <b className="text-[#0D1117]">{fmtNum(rawCap)}</b></span>
            </div>
            <div className="grid grid-cols-3 rounded-lg bg-[#F2F4F7] p-0.5">
              {Object.entries(SCENARIO_PRESETS).map(([k, s]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => patch(s.patch, k)}
                  className={`rounded-md py-1 text-[11px] font-medium transition cursor-pointer ${
                    preset === k ? 'bg-white text-[#0D1117] shadow-xs' : 'text-[#5A6577] hover:text-[#0D1117]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <NumField label="Target" unit="₹ crore" scale={1e7} step={0.5} min={0} value={cfg.deposit_target_inr} onChange={(v) => patch({ deposit_target_inr: v }, preset)} />
              <NumField label="Budget*" unit="₹ lakh" scale={1e5} step={1} min={0} value={cfg.campaign_budget_inr} onChange={(v) => patch({ campaign_budget_inr: v }, preset)} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <NumField label="RMs" step={1} min={0} max={200} value={cfg.num_rms} onChange={(v) => patch({ num_rms: Math.round(v) }, preset)} />
              <NumField label="Days" step={1} min={0} max={180} value={cfg.working_days} onChange={(v) => patch({ working_days: Math.round(v) }, preset)} />
              <NumField label="Calls/day" step={1} min={0} max={200} value={cfg.contacts_per_day} onChange={(v) => patch({ contacts_per_day: Math.round(v) }, preset)} />
            </div>
            <p className="text-[10.5px] leading-snug text-[#667085]">
              *Campaign budget covers outreach &amp; fixed setup. Total spend adds onboarding &amp; servicing.
            </p>
          </div>

          {/* Expandable Financial Assumptions */}
          <div className="border-t border-[#EFF1F5] pt-2.5">
            <button
              type="button"
              onClick={() => setShowAssumptions(!showAssumptions)}
              className="flex w-full items-center justify-between py-1 text-[12px] font-semibold text-[#0D1117] cursor-pointer"
            >
              <span>Financial assumptions</span>
              {showAssumptions ? <ChevronDown className="h-3.5 w-3.5 text-[#667085]" /> : <ChevronRight className="h-3.5 w-3.5 text-[#667085]" />}
            </button>
            {!showAssumptions && (
              <div className="text-[11px] tabular-nums text-[#667085]">
                {cfg.holding_period_years} yr · {fmtINR(cfg.avg_deposit_inr)} avg · {opt?.spread_breakdown?.annual_net_spread_pct?.toFixed(2) ?? '1.53'}% spread
              </div>
            )}
            {showAssumptions && (
              <div className="mt-2 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <NumField label="Avg ticket" unit="₹ L" scale={1e5} step={0.25} min={0.1} value={cfg.avg_deposit_inr} onChange={(v) => patch({ avg_deposit_inr: v })} />
                  <NumField label="Holding" unit="yrs" step={0.25} min={0.25} max={10} value={cfg.holding_period_years} onChange={(v) => patch({ holding_period_years: v })} />
                  <NumField label="Deposit cost" unit="%" step={0.1} min={0} max={20} value={cfg.deposit_cost_pct} onChange={(v) => patch({ deposit_cost_pct: v })} />
                  <NumField label="Outreach" unit="₹" step={25} min={0} value={cfg.outreach_cost_inr} onChange={(v) => patch({ outreach_cost_inr: v })} />
                  <NumField label="Onboarding" unit="₹" step={50} min={0} value={cfg.onboarding_cost_inr} onChange={(v) => patch({ onboarding_cost_inr: v })} />
                  <NumField label="Fixed setup" unit="₹" step={10000} min={0} value={cfg.fixed_campaign_cost_inr} onChange={(v) => patch({ fixed_campaign_cost_inr: v })} />
                </div>
                <ToggleSwitch label="Tiered costs & tickets" hint="Balance-band scenario tiers." checked={cfg.differentiated_economics} onChange={(v) => patch({ differentiated_economics: v })} />
                <ToggleSwitch label="Rate adjustment (diagnostic)" hint="Aligns avg score to 27.4%." checked={cfg.min_prob_mode === 'prior_adjusted_diag'} onChange={(v) => patch({ min_prob_mode: v ? 'prior_adjusted_diag' : 'calibrated' })} />
                <ToggleSwitch label="Skip negative EV calls" hint="Used by Max Contribution." checked={cfg.skip_negative_ev} onChange={(v) => patch({ skip_negative_ev: v })} />
              </div>
            )}
          </div>

          {/* Expandable Customer Protection */}
          <div className="border-t border-[#EFF1F5] pt-2.5">
            <button
              type="button"
              onClick={() => setShowPolicy(!showPolicy)}
              className="flex w-full items-center justify-between py-1 text-[12px] font-semibold text-[#0D1117] cursor-pointer"
            >
              <span>Customer protection</span>
              {showPolicy ? <ChevronDown className="h-3.5 w-3.5 text-[#667085]" /> : <ChevronRight className="h-3.5 w-3.5 text-[#667085]" />}
            </button>
            {!showPolicy && (
              <div className="text-[11px] text-[#667085]">
                Active · max {cfg.max_campaign_contacts} attempts · review cap {fmtNum(cfg.suitability_review_capacity)}
              </div>
            )}
            {showPolicy && (
              <div className="mt-2 space-y-1.5">
                <ToggleSwitch label="Explicit consent" checked={cfg.require_explicit_consent} onChange={(v) => patch({ require_explicit_consent: v })} />
                <ToggleSwitch label="Default / neg. balance hold" checked={cfg.block_credit_stress} onChange={(v) => patch({ block_credit_stress: v })} />
                <ToggleSwitch label="Open grievance hold" checked={cfg.block_open_grievance} onChange={(v) => patch({ block_open_grievance: v })} />
                <ToggleSwitch label="Contact frequency cap" checked={cfg.enforce_fatigue_cap} onChange={(v) => patch({ enforce_fatigue_cap: v })} />
                <ToggleSwitch label="Manual review cap" checked={cfg.enforce_suitability_review_cap} onChange={(v) => patch({ enforce_suitability_review_cap: v })} />
                <NumField label="Review queue cap" unit="leads" step={100} min={0} max={20000} value={cfg.suitability_review_capacity} onChange={(v) => patch({ suitability_review_capacity: Math.round(v) })} />
              </div>
            )}
          </div>
        </aside>

        {/* Right Dynamic Decision Workspace */}
        <div className="min-w-0 space-y-4">
          {err && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">{err}</div>}

          {res && opt && resil && (
            <>
              {/* Hero Outcome Card — Distinct Feasible vs Infeasible Treatment */}
              <section className={`rounded-xl border border-[#E4E7EC] border-l-[3.5px] ${resilAccent.border} bg-white px-5 py-4 ${loading ? 'opacity-70 transition-opacity' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={resilAccent.pill}>
                      <ResilIcon className="h-3 w-3" /> {resil.label}
                    </Pill>
                    <Pill tone={res.solver_proven_optimal && res.solver_feasible ? 'emerald' : 'neutral'}>
                      {res.solver_label}
                    </Pill>
                  </div>
                  {!showInfeasibleView && res.savings_vs_traditional?.contacts_saved > 0 && res.savings_vs_traditional.contacts_saved_pct !== null && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Pill tone="emerald">{res.savings_vs_traditional.contacts_saved_pct.toFixed(1)}% fewer calls</Pill>
                      {res.savings_vs_traditional.campaign_spend_saved_pct !== null && res.savings_vs_traditional.campaign_spend_saved_pct > 0 && (
                        <Pill tone="emerald">{res.savings_vs_traditional.campaign_spend_saved_pct.toFixed(1)}% lower spend</Pill>
                      )}
                    </div>
                  )}
                </div>

                <h2 className="mt-2 text-[17.5px] font-semibold tracking-[-0.02em] text-[#0D1117]">
                  {res.recommendation.headline}
                </h2>

                {showInfeasibleView ? (
                  <div className="mt-3.5 space-y-3">
                    <div className="grid grid-cols-2 gap-4 border-y border-[#EFF1F5] py-3.5 sm:grid-cols-5">
                      <MetricStat label="Requested target" value={fmtINR(inf.requested_target_inr)} detail="Goal entered" />
                      <MetricStat label="Max (current limits)" value={fmtINR(inf.max_achievable_current_constraints_inr)} detail={`${fmtNum(inf.best_feasible_alternative.contacts_selected)} calls · ${fmtINR(inf.best_feasible_alternative.total_all_in_cost_inr)} total`} />
                      <MetricStat label="Shortfall (limits)" value={fmtINR(inf.shortfall_current_constraints_inr)} detail="Below target today" tone="rose" />
                      <MetricStat label="Eligible pool ceiling" value={fmtINR(inf.eligible_pool_ceiling_inr)} detail="Ignoring RM & budget" />
                      <MetricStat label="Shortfall (pool max)" value={fmtINR(inf.shortfall_pool_ceiling_inr)} detail="Policy-adjusted max" tone="amber" />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#FFF1F3] border border-rose-200 px-3.5 py-2.5 text-[12px] text-[#9F1239]">
                      <span><b>Binding constraint:</b> {inf.binding_constraint}</span>
                      <button
                        type="button"
                        onClick={() => patch({ objective: 'max_deposits' }, preset)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#0D1117] px-3 py-1 text-[11.5px] font-semibold text-white hover:bg-[#065F46] cursor-pointer shrink-0"
                      >
                        Switch to Max Deposits ({fmtINR(inf.best_feasible_alternative.expected_deposit_mobilization_inr)}) <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-3 border-y border-[#EFF1F5] py-3 sm:grid-cols-3 xl:grid-cols-6">
                      <MetricStat label="Contacts planned" value={fmtNum(opt.contacts_selected)} detail={`${cap.utilization_pct}% of ${fmtNum(cap.raw_rm_capacity)}`} />
                      <MetricStat label="Subscriptions" value={fmtNum(Math.round(opt.expected_conversions))} detail={cap.review_used > 0 ? `${fmtNum(cap.review_used)} need review` : 'Pre-cleared (sim.)'} />
                      <MetricStat label="Expected deposits" value={fmtINR(opt.expected_deposit_mobilization_inr, 'short')} detail={resil.headroom_pct !== null ? `${resil.headroom_pct >= 0 ? '+' : ''}${resil.headroom_pct.toFixed(1)}% vs. target` : 'Liability'} />
                      <MetricStat label="Campaign spend" value={fmtINR(opt.campaign_expenditure_inr)} detail={`Cap ${fmtINR(cfg.campaign_budget_inr)}`} />
                      <MetricStat label="Total spend*" value={fmtINR(opt.total_all_in_cost_inr)} detail={`+${fmtINR(opt.incremental_servicing_cost_inr)} onb.`} />
                      <MetricStat label={`Net contrib. (${cfg.holding_period_years} yr)`} value={fmtINR(opt.estimated_contribution_inr)} detail={opt.primary_roi_pct !== null ? `All-in ROI ${opt.primary_roi_pct.toFixed(1)}%` : '—'} tone={opt.estimated_contribution_inr >= 0 ? 'emerald' : 'rose'} />
                    </div>
                    {res.recommendation.conditional_note && (
                      <p className="mt-2.5 text-[12px] text-[#92400E] bg-[#FFFAEB] border border-amber-200/70 rounded-lg px-3 py-1.5">
                        {res.recommendation.conditional_note}
                      </p>
                    )}
                    {res.uniform_equivalence_note && (
                      <p className="mt-2 text-[11.5px] text-[#5A6577]">{res.uniform_equivalence_note}</p>
                    )}
                  </>
                )}
              </section>

              {/* Contextual Workspace Tabs — eliminates excessive single-page sprawl */}
              <div className="flex items-center gap-6 border-b border-[#E4E7EC] px-1 text-[13px] font-medium">
                {([
                  ['strategy', 'Strategy Comparison'],
                  ['financial', 'Financial Analysis'],
                  ['plan', `Campaign Plan (${res.selected_preview.length})`],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setWsTab(id)}
                    className={`border-b-2 pb-2.5 transition cursor-pointer ${
                      wsTab === id
                        ? 'border-[#065F46] text-[#0D1117] font-semibold'
                        : 'border-transparent text-[#5A6577] hover:text-[#0D1117]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Tab 1: Strategy Comparison — Full-width unclipped table + Frontier & Resilience pair */}
              {wsTab === 'strategy' && (
                <div className="space-y-4">
                  <Panel
                    title="Compare all three objectives"
                    description="Same eligible pool, team capacity, budget, and customer-protection rules. Click any feasible row to activate."
                    bodyClassName="pt-2.5 pb-2 overflow-x-auto"
                  >
                    <table className="w-full text-[12px]">
                      <thead>
                        <tr className="border-y border-[#EFF1F5] bg-[#F8F9FB] text-[10.5px] font-medium text-[#5A6577]">
                          <th className="pl-5 pr-2 py-2 text-left">Strategy / Objective</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">Calls</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">Deposits</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">Campaign</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">Total*</th>
                          <th className="px-2.5 py-2 text-right whitespace-nowrap">Net contrib.</th>
                          <th className="pl-2.5 pr-5 py-2 text-right whitespace-nowrap">All-in ROI</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFF1F5]">
                        <tr className="text-[#5A6577]">
                          <td className="pl-5 pr-2 py-2 whitespace-nowrap">
                            <span className="font-medium text-[#344054]">Traditional Outreach</span>
                            <span className="ml-2 text-[10.5px] text-[#667085]">Random eligible</span>
                          </td>
                          <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtNum(res.strategies.untargeted.contacts_selected)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtINR(res.strategies.untargeted.expected_deposit_mobilization_inr)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtINR(res.strategies.untargeted.campaign_expenditure_inr)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtINR(res.strategies.untargeted.total_all_in_cost_inr)}</td>
                          <td className="px-2.5 py-2 text-right tabular-nums font-medium whitespace-nowrap">{fmtINR(res.strategies.untargeted.estimated_contribution_inr)}</td>
                          <td className="pl-2.5 pr-5 py-2 text-right tabular-nums whitespace-nowrap">{res.strategies.untargeted.primary_roi_pct !== null ? `${res.strategies.untargeted.primary_roi_pct.toFixed(1)}%` : '—'}</td>
                        </tr>
                        {OBJECTIVES.map((o) => {
                          const s = res.objectives[o.id]
                          const isAct = cfg.objective === o.id
                          return (
                            <tr
                              key={o.id}
                              onClick={() => patch({ objective: o.id }, preset)}
                              className={`cursor-pointer transition ${isAct ? 'bg-[#ECFDF5]/80 font-medium' : 'hover:bg-[#F9FAFB]'}`}
                            >
                              <td className="pl-5 pr-2 py-2 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 text-[#0D1117] font-semibold">
                                  {o.title}
                                  {isAct && <span className="h-1.5 w-1.5 rounded-full bg-[#065F46]" />}
                                </span>
                                <span className="ml-2 text-[10.5px] font-normal text-[#5A6577]">{s.feasible ? `${fmtNum(s.review_used)} need review` : 'Exceeds limits'}</span>
                              </td>
                              {s.feasible ? (
                                <>
                                  <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtNum(s.contacts_selected)}</td>
                                  <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtINR(s.expected_deposit_mobilization_inr)}</td>
                                  <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtINR(s.campaign_expenditure_inr)}</td>
                                  <td className="px-2.5 py-2 text-right tabular-nums whitespace-nowrap">{fmtINR(s.total_all_in_cost_inr)}</td>
                                  <td className={`px-2.5 py-2 text-right tabular-nums font-semibold whitespace-nowrap ${s.estimated_contribution_inr >= 0 ? 'text-[#065F46]' : 'text-[#BE123C]'}`}>{fmtINR(s.estimated_contribution_inr)}</td>
                                  <td className="pl-2.5 pr-5 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{s.primary_roi_pct !== null ? `${s.primary_roi_pct.toFixed(1)}%` : '—'}</td>
                                </>
                              ) : (
                                <td colSpan={6} className="pl-2.5 pr-5 py-2 text-right text-[11.5px] text-[#BE123C] whitespace-nowrap">
                                  Infeasible for {fmtINR(cfg.deposit_target_inr)} target under active limits
                                </td>
                              )}
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                    <p className="px-5 pt-2 pb-1 text-[10.5px] text-[#667085]">
                      *Total spend = Campaign spend (outreach + fixed setup) + expected onboarding &amp; servicing. All-in ROI = Net contribution ÷ Total spend ({cfg.holding_period_years} yr). Deposits are liabilities, not profit.
                    </p>
                  </Panel>

                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <Panel
                      title="Spend vs. expected deposits"
                      description="Solved feasible plans — click a dot to switch."
                      className="xl:col-span-5"
                      bodyClassName="px-3 pb-2 pt-1"
                    >
                      <EChart
                        option={frontierOpt}
                        height={210}
                        onClick={(p) => {
                          const id = p?.data?.raw?.id
                          if (id === 'max_contribution' || id === 'max_deposits' || id === 'min_cost_target') {
                            patch({ objective: id }, preset)
                          }
                        }}
                      />
                    </Panel>

                    {!showInfeasibleView ? (
                      <section className="xl:col-span-7 rounded-xl border border-[#E4E7EC] bg-white px-5 py-4 flex flex-col justify-between">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFF1F5]">
                          <div>
                            <h3 className="text-[14px] font-semibold text-[#0D1117]">Target resilience &amp; review impact</h3>
                            <p className="text-[11.5px] text-[#5A6577]">Recalculated from lead-level scores — never proportional.</p>
                          </div>
                          {resil.conditional_review_opportunity.review_contacts > 0 && (
                            <span className="text-[11px] font-medium text-[#B45309] bg-[#FFFAEB] rounded-full px-2.5 py-0.5 whitespace-nowrap">
                              {resil.conditional_review_opportunity.min_reviews_needed_to_meet_target !== null
                                ? `Min ${resil.conditional_review_opportunity.min_reviews_needed_to_meet_target} of ${resil.conditional_review_opportunity.review_contacts} reviews needed`
                                : `${resil.conditional_review_opportunity.review_contacts} reviews add +${fmtINR(resil.conditional_review_opportunity.additional_deposits_inr)}`}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-3.5 py-3">
                          <div>
                            <SectionEyebrow>Without review leads</SectionEyebrow>
                            <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
                              <span className="text-[16px] font-semibold text-[#0D1117]">{fmtINR(resil.ready_only_subset.expected_deposits_inr)}</span>
                              <Pill tone={resil.ready_only_subset.target_achieved ? 'emerald' : 'amber'}>{resil.ready_only_subset.target_achieved ? 'Meets' : 'Short'}</Pill>
                            </div>
                            <div className="text-[11px] text-[#667085]">{fmtNum(resil.ready_only_subset.contacts)} calls · {fmtINR(resil.ready_only_subset.estimated_contribution_inr)} contrib.</div>
                          </div>
                          <div>
                            <SectionEyebrow>Re-optimized pre-cleared</SectionEyebrow>
                            <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
                              <span className="text-[16px] font-semibold text-[#0D1117]">{fmtINR(resil.ready_only_reoptimized.expected_deposits_inr)}</span>
                              <Pill tone={resil.ready_only_reoptimized.target_achieved ? 'emerald' : 'amber'}>{resil.ready_only_reoptimized.target_achieved ? 'Meets' : 'Short'}</Pill>
                            </div>
                            <div className="text-[11px] text-[#667085]">{fmtNum(resil.ready_only_reoptimized.contacts)} calls · {fmtINR(resil.ready_only_reoptimized.estimated_contribution_inr)} contrib.</div>
                          </div>
                          <div>
                            <SectionEyebrow>{resil.downside_conversion_15pct.label}</SectionEyebrow>
                            <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
                              <span className="text-[16px] font-semibold text-[#0D1117]">{fmtINR(resil.downside_conversion_15pct.expected_deposits_inr)}</span>
                              <Pill tone={resil.downside_conversion_15pct.target_achieved ? 'emerald' : 'amber'}>{resil.downside_conversion_15pct.target_achieved ? 'Meets' : 'Short'}</Pill>
                            </div>
                            <div className="text-[11px] text-[#667085]">{fmtINR(resil.downside_conversion_15pct.estimated_contribution_inr)} net contribution</div>
                          </div>
                          <div>
                            <SectionEyebrow>{resil.downside_funding_50bps.label}</SectionEyebrow>
                            <div className="mt-1 flex items-center justify-between gap-2 tabular-nums">
                              <span className="text-[16px] font-semibold text-[#0D1117]">{fmtINR(resil.downside_funding_50bps.estimated_contribution_inr)}</span>
                              <Pill tone={resil.downside_funding_50bps.target_achieved ? 'emerald' : 'amber'}>{resil.downside_funding_50bps.target_achieved ? 'Target met' : 'Short'}</Pill>
                            </div>
                            <div className="text-[11px] text-[#667085]">Contrib. ({fmtINR(resil.downside_funding_50bps.expected_deposits_inr)} deposits)</div>
                          </div>
                        </div>
                        <p className="text-[10.5px] text-[#667085] border-t border-[#EFF1F5] pt-2">{resil.methodology_note}</p>
                      </section>
                    ) : (
                      <section className="xl:col-span-7 rounded-xl border border-[#E4E7EC] bg-white px-5 py-4 flex flex-col justify-between">
                        <div>
                          <h3 className="text-[14px] font-semibold text-[#0D1117]">Current limits vs. full eligible pool</h3>
                          <p className="mt-0.5 text-[12px] text-[#5A6577]">Distinguishing today&apos;s operational ceiling from the absolute pool upper bound.</p>
                        </div>
                        <div className="space-y-3 py-3 text-[12px]">
                          <div>
                            <div className="flex justify-between mb-1"><span className="text-[#344054]">Max achievable under current RM &amp; budget</span><b className="tabular-nums">{fmtINR(inf.max_achievable_current_constraints_inr)}</b></div>
                            <div className="h-2.5 rounded-full bg-[#EFF1F5] overflow-hidden"><div className="h-full bg-[#1D4ED8] rounded-full" style={{ width: `${Math.min(100, inf.max_achievable_current_constraints_inr / inf.requested_target_inr * 100)}%` }} /></div>
                          </div>
                          <div>
                            <div className="flex justify-between mb-1"><span className="text-[#344054]">Eligible pool ceiling (ignoring RM &amp; budget)</span><b className="tabular-nums">{fmtINR(inf.eligible_pool_ceiling_inr)}</b></div>
                            <div className="h-2.5 rounded-full bg-[#EFF1F5] overflow-hidden"><div className="h-full bg-[#B45309] rounded-full" style={{ width: `${Math.min(100, inf.eligible_pool_ceiling_inr / inf.requested_target_inr * 100)}%` }} /></div>
                          </div>
                          <div>
                            <div className="flex justify-between mb-1"><span className="text-[#344054]">Requested target</span><b className="tabular-nums text-[#BE123C]">{fmtINR(inf.requested_target_inr)}</b></div>
                            <div className="h-2.5 rounded-full bg-[#FFF1F3] border border-rose-200 overflow-hidden"><div className="h-full bg-[#BE123C] rounded-full w-full" /></div>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#667085] border-t border-[#EFF1F5] pt-2">Customer-protection rules remain enforced and cannot be relaxed to reach the target.</p>
                      </section>
                    )}
                  </div>
                </div>
              )}

              {/* Tab 2: Financial Analysis */}
              {wsTab === 'financial' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <Panel
                      title="Campaign contribution breakdown"
                      description={`Over ${cfg.holding_period_years} yrs (${opt.spread_breakdown.annual_net_spread_pct.toFixed(2)}% annual net spread).`}
                      className="xl:col-span-5"
                      bodyClassName="px-4 pb-3 pt-2"
                    >
                      <EChart option={waterfallOpt} height={240} />
                    </Panel>
                    <Panel
                      title="Sensitivity to key assumptions"
                      description="Net contribution swing (₹ lakh) around the active plan."
                      className="xl:col-span-7"
                      bodyClassName="px-4 pb-3 pt-2"
                    >
                      <EChart option={tornadoOpt} height={240} />
                    </Panel>
                  </div>
                  <Panel
                    title="Reasons prospects were held or excluded"
                    description={`${fmtNum(cap.ready_eligible_pool)} ready (sim.) · ${fmtNum(prot.review_flagged_eligible)} flagged for review · ${fmtNum(prot.leads_protected_or_paused)} held by protection rules.`}
                    bodyClassName="px-5 pb-4 pt-2"
                  >
                    <EChart option={exclOpt} height={225} />
                  </Panel>
                </div>
              )}

              {/* Tab 3: Campaign Plan */}
              {wsTab === 'plan' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4E7EC] bg-white px-5 py-3 text-[12px] text-[#344054]">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#065F46] shrink-0" />
                      <span>
                        <b className="text-[#0D1117]">{fmtNum(cap.ready_eligible_pool)}</b> ready (sim.) ·{' '}
                        <b className="text-[#0D1117]">{fmtNum(cap.review_used)}</b> included conditionally pending review ·{' '}
                        <b className="text-[#0D1117]">{fmtNum(prot.leads_protected_or_paused)}</b> blocked by protection rules.
                      </span>
                    </div>
                  </div>
                  <Panel
                    title="Recommended contact queue"
                    description="Records selected by the active objective, or high-scoring records held back by rules."
                    action={
                      <div className="flex items-center gap-2">
                        {planTab === 'selected' && (
                          <select
                            value={planFilter}
                            onChange={(e) => setPlanFilter(e.target.value as any)}
                            className="rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1 text-[12px] text-[#344054]"
                          >
                            <option value="all">All selected</option>
                            <option value="ready">Ready (sim.)</option>
                            <option value="review">Manual review</option>
                          </select>
                        )}
                        <div className="flex rounded-lg bg-[#F2F4F7] p-0.5 text-[11.5px] font-medium">
                          <button onClick={() => setPlanTab('selected')} className={`rounded-md px-2.5 py-1 cursor-pointer ${planTab === 'selected' ? 'bg-white text-[#0D1117] shadow-xs' : 'text-[#5A6577]'}`}>
                            Selected ({res.selected_preview.length})
                          </button>
                          <button onClick={() => setPlanTab('held')} className={`rounded-md px-2.5 py-1 cursor-pointer ${planTab === 'held' ? 'bg-white text-[#0D1117] shadow-xs' : 'text-[#5A6577]'}`}>
                            Held ({res.excluded_high_score_preview.length})
                          </button>
                        </div>
                      </div>
                    }
                    bodyClassName="pt-2.5 pb-1 overflow-x-auto"
                  >
                    {planTab === 'selected' ? (
                      <table className="w-full text-[12.5px]">
                        <thead>
                          <tr className="border-y border-[#EFF1F5] bg-[#F8F9FB] text-[11px] font-medium text-[#5A6577]">
                            <th className="px-5 py-2 text-left">Record</th>
                            <th className="px-3 py-2 text-left">Segment</th>
                            <th className="px-3 py-2 text-right">Balance</th>
                            <th className="px-3 py-2 text-right">Score</th>
                            <th className="px-3 py-2 text-right">Est. value</th>
                            <th className="px-5 py-2 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFF1F5]">
                          {filteredSelected.slice(planPage * PLAN_PAGE_SIZE, (planPage + 1) * PLAN_PAGE_SIZE).map((r: any) => (
                            <tr key={r.row_id} className="hover:bg-[#F9FAFB]">
                              <td className="px-5 py-2 mono-id text-[12px] font-medium text-[#0D1117]">#{r.row_id}</td>
                              <td className="px-3 py-2 text-[#344054]">{r.segment}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-[#475467]">{fmtEUR(r.balance_eur)}</td>
                              <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#0D1117]">{fmtPct(r.prob_used, 1)}</td>
                              <td className={`px-3 py-2 text-right tabular-nums ${r.expected_contribution_inr >= 0 ? 'text-[#065F46]' : 'text-[#BE123C]'}`}>{fmtINR(r.expected_contribution_inr, 'exact')}</td>
                              <td className="px-5 py-2 text-right">
                                {r.requires_review ? <Pill tone="amber">Manual review</Pill> : <Pill tone="emerald">Ready (sim.)</Pill>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <table className="w-full text-[12.5px]">
                        <thead>
                          <tr className="border-y border-[#EFF1F5] bg-[#F8F9FB] text-[11px] font-medium text-[#5A6577]">
                            <th className="px-5 py-2 text-left">Record</th>
                            <th className="px-3 py-2 text-left">Segment</th>
                            <th className="px-3 py-2 text-right">Balance</th>
                            <th className="px-3 py-2 text-right">Score</th>
                            <th className="px-5 py-2 text-right">Reason held</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFF1F5]">
                          {res.excluded_high_score_preview.slice(planPage * PLAN_PAGE_SIZE, (planPage + 1) * PLAN_PAGE_SIZE).map((r: any) => (
                            <tr key={r.row_id} className="hover:bg-[#F9FAFB]">
                              <td className="px-5 py-2 mono-id text-[12px] font-medium text-[#0D1117]">#{r.row_id}</td>
                              <td className="px-3 py-2 text-[#344054]">{r.segment}</td>
                              <td className="px-3 py-2 text-right tabular-nums text-[#475467]">{fmtEUR(r.balance_eur)}</td>
                              <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#0D1117]">{fmtPct(r.prob_used, 1)}</td>
                              <td className="px-5 py-2 text-right"><Pill tone="amber">{r.exclusion_label}</Pill></td>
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
                        <div className="flex items-center justify-between border-t border-[#EFF1F5] px-5 py-2.5 text-[12px] text-[#475467]">
                          <span className="tabular-nums">Showing {planPage * PLAN_PAGE_SIZE + 1}–{Math.min(total, (planPage + 1) * PLAN_PAGE_SIZE)} of {total} preview rows</span>
                          <div className="flex items-center gap-2">
                            <button disabled={planPage === 0} onClick={() => setPlanPage((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] bg-white px-2.5 py-1 hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer">
                              <ChevronLeft className="h-3.5 w-3.5" /> Prev
                            </button>
                            <span className="tabular-nums">{planPage + 1} / {pages}</span>
                            <button disabled={planPage + 1 >= pages} onClick={() => setPlanPage((p) => Math.min(pages - 1, p + 1))} className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] bg-white px-2.5 py-1 hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer">
                              Next <ChevronRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    })()}
                  </Panel>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

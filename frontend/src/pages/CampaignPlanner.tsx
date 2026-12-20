import React, { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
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

const OBJECTIVES: { id: ObjectiveId; title: string; subtitle: string }[] = [
  { id: 'max_contribution', title: 'Max Contribution', subtitle: 'Best net value after costs' },
  { id: 'max_deposits', title: 'Max Deposits', subtitle: 'Largest deposit volume' },
  { id: 'min_cost_target', title: 'Min Cost for Target', subtitle: 'Lowest total spend to hit goal' },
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
    label: 'Base case',
    patch: { deposit_cost_pct: 6.41, conversion_multiplier: 1.0, holding_period_years: 1.5, outreach_cost_inr: 350 },
  },
  optimistic: {
    label: 'Optimistic',
    patch: { deposit_cost_pct: 6.00, conversion_multiplier: 1.2, holding_period_years: 2.0, outreach_cost_inr: 300 },
  },
}

const PLAN_PAGE_SIZE = 15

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
        <span className="text-[11px] font-medium text-[#525854] truncate">{label}</span>
        {unit && <span className="text-[10.5px] text-[#7B827D] shrink-0">{unit}</span>}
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
        className="w-full rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1.5 text-[13.5px] font-semibold tabular-nums text-[#111816] outline-none transition focus:border-[#0B5D47] focus:ring-1 focus:ring-[#0B5D47]/20"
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
  const [showAssumptions, setShowAssumptions] = useState(false)
  const [showPolicy, setShowPolicy] = useState(false)
  const [showExclusions, setShowExclusions] = useState(false)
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
    }, 180)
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
      untargeted: '#9CA19B',
      max_contribution: '#0B5D47',
      max_deposits: '#1D4ED8',
      min_cost_target: '#B45309',
    }
    const maxY = Math.max(targetCr * 1.15, ...pts.map((p) => p.expected_deposits_inr / 1e7)) * 1.08
    const maxX = Math.max(...pts.map((p) => p.total_cost_inr / 1e5)) * 1.18
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: '#111816',
        borderWidth: 0,
        textStyle: { color: '#F7F7F5', fontSize: 12 },
        formatter: (params: any) => {
          const p = params.data.raw
          return `<div style="font-weight:600;margin-bottom:3px">${p.label}</div>
            <div>Expected deposits: <b>${fmtINR(p.expected_deposits_inr)}</b></div>
            <div>Total spend: <b>${fmtINR(p.total_cost_inr)}</b></div>
            <div>Net contribution: <b>${fmtINR(p.estimated_contribution_inr)}</b></div>
            <div>Contacts: <b>${fmtNum(p.contacts)}</b></div>`
        },
      },
      grid: { top: 28, right: 26, bottom: 40, left: 54 },
      xAxis: {
        type: 'value',
        min: 0,
        max: Math.ceil(maxX / 5) * 5,
        name: 'Total incremental spend (₹ lakh)',
        nameLocation: 'middle',
        nameGap: 25,
        nameTextStyle: { color: '#5C635F', fontSize: 11 },
        axisLabel: { color: '#5C635F', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#EFECE6' } },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: +(maxY.toFixed(1)),
        name: '₹ crore',
        nameGap: 8,
        nameTextStyle: { color: '#5C635F', fontSize: 10.5 },
        axisLabel: { color: '#5C635F', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#EFECE6' } },
      },
      series: [
        {
          type: 'scatter',
          data: pts.map((p) => {
            const isAct = p.id === cfg.objective
            return {
              value: [+(p.total_cost_inr / 1e5).toFixed(2), +(p.expected_deposits_inr / 1e7).toFixed(2)],
              raw: p,
              symbolSize: isAct ? 18 : 13,
              itemStyle: {
                color: colorMap[p.id] || '#3D4440',
                borderColor: isAct ? '#111816' : '#FFFFFF',
                borderWidth: isAct ? 2.5 : 1.5,
              },
              label: {
                show: true,
                position: p.id === 'min_cost_target' || p.id === 'untargeted' ? 'bottom' : 'top',
                distance: 7,
                formatter: p.label,
                fontSize: 11,
                fontWeight: isAct ? 700 : 500,
                color: isAct ? '#111816' : '#525854',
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
            lineStyle: { color: '#92400E', type: 'dashed', width: 1.2 },
            label: {
              formatter: `Target ₹${targetCr.toFixed(1)} Cr`,
              position: 'insideStartTop',
              distance: 4,
              color: '#92400E',
              fontSize: 10,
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
        backgroundColor: '#111816',
        borderWidth: 0,
        textStyle: { color: '#F7F7F5', fontSize: 12 },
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
        axisLabel: { color: '#3D4440', fontSize: 11, lineHeight: 14 },
        axisLine: { lineStyle: { color: '#E4E2DA' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        name: '₹ lakh',
        nameGap: 8,
        nameTextStyle: { color: '#5C635F', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#EFECE6' } },
        axisLabel: { color: '#5C635F', fontSize: 10.5 },
      },
      series: [
        {
          type: 'bar',
          stack: 'wf',
          silent: true,
          itemStyle: { color: 'transparent' },
          data: [0, Math.max(0, afterOnb), Math.max(0, afterOut), Math.max(0, net), 0],
        },
        {
          type: 'bar',
          stack: 'wf',
          barWidth: 32,
          label: { show: true, position: 'top', fontSize: 10.5, fontWeight: 600, color: '#111816', formatter: (p: any) => `${Number(p.value).toFixed(1)}L` },
          data: [
            { value: +spreadM.toFixed(2), itemStyle: { color: '#111816', borderRadius: [3, 3, 0, 0] } },
            { value: +onb.toFixed(2), itemStyle: { color: '#CBD2CF', borderRadius: [2, 2, 2, 2] } },
            { value: +out.toFixed(2), itemStyle: { color: '#8E9994', borderRadius: [2, 2, 2, 2] } },
            { value: +fix.toFixed(2), itemStyle: { color: '#C27803', borderRadius: [2, 2, 2, 2] } },
            { value: +Math.max(0, net).toFixed(2), itemStyle: { color: net >= 0 ? '#0B5D47' : '#9F1239', borderRadius: [3, 3, 0, 0] } },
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
        backgroundColor: '#111816',
        borderWidth: 0,
        textStyle: { color: '#F7F7F5', fontSize: 12 },
        formatter: (params: any) => {
          const r = rows[params[0].dataIndex]
          return `<div style="font-weight:600;margin-bottom:4px">${r.factor}</div>
            <div style="color:#fda4af">Downside: <b>${fmtINR(r.downside_inr)}</b></div>
            <div>Base scenario: <b>${fmtINR(r.base_inr)}</b></div>
            <div style="color:#a7d3c2">Upside: <b>${fmtINR(r.upside_inr)}</b></div>`
        },
      },
      legend: { top: 0, left: 'center', itemWidth: 11, itemHeight: 9, textStyle: { fontSize: 11, color: '#525854' } },
      grid: { top: 44, right: 20, bottom: 38, left: 196 },
      xAxis: {
        type: 'value',
        min: minX,
        max: maxX,
        splitNumber: 4,
        name: 'Net contribution (₹ lakh)',
        nameLocation: 'middle',
        nameGap: 24,
        nameTextStyle: { color: '#5C635F', fontSize: 10.5 },
        axisLabel: { color: '#5C635F', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#EFECE6' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: rows.map((r: any) => r.factor),
        axisLabel: { color: '#3D4440', fontSize: 11, width: 185, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        { name: 'Downside', type: 'custom', renderItem: renderSeg('#BE123C'), itemStyle: { color: '#BE123C' }, encode: { x: [1, 2], y: 0 }, data: lowVals },
        {
          name: 'Upside',
          type: 'custom',
          renderItem: renderSeg('#0B5D47'),
          itemStyle: { color: '#0B5D47' },
          encode: { x: [1, 2], y: 0 },
          data: highVals,
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: '#111816', width: 1.5, type: 'dashed' },
            label: { formatter: `Base ₹${baseL.toFixed(2)}L`, position: 'start', distance: 6, color: '#111816', fontSize: 10, fontWeight: 600 },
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
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#111816', borderWidth: 0, textStyle: { color: '#F7F7F5', fontSize: 12 } },
      grid: { top: 8, right: 50, bottom: 22, left: 225 },
      xAxis: { type: 'value', splitNumber: 4, splitLine: { lineStyle: { color: '#EFECE6' } }, axisLabel: { color: '#5C635F', fontSize: 10.5 } },
      yAxis: {
        type: 'category',
        inverse: true,
        data: ex.map((e: any) => e.label.replace(' (simulated)', '')),
        axisLabel: { color: '#3D4440', fontSize: 11, width: 215, overflow: 'truncate' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [{
        type: 'bar',
        barWidth: 12,
        data: ex.map((e: any) => ({ value: e.count, itemStyle: { color: e.code.includes('CONSENT') || e.code.includes('STRESS') || e.code.includes('GRIEVANCE') ? '#C27803' : '#C5C9C6', borderRadius: [0, 3, 3, 0] } })),
        label: { show: true, position: 'right', color: '#3D4440', fontSize: 11, formatter: (p: any) => fmtNum(p.value) },
      }],
    }
  }, [res])

  const opt = res?.strategies?.responsible_optimal
  const resil = res?.resilience
  const cap = res?.capacity
  const prot = res?.customer_protection_impact
  const rawCap = cfg.num_rms * cfg.working_days * cfg.contacts_per_day

  const filteredSelected = useMemo(() => {
    if (!res?.selected_preview) return []
    if (planFilter === 'ready') return res.selected_preview.filter((r: any) => !r.requires_review)
    if (planFilter === 'review') return res.selected_preview.filter((r: any) => r.requires_review)
    return res.selected_preview
  }, [res, planFilter])

  const resilAccent =
    resil?.status_code === 'expected_to_meet'
      ? { border: 'border-l-[#0B5D47]', pill: 'emerald' as const, icon: CheckCircle2 }
      : resil?.status_code === 'not_achievable'
        ? { border: 'border-l-[#9F1239]', pill: 'rose' as const, icon: AlertTriangle }
        : { border: 'border-l-[#B45309]', pill: 'amber' as const, icon: AlertTriangle }

  const ResilIcon = resilAccent.icon

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.032em] text-[#111816] leading-tight">Campaign Planner</h1>
          <p className="mt-1 text-[13.5px] text-[#5C635F]">
            Choose a business objective, test team and budget limits, and check target resilience before launching.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => { setCfg(DEFAULT_CFG); setPreset('base') }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD2] bg-white px-3 py-2 text-[12.5px] font-medium text-[#3D4440] transition hover:bg-[#F3F2ED] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button
            onClick={handleExportPdf}
            disabled={!res || exporting}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#111816] px-4 py-2 text-[12.5px] font-semibold text-white transition hover:bg-[#0B5D47] disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> {exporting ? 'Exporting…' : 'Export brief'}
          </button>
        </div>
      </div>

      {/* Unified Warm Control Tray: Objective + Inputs + Expandable Assumptions */}
      <section className="rounded-lg border border-[#E4E2DA] bg-[#F1F0EB] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 flex-1 min-w-[280px] max-w-2xl" role="radiogroup" aria-label="Optimization objective">
            {OBJECTIVES.map((o) => {
              const active = cfg.objective === o.id
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => patch({ objective: o.id }, preset)}
                  className={`rounded-md px-3 py-2 text-left transition cursor-pointer ${
                    active
                      ? 'bg-[#111816] text-white shadow-[0_1px_2px_rgba(17,24,22,0.18)]'
                      : 'bg-white/80 text-[#3D4440] border border-[#DFDDD4] hover:bg-white'
                  }`}
                >
                  <div className="text-[12.5px] font-semibold leading-tight">{o.title}</div>
                  <div className={`mt-0.5 text-[10.5px] leading-tight ${active ? 'text-[#C8D0CC]' : 'text-[#5C635F]'}`}>{o.subtitle}</div>
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded-md bg-white/80 border border-[#DFDDD4] p-0.5">
              {Object.entries(SCENARIO_PRESETS).map(([k, s]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => patch(s.patch, k)}
                  className={`rounded px-2.5 py-1 text-[11.5px] font-medium transition cursor-pointer ${
                    preset === k ? 'bg-[#0B5D47] text-white' : 'text-[#525854] hover:text-[#111816]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <span className="text-[12px] tabular-nums text-[#525854]">
              Capacity: <b className="font-semibold text-[#111816]">{fmtNum(rawCap)}</b>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <NumField label="Deposit target" unit="₹ crore" scale={1e7} step={0.5} min={0} value={cfg.deposit_target_inr} onChange={(v) => patch({ deposit_target_inr: v }, preset)} />
          <NumField label="Campaign budget*" unit="₹ lakh" scale={1e5} step={1} min={0} value={cfg.campaign_budget_inr} onChange={(v) => patch({ campaign_budget_inr: v }, preset)} />
          <NumField label="Relationship managers" unit="people" step={1} min={0} max={200} value={cfg.num_rms} onChange={(v) => patch({ num_rms: Math.round(v) }, preset)} />
          <NumField label="Working days" unit="days" step={1} min={0} max={180} value={cfg.working_days} onChange={(v) => patch({ working_days: Math.round(v) }, preset)} />
          <NumField label="Daily contacts / RM" unit="calls" step={1} min={0} max={200} value={cfg.contacts_per_day} onChange={(v) => patch({ contacts_per_day: Math.round(v) }, preset)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E1DFD7] pt-2.5 text-[11.5px]">
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => setShowAssumptions(!showAssumptions)}
              className="inline-flex items-center gap-1 font-medium text-[#3D4440] hover:text-[#111816] cursor-pointer"
            >
              {showAssumptions ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Financial assumptions
              <span className="font-normal text-[#5C635F] tabular-nums">
                ({cfg.holding_period_years} yr · {fmtINR(cfg.avg_deposit_inr)} avg · {opt?.spread_breakdown?.annual_net_spread_pct?.toFixed(2) ?? '1.53'}% spread)
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowPolicy(!showPolicy)}
              className="inline-flex items-center gap-1 font-medium text-[#3D4440] hover:text-[#111816] cursor-pointer"
            >
              {showPolicy ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              Customer protection
              <span className="font-normal text-[#5C635F]">
                ({cfg.enforce_responsible_policy ? `Active · max ${cfg.max_campaign_contacts} calls` : 'Off — diagnostic'})
              </span>
            </button>
          </div>
          <span className="text-[11px] text-[#5C635F]">
            *Budget covers outreach &amp; fixed setup only. Total spend adds onboarding &amp; servicing.
          </span>
        </div>

        {showAssumptions && (
          <div className="grid grid-cols-2 gap-3 border-t border-[#E1DFD7] pt-3 sm:grid-cols-3 lg:grid-cols-6">
            <NumField label="Avg deposit ticket" unit="₹ lakh" scale={1e5} step={0.25} min={0.1} value={cfg.avg_deposit_inr} onChange={(v) => patch({ avg_deposit_inr: v })} />
            <NumField label="Holding period" unit="years" step={0.25} min={0.25} max={10} value={cfg.holding_period_years} onChange={(v) => patch({ holding_period_years: v })} />
            <NumField label="Deposit cost" unit="% p.a." step={0.1} min={0} max={20} value={cfg.deposit_cost_pct} onChange={(v) => patch({ deposit_cost_pct: v })} />
            <NumField label="Outreach / call" unit="₹" step={25} min={0} value={cfg.outreach_cost_inr} onChange={(v) => patch({ outreach_cost_inr: v })} />
            <NumField label="Onboarding / sub" unit="₹" step={50} min={0} value={cfg.onboarding_cost_inr} onChange={(v) => patch({ onboarding_cost_inr: v })} />
            <NumField label="Fixed setup" unit="₹" step={10000} min={0} value={cfg.fixed_campaign_cost_inr} onChange={(v) => patch({ fixed_campaign_cost_inr: v })} />
            <div className="col-span-full flex flex-wrap items-center gap-6 pt-1">
              <div className="min-w-[260px]">
                <ToggleSwitch
                  label="Tiered costs &amp; deposit sizes"
                  hint="Hypothetical balance-band ticket sizes and channel costs."
                  checked={cfg.differentiated_economics}
                  onChange={(v) => patch({ differentiated_economics: v })}
                />
              </div>
              <div className="min-w-[260px]">
                <ToggleSwitch
                  label="Historical rate adjustment (diagnostic)"
                  hint="Shifts average score to 27.4%; keep off for conservative planning."
                  checked={cfg.min_prob_mode === 'prior_adjusted_diag'}
                  onChange={(v) => patch({ min_prob_mode: v ? 'prior_adjusted_diag' : 'calibrated' })}
                />
              </div>
              <div className="min-w-[220px]">
                <ToggleSwitch
                  label="Skip below-break-even calls"
                  hint="Applies to Max Contribution objective."
                  checked={cfg.skip_negative_ev}
                  onChange={(v) => patch({ skip_negative_ev: v })}
                />
              </div>
            </div>
          </div>
        )}

        {showPolicy && (
          <div className="grid grid-cols-1 gap-x-8 gap-y-1 border-t border-[#E1DFD7] pt-3 sm:grid-cols-2 lg:grid-cols-3">
            <ToggleSwitch label="Explicit consent required" hint="Missing or withdrawn consent blocked (simulated)." checked={cfg.require_explicit_consent} onChange={(v) => patch({ require_explicit_consent: v })} />
            <ToggleSwitch label="Hold default / negative balance" checked={cfg.block_credit_stress} onChange={(v) => patch({ block_credit_stress: v })} />
            <ToggleSwitch label="Hold open grievances" checked={cfg.block_open_grievance} onChange={(v) => patch({ block_open_grievance: v })} />
            <ToggleSwitch label="Contact frequency cap" hint={`Max ${cfg.max_campaign_contacts} prior attempts`} checked={cfg.enforce_fatigue_cap} onChange={(v) => patch({ enforce_fatigue_cap: v })} />
            <ToggleSwitch label="Manual review queue cap" hint={`Cap: ${fmtNum(cfg.suitability_review_capacity)}`} checked={cfg.enforce_suitability_review_cap} onChange={(v) => patch({ enforce_suitability_review_cap: v })} />
            <NumField label="Review capacity" unit="leads" step={100} min={0} max={20000} value={cfg.suitability_review_capacity} onChange={(v) => patch({ suitability_review_capacity: Math.round(v) })} />
          </div>
        )}
      </section>

      {err && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800">{err}</div>}

      {res && opt && resil && (
        <>
          {/* Hero Decision & Resilience Sheet */}
          <section className={`rounded-lg border border-[#E4E2DA] border-l-[3.5px] ${resilAccent.border} bg-white px-6 py-5 ${loading ? 'opacity-70 transition-opacity' : ''}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={resilAccent.pill}>
                  <ResilIcon className="h-3 w-3" /> {resil.label}
                </Pill>
                <Pill tone={res.solver_proven_optimal && res.solver_feasible ? 'emerald' : 'neutral'}>
                  {res.solver_label}
                </Pill>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {res.solver_feasible && opt.contacts_selected > 0 && res.savings_vs_traditional?.contacts_saved > 0 && res.savings_vs_traditional.contacts_saved_pct !== null && (
                  <Pill tone="emerald">{res.savings_vs_traditional.contacts_saved_pct.toFixed(1)}% fewer calls vs. Traditional</Pill>
                )}
                {res.solver_feasible && opt.contacts_selected > 0 && res.savings_vs_traditional?.campaign_spend_saved_inr > 0 && res.savings_vs_traditional.campaign_spend_saved_pct !== null && (
                  <Pill tone="emerald">{res.savings_vs_traditional.campaign_spend_saved_pct.toFixed(1)}% lower campaign spend</Pill>
                )}
              </div>
            </div>

            <h2 className="mt-2.5 text-[18px] font-semibold tracking-[-0.02em] text-[#111816]">
              {res.recommendation.headline}
            </h2>

            {/* Flat 6-metric decision strip — zero nested boxes */}
            <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 border-y border-[#EDEBE4] py-4 sm:grid-cols-3 lg:grid-cols-6">
              <MetricStat
                label="Contacts planned"
                value={fmtNum(opt.contacts_selected)}
                detail={`${cap.utilization_pct}% of ${fmtNum(cap.raw_rm_capacity)} capacity`}
              />
              <MetricStat
                label="Expected subscriptions"
                value={fmtNum(Math.round(opt.expected_conversions))}
                detail={cap.review_used > 0 ? `${fmtNum(cap.review_used)} need manual review` : 'All pre-cleared (sim.)'}
              />
              <MetricStat
                label="Expected deposits"
                value={fmtINR(opt.expected_deposit_mobilization_inr)}
                detail={resil.headroom_pct !== null ? `${resil.headroom_pct >= 0 ? '+' : ''}${resil.headroom_pct.toFixed(1)}% vs. target · liability` : 'Balance-sheet liability'}
              />
              <MetricStat
                label="Campaign spend"
                value={fmtINR(opt.campaign_expenditure_inr)}
                detail={`Budget cap ${fmtINR(cfg.campaign_budget_inr)}`}
              />
              <MetricStat
                label="Total spend*"
                value={fmtINR(opt.total_all_in_cost_inr)}
                detail={`Incl. ${fmtINR(opt.incremental_servicing_cost_inr)} onboarding`}
              />
              <MetricStat
                label={`Net contribution (${cfg.holding_period_years} yr)`}
                value={fmtINR(opt.estimated_contribution_inr)}
                detail={opt.primary_roi_pct !== null ? `All-in ROI ${opt.primary_roi_pct.toFixed(1)}%` : 'No cost basis'}
                tone={opt.estimated_contribution_inr >= 0 ? 'emerald' : 'rose'}
              />
            </div>

            <ul className="mt-3.5 grid grid-cols-1 gap-1.5 md:grid-cols-2 text-[12.5px] leading-snug text-[#3D4440]">
              {(res.recommendation.bullets || []).map((b: string, idx: number) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#0B5D47] shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>

            {res.infeasibility_blockers?.length > 0 && (
              <div className="mt-3 rounded-md bg-[#FDF1F3] border border-rose-200 px-3.5 py-2 text-[12px] text-[#9F1239]">
                <b>Why the target cannot be reached:</b> {res.infeasibility_blockers.join(' ')}
              </div>
            )}

            {res.uniform_equivalence_note && (
              <p className="mt-2.5 text-[11.5px] text-[#5C635F]">{res.uniform_equivalence_note}</p>
            )}
          </section>

          {/* Objective Comparison Matrix + True Solved Spend-vs-Deposit Frontier */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title="Compare all three objectives"
              description="Same eligible pool, team capacity, budget, and protection rules. Click any row to activate."
              className="xl:col-span-7"
              bodyClassName="pt-3 pb-2 overflow-x-auto"
            >
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="border-y border-[#EDEBE4] bg-[#F7F7F5] text-[10.5px] font-medium text-[#525854]">
                    <th className="pl-5 pr-2 py-2 text-left">Strategy / Objective</th>
                    <th className="px-2 py-2 text-right whitespace-nowrap">Calls</th>
                    <th className="px-2 py-2 text-right whitespace-nowrap">Deposits</th>
                    <th className="px-2 py-2 text-right whitespace-nowrap">Campaign</th>
                    <th className="px-2 py-2 text-right whitespace-nowrap">Total*</th>
                    <th className="px-2 py-2 text-right whitespace-nowrap">Net contrib.</th>
                    <th className="pl-2 pr-5 py-2 text-right whitespace-nowrap">ROI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEBE4]">
                  <tr className="text-[#5C635F]">
                    <td className="pl-5 pr-2 py-2.5 whitespace-nowrap">
                      <div className="font-medium text-[#3D4440]">Traditional</div>
                      <div className="text-[10.5px]">Random eligible</div>
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtNum(res.strategies.untargeted.contacts_selected)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtINR(res.strategies.untargeted.expected_deposit_mobilization_inr)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtINR(res.strategies.untargeted.campaign_expenditure_inr)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtINR(res.strategies.untargeted.total_all_in_cost_inr)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums font-medium whitespace-nowrap">{fmtINR(res.strategies.untargeted.estimated_contribution_inr)}</td>
                    <td className="pl-2 pr-5 py-2.5 text-right tabular-nums whitespace-nowrap">{res.strategies.untargeted.primary_roi_pct !== null ? `${res.strategies.untargeted.primary_roi_pct.toFixed(1)}%` : '—'}</td>
                  </tr>
                  {OBJECTIVES.map((o) => {
                    const s = res.objectives[o.id]
                    const isAct = cfg.objective === o.id
                    return (
                      <tr
                        key={o.id}
                        onClick={() => patch({ objective: o.id }, preset)}
                        className={`cursor-pointer transition ${isAct ? 'bg-[#EAF3EF]/75 font-medium' : 'hover:bg-[#FAF9F6]'}`}
                      >
                        <td className="pl-5 pr-2 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 text-[#111816] font-semibold">
                            <span>{o.id === 'min_cost_target' ? 'Min Cost' : o.title}</span>
                            {isAct && <span className="h-1.5 w-1.5 rounded-full bg-[#0B5D47]" aria-label="Active objective" />}
                          </div>
                          <div className="text-[10.5px] font-normal text-[#5C635F]">{s.feasible ? `${fmtNum(s.review_used)} need review` : 'Infeasible'}</div>
                        </td>
                        {s.feasible ? (
                          <>
                            <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtNum(s.contacts_selected)}</td>
                            <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtINR(s.expected_deposit_mobilization_inr)}</td>
                            <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtINR(s.campaign_expenditure_inr)}</td>
                            <td className="px-2 py-2.5 text-right tabular-nums whitespace-nowrap">{fmtINR(s.total_all_in_cost_inr)}</td>
                            <td className={`px-2 py-2.5 text-right tabular-nums font-semibold whitespace-nowrap ${s.estimated_contribution_inr >= 0 ? 'text-[#0B5D47]' : 'text-[#9F1239]'}`}>{fmtINR(s.estimated_contribution_inr)}</td>
                            <td className="pl-2 pr-5 py-2.5 text-right tabular-nums font-semibold whitespace-nowrap">{s.primary_roi_pct !== null ? `${s.primary_roi_pct.toFixed(1)}%` : '—'}</td>
                          </>
                        ) : (
                          <td colSpan={6} className="pl-2 pr-5 py-2.5 text-right text-[11.5px] text-[#9F1239] whitespace-nowrap">
                            Cannot meet {fmtINR(cfg.deposit_target_inr)} under active limits
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="px-5 pt-2.5 pb-1 text-[11px] text-[#5C635F]">
                *Total spend = Campaign spend (outreach + fixed setup) + expected onboarding &amp; servicing. All-in ROI = Net contribution ÷ Total spend over {cfg.holding_period_years} yrs. Deposits are liabilities, not profit.
              </p>
            </Panel>

            <Panel
              title="Spend vs. expected deposits"
              description="Exact feasible solutions only — click a point to switch objective."
              className="xl:col-span-5"
              bodyClassName="px-4 pb-3 pt-2"
            >
              <EChart
                option={frontierOpt}
                height={235}
                onClick={(p) => {
                  const id = p?.data?.raw?.id
                  if (id === 'max_contribution' || id === 'max_deposits' || id === 'min_cost_target') {
                    patch({ objective: id }, preset)
                  }
                }}
              />
            </Panel>
          </div>

          {/* Target Resilience & Manual-Review Counterfactual Strip */}
          <section className="rounded-lg border border-[#E4E2DA] bg-white px-6 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EDEBE4]">
              <div>
                <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#111816]">Target resilience &amp; review impact</h2>
                <p className="text-[12px] text-[#5C635F]">
                  Independent recalculations using lead-level scores — never proportional deductions.
                </p>
              </div>
              {resil.conditional_review_opportunity.review_contacts > 0 && (
                <span className="text-[11.5px] text-[#92400E] bg-[#FEF4E1] rounded-md px-2.5 py-1 font-medium">
                  If {fmtNum(resil.conditional_review_opportunity.review_contacts)} reviews clear: +{fmtINR(resil.conditional_review_opportunity.additional_deposits_inr)} deposits / +{fmtINR(resil.conditional_review_opportunity.additional_contribution_inr)} contrib.
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-4 pt-3.5 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-[#EDEBE4]">
              <div className="lg:pr-4">
                <SectionEyebrow>Plan without review leads</SectionEyebrow>
                <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-[17px] font-semibold text-[#111816]">{fmtINR(resil.ready_only_subset.expected_deposits_inr)}</span>
                  <Pill tone={resil.ready_only_subset.target_achieved ? 'emerald' : 'amber'}>{resil.ready_only_subset.target_achieved ? 'Meets' : 'Short'}</Pill>
                </div>
                <div className="mt-0.5 text-[11.5px] text-[#5C635F]">{fmtNum(resil.ready_only_subset.contacts)} calls · {fmtINR(resil.ready_only_subset.estimated_contribution_inr)} contrib.</div>
              </div>
              <div className="lg:px-4">
                <SectionEyebrow>Re-optimized (pre-cleared)</SectionEyebrow>
                <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-[17px] font-semibold text-[#111816]">{fmtINR(resil.ready_only_reoptimized.expected_deposits_inr)}</span>
                  <Pill tone={resil.ready_only_reoptimized.target_achieved ? 'emerald' : 'amber'}>{resil.ready_only_reoptimized.target_achieved ? 'Meets' : 'Short'}</Pill>
                </div>
                <div className="mt-0.5 text-[11.5px] text-[#5C635F]">{fmtNum(resil.ready_only_reoptimized.contacts)} calls · {fmtINR(resil.ready_only_reoptimized.estimated_contribution_inr)} contrib.</div>
              </div>
              <div className="lg:px-4">
                <SectionEyebrow>{resil.downside_conversion_15pct.label}</SectionEyebrow>
                <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-[17px] font-semibold text-[#111816]">{fmtINR(resil.downside_conversion_15pct.expected_deposits_inr)}</span>
                  <Pill tone={resil.downside_conversion_15pct.target_achieved ? 'emerald' : 'amber'}>{resil.downside_conversion_15pct.target_achieved ? 'Meets' : 'Short'}</Pill>
                </div>
                <div className="mt-0.5 text-[11.5px] text-[#5C635F]">{fmtINR(resil.downside_conversion_15pct.estimated_contribution_inr)} net contribution</div>
              </div>
              <div className="lg:pl-4">
                <SectionEyebrow>{resil.downside_funding_50bps.label}</SectionEyebrow>
                <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                  <span className="text-[17px] font-semibold text-[#111816]">{fmtINR(resil.downside_funding_50bps.estimated_contribution_inr)}</span>
                  <Pill tone={resil.downside_funding_50bps.target_achieved ? 'emerald' : 'amber'}>{resil.downside_funding_50bps.target_achieved ? 'Target met' : 'Short'}</Pill>
                </div>
                <div className="mt-0.5 text-[11.5px] text-[#5C635F]">Net contribution ({fmtINR(resil.downside_funding_50bps.expected_deposits_inr)} deposits)</div>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[#7B827D]">{resil.methodology_note} {res.prob_mode_note}</p>
          </section>

          {/* Financial Breakdown & Diverging Sensitivity */}
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <Panel
              title="Campaign Contribution"
              description={`Breakdown over ${cfg.holding_period_years} yrs (${opt.spread_breakdown.annual_net_spread_pct.toFixed(2)}% annual net spread).`}
              className="xl:col-span-5"
              bodyClassName="px-4 pb-3 pt-2"
            >
              <EChart option={waterfallOpt} height={240} />
            </Panel>
            <Panel
              title="Sensitivity to Key Assumptions"
              description="Net contribution swing (₹ lakh) relative to the active base plan."
              className="xl:col-span-7"
              bodyClassName="px-4 pb-3 pt-2"
            >
              <EChart option={tornadoOpt} height={240} />
            </Panel>
          </div>

          {/* Customer Protection Impact */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E4E2DA] bg-white px-5 py-3.5 text-[12.5px]">
            <div className="flex items-center gap-2.5 text-[#3D4440]">
              <ShieldCheck className="h-4 w-4 text-[#0B5D47] shrink-0" />
              <span>
                <b className="font-semibold text-[#111816]">Customer Protection Impact:</b>{' '}
                {fmtNum(cap.ready_eligible_pool)} ready (sim.) · {fmtNum(prot.review_flagged_eligible)} flagged for review ({fmtNum(cap.review_used)} conditional) · {fmtNum(prot.leads_protected_or_paused)} held by protection rules.
              </span>
            </div>
            <button onClick={() => setShowExclusions(!showExclusions)} className="text-[12px] font-medium text-[#0B5D47] hover:underline cursor-pointer">
              {showExclusions ? 'Hide exclusion breakdown' : 'View exclusion breakdown'}
            </button>
          </div>
          {showExclusions && (
            <Panel title="Reasons prospects were held or excluded" description="Simulated consent, grievance, review queue, and contact limits." bodyClassName="px-5 pb-4 pt-2">
              <EChart option={exclOpt} height={235} />
            </Panel>
          )}

          {/* Actionable Campaign Plan */}
          <Panel
            title="Actionable Campaign Plan"
            description="Top-ranked records selected by the active objective, or high-scoring records held by active rules."
            action={
              <div className="flex items-center gap-2">
                {planTab === 'selected' && (
                  <select
                    value={planFilter}
                    onChange={(e) => setPlanFilter(e.target.value as any)}
                    className="rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 text-[12px] text-[#3D4440]"
                  >
                    <option value="all">All selected</option>
                    <option value="ready">Ready (sim.)</option>
                    <option value="review">Manual review</option>
                  </select>
                )}
                <div className="flex rounded-md bg-[#F1F0EB] p-0.5 text-[12px] font-medium">
                  <button onClick={() => setPlanTab('selected')} className={`rounded px-2.5 py-1 cursor-pointer ${planTab === 'selected' ? 'bg-white text-[#111816] shadow-xs' : 'text-[#5C635F]'}`}>
                    Selected ({res.selected_preview.length})
                  </button>
                  <button onClick={() => setPlanTab('held')} className={`rounded px-2.5 py-1 cursor-pointer ${planTab === 'held' ? 'bg-white text-[#111816] shadow-xs' : 'text-[#5C635F]'}`}>
                    Held ({res.excluded_high_score_preview.length})
                  </button>
                </div>
              </div>
            }
            bodyClassName="pt-3 pb-1 overflow-x-auto"
          >
            {planTab === 'selected' ? (
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-y border-[#EDEBE4] bg-[#F7F7F5] text-[11px] font-medium text-[#525854]">
                    <th className="px-6 py-2 text-left">Record</th>
                    <th className="px-3 py-2 text-left">Segment</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                    <th className="px-3 py-2 text-right">Score</th>
                    <th className="px-3 py-2 text-right">Est. value</th>
                    <th className="px-6 py-2 text-right">Action status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEBE4]">
                  {filteredSelected.slice(planPage * PLAN_PAGE_SIZE, (planPage + 1) * PLAN_PAGE_SIZE).map((r: any) => (
                    <tr key={r.row_id} className="hover:bg-[#FAF9F6]">
                      <td className="px-6 py-2 mono-id text-[12px] font-medium text-[#111816]">#{r.row_id}</td>
                      <td className="px-3 py-2 text-[#3D4440]">{r.segment}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#525854]">{fmtEUR(r.balance_eur)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#111816]">{fmtPct(r.prob_used, 1)}</td>
                      <td className={`px-3 py-2 text-right tabular-nums ${r.expected_contribution_inr >= 0 ? 'text-[#0B5D47]' : 'text-[#9F1239]'}`}>{fmtINR(r.expected_contribution_inr, 'exact')}</td>
                      <td className="px-6 py-2 text-right">
                        {r.requires_review ? <Pill tone="amber">Manual review</Pill> : <Pill tone="emerald">Ready (sim.)</Pill>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-y border-[#EDEBE4] bg-[#F7F7F5] text-[11px] font-medium text-[#525854]">
                    <th className="px-6 py-2 text-left">Record</th>
                    <th className="px-3 py-2 text-left">Segment</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                    <th className="px-3 py-2 text-right">Score</th>
                    <th className="px-6 py-2 text-right">Reason held</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDEBE4]">
                  {res.excluded_high_score_preview.slice(planPage * PLAN_PAGE_SIZE, (planPage + 1) * PLAN_PAGE_SIZE).map((r: any) => (
                    <tr key={r.row_id} className="hover:bg-[#FAF9F6]">
                      <td className="px-6 py-2 mono-id text-[12px] font-medium text-[#111816]">#{r.row_id}</td>
                      <td className="px-3 py-2 text-[#3D4440]">{r.segment}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#525854]">{fmtEUR(r.balance_eur)}</td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#111816]">{fmtPct(r.prob_used, 1)}</td>
                      <td className="px-6 py-2 text-right"><Pill tone="amber">{r.exclusion_label}</Pill></td>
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
                <div className="flex items-center justify-between border-t border-[#EDEBE4] px-6 py-2.5 text-[12px] text-[#525854]">
                  <span className="tabular-nums">
                    Showing {planPage * PLAN_PAGE_SIZE + 1}–{Math.min(total, (planPage + 1) * PLAN_PAGE_SIZE)} of {total} preview rows
                  </span>
                  <div className="flex items-center gap-2">
                    <button disabled={planPage === 0} onClick={() => setPlanPage((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 hover:bg-[#F7F7F5] disabled:opacity-40 cursor-pointer">
                      <ChevronLeft className="h-3.5 w-3.5" /> Prev
                    </button>
                    <span className="tabular-nums">{planPage + 1} / {pages}</span>
                    <button disabled={planPage + 1 >= pages} onClick={() => setPlanPage((p) => Math.min(pages - 1, p + 1))} className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 hover:bg-[#F7F7F5] disabled:opacity-40 cursor-pointer">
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

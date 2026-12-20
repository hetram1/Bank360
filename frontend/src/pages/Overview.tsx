import React, { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { EChart } from '../components/EChart'
import { MetricStat, Panel } from '../components/UI'
import { fmtFromCrore, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
  onNavigate: (tab: 'overview' | 'customers' | 'planner' | 'markets') => void
  onOpenMethodology: () => void
}

export const Overview: React.FC<Props> = ({ data, onNavigate, onOpenMethodology }) => {
  const { data_summary: ds, sales_headline: sh, segment_highlights: segs, india_headline: ih } = data
  const g10 = sh.gain_at_10pct
  const g20 = sh.gain_at_20pct

  const comparisonOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#0F172A',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
      formatter: (params: any) => {
        const i = params[0].dataIndex
        const g = i === 0 ? g10 : g20
        return `<div style="font-weight:600;margin-bottom:4px">Top ${g.capacity_pct}% outreach (${fmtNum(g.capacity_k)} calls)</div>
          <div>Targeted outreach: <b>${fmtNum(g.model_conversions)}</b> subscriptions</div>
          <div>Traditional random: <b>${Math.round(g.random_mean_conversions).toLocaleString('en-IN')}</b> subscriptions</div>
          <div>Difference: <b>+${Math.round(g.incremental_conversions)}</b> (${g.lift.toFixed(2)}× historical lift)</div>`
      },
    },
    legend: { top: 0, left: 'left', itemWidth: 10, itemHeight: 10, textStyle: { color: '#475569', fontSize: 12 } },
    grid: { top: 44, right: 16, bottom: 32, left: 48 },
    xAxis: {
      type: 'category',
      data: [`10% capacity (${fmtNum(g10.capacity_k)} calls)`, `20% capacity (${fmtNum(g20.capacity_k)} calls)`],
      axisLabel: { color: '#334155', fontSize: 12 },
      axisLine: { lineStyle: { color: '#E5E7EB' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      splitNumber: 4,
      splitLine: { lineStyle: { color: '#F1F5F9' } },
      axisLabel: { color: '#64748B', fontSize: 11 },
    },
    series: [
      {
        name: 'Traditional outreach',
        type: 'bar',
        barWidth: 36,
        barGap: '22%',
        data: [Math.round(g10.random_mean_conversions), Math.round(g20.random_mean_conversions)],
        itemStyle: { color: '#CBD5E1', borderRadius: [5, 5, 0, 0] },
        label: { show: true, position: 'top', color: '#64748B', fontSize: 12, fontWeight: 500, formatter: (p: any) => fmtNum(p.value) },
      },
      {
        name: 'Targeted outreach',
        type: 'bar',
        barWidth: 36,
        data: [g10.model_conversions, g20.model_conversions],
        itemStyle: { color: '#047857', borderRadius: [5, 5, 0, 0] },
        label: { show: true, position: 'top', color: '#047857', fontSize: 12, fontWeight: 600, formatter: (p: any) => fmtNum(p.value) },
      },
    ],
  }), [g10, g20])

  const segOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#0F172A',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
      formatter: (p: any) => {
        const s = segs[p[0].dataIndex]
        return `<div style="font-weight:600;margin-bottom:3px">${s.segment}</div>
          <div>Response rate: <b>${(s.conversion_rate * 100).toFixed(1)}%</b></div>
          <div>Records: <b>${fmtNum(s.records)}</b></div>`
      },
    },
    grid: { top: 24, right: 48, bottom: 20, left: 205 },
    xAxis: {
      type: 'value',
      max: 72,
      splitNumber: 3,
      axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 },
      splitLine: { lineStyle: { color: '#F1F5F9' } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: segs.map((s: any) => s.segment),
      axisLabel: { color: '#1E293B', fontSize: 12 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 16,
        data: segs.map((s: any) => ({
          value: +(s.conversion_rate * 100).toFixed(1),
          itemStyle: { color: s.segment === 'Review Required' ? '#D97706' : s.conversion_rate >= ds.overall_conversion_rate ? '#047857' : '#94A3B8', borderRadius: [0, 4, 4, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          formatter: '{c}%',
          color: '#334155',
          fontSize: 11.5,
          fontWeight: 500,
          backgroundColor: '#FFFFFF',
          padding: [1, 3],
          borderRadius: 2,
        },
        z: 10,
        markLine: {
          silent: true,
          symbol: 'none',
          z: 0,
          lineStyle: { color: '#94A3B8', type: 'dashed', width: 1 },
          label: { formatter: `Avg ${fmtPct(ds.overall_conversion_rate)}`, position: 'start', distance: 6, color: '#64748B', fontSize: 10.5 },
          data: [{ xAxis: +(ds.overall_conversion_rate * 100).toFixed(1) }],
        },
      },
    ],
  }), [segs, ds])

  const extraSubs10 = Math.round(g10.incremental_conversions)

  return (
    <div className="space-y-8">
      {/* Calm, direct hero */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-semibold tracking-[-0.03em] text-[#0F172A] leading-tight">
            Banking opportunities, at a glance.
          </h1>
          <p className="mt-1.5 text-[14.5px] text-[#475569]">
            Prioritize deposit outreach, plan team capacity, and explore Indian banking markets with transparent evidence.
          </p>
        </div>
        <button
          onClick={() => onNavigate('planner')}
          className="inline-flex items-center gap-2 rounded-lg bg-[#047857] px-5 py-2.5 text-[13.5px] font-semibold text-white transition hover:bg-[#065F46] cursor-pointer"
        >
          Plan a campaign
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>

      {/* Flat horizontal KPI strip — zero card-in-card clutter */}
      <div className="grid grid-cols-2 gap-6 border-y border-[#E5E7EB] py-6 lg:grid-cols-4">
        <MetricStat
          label="Campaign records reviewed"
          value={fmtNum(ds.campaign_records)}
          detail={`${fmtPct(ds.overall_conversion_rate)} overall historical subscription rate`}
        />
        <MetricStat
          label="Targeted vs. traditional lift"
          value={`${g10.lift.toFixed(2)}×`}
          detail={`At 10% capacity (${fmtNum(g10.capacity_k)} calls) · historical eval`}
          tone="emerald"
        />
        <MetricStat
          label="Additional subscriptions"
          value={`+${fmtNum(extraSubs10)}`}
          detail={`${fmtNum(g10.model_conversions)} targeted vs. ${Math.round(g10.random_mean_conversions)} random`}
          tone="emerald"
        />
        <MetricStat
          label="India SCB deposits (Mar 2025)"
          value={fmtFromCrore(ih.all_india_deposits_2025_cr)}
          detail={`+${fmtPct(ih.all_india_deposit_yoy)} year-on-year · C-D ${fmtPct(ih.all_india_cd_ratio)}`}
        />
      </div>

      {/* Primary Insight: Targeted vs Traditional + Segments */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Panel
          title="Targeted vs. traditional outreach"
          description={`Historical evaluation at equal capacity (n=${fmtNum(ds.holdout_records)}) — not proven live uplift.`}
          className="xl:col-span-6"
          bodyClassName="px-6 pb-5 pt-4"
        >
          <EChart option={comparisonOpt} height={275} />
        </Panel>

        <Panel
          title="Most promising customer segments"
          description="Historical subscription rate by relationship and balance profile."
          action={
            <button onClick={() => onNavigate('customers')} className="text-[12.5px] font-medium text-[#047857] hover:text-[#065F46] cursor-pointer">
              View customers →
            </button>
          }
          className="xl:col-span-6"
          bodyClassName="px-6 pb-5 pt-4"
        >
          <EChart option={segOpt} height={275} />
        </Panel>
      </div>

      {/* Actionable takeaway + compact India snapshot */}
      <div className="grid grid-cols-1 gap-6 items-stretch xl:grid-cols-12">
        <div className="xl:col-span-7 flex flex-col justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-5">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#047857]">Key Takeaway</div>
            <p className="mt-1.5 text-[16.5px] font-medium leading-snug text-[#0F172A]">
              Focusing the first 10% of calls on non-demographic relationship signals captured{' '}
              <span className="text-[#047857]">{fmtNum(g10.model_conversions)} subscriptions</span> instead of{' '}
              {Math.round(g10.random_mean_conversions)} from random outreach.
            </p>
            <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg border border-emerald-200/60 bg-white/80 px-4 py-3 tabular-nums">
              <div>
                <div className="text-[11px] font-medium text-[#475569]">Random @ 10%</div>
                <div className="mt-0.5 text-[18px] font-semibold text-[#334155]">{Math.round(g10.random_mean_conversions)}</div>
                <div className="text-[11px] text-[#64748B]">{fmtNum(g10.capacity_k)} calls</div>
              </div>
              <div className="border-l border-emerald-100 pl-3">
                <div className="text-[11px] font-medium text-[#475569]">Targeted @ 10%</div>
                <div className="mt-0.5 text-[18px] font-semibold text-[#047857]">{fmtNum(g10.model_conversions)}</div>
                <div className="text-[11px] text-[#047857]">+{fmtNum(extraSubs10)} more</div>
              </div>
              <div className="border-l border-emerald-100 pl-3">
                <div className="text-[11px] font-medium text-[#475569]">Historical lift</div>
                <div className="mt-0.5 text-[18px] font-semibold text-[#0F172A]">{g10.lift.toFixed(2)}×</div>
                <div className="text-[11px] text-[#64748B]">At 20%: {g20.lift.toFixed(2)}×</div>
              </div>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-[#475569]">
              Higher-balance savers without recorded loans responded at more than double the rate of borrowers with similar balances. Adjust costs, funding spread, and consent rules in Campaign Planner to turn this ranking into a feasible plan.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-emerald-200/60 pt-3">
            <button
              onClick={() => onNavigate('planner')}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#047857] hover:text-[#065F46] cursor-pointer"
            >
              Open Campaign Planner <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={onOpenMethodology}
              className="text-[12.5px] font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              Review data sources &amp; evaluation details
            </button>
          </div>
        </div>

        <Panel
          title="Indian banking snapshot"
          description="Official state-level deposits (end-March 2025)."
          action={
            <button onClick={() => onNavigate('markets')} className="text-[12.5px] font-medium text-[#047857] hover:text-[#065F46] cursor-pointer">
              Market Insights →
            </button>
          }
          className="xl:col-span-5"
          bodyClassName="px-6 pb-4 pt-3"
        >
          <div className="divide-y divide-[#F1F5F9]">
            {ih.top_screened_states.slice(0, 4).map((st: any) => (
              <div key={st.name} className="flex items-center justify-between py-2.5 text-[13px]">
                <div>
                  <div className="font-medium text-[#0F172A]">{st.name}</div>
                  <div className="text-[11.5px] text-[#475569]">{st.region} · C-D {fmtPct(st.cd_ratio_2025)}</div>
                </div>
                <div className="text-right tabular-nums">
                  <div className="font-medium text-[#0F172A]">{fmtFromCrore(st.deposits_2025_cr)}</div>
                  <div className="text-[11.5px] font-medium text-[#047857]">+{fmtPct(st.deposit_yoy_2025)} YoY</div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <p className="text-[11.5px] text-[#64748B] border-t border-[#E5E7EB] pt-3">
        Campaign findings use historical Portuguese bank records (inferred 2008–2010, UCI Bank Marketing) and are kept strictly separate from Indian banking data (RBI BSR / Economic Survey &amp; ICICI Bank standalone filings). Predicted likelihoods are not validated live forecasts for Indian customers.
      </p>
    </div>
  )
}

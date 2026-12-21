import React, { useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Panel, SectionEyebrow } from '../components/UI'
import { fmtFromCrore, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
  onNavigate: (tab: 'overview' | 'customers' | 'planner' | 'markets') => void
  onSelectSegment?: (seg: string) => void
  onOpenMethodology: () => void
}

const EXPLORE_PCTS = [5, 10, 15, 20, 30, 50]

export const Overview: React.FC<Props> = ({ data, onNavigate, onSelectSegment, onOpenMethodology }) => {
  const { data_summary: ds, sales_headline: sh, segment_highlights: segs, india_headline: ih } = data
  const [capPct, setCapPct] = useState<number>(10)

  const gains: any[] = sh.capacity_matched_gains || [sh.gain_at_10pct, sh.gain_at_20pct]
  const seriesPoints = useMemo(
    () => gains.filter((g) => EXPLORE_PCTS.includes(Math.round(g.capacity_pct))),
    [gains]
  )
  const active = useMemo(
    () => seriesPoints.find((g) => Math.round(g.capacity_pct) === capPct) || sh.gain_at_10pct,
    [seriesPoints, capPct, sh.gain_at_10pct]
  )

  const chartOpt = useMemo(() => {
    const activeIdx = seriesPoints.findIndex((g) => Math.round(g.capacity_pct) === capPct)
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: '#0C1118',
        borderWidth: 0,
        textStyle: { color: '#F5F6F8', fontSize: 12 },
        formatter: (params: any) => {
          const g = seriesPoints[params[0].dataIndex]
          const rMean = Math.round(g.random_mean_conversions)
          return `<div style="font-weight:600;margin-bottom:4px">Top ${g.capacity_pct}% outreach (${fmtNum(g.capacity_k)} calls)</div>
            <div>Ranked selection: <b>${fmtNum(g.model_conversions)}</b> (${(g.model_precision * 100).toFixed(1)}% positive)</div>
            <div>Random selection: <b>${fmtNum(rMean)}</b> (${(g.random_precision * 100).toFixed(1)}% positive)</div>
            <div style="color:#6EE7B7;margin-top:2px">+${fmtNum(Math.round(g.incremental_conversions))} subscriptions · ${g.lift.toFixed(2)}× lift</div>`
        },
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: '#475467', fontSize: 11.5 } },
      grid: { top: 34, right: 12, bottom: 28, left: 46 },
      xAxis: {
        type: 'category',
        data: seriesPoints.map((g) => `${g.capacity_pct}%`),
        axisLabel: {
          color: (v: string) => (v === `${capPct}%` ? '#0D1117' : '#667085'),
          fontWeight: (v: string) => (v === `${capPct}%` ? 700 : 400),
          fontSize: 11.5,
        },
        axisLine: { lineStyle: { color: '#E4E7EC' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitNumber: 4,
        splitLine: { lineStyle: { color: '#EFF1F5' } },
        axisLabel: { color: '#667085', fontSize: 11 },
      },
      series: [
        {
          name: 'Random selection',
          type: 'bar',
          barMaxWidth: 26,
          barGap: '18%',
          itemStyle: { color: '#94A3B8' },
          data: seriesPoints.map((g, i) => ({
            value: Math.round(g.random_mean_conversions),
            itemStyle: {
              color: i === activeIdx ? '#64748B' : '#DCE1E7',
              borderRadius: [3, 3, 0, 0],
            },
          })),
        },
        {
          name: 'Ranked selection',
          type: 'bar',
          barMaxWidth: 26,
          itemStyle: { color: '#065F46' },
          data: seriesPoints.map((g, i) => ({
            value: g.model_conversions,
            itemStyle: {
              color: i === activeIdx ? '#065F46' : '#B7D9CD',
              borderRadius: [3, 3, 0, 0],
            },
            label: {
              show: i === activeIdx,
              position: 'top',
              formatter: (p: any) => fmtNum(p.value),
              color: '#065F46',
              fontSize: 11.5,
              fontWeight: 700,
            },
          })),
        },
      ],
    }
  }, [seriesPoints, capPct])

  const extraSubs = Math.round(active.incremental_conversions)
  const randSubs = Math.round(active.random_mean_conversions)
  const orderedSegs = useMemo(
    () => [...segs].sort((a: any, b: any) => b.conversion_rate - a.conversion_rate),
    [segs]
  )

  return (
    <div className="space-y-5">
      {/* Concise, professional heading */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[#0D1117] leading-tight">
            Deposit Outreach &amp; Market Overview
          </h1>
          <p className="mt-1 text-[13.5px] text-[#5A6577]">
            Historical campaign effectiveness, segment response patterns, and Indian banking market scale.
          </p>
        </div>
        <button
          onClick={() => onNavigate('planner')}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0D1117] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#065F46] cursor-pointer"
        >
          Plan a campaign
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Primary Evidence Panel — Interactive Historical Outreach Comparison */}
      <section className="rounded-xl border border-[#E4E7EC] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFF1F5] px-6 py-3.5">
          <div>
            <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#0D1117]">
              Historical outreach effectiveness by call capacity
            </h2>
            <p className="mt-0.5 text-[12px] text-[#5A6577]">
              Evaluated on {fmtNum(ds.holdout_records)} historical records ({fmtPct(ds.holdout_base_rate)} base rate) — associative ranking, not live campaign uplift.
            </p>
          </div>
          <div className="flex items-center rounded-lg bg-[#F2F4F7] p-0.5" role="group" aria-label="Outreach capacity percentage">
            {EXPLORE_PCTS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setCapPct(pct)}
                className={`rounded-md px-2.5 py-1 text-[12px] font-medium tabular-nums transition cursor-pointer ${
                  capPct === pct
                    ? 'bg-white text-[#0D1117] shadow-xs'
                    : 'text-[#5A6577] hover:text-[#0D1117]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 flex flex-col justify-between p-6 lg:border-r lg:border-[#EFF1F5]">
            <div>
              <SectionEyebrow>Top {active.capacity_pct}% capacity · {fmtNum(active.capacity_k)} calls</SectionEyebrow>
              <div className="mt-2.5 flex items-baseline gap-2.5 tabular-nums">
                <span className="font-display text-[42px] font-semibold leading-none tracking-[-0.04em] text-[#065F46]">
                  {fmtNum(active.model_conversions)}
                </span>
                <span className="text-[15px] text-[#5A6577]">
                  vs. <b className="font-semibold text-[#0D1117]">{fmtNum(randSubs)}</b> random
                </span>
              </div>
              <p className="mt-2 text-[13px] text-[#344054]">
                <b className="font-semibold text-[#0D1117]">+{fmtNum(extraSubs)}</b> historical subscriptions captured (<b className="tabular-nums">{active.lift.toFixed(2)}×</b> lift).
              </p>

              {/* True 0%–100% scale comparison bars */}
              <div className="mt-5 space-y-3">
                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="font-medium text-[#0D1117]">Ranked selection positive rate</span>
                    <span className="font-semibold tabular-nums text-[#065F46]">{fmtPct(active.model_precision, 1)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFF1F5] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#065F46] transition-all duration-300"
                      style={{ width: `${Math.min(100, active.model_precision * 100)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#5A6577]">Random selection positive rate</span>
                    <span className="font-medium tabular-nums text-[#475467]">{fmtPct(active.random_precision, 1)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFF1F5] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#94A3B8] transition-all duration-300"
                      style={{ width: `${Math.min(100, active.random_precision * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="flex justify-between text-[10px] text-[#98A2B3] tabular-nums pt-0.5">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-[#EFF1F5] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#5A6577]">
              <span>95% interval: {fmtNum(active.model_ci_95[0])}–{fmtNum(active.model_ci_95[1])} vs. {fmtNum(active.random_ci_95[0])}–{fmtNum(active.random_ci_95[1])}</span>
              <button onClick={onOpenMethodology} className="font-medium text-[#065F46] hover:underline cursor-pointer">
                Evaluation details
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 p-6">
            <EChart
              option={chartOpt}
              height={252}
              onClick={(p) => {
                if (p?.name) {
                  const n = parseInt(String(p.name).replace('%', ''), 10)
                  if (EXPLORE_PCTS.includes(n)) setCapPct(n)
                }
              }}
            />
            <p className="mt-1 text-[11.5px] text-[#667085]">
              Click any bar or capacity button to compare captured subscriptions at equal outreach volume.
            </p>
          </div>
        </div>
      </section>

      {/* Bottom Two-Column Bridge */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
        <Panel
          title="Historical response by customer segment"
          description={`${fmtNum(ds.campaign_records)} records (${fmtPct(ds.overall_conversion_rate)} avg). Bars use a true 0–100% scale.`}
          action={
            <button onClick={() => onNavigate('customers')} className="text-[12px] font-medium text-[#065F46] hover:underline whitespace-nowrap cursor-pointer">
              Explore Customers →
            </button>
          }
          className="lg:col-span-7"
          bodyClassName="px-5 pb-4 pt-2"
        >
          <div className="divide-y divide-[#EFF1F5]">
            {orderedSegs.map((s: any) => (
              <button
                key={s.code}
                type="button"
                onClick={() => {
                  if (onSelectSegment) onSelectSegment(s.segment)
                  else onNavigate('customers')
                }}
                className="flex w-full items-center gap-4 py-2 text-left transition hover:bg-[#F8F9FB] px-2 -mx-2 rounded-lg cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-[#0D1117] truncate">{s.segment}</span>
                    <span className={`text-[12.5px] font-semibold tabular-nums ${s.segment === 'Review Required' ? 'text-[#B45309]' : 'text-[#065F46]'}`}>
                      {fmtPct(s.conversion_rate)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="h-1.5 flex-1 rounded-full bg-[#EFF1F5] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, s.conversion_rate * 100)}%`,
                          backgroundColor: s.segment === 'Review Required' ? '#D97706' : s.conversion_rate >= ds.overall_conversion_rate ? '#065F46' : '#94A3B8',
                        }}
                      />
                    </div>
                    <span className="text-[11px] tabular-nums text-[#667085] w-[88px] text-right shrink-0">
                      {fmtNum(s.records)} records
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
          <div className="flex justify-between text-[10px] text-[#98A2B3] tabular-nums mt-1.5 pr-[100px]">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </div>
        </Panel>

        <Panel
          title="Indian banking market"
          description="End-March 2025 · RBI BSR 1 & 2."
          action={
            <button onClick={() => onNavigate('markets')} className="text-[12px] font-medium text-[#065F46] hover:underline whitespace-nowrap cursor-pointer">
              Market Insights →
            </button>
          }
          className="lg:col-span-5 flex flex-col justify-between"
          bodyClassName="px-5 pb-4 pt-2 flex-1 flex flex-col justify-between"
        >
          <div className="divide-y divide-[#EFF1F5]">
            <div className="flex items-baseline justify-between py-3">
              <div>
                <div className="text-[12px] text-[#475467]">Aggregate SCB deposits</div>
                <div className="mt-0.5 text-[11px] text-[#667085]">Excludes inter-bank deposits</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[17.5px] font-semibold tracking-[-0.02em] text-[#0D1117]">{fmtFromCrore(ih.all_india_deposits_2025_cr, true)}</div>
                <div className="text-[11px] font-medium text-[#065F46]">+{fmtPct(ih.all_india_deposit_yoy)} YoY</div>
              </div>
            </div>
            <div className="flex items-baseline justify-between py-3">
              <div>
                <div className="text-[12px] text-[#475467]">Outstanding bank credit</div>
                <div className="mt-0.5 text-[11px] text-[#667085]">Sanction basis · {ds.states_tracked} states &amp; UTs</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[17.5px] font-semibold tracking-[-0.02em] text-[#0D1117]">{fmtFromCrore(ih.all_india_credit_2025_cr, true)}</div>
                <div className="text-[11px] font-medium text-[#065F46]">+{fmtPct(ih.all_india_credit_yoy)} YoY</div>
              </div>
            </div>
            <div className="flex items-baseline justify-between py-3">
              <div>
                <div className="text-[12px] text-[#475467]">Credit-to-deposit ratio</div>
                <div className="mt-0.5 text-[11px] text-[#667085]">Does not directly measure local credit demand</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[17.5px] font-semibold tracking-[-0.02em] text-[#0D1117]">{fmtPct(ih.all_india_cd_ratio)}</div>
                <div className="text-[11px] text-[#667085]">All-India average</div>
              </div>
            </div>
          </div>

          <div className="mt-3 rounded-lg bg-[#F5F6F8] border border-[#EFF1F5] px-3.5 py-2 text-[11px] leading-snug text-[#5A6577]">
            Campaign records (Portugal, inferred 2008–2010) and Indian banking statistics are kept separate. Scores are not validated forecasts for Indian customers.
          </div>
        </Panel>
      </div>
    </div>
  )
}

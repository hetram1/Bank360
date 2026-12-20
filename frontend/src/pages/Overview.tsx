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
        backgroundColor: '#111816',
        borderWidth: 0,
        textStyle: { color: '#F7F7F5', fontSize: 12 },
        formatter: (params: any) => {
          const g = seriesPoints[params[0].dataIndex]
          const rMean = Math.round(g.random_mean_conversions)
          return `<div style="font-weight:600;margin-bottom:4px">Top ${g.capacity_pct}% outreach (${fmtNum(g.capacity_k)} calls)</div>
            <div>Ranked selection: <b>${fmtNum(g.model_conversions)}</b> (${(g.model_precision * 100).toFixed(1)}% hit rate)</div>
            <div>Random selection: <b>${fmtNum(rMean)}</b> (${(g.random_precision * 100).toFixed(1)}% hit rate)</div>
            <div style="color:#A7D3C2;margin-top:2px">+${fmtNum(Math.round(g.incremental_conversions))} subscriptions · ${g.lift.toFixed(2)}× lift</div>`
        },
      },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: { color: '#5C635F', fontSize: 11.5 } },
      grid: { top: 34, right: 12, bottom: 28, left: 44 },
      xAxis: {
        type: 'category',
        data: seriesPoints.map((g) => `${g.capacity_pct}%`),
        axisLabel: {
          color: (v: string) => (v === `${capPct}%` ? '#111816' : '#5C635F'),
          fontWeight: (v: string) => (v === `${capPct}%` ? 700 : 400),
          fontSize: 11.5,
        },
        axisLine: { lineStyle: { color: '#E4E2DA' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitNumber: 4,
        splitLine: { lineStyle: { color: '#EFECE6' } },
        axisLabel: { color: '#7B827D', fontSize: 11 },
      },
      series: [
        {
          name: 'Random selection',
          type: 'bar',
          barMaxWidth: 24,
          barGap: '20%',
          itemStyle: { color: '#9CA19B' },
          data: seriesPoints.map((g, i) => ({
            value: Math.round(g.random_mean_conversions),
            itemStyle: {
              color: i === activeIdx ? '#9CA19B' : '#DCDAD2',
              borderRadius: [3, 3, 0, 0],
            },
          })),
        },
        {
          name: 'Ranked selection',
          type: 'bar',
          barMaxWidth: 24,
          itemStyle: { color: '#0B5D47' },
          data: seriesPoints.map((g, i) => ({
            value: g.model_conversions,
            itemStyle: {
              color: i === activeIdx ? '#0B5D47' : '#BDD4C9',
              borderRadius: [3, 3, 0, 0],
            },
            label: {
              show: i === activeIdx,
              position: 'top',
              formatter: (p: any) => fmtNum(p.value),
              color: '#0B5D47',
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
    <div className="space-y-6">
      {/* Compact editorial header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[29px] font-semibold tracking-[-0.032em] text-[#111816] leading-tight">
            Decide who to call—and why.
          </h1>
          <p className="mt-1 text-[14px] text-[#5C635F]">
            Compare outreach priority rules, plan limited team capacity, and review Indian deposit markets.
          </p>
        </div>
        <button
          onClick={() => onNavigate('planner')}
          className="inline-flex items-center gap-2 rounded-md bg-[#111816] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#0B5D47] cursor-pointer"
        >
          Open Campaign Planner
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Single Hero Narrative — Interactive Capacity Explorer (zero repetition!) */}
      <section className="rounded-lg border border-[#E4E2DA] bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EDEBE4] px-6 py-4">
          <div>
            <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#111816]">
              Ranked vs. random outreach across call capacity
            </h2>
            <p className="mt-0.5 text-[12px] text-[#5C635F]">
              Historical evaluation on {fmtNum(ds.holdout_records)} records ({fmtPct(ds.holdout_base_rate)} base positive rate) — not proven live uplift.
            </p>
          </div>
          <div className="flex items-center rounded-md bg-[#F1F0EB] p-0.5" role="group" aria-label="Outreach capacity percentage">
            {EXPLORE_PCTS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setCapPct(pct)}
                className={`rounded px-2.5 py-1 text-[12px] font-medium tabular-nums transition cursor-pointer ${
                  capPct === pct
                    ? 'bg-white text-[#111816] shadow-[0_1px_2px_rgba(17,24,22,0.08)]'
                    : 'text-[#5C635F] hover:text-[#111816]'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Focused numeric reading for active capacity */}
          <div className="lg:col-span-5 flex flex-col justify-between p-6 lg:border-r lg:border-[#EDEBE4]">
            <div>
              <SectionEyebrow>At top {active.capacity_pct}% capacity · {fmtNum(active.capacity_k)} calls</SectionEyebrow>
              <div className="mt-3 flex items-baseline gap-2.5 tabular-nums">
                <span className="text-[40px] font-semibold leading-none tracking-[-0.04em] text-[#0B5D47]">
                  {fmtNum(active.model_conversions)}
                </span>
                <span className="text-[15px] text-[#5C635F]">
                  vs. <b className="font-semibold text-[#111816]">{fmtNum(randSubs)}</b> random
                </span>
              </div>
              <p className="mt-2 text-[13px] text-[#3D4440]">
                <b className="font-semibold text-[#111816]">+{fmtNum(extraSubs)}</b> historical subscriptions captured ({active.lift.toFixed(2)}× lift).
              </p>

              {/* Hit-rate comparison bars */}
              <div className="mt-6 space-y-3.5">
                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="font-medium text-[#111816]">Ranked selection hit rate</span>
                    <span className="font-semibold tabular-nums text-[#0B5D47]">{fmtPct(active.model_precision, 1)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFECE6] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B5D47] transition-all duration-300"
                      style={{ width: `${Math.min(100, active.model_precision * 100)}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[12px] mb-1">
                    <span className="text-[#5C635F]">Random selection hit rate</span>
                    <span className="font-medium tabular-nums text-[#5C635F]">{fmtPct(active.random_precision, 1)}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFECE6] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#A8ACA7] transition-all duration-300"
                      style={{ width: `${Math.min(100, active.random_precision * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-3.5 border-t border-[#EDEBE4] flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#5C635F]">
              <span>95% interval: {fmtNum(active.model_ci_95[0])}–{fmtNum(active.model_ci_95[1])} vs. {fmtNum(active.random_ci_95[0])}–{fmtNum(active.random_ci_95[1])}</span>
              <button onClick={onOpenMethodology} className="font-medium text-[#0B5D47] hover:underline cursor-pointer">
                Evaluation details
              </button>
            </div>
          </div>

          {/* Interactive paired bar chart */}
          <div className="lg:col-span-7 p-6">
            <EChart
              option={chartOpt}
              height={260}
              onClick={(p) => {
                if (p?.name) {
                  const n = parseInt(String(p.name).replace('%', ''), 10)
                  if (EXPLORE_PCTS.includes(n)) setCapPct(n)
                }
              }}
            />
            <p className="mt-1 text-[11.5px] text-[#7B827D]">
              Select any bar or capacity button above to inspect subscriptions captured and positive rate at equal call volume.
            </p>
          </div>
        </div>
      </section>

      {/* Action Bridge: Segments + India Market Context */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <Panel
          title="Where responses concentrated"
          description={`${fmtNum(ds.campaign_records)} historical records (${fmtPct(ds.overall_conversion_rate)} overall). Click a segment to inspect profiles.`}
          action={
            <button onClick={() => onNavigate('customers')} className="text-[12.5px] font-medium text-[#0B5D47] hover:underline cursor-pointer">
              Explore Customers →
            </button>
          }
          className="lg:col-span-7"
          bodyClassName="px-6 pb-4 pt-3"
        >
          <div className="divide-y divide-[#EDEBE4]">
            {orderedSegs.map((s: any) => (
              <button
                key={s.code}
                type="button"
                onClick={() => {
                  if (onSelectSegment) onSelectSegment(s.segment)
                  else onNavigate('customers')
                }}
                className="flex w-full items-center gap-4 py-2.5 text-left transition hover:bg-[#FAF9F6] px-2 -mx-2 rounded cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-[#111816] truncate">{s.segment}</span>
                    <span className={`text-[12.5px] font-semibold tabular-nums ${s.segment === 'Review Required' ? 'text-[#92400E]' : 'text-[#0B5D47]'}`}>
                      {fmtPct(s.conversion_rate)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="h-1.5 flex-1 rounded-full bg-[#EFECE6] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, (s.conversion_rate / 0.68) * 100)}%`,
                          backgroundColor: s.segment === 'Review Required' ? '#C27803' : s.conversion_rate >= ds.overall_conversion_rate ? '#0B5D47' : '#A8ACA7',
                        }}
                      />
                    </div>
                    <span className="text-[11px] tabular-nums text-[#5C635F] w-[96px] text-right shrink-0">
                      {fmtNum(s.records)} records
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </Panel>

        <Panel
          title="Indian banking context"
          description="End-March 2025 · RBI BSR 1 & 2."
          action={
            <button onClick={() => onNavigate('markets')} className="text-[12.5px] font-medium text-[#0B5D47] hover:underline whitespace-nowrap cursor-pointer">
              Market Insights →
            </button>
          }
          className="lg:col-span-5 flex flex-col justify-between"
          bodyClassName="px-6 pb-5 pt-3 flex-1 flex flex-col justify-between"
        >
          <div className="divide-y divide-[#EDEBE4]">
            <div className="flex items-baseline justify-between py-3">
              <div>
                <div className="text-[12px] text-[#5C635F]">Aggregate SCB deposits</div>
                <div className="mt-0.5 text-[11px] text-[#7B827D]">Excludes inter-bank deposits</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[18px] font-semibold tracking-[-0.02em] text-[#111816]">{fmtFromCrore(ih.all_india_deposits_2025_cr, true)}</div>
                <div className="text-[11.5px] font-medium text-[#0B5D47]">+{fmtPct(ih.all_india_deposit_yoy)} YoY</div>
              </div>
            </div>
            <div className="flex items-baseline justify-between py-3">
              <div>
                <div className="text-[12px] text-[#5C635F]">Outstanding bank credit</div>
                <div className="mt-0.5 text-[11px] text-[#7B827D]">Sanction basis across {ds.states_tracked} states &amp; UTs</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[18px] font-semibold tracking-[-0.02em] text-[#111816]">{fmtFromCrore(ih.all_india_credit_2025_cr, true)}</div>
                <div className="text-[11.5px] font-medium text-[#0B5D47]">+{fmtPct(ih.all_india_credit_yoy)} YoY</div>
              </div>
            </div>
            <div className="flex items-baseline justify-between py-3">
              <div>
                <div className="text-[12px] text-[#5C635F]">Credit-to-deposit ratio</div>
                <div className="mt-0.5 text-[11px] text-[#7B827D]">Not a direct measure of local credit demand</div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[18px] font-semibold tracking-[-0.02em] text-[#111816]">{fmtPct(ih.all_india_cd_ratio)}</div>
                <div className="text-[11.5px] text-[#5C635F]">National average</div>
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-md bg-[#F3F2ED] px-3.5 py-2.5 text-[11.5px] leading-snug text-[#5C635F]">
            Campaign records (Portugal, inferred 2008–2010) and Indian banking statistics are kept strictly separate. Model scores are not validated forecasts for Indian customers.
          </div>
        </Panel>
      </div>
    </div>
  )
}

import React, { useMemo, useState } from 'react'
import * as echarts from 'echarts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { EChart } from '../components/EChart'
import { MetricStat, Panel, Pill, SectionEyebrow } from '../components/UI'
import indiaGeo from '../data/india_states.json'
import { fmtFromBillion, fmtFromCrore, fmtNum, fmtPct } from '../utils/format'

if (!echarts.getMap('india_states')) {
  echarts.registerMap('india_states', indiaGeo as any)
}

interface Props {
  data: any
}

type MapMetric = 'deposits' | 'dep_yoy' | 'cred_yoy' | 'cd_ratio'

const REGION_PALETTE: Record<string, string> = {
  Western: '#065F46',
  Southern: '#0E7490',
  Northern: '#1E293B',
  Eastern: '#B45309',
  Central: '#6D28D9',
  'North-Eastern': '#64748B',
}

const MAP_METRICS: { id: MapMetric; label: string }[] = [
  { id: 'deposits', label: 'Deposits' },
  { id: 'dep_yoy', label: 'Deposit YoY' },
  { id: 'cred_yoy', label: 'Credit YoY' },
  { id: 'cd_ratio', label: 'C-D Ratio' },
]

const STATE_PAGE_SIZE = 12
const YEARS = ['2020', '2021', '2022', '2023', '2024', '2025']

export const MarketInsights: React.FC<Props> = ({ data }) => {
  const { state_banking: sb, icici_benchmark: icici } = data
  const ai = sb.all_india
  const [region, setRegion] = useState<string>('all')
  const [viewMode, setViewMode] = useState<'map' | 'scatter'>('map')
  const [mapMetric, setMapMetric] = useState<MapMetric>('deposits')
  const [sortBy, setSortBy] = useState<'deposits_2025_cr' | 'deposit_yoy_2025' | 'credit_yoy_2025' | 'deposit_cagr_2020_2025' | 'cd_ratio_2025' | 'research_screen_score'>('deposits_2025_cr')
  const [statePage, setStatePage] = useState<number>(0)
  const [selectedStateName, setSelectedStateName] = useState<string>('Maharashtra')

  const statesFiltered = useMemo(() => {
    const arr = region === 'all' ? sb.states : sb.states.filter((s: any) => s.region === region)
    return [...arr].sort((a: any, b: any) => b[sortBy] - a[sortBy])
  }, [sb.states, region, sortBy])

  const selectedState = useMemo(
    () => sb.states.find((s: any) => s.name === selectedStateName) || sb.states[0],
    [sb.states, selectedStateName]
  )

  const mapOpt = useMemo(() => {
    const vals = sb.states.map((s: any) => {
      if (mapMetric === 'deposits') return Math.log10(Math.max(1, s.deposits_2025_cr))
      if (mapMetric === 'dep_yoy') return +(s.deposit_yoy_2025 * 100).toFixed(1)
      if (mapMetric === 'cred_yoy') return +(s.credit_yoy_2025 * 100).toFixed(1)
      return +(s.cd_ratio_2025 * 100).toFixed(1)
    })
    const minV = mapMetric === 'deposits' ? 3.5 : mapMetric === 'cd_ratio' ? 25 : 4
    const maxV = mapMetric === 'deposits' ? 6.75 : mapMetric === 'cd_ratio' ? 120 : 18
    const colors =
      mapMetric === 'cd_ratio'
        ? ['#EFF6FF', '#93C5FD', '#3B82F6', '#1E3A8A']
        : ['#ECFDF5', '#A7F3D0', '#10B981', '#065F46']
    const legendText =
      mapMetric === 'deposits'
        ? ['Larger', 'Smaller']
        : [`${maxV}%`, `${minV}%`]

    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: '#0C1118',
        borderWidth: 0,
        textStyle: { color: '#F5F6F8', fontSize: 12 },
        formatter: (p: any) => {
          const s = p.data?.raw
          if (!s) return `<b>${p.name}</b>`
          return `<div style="font-weight:600;margin-bottom:3px">${s.name} · ${s.region}</div>
            <div>Deposits: <b>${fmtFromCrore(s.deposits_2025_cr, true)}</b> (+${(s.deposit_yoy_2025 * 100).toFixed(1)}% YoY)</div>
            <div>Credit: <b>${fmtFromCrore(s.credit_2025_cr, true)}</b> (+${(s.credit_yoy_2025 * 100).toFixed(1)}% YoY)</div>
            <div>C-D ratio: <b>${(s.cd_ratio_2025 * 100).toFixed(1)}%</b></div>`
        },
      },
      visualMap: {
        min: minV,
        max: maxV,
        left: 12,
        bottom: 12,
        itemWidth: 10,
        itemHeight: 84,
        text: legendText,
        textStyle: { color: '#5A6577', fontSize: 10 },
        inRange: { color: colors },
        calculable: false,
      },
      series: [
        {
          name: 'Indian Banking',
          type: 'map',
          map: 'india_states',
          roam: false,
          layoutCenter: ['50%', '50%'],
          layoutSize: '98%',
          selectedMode: false,
          itemStyle: {
            borderColor: '#FFFFFF',
            borderWidth: 0.7,
            areaColor: '#E4E7EC',
          },
          emphasis: {
            label: { show: false },
            itemStyle: {
              areaColor: '#0D1117',
              borderColor: '#FFFFFF',
              borderWidth: 1.2,
            },
          },
          data: sb.states.map((s: any, i: number) => {
            const isSel = s.name === selectedState.name
            return {
              name: s.name,
              value: vals[i],
              raw: s,
              itemStyle: isSel
                ? { borderColor: '#0D1117', borderWidth: 1.9 }
                : undefined,
            }
          }),
        },
      ],
    }
  }, [sb.states, mapMetric, selectedState.name])

  const scatterOpt = useMemo(() => ({
    tooltip: {
      backgroundColor: '#0C1118',
      borderWidth: 0,
      textStyle: { color: '#F5F6F8', fontSize: 12 },
      formatter: (p: any) => {
        const s = p.data.raw
        return `<div style="font-weight:600;margin-bottom:3px">${s.name} (${s.region})</div>
          <div>Deposits: <b>${fmtFromCrore(s.deposits_2025_cr, true)}</b> (+${(s.deposit_yoy_2025 * 100).toFixed(1)}% YoY)</div>
          <div>Credit: <b>${fmtFromCrore(s.credit_2025_cr, true)}</b> (+${(s.credit_yoy_2025 * 100).toFixed(1)}% YoY)</div>
          <div>C-D ratio: <b>${(s.cd_ratio_2025 * 100).toFixed(1)}%</b></div>`
      },
    },
    legend: { bottom: 0, left: 'center', itemWidth: 9, itemHeight: 9, textStyle: { fontSize: 10.5, color: '#475467' } },
    grid: { top: 22, right: 20, bottom: 50, left: 48 },
    xAxis: {
      type: 'value',
      name: 'Deposit growth YoY (%)',
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { color: '#5A6577', fontSize: 11 },
      splitLine: { lineStyle: { color: '#EFF1F5' } },
      axisLabel: { formatter: '{value}%', color: '#667085', fontSize: 10.5 },
    },
    yAxis: {
      type: 'value',
      name: 'Credit YoY %',
      nameGap: 8,
      nameTextStyle: { color: '#5A6577', fontSize: 10.5 },
      splitLine: { lineStyle: { color: '#EFF1F5' } },
      axisLabel: { formatter: '{value}%', color: '#667085', fontSize: 10.5 },
    },
    series: Object.keys(REGION_PALETTE).map((reg) => ({
      name: reg,
      type: 'scatter',
      itemStyle: { color: REGION_PALETTE[reg] },
      symbolSize: (val: any) => Math.max(9, Math.min(34, Math.sqrt(val[2] / 4800))),
      data: sb.states
        .filter((s: any) => s.region === reg && (region === 'all' || region === reg))
        .map((s: any) => {
          const isSel = s.name === selectedState.name
          return {
            value: [+(s.deposit_yoy_2025 * 100).toFixed(2), +(s.credit_yoy_2025 * 100).toFixed(2), s.deposits_2025_cr],
            raw: s,
            itemStyle: {
              color: REGION_PALETTE[reg],
              opacity: isSel ? 1 : 0.72,
              borderColor: isSel ? '#0D1117' : '#FFFFFF',
              borderWidth: isSel ? 2.5 : 1,
            },
          }
        }),
      markLine: reg === 'Western' ? {
        silent: true,
        symbol: 'none',
        lineStyle: { color: '#94A3B8', type: 'dashed', width: 1 },
        data: [
          { xAxis: +(ai.deposit_yoy_2025 * 100).toFixed(2), label: { show: false } },
          { yAxis: +(ai.credit_yoy_2025 * 100).toFixed(2), label: { show: false } },
        ],
      } : undefined,
    })),
  }), [sb, ai, region, selectedState.name])

  const stateTrendOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#0C1118',
      borderWidth: 0,
      textStyle: { color: '#F5F6F8', fontSize: 11.5 },
      valueFormatter: (v: number) => `₹${v.toFixed(2)} lakh cr`,
    },
    legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 10.5, color: '#475467' } },
    grid: { top: 26, right: 12, bottom: 22, left: 48 },
    xAxis: {
      type: 'category',
      data: YEARS.map((y) => `Mar ${y.slice(2)}`),
      axisLabel: { color: '#5A6577', fontSize: 10.5 },
      axisLine: { lineStyle: { color: '#E4E7EC' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      splitNumber: 3,
      axisLabel: { color: '#667085', fontSize: 10 },
      splitLine: { lineStyle: { color: '#EFF1F5' } },
    },
    series: [
      {
        name: 'Deposits',
        type: 'line',
        smooth: true,
        symbolSize: 5,
        data: YEARS.map((y) => +((selectedState.deposits_cr[y] || 0) / 1e5).toFixed(2)),
        lineStyle: { color: '#065F46', width: 2.2 },
        itemStyle: { color: '#065F46' },
        areaStyle: { color: 'rgba(6, 95, 70, 0.08)' },
      },
      {
        name: 'Credit',
        type: 'line',
        smooth: true,
        symbolSize: 5,
        data: YEARS.map((y) => +((selectedState.credit_cr[y] || 0) / 1e5).toFixed(2)),
        lineStyle: { color: '#334155', width: 2, type: 'dashed' },
        itemStyle: { color: '#334155' },
      },
    ],
  }), [selectedState])

  const regOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0C1118', borderWidth: 0, textStyle: { color: '#F5F6F8', fontSize: 12 } },
    grid: { top: 26, right: 44, bottom: 24, left: 102 },
    xAxis: { type: 'value', max: 112, splitNumber: 4, axisLabel: { formatter: '{value}%', color: '#667085', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EFF1F5' } } },
    yAxis: { type: 'category', inverse: true, data: sb.regions.map((r: any) => r.region), axisLabel: { color: '#0D1117', fontSize: 11.5 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar',
      barWidth: 15,
      data: sb.regions.map((r: any) => ({ value: +(r.cd_ratio_2025 * 100).toFixed(1), itemStyle: { color: REGION_PALETTE[r.region] || '#344054', borderRadius: [0, 3, 3, 0] } })),
      label: { show: true, position: 'right', formatter: '{c}%', color: '#344054', fontSize: 11, fontWeight: 500, backgroundColor: '#FFFFFF', padding: [1, 3], borderRadius: 2 },
      z: 10,
      markLine: {
        silent: true,
        symbol: 'none',
        z: 0,
        lineStyle: { color: '#64748B', type: 'dashed', width: 1.2 },
        data: [{ xAxis: +(ai.cd_ratio_2025 * 100).toFixed(1), label: { formatter: `India ${(ai.cd_ratio_2025 * 100).toFixed(1)}%`, position: 'start', distance: 6, fontSize: 10, color: '#475467' } }],
      },
    }],
  }), [sb, ai])

  const iciciOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0C1118', borderWidth: 0, textStyle: { color: '#F5F6F8', fontSize: 12 } },
    legend: { top: 0, left: 'center', itemWidth: 10, itemHeight: 9, textStyle: { fontSize: 11, color: '#475467' } },
    grid: { top: 42, right: 48, bottom: 24, left: 50 },
    xAxis: { type: 'category', data: icici.annual_series.map((r: any) => r.fy), axisLabel: { color: '#475467', fontSize: 11 }, axisLine: { lineStyle: { color: '#E4E7EC' } } },
    yAxis: [
      { type: 'value', name: '₹ lakh cr', nameGap: 8, nameTextStyle: { color: '#5A6577', fontSize: 10 }, splitLine: { lineStyle: { color: '#EFF1F5' } }, axisLabel: { color: '#667085', fontSize: 10.5 } },
      { type: 'value', name: 'Net NPA %', nameGap: 8, nameTextStyle: { color: '#B45309', fontSize: 10 }, max: 1.0, splitLine: { show: false }, axisLabel: { formatter: '{value}%', color: '#B45309', fontSize: 10.5 } },
    ],
    series: [
      { name: 'Deposits', type: 'bar', barMaxWidth: 26, itemStyle: { color: '#065F46', borderRadius: [3, 3, 0, 0] }, data: icici.annual_series.map((r: any) => +(r.deposits_bn / 1000).toFixed(2)) },
      { name: 'Advances', type: 'bar', barMaxWidth: 26, itemStyle: { color: '#B7D9CD', borderRadius: [3, 3, 0, 0] }, data: icici.annual_series.map((r: any) => +(r.advances_bn / 1000).toFixed(2)) },
      { name: 'Net NPA %', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 6, data: icici.annual_series.map((r: any) => r.net_npa_pct), lineStyle: { color: '#B45309', width: 2 }, itemStyle: { color: '#B45309' } },
    ],
  }), [icici])

  const iciciLatest = icici.annual_series[icici.annual_series.length - 1]
  const fe = icici.fy2026_funding_economics

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[#0D1117] leading-tight">Indian Banking Market</h1>
        <p className="mt-1 text-[13px] text-[#5A6577]">
          RBI BSR 1 &amp; 2 state returns (end-March 2020–2025) and standalone ICICI Bank annual filings — kept separate from campaign records.
        </p>
      </div>

      {/* Headline Strip */}
      <div className="grid grid-cols-2 gap-6 border-y border-[#E4E7EC] py-4 lg:grid-cols-4">
        <MetricStat label="Aggregate SCB deposits" value={fmtFromCrore(ai.deposits_2025_cr)} detail={`+${fmtPct(ai.deposit_yoy_2025)} YoY · 5-yr CAGR ${fmtPct(ai.deposit_cagr_2020_2025)}`} />
        <MetricStat label="Outstanding bank credit" value={fmtFromCrore(ai.credit_2025_cr)} detail={`+${fmtPct(ai.credit_yoy_2025)} YoY · 5-yr CAGR ${fmtPct(ai.credit_cagr_2020_2025)}`} />
        <MetricStat label="Credit-to-deposit ratio" value={fmtPct(ai.cd_ratio_2025)} detail={`Up ${ai.cd_ratio_change_pp_5y} pp since March 2020`} />
        <MetricStat label="States & UTs covered" value={fmtNum(sb.states.length)} detail="Economic Survey Table 3.3" />
      </div>

      {/* Interactive Map / Growth Matrix + Selected State Brief */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title={viewMode === 'map' ? 'India state banking map' : 'Growth vs. national benchmarks'}
          description={viewMode === 'map' ? 'Click any state or UT to inspect its 5-year deposit and credit history.' : 'Dashed lines mark All-India YoY. Click any bubble to inspect.'}
          action={
            <div className="flex rounded-lg bg-[#F2F4F7] p-0.5 text-[11.5px] font-medium">
              <button onClick={() => setViewMode('map')} className={`rounded-md px-2.5 py-1 cursor-pointer ${viewMode === 'map' ? 'bg-white text-[#0D1117] shadow-xs' : 'text-[#5A6577]'}`}>
                India Map
              </button>
              <button onClick={() => setViewMode('scatter')} className={`rounded-md px-2.5 py-1 cursor-pointer ${viewMode === 'scatter' ? 'bg-white text-[#0D1117] shadow-xs' : 'text-[#5A6577]'}`}>
                Growth Matrix
              </button>
            </div>
          }
          className="xl:col-span-7"
          bodyClassName="px-4 pb-3 pt-2"
        >
          {viewMode === 'map' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1">
                <div className="flex flex-wrap gap-1">
                  {MAP_METRICS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMapMetric(m.id)}
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                        mapMetric === m.id
                          ? 'bg-[#0D1117] text-white'
                          : 'bg-[#F2F4F7] text-[#475467] hover:bg-[#E4E7EC]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10.5px] text-[#667085]">Boundaries: Data&#123;Meet&#125; India (MIT / CC BY 4.0)</span>
              </div>
              <EChart
                option={mapOpt}
                height={338}
                onClick={(p) => {
                  if (p?.data?.raw?.name) setSelectedStateName(p.data.raw.name)
                }}
              />
            </>
          ) : (
            <EChart
              option={scatterOpt}
              height={362}
              onClick={(p) => {
                if (p?.data?.raw?.name) setSelectedStateName(p.data.raw.name)
              }}
            />
          )}
        </Panel>

        <Panel className="xl:col-span-5" bodyClassName="p-5 space-y-4">
          <div className="flex items-start justify-between gap-2 border-b border-[#EFF1F5] pb-3">
            <div>
              <SectionEyebrow>{selectedState.region} region</SectionEyebrow>
              <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.025em] text-[#0D1117]">{selectedState.name}</h2>
            </div>
            <Pill>{fmtPct(selectedState.national_deposit_share_2025, 1)} India share</Pill>
          </div>

          <div className="grid grid-cols-3 gap-3 tabular-nums text-[12px]">
            <div>
              <div className="text-[#5A6577] text-[11px]">Deposits (Mar 25)</div>
              <div className="font-semibold text-[#0D1117] text-[14.5px] mt-0.5">{fmtFromCrore(selectedState.deposits_2025_cr, true)}</div>
              <div className={`text-[11px] font-medium ${selectedState.deposit_yoy_2025 >= ai.deposit_yoy_2025 ? 'text-[#065F46]' : 'text-[#5A6577]'}`}>
                +{fmtPct(selectedState.deposit_yoy_2025)} YoY
              </div>
            </div>
            <div>
              <div className="text-[#5A6577] text-[11px]">Credit (Mar 25)</div>
              <div className="font-semibold text-[#0D1117] text-[14.5px] mt-0.5">{fmtFromCrore(selectedState.credit_2025_cr, true)}</div>
              <div className={`text-[11px] font-medium ${selectedState.credit_yoy_2025 >= ai.credit_yoy_2025 ? 'text-[#065F46]' : 'text-[#5A6577]'}`}>
                +{fmtPct(selectedState.credit_yoy_2025)} YoY
              </div>
            </div>
            <div>
              <div className="text-[#5A6577] text-[11px]">C-D ratio</div>
              <div className="font-semibold text-[#0D1117] text-[14.5px] mt-0.5">{fmtPct(selectedState.cd_ratio_2025)}</div>
              <div className="text-[11px] text-[#5A6577]">
                {selectedState.cd_ratio_change_pp_5y >= 0 ? '+' : ''}{selectedState.cd_ratio_change_pp_5y.toFixed(1)} pp (5y)
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-medium text-[#344054] mb-1">2020–2025 deposit &amp; credit path (₹ lakh crore)</div>
            <EChart option={stateTrendOpt} height={158} />
          </div>

          <div className="border-t border-[#EFF1F5] pt-3 space-y-2">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-[#0D1117]">Research screen components (0–100)</span>
              <span className="font-semibold tabular-nums text-[#065F46]">{selectedState.research_screen_score.toFixed(1)} avg</span>
            </div>
            {[
              ['Deposit scale (log)', selectedState.deposit_size_index],
              ['Deposit growth YoY', selectedState.deposit_growth_index],
              ['Credit growth YoY', selectedState.credit_growth_index],
            ].map(([label, val]: any) => (
              <div key={label} className="flex items-center gap-3 text-[11px]">
                <span className="w-[122px] text-[#475467] shrink-0">{label}</span>
                <div className="h-1.5 flex-1 rounded-full bg-[#EFF1F5] overflow-hidden">
                  <div className="h-full rounded-full bg-[#065F46]" style={{ width: `${Math.min(100, val)}%` }} />
                </div>
                <span className="w-8 text-right tabular-nums text-[#344054]">{Number(val).toFixed(0)}</span>
              </div>
            ))}
            <p className="text-[10.5px] leading-snug text-[#667085]">
              Equal-weight desk-screening aid only — not a profitability forecast or proof of customer demand.
            </p>
          </div>
        </Panel>
      </div>

      {/* State Comparison Table */}
      <Panel
        title="State Comparison"
        description="Click any row to highlight it on the map and load its 5-year history."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select value={region} onChange={(e) => { setRegion(e.target.value); setStatePage(0) }} className="rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-[12px] text-[#344054]">
              <option value="all">All regions</option>
              {Object.keys(REGION_PALETTE).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value as any); setStatePage(0) }} className="rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-[12px] text-[#344054]">
              <option value="deposits_2025_cr">Sort by deposits</option>
              <option value="deposit_yoy_2025">Sort by deposit growth</option>
              <option value="credit_yoy_2025">Sort by credit growth</option>
              <option value="deposit_cagr_2020_2025">Sort by 5-yr CAGR</option>
              <option value="cd_ratio_2025">Sort by C-D ratio</option>
              <option value="research_screen_score">Sort by research screen</option>
            </select>
          </div>
        }
        bodyClassName="pt-2.5 pb-2 overflow-x-auto"
      >
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-y border-[#EFF1F5] bg-[#F8F9FB] text-[11px] font-medium text-[#5A6577]">
              <th className="px-5 py-2 text-left">State / UT</th>
              <th className="px-3 py-2 text-left">Region</th>
              <th className="px-3 py-2 text-right">Deposits</th>
              <th className="px-3 py-2 text-right">Dep. YoY</th>
              <th className="px-3 py-2 text-right">5-yr CAGR</th>
              <th className="px-3 py-2 text-right">Credit</th>
              <th className="px-3 py-2 text-right">Cred. YoY</th>
              <th className="px-3 py-2 text-right">C-D ratio</th>
              <th className="px-5 py-2 text-right">Screen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFF1F5]">
            {statesFiltered.slice(statePage * STATE_PAGE_SIZE, (statePage + 1) * STATE_PAGE_SIZE).map((s: any) => {
              const isSel = s.name === selectedState.name
              return (
                <tr
                  key={s.name}
                  onClick={() => setSelectedStateName(s.name)}
                  className={`cursor-pointer transition ${isSel ? 'bg-[#ECFDF5] font-medium' : 'hover:bg-[#F9FAFB]'}`}
                >
                  <td className="px-5 py-2 font-medium text-[#0D1117]">{s.name}</td>
                  <td className="px-3 py-2 text-[#475467]">{s.region}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#344054]">{fmtFromCrore(s.deposits_2025_cr, true)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#065F46]">+{fmtPct(s.deposit_yoy_2025)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#475467]">{fmtPct(s.deposit_cagr_2020_2025)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#344054]">{fmtFromCrore(s.credit_2025_cr, true)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#344054]">+{fmtPct(s.credit_yoy_2025)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#344054]">{fmtPct(s.cd_ratio_2025)}</td>
                  <td className="px-5 py-2 text-right font-semibold tabular-nums text-[#0D1117]">{s.research_screen_score.toFixed(1)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {statesFiltered.length > STATE_PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#EFF1F5] px-5 py-2.5 text-[12px] text-[#475467]">
            <span className="tabular-nums">Showing {statePage * STATE_PAGE_SIZE + 1}–{Math.min(statesFiltered.length, (statePage + 1) * STATE_PAGE_SIZE)} of {statesFiltered.length} states &amp; UTs</span>
            <div className="flex items-center gap-2">
              <button disabled={statePage === 0} onClick={() => setStatePage((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] bg-white px-2.5 py-1 hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer">
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="tabular-nums">{statePage + 1} / {Math.ceil(statesFiltered.length / STATE_PAGE_SIZE)}</span>
              <button disabled={(statePage + 1) * STATE_PAGE_SIZE >= statesFiltered.length} onClick={() => setStatePage((p) => p + 1)} className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] bg-white px-2.5 py-1 hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* Regional C-D + ICICI Bank Standalone Economics */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Credit-to-deposit ratio by region"
          description="Sanction basis — does not directly measure local credit demand."
          className="xl:col-span-5"
          bodyClassName="px-4 pb-3 pt-2"
        >
          <EChart option={regOpt} height={235} />
        </Panel>

        <Panel
          title="ICICI Bank Performance (Standalone FY2022–FY2026)"
          description="Public annual filings — separate from campaign records."
          action={<Pill>Indian GAAP</Pill>}
          className="xl:col-span-7"
          bodyClassName="px-5 pb-4 pt-2"
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-6">
              <EChart option={iciciOpt} height={222} />
            </div>
            <div className="md:col-span-6 space-y-3 border-t md:border-t-0 md:border-l border-[#EFF1F5] pt-3 md:pt-0 md:pl-4 text-[12px]">
              <div className="grid grid-cols-2 gap-3 tabular-nums">
                <div>
                  <div className="text-[#5A6577] text-[11px]">Deposits</div>
                  <div className="text-[14.5px] font-semibold text-[#0D1117] whitespace-nowrap">{fmtFromBillion(iciciLatest.deposits_bn)}</div>
                  <div className="text-[10.5px] text-[#065F46]">+{iciciLatest.deposit_yoy_pct}% YoY</div>
                </div>
                <div>
                  <div className="text-[#5A6577] text-[11px]">Profit after tax</div>
                  <div className="text-[14.5px] font-semibold text-[#0D1117] whitespace-nowrap">{fmtFromBillion(iciciLatest.pat_bn)}</div>
                  <div className="text-[10.5px] text-[#5A6577]">RoE {iciciLatest.roe_pct.toFixed(1)}%</div>
                </div>
                <div>
                  <div className="text-[#5A6577] text-[11px]">NIM / Avg CASA</div>
                  <div className="text-[14.5px] font-semibold text-[#0D1117]">{iciciLatest.nim_pct.toFixed(2)}%</div>
                  <div className="text-[10.5px] text-[#5A6577]">CASA {iciciLatest.avg_casa_pct.toFixed(1)}%</div>
                </div>
                <div>
                  <div className="text-[#5A6577] text-[11px]">Net / Gross NPA</div>
                  <div className="text-[14.5px] font-semibold text-[#0D1117]">{iciciLatest.net_npa_pct}%</div>
                  <div className="text-[10.5px] text-[#5A6577]">Gross {iciciLatest.gross_npa_pct_derived}% · CAR {iciciLatest.car_pct}%</div>
                </div>
              </div>
              <div className="border-t border-[#EFF1F5] pt-2.5 space-y-1 text-[11.5px] text-[#475467]">
                <div className="flex justify-between">
                  <span>CASA vs. term deposit cost</span>
                  <b className="tabular-nums text-[#0D1117]">{fe.cost_of_casa_pct}% / {fe.cost_of_term_deposits_pct}%</b>
                </div>
                <div className="flex justify-between">
                  <span>Advance / SLR yield</span>
                  <b className="tabular-nums text-[#0D1117]">{fe.yield_on_advances_pct}% / {fe.yield_on_slr_investments_pct}%</b>
                </div>
                <div className="flex justify-between">
                  <span>Branches (Mar 2026)</span>
                  <b className="tabular-nums text-[#0D1117]">{fmtNum(icici.branches_fy2026)}</b>
                </div>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  )
}

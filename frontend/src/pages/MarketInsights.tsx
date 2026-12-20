import React, { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { EChart } from '../components/EChart'
import { MetricStat, Panel, Pill, SectionEyebrow } from '../components/UI'
import { fmtFromBillion, fmtFromCrore, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
}

const REGION_PALETTE: Record<string, string> = {
  Western: '#0B5D47',
  Southern: '#0E7490',
  Northern: '#27302E',
  Eastern: '#B45309',
  Central: '#6D28D9',
  'North-Eastern': '#64748B',
}

const STATE_PAGE_SIZE = 12
const YEARS = ['2020', '2021', '2022', '2023', '2024', '2025']

export const MarketInsights: React.FC<Props> = ({ data }) => {
  const { state_banking: sb, icici_benchmark: icici } = data
  const ai = sb.all_india
  const [region, setRegion] = useState<string>('all')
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

  const scatterOpt = useMemo(() => ({
    tooltip: {
      backgroundColor: '#111816',
      borderWidth: 0,
      textStyle: { color: '#F7F7F5', fontSize: 12 },
      formatter: (p: any) => {
        const s = p.data.raw
        return `<div style="font-weight:600;margin-bottom:3px">${s.name} (${s.region})</div>
          <div>Deposits: <b>${fmtFromCrore(s.deposits_2025_cr, true)}</b> (+${(s.deposit_yoy_2025 * 100).toFixed(1)}% YoY)</div>
          <div>Credit: <b>${fmtFromCrore(s.credit_2025_cr, true)}</b> (+${(s.credit_yoy_2025 * 100).toFixed(1)}% YoY)</div>
          <div>C-D ratio: <b>${(s.cd_ratio_2025 * 100).toFixed(1)}%</b></div>`
      },
    },
    legend: { bottom: 0, left: 'center', itemWidth: 9, itemHeight: 9, textStyle: { fontSize: 10.5, color: '#525854' } },
    grid: { top: 24, right: 20, bottom: 52, left: 48 },
    xAxis: {
      type: 'value',
      name: 'Deposit growth YoY (%)',
      nameLocation: 'middle',
      nameGap: 24,
      nameTextStyle: { color: '#5C635F', fontSize: 11 },
      splitLine: { lineStyle: { color: '#EFECE6' } },
      axisLabel: { formatter: '{value}%', color: '#5C635F', fontSize: 10.5 },
    },
    yAxis: {
      type: 'value',
      name: 'Credit YoY %',
      nameGap: 8,
      nameTextStyle: { color: '#5C635F', fontSize: 10.5 },
      splitLine: { lineStyle: { color: '#EFECE6' } },
      axisLabel: { formatter: '{value}%', color: '#5C635F', fontSize: 10.5 },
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
              borderColor: isSel ? '#111816' : '#FFFFFF',
              borderWidth: isSel ? 2.5 : 1,
            },
          }
        }),
      markLine: reg === 'Western' ? {
        silent: true,
        symbol: 'none',
        lineStyle: { color: '#9CA19B', type: 'dashed', width: 1 },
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
      backgroundColor: '#111816',
      borderWidth: 0,
      textStyle: { color: '#F7F7F5', fontSize: 11.5 },
      valueFormatter: (v: number) => `₹${v.toFixed(2)} lakh cr`,
    },
    legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 8, textStyle: { fontSize: 10.5, color: '#525854' } },
    grid: { top: 28, right: 12, bottom: 24, left: 48 },
    xAxis: {
      type: 'category',
      data: YEARS.map((y) => `Mar ${y.slice(2)}`),
      axisLabel: { color: '#5C635F', fontSize: 10.5 },
      axisLine: { lineStyle: { color: '#E4E2DA' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      splitNumber: 3,
      axisLabel: { color: '#7B827D', fontSize: 10 },
      splitLine: { lineStyle: { color: '#EFECE6' } },
    },
    series: [
      {
        name: 'Deposits',
        type: 'line',
        smooth: true,
        symbolSize: 5,
        data: YEARS.map((y) => +((selectedState.deposits_cr[y] || 0) / 1e5).toFixed(2)),
        lineStyle: { color: '#0B5D47', width: 2.2 },
        itemStyle: { color: '#0B5D47' },
        areaStyle: { color: 'rgba(11, 93, 71, 0.08)' },
      },
      {
        name: 'Credit',
        type: 'line',
        smooth: true,
        symbolSize: 5,
        data: YEARS.map((y) => +((selectedState.credit_cr[y] || 0) / 1e5).toFixed(2)),
        lineStyle: { color: '#3D4440', width: 2, type: 'dashed' },
        itemStyle: { color: '#3D4440' },
      },
    ],
  }), [selectedState])

  const regOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#111816', borderWidth: 0, textStyle: { color: '#F7F7F5', fontSize: 12 } },
    grid: { top: 26, right: 44, bottom: 24, left: 102 },
    xAxis: { type: 'value', max: 112, splitNumber: 4, axisLabel: { formatter: '{value}%', color: '#5C635F', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EFECE6' } } },
    yAxis: { type: 'category', inverse: true, data: sb.regions.map((r: any) => r.region), axisLabel: { color: '#111816', fontSize: 11.5 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar',
      barWidth: 15,
      data: sb.regions.map((r: any) => ({ value: +(r.cd_ratio_2025 * 100).toFixed(1), itemStyle: { color: REGION_PALETTE[r.region] || '#3D4440', borderRadius: [0, 3, 3, 0] } })),
      label: { show: true, position: 'right', formatter: '{c}%', color: '#3D4440', fontSize: 11, fontWeight: 500, backgroundColor: '#FFFFFF', padding: [1, 3], borderRadius: 2 },
      z: 10,
      markLine: {
        silent: true,
        symbol: 'none',
        z: 0,
        lineStyle: { color: '#5C635F', type: 'dashed', width: 1.2 },
        data: [{ xAxis: +(ai.cd_ratio_2025 * 100).toFixed(1), label: { formatter: `India ${(ai.cd_ratio_2025 * 100).toFixed(1)}%`, position: 'start', distance: 6, fontSize: 10, color: '#525854' } }],
      },
    }],
  }), [sb, ai])

  const iciciOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#111816', borderWidth: 0, textStyle: { color: '#F7F7F5', fontSize: 12 } },
    legend: { top: 0, left: 'center', itemWidth: 10, itemHeight: 9, textStyle: { fontSize: 11, color: '#525854' } },
    grid: { top: 42, right: 48, bottom: 24, left: 52 },
    xAxis: { type: 'category', data: icici.annual_series.map((r: any) => r.fy), axisLabel: { color: '#525854', fontSize: 11 }, axisLine: { lineStyle: { color: '#E4E2DA' } } },
    yAxis: [
      { type: 'value', name: '₹ lakh cr', nameGap: 8, nameTextStyle: { color: '#5C635F', fontSize: 10 }, splitLine: { lineStyle: { color: '#EFECE6' } }, axisLabel: { color: '#5C635F', fontSize: 10.5 } },
      { type: 'value', name: 'Net NPA %', nameGap: 8, nameTextStyle: { color: '#92400E', fontSize: 10 }, max: 1.0, splitLine: { show: false }, axisLabel: { formatter: '{value}%', color: '#92400E', fontSize: 10.5 } },
    ],
    series: [
      { name: 'Deposits', type: 'bar', barMaxWidth: 26, data: icici.annual_series.map((r: any) => +(r.deposits_bn / 1000).toFixed(2)), itemStyle: { color: '#0B5D47', borderRadius: [3, 3, 0, 0] } },
      { name: 'Advances', type: 'bar', barMaxWidth: 26, data: icici.annual_series.map((r: any) => +(r.advances_bn / 1000).toFixed(2)), itemStyle: { color: '#BDD4C9', borderRadius: [3, 3, 0, 0] } },
      { name: 'Net NPA %', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 6, data: icici.annual_series.map((r: any) => r.net_npa_pct), lineStyle: { color: '#B45309', width: 2 }, itemStyle: { color: '#B45309' } },
    ],
  }), [icici])

  const iciciLatest = icici.annual_series[icici.annual_series.length - 1]
  const fe = icici.fy2026_funding_economics

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.032em] text-[#111816] leading-tight">Indian Banking Market</h1>
        <p className="mt-1 text-[13.5px] text-[#5C635F]">
          State-level RBI BSR 1 &amp; 2 returns (end-March 2020–2025) and standalone ICICI Bank annual disclosures — kept strictly separate from campaign records.
        </p>
      </div>

      {/* National headline hairline strip */}
      <div className="grid grid-cols-2 gap-6 border-y border-[#E4E2DA] py-5 lg:grid-cols-4">
        <MetricStat label="Aggregate SCB deposits" value={fmtFromCrore(ai.deposits_2025_cr)} detail={`+${fmtPct(ai.deposit_yoy_2025)} YoY · 5-yr CAGR ${fmtPct(ai.deposit_cagr_2020_2025)}`} />
        <MetricStat label="Outstanding bank credit" value={fmtFromCrore(ai.credit_2025_cr)} detail={`+${fmtPct(ai.credit_yoy_2025)} YoY · 5-yr CAGR ${fmtPct(ai.credit_cagr_2020_2025)}`} />
        <MetricStat label="Credit-to-deposit ratio" value={fmtPct(ai.cd_ratio_2025)} detail={`Up ${ai.cd_ratio_change_pp_5y} pp since March 2020`} />
        <MetricStat label="Markets covered" value={fmtNum(sb.states.length)} detail="States & UTs · Economic Survey Table 3.3" />
      </div>

      {/* Interactive State Research Desk */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Growth vs. national benchmarks"
          description="Click any bubble or table row below to inspect its 5-year deposit and credit history. Dashed lines show All-India YoY."
          className="xl:col-span-7"
          bodyClassName="px-4 pb-3 pt-2"
        >
          <EChart
            option={scatterOpt}
            height={320}
            onClick={(p) => {
              if (p?.data?.raw?.name) setSelectedStateName(p.data.raw.name)
            }}
          />
        </Panel>

        <Panel
          className="xl:col-span-5"
          bodyClassName="p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-2 border-b border-[#EDEBE4] pb-3">
            <div>
              <SectionEyebrow>{selectedState.region} region</SectionEyebrow>
              <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.025em] text-[#111816]">{selectedState.name}</h2>
            </div>
            <Pill>{fmtPct(selectedState.national_deposit_share_2025, 1)} India share</Pill>
          </div>

          <div className="grid grid-cols-3 gap-3 tabular-nums text-[12px]">
            <div>
              <div className="text-[#5C635F] text-[11px]">Deposits (Mar 25)</div>
              <div className="font-semibold text-[#111816] text-[14.5px] mt-0.5">{fmtFromCrore(selectedState.deposits_2025_cr, true)}</div>
              <div className={`text-[11px] font-medium ${selectedState.deposit_yoy_2025 >= ai.deposit_yoy_2025 ? 'text-[#0B5D47]' : 'text-[#5C635F]'}`}>
                +{fmtPct(selectedState.deposit_yoy_2025)} YoY
              </div>
            </div>
            <div>
              <div className="text-[#5C635F] text-[11px]">Credit (Mar 25)</div>
              <div className="font-semibold text-[#111816] text-[14.5px] mt-0.5">{fmtFromCrore(selectedState.credit_2025_cr, true)}</div>
              <div className={`text-[11px] font-medium ${selectedState.credit_yoy_2025 >= ai.credit_yoy_2025 ? 'text-[#0B5D47]' : 'text-[#5C635F]'}`}>
                +{fmtPct(selectedState.credit_yoy_2025)} YoY
              </div>
            </div>
            <div>
              <div className="text-[#5C635F] text-[11px]">C-D ratio</div>
              <div className="font-semibold text-[#111816] text-[14.5px] mt-0.5">{fmtPct(selectedState.cd_ratio_2025)}</div>
              <div className="text-[11px] text-[#5C635F]">
                {selectedState.cd_ratio_change_pp_5y >= 0 ? '+' : ''}{selectedState.cd_ratio_change_pp_5y.toFixed(1)} pp (5y)
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11.5px] font-medium text-[#525854] mb-1">2020–2025 deposit &amp; credit path (₹ lakh crore)</div>
            <EChart option={stateTrendOpt} height={150} />
          </div>

          <div className="border-t border-[#EDEBE4] pt-3 space-y-2">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="font-semibold text-[#111816]">Research screen components (0–100)</span>
              <span className="font-semibold tabular-nums text-[#0B5D47]">{selectedState.research_screen_score.toFixed(1)} avg</span>
            </div>
            {[
              ['Deposit scale (log)', selectedState.deposit_size_index],
              ['Deposit growth YoY', selectedState.deposit_growth_index],
              ['Credit growth YoY', selectedState.credit_growth_index],
            ].map(([label, val]: any) => (
              <div key={label} className="flex items-center gap-3 text-[11px]">
                <span className="w-[122px] text-[#525854] shrink-0">{label}</span>
                <div className="h-1.5 flex-1 rounded-full bg-[#EFECE6] overflow-hidden">
                  <div className="h-full rounded-full bg-[#0B5D47]" style={{ width: `${Math.min(100, val)}%` }} />
                </div>
                <span className="w-8 text-right tabular-nums text-[#3D4440]">{Number(val).toFixed(0)}</span>
              </div>
            ))}
            <p className="text-[10.5px] leading-snug text-[#7B827D]">
              Equal-weight desk-screening aid only — not a profitability forecast or proof of customer demand.
            </p>
          </div>
        </Panel>
      </div>

      {/* Filterable & Paginated State Table */}
      <Panel
        title="State Comparison"
        description="Click any row to inspect its trajectory above. All figures are official sanction-basis end-March returns."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select value={region} onChange={(e) => { setRegion(e.target.value); setStatePage(0) }} className="rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1.5 text-[12px] text-[#3D4440]">
              <option value="all">All regions</option>
              {Object.keys(REGION_PALETTE).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value as any); setStatePage(0) }} className="rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1.5 text-[12px] text-[#3D4440]">
              <option value="deposits_2025_cr">Sort by deposits</option>
              <option value="deposit_yoy_2025">Sort by deposit growth</option>
              <option value="credit_yoy_2025">Sort by credit growth</option>
              <option value="deposit_cagr_2020_2025">Sort by 5-yr CAGR</option>
              <option value="cd_ratio_2025">Sort by C-D ratio</option>
              <option value="research_screen_score">Sort by research screen</option>
            </select>
          </div>
        }
        bodyClassName="pt-3 pb-2 overflow-x-auto"
      >
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-y border-[#EDEBE4] bg-[#F7F7F5] text-[11px] font-medium text-[#525854]">
              <th className="px-6 py-2 text-left">State / UT</th>
              <th className="px-3 py-2 text-left">Region</th>
              <th className="px-3 py-2 text-right">Deposits</th>
              <th className="px-3 py-2 text-right">Dep. YoY</th>
              <th className="px-3 py-2 text-right">5-yr CAGR</th>
              <th className="px-3 py-2 text-right">Credit</th>
              <th className="px-3 py-2 text-right">Cred. YoY</th>
              <th className="px-3 py-2 text-right">C-D ratio</th>
              <th className="px-6 py-2 text-right">Screen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDEBE4]">
            {statesFiltered.slice(statePage * STATE_PAGE_SIZE, (statePage + 1) * STATE_PAGE_SIZE).map((s: any) => {
              const isSel = s.name === selectedState.name
              return (
                <tr
                  key={s.name}
                  onClick={() => setSelectedStateName(s.name)}
                  className={`cursor-pointer transition ${isSel ? 'bg-[#EAF3EF]/75 font-medium' : 'hover:bg-[#FAF9F6]'}`}
                >
                  <td className="px-6 py-2 font-medium text-[#111816]">{s.name}</td>
                  <td className="px-3 py-2 text-[#525854]">{s.region}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#3D4440]">{fmtFromCrore(s.deposits_2025_cr, true)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#0B5D47]">+{fmtPct(s.deposit_yoy_2025)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#525854]">{fmtPct(s.deposit_cagr_2020_2025)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#3D4440]">{fmtFromCrore(s.credit_2025_cr, true)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#3D4440]">+{fmtPct(s.credit_yoy_2025)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#3D4440]">{fmtPct(s.cd_ratio_2025)}</td>
                  <td className="px-6 py-2 text-right font-semibold tabular-nums text-[#111816]">{s.research_screen_score.toFixed(1)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {statesFiltered.length > STATE_PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#EDEBE4] px-6 py-2.5 text-[12px] text-[#525854]">
            <span className="tabular-nums">
              Showing {statePage * STATE_PAGE_SIZE + 1}–{Math.min(statesFiltered.length, (statePage + 1) * STATE_PAGE_SIZE)} of {statesFiltered.length} states &amp; UTs
            </span>
            <div className="flex items-center gap-2">
              <button disabled={statePage === 0} onClick={() => setStatePage((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 hover:bg-[#F7F7F5] disabled:opacity-40 cursor-pointer">
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="tabular-nums">{statePage + 1} / {Math.ceil(statesFiltered.length / STATE_PAGE_SIZE)}</span>
              <button disabled={(statePage + 1) * STATE_PAGE_SIZE >= statesFiltered.length} onClick={() => setStatePage((p) => p + 1)} className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 hover:bg-[#F7F7F5] disabled:opacity-40 cursor-pointer">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* Bottom Reference Row: Regional C-D + ICICI Bank Standalone Economics */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Credit-to-deposit ratio by region"
          description="Credit booked relative to deposits (sanction basis); does not directly measure local credit demand."
          className="xl:col-span-5"
          bodyClassName="px-4 pb-3 pt-2"
        >
          <EChart option={regOpt} height={240} />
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
              <EChart option={iciciOpt} height={225} />
            </div>
            <div className="md:col-span-6 space-y-3 border-t md:border-t-0 md:border-l border-[#EDEBE4] pt-3 md:pt-0 md:pl-4 text-[12px]">
              <div className="grid grid-cols-2 gap-3 tabular-nums">
                <div>
                  <div className="text-[#5C635F] text-[11px]">Deposits</div>
                  <div className="text-[14.5px] font-semibold text-[#111816]">{fmtFromBillion(iciciLatest.deposits_bn)}</div>
                  <div className="text-[10.5px] text-[#0B5D47]">+{iciciLatest.deposit_yoy_pct}% YoY</div>
                </div>
                <div>
                  <div className="text-[#5C635F] text-[11px]">Profit after tax</div>
                  <div className="text-[15.5px] font-semibold text-[#111816]">{fmtFromBillion(iciciLatest.pat_bn)}</div>
                  <div className="text-[10.5px] text-[#5C635F]">RoE {iciciLatest.roe_pct.toFixed(1)}%</div>
                </div>
                <div>
                  <div className="text-[#5C635F] text-[11px]">NIM / Avg CASA</div>
                  <div className="text-[15.5px] font-semibold text-[#111816]">{iciciLatest.nim_pct.toFixed(2)}%</div>
                  <div className="text-[10.5px] text-[#5C635F]">CASA {iciciLatest.avg_casa_pct.toFixed(1)}%</div>
                </div>
                <div>
                  <div className="text-[#5C635F] text-[11px]">Net / Gross NPA</div>
                  <div className="text-[15.5px] font-semibold text-[#111816]">{iciciLatest.net_npa_pct}%</div>
                  <div className="text-[10.5px] text-[#5C635F]">Gross {iciciLatest.gross_npa_pct_derived}% · CAR {iciciLatest.car_pct}%</div>
                </div>
              </div>
              <div className="border-t border-[#EDEBE4] pt-2.5 space-y-1 text-[11.5px] text-[#525854]">
                <div className="flex justify-between">
                  <span>CASA vs. term deposit cost</span>
                  <b className="tabular-nums text-[#111816]">{fe.cost_of_casa_pct}% / {fe.cost_of_term_deposits_pct}%</b>
                </div>
                <div className="flex justify-between">
                  <span>Advance / SLR yield</span>
                  <b className="tabular-nums text-[#111816]">{fe.yield_on_advances_pct}% / {fe.yield_on_slr_investments_pct}%</b>
                </div>
                <div className="flex justify-between">
                  <span>Branches (Mar 2026)</span>
                  <b className="tabular-nums text-[#111816]">{fmtNum(icici.branches_fy2026)}</b>
                </div>
              </div>
            </div>
          </div>
        </Panel>
      </div>
    </div>
  )
}

import React, { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { EChart } from '../components/EChart'
import { MetricStat, Panel, Pill } from '../components/UI'
import { fmtFromBillion, fmtFromCrore, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
}

const REGION_PALETTE: Record<string, string> = {
  Western: '#047857',
  Southern: '#0E7490',
  Northern: '#334155',
  Eastern: '#B45309',
  Central: '#64748B',
  'North-Eastern': '#94A3B8',
}

export const MarketInsights: React.FC<Props> = ({ data }) => {
  const STATE_PAGE_SIZE = 12
  const [region, setRegion] = useState<string>('all')
  const [sortBy, setSortBy] = useState<'deposits_2025_cr' | 'deposit_yoy_2025' | 'credit_yoy_2025' | 'cd_ratio_2025' | 'research_screen_score'>('deposits_2025_cr')
  const [statePage, setStatePage] = useState<number>(0)

  const sb = data.state_banking
  const ai = sb.all_india
  const icici = data.icici_benchmark
  const iciciLatest = icici.annual_series[icici.annual_series.length - 1]
  const fe = icici.fy2026_funding_economics

  const statesFiltered = useMemo(() => {
    const arr = region === 'all' ? sb.states : sb.states.filter((s: any) => s.region === region)
    return [...arr].sort((a: any, b: any) => (b[sortBy] ?? 0) - (a[sortBy] ?? 0))
  }, [sb, region, sortBy])

  const quadOpt = useMemo(() => ({
    tooltip: {
      backgroundColor: '#0F172A',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
      formatter: (p: any) => {
        const s = p.data.raw
        return `<div style="font-weight:600;margin-bottom:3px">${s.name} (${s.region})</div>
          <div>Deposits: <b>${fmtFromCrore(s.deposits_2025_cr)}</b></div>
          <div>Deposit growth: <b>+${fmtPct(s.deposit_yoy_2025)}</b> · Credit growth: <b>+${fmtPct(s.credit_yoy_2025)}</b></div>
          <div>Credit-to-deposit ratio: <b>${fmtPct(s.cd_ratio_2025)}</b></div>`
      },
    },
    legend: { bottom: 0, left: 'center', itemWidth: 9, itemHeight: 9, textStyle: { fontSize: 11, color: '#475569' } },
    grid: { top: 20, right: 24, bottom: 64, left: 52 },
    xAxis: {
      type: 'value',
      name: 'Deposit growth YoY (%)',
      nameLocation: 'middle',
      nameGap: 22,
      axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 },
      splitLine: { lineStyle: { color: '#F1F5F9' } },
    },
    yAxis: {
      type: 'value',
      name: 'Credit YoY %',
      nameGap: 8,
      axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 },
      splitLine: { lineStyle: { color: '#F1F5F9' } },
    },
    series: Object.keys(REGION_PALETTE).map((reg) => ({
      name: reg,
      type: 'scatter',
      symbolSize: (val: any) => Math.max(9, Math.min(44, Math.sqrt(val[2] / 2900))),
      itemStyle: { color: REGION_PALETTE[reg], opacity: 0.8, borderColor: '#fff', borderWidth: 1 },
      data: sb.states
        .filter((s: any) => s.region === reg && (region === 'all' || region === reg))
        .map((s: any) => ({
          value: [+(s.deposit_yoy_2025 * 100).toFixed(2), +(s.credit_yoy_2025 * 100).toFixed(2), s.deposits_2025_cr],
          raw: s,
        })),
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
  }), [sb, ai, region])

  const regOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0F172A', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 28, right: 48, bottom: 26, left: 102 },
    xAxis: { type: 'value', max: 110, splitNumber: 4, axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 }, splitLine: { lineStyle: { color: '#F1F5F9' } } },
    yAxis: { type: 'category', inverse: true, data: sb.regions.map((r: any) => r.region), axisLabel: { color: '#1E293B', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar',
      barWidth: 16,
      data: sb.regions.map((r: any) => ({ value: +(r.cd_ratio_2025 * 100).toFixed(1), itemStyle: { color: REGION_PALETTE[r.region] || '#334155', borderRadius: [0, 4, 4, 0] } })),
      label: { show: true, position: 'right', formatter: '{c}%', color: '#334155', fontSize: 11.5, fontWeight: 500, backgroundColor: '#FFFFFF', padding: [1, 3], borderRadius: 2 },
      z: 10,
      markLine: {
        silent: true,
        symbol: 'none',
        z: 0,
        lineStyle: { color: '#64748B', type: 'dashed', width: 1.2 },
        data: [{ xAxis: +(ai.cd_ratio_2025 * 100).toFixed(1), label: { formatter: `India ${(ai.cd_ratio_2025 * 100).toFixed(1)}%`, position: 'start', distance: 6, fontSize: 10.5, color: '#475569' } }],
      },
    }],
  }), [sb, ai])

  const iciciOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F172A', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    legend: { top: 0, left: 'center', itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 11, color: '#475569' } },
    grid: { top: 44, right: 50, bottom: 26, left: 56 },
    xAxis: { type: 'category', data: icici.annual_series.map((r: any) => r.fy), axisLabel: { color: '#475569', fontSize: 11.5 }, axisLine: { lineStyle: { color: '#E5E7EB' } } },
    yAxis: [
      { type: 'value', name: '₹ lakh cr', nameGap: 8, nameTextStyle: { color: '#64748B', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#F1F5F9' } }, axisLabel: { color: '#64748B', fontSize: 11 } },
      { type: 'value', name: 'Net NPA %', min: 0, max: 1.0, nameGap: 8, nameTextStyle: { color: '#B45309', fontSize: 10.5 }, axisLabel: { formatter: '{value}%', color: '#B45309', fontSize: 11 }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Deposits', type: 'bar', data: icici.annual_series.map((r: any) => +(r.deposits_bn / 1000).toFixed(2)), itemStyle: { color: '#047857', borderRadius: [3, 3, 0, 0] } },
      { name: 'Advances', type: 'bar', data: icici.annual_series.map((r: any) => +(r.advances_bn / 1000).toFixed(2)), itemStyle: { color: '#CBD5E1', borderRadius: [3, 3, 0, 0] } },
      { name: 'Net NPA %', type: 'line', yAxisIndex: 1, symbolSize: 6, data: icici.annual_series.map((r: any) => r.net_npa_pct), lineStyle: { color: '#B45309', width: 2 }, itemStyle: { color: '#B45309' } },
    ],
  }), [icici])

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-[#0F172A]">Indian Banking Market</h1>
        <p className="mt-1 text-[14px] text-[#64748B]">
          Official aggregate deposit and credit data (end-March 2025) alongside publicly reported ICICI Bank performance.
        </p>
      </div>

      {/* Market Headline Strip */}
      <div className="grid grid-cols-2 gap-6 border-y border-[#E5E7EB] py-6 lg:grid-cols-4">
        <MetricStat label="Aggregate deposits" value={fmtFromCrore(ai.deposits_2025_cr)} detail={`+${fmtPct(ai.deposit_yoy_2025)} YoY · 5-year CAGR ${fmtPct(ai.deposit_cagr_2020_2025)}`} />
        <MetricStat label="Outstanding bank credit" value={fmtFromCrore(ai.credit_2025_cr)} detail={`+${fmtPct(ai.credit_yoy_2025)} YoY · 5-year CAGR ${fmtPct(ai.credit_cagr_2020_2025)}`} />
        <MetricStat label="Credit-to-deposit ratio" value={fmtPct(ai.cd_ratio_2025)} detail={`Up ${ai.cd_ratio_change_pp_5y.toFixed(1)} pp since March 2020`} />
        <MetricStat label="States & UTs covered" value="36" detail="RBI BSR 1 & 2 via Economic Survey Table 3.3" />
      </div>

      {/* Regional Opportunities */}
      <div className="space-y-3">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#0F172A]">Regional Opportunities</h2>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Panel
            title="Deposit and credit growth"
            description="Bubble size shows deposit scale. Dashed lines mark national growth benchmarks."
            className="xl:col-span-7"
            bodyClassName="px-5 pb-4 pt-3"
          >
            <EChart option={quadOpt} height={310} />
          </Panel>
          <Panel
            title="Credit-to-deposit ratio by region"
            description="Credit booked relative to deposits (sanction basis); does not directly measure local credit demand."
            className="xl:col-span-5"
            bodyClassName="px-5 pb-4 pt-3"
          >
            <EChart option={regOpt} height={310} />
          </Panel>
        </div>
      </div>

      {/* State Comparison Table */}
      <Panel
        title="State Comparison"
        description="Research screen combines equal weights of deposit scale (log), deposit growth, and credit growth — a desk-screening aid, not a profitability forecast."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select value={region} onChange={(e) => { setRegion(e.target.value); setStatePage(0) }} className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12.5px] text-[#334155]">
              <option value="all">All regions</option>
              {Object.keys(REGION_PALETTE).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => { setSortBy(e.target.value as any); setStatePage(0) }} className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12.5px] text-[#334155]">
              <option value="deposits_2025_cr">Sort by deposits</option>
              <option value="research_screen_score">Sort by research screen</option>
              <option value="deposit_yoy_2025">Sort by deposit growth</option>
              <option value="credit_yoy_2025">Sort by credit growth</option>
              <option value="cd_ratio_2025">Sort by C-D ratio</option>
            </select>
          </div>
        }
        bodyClassName="pt-3 pb-1 overflow-x-auto"
      >
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-y border-[#F1F5F9] bg-[#F8FAFC] text-[11.5px] font-medium text-[#64748B]">
              <th className="px-6 py-2.5 text-left">State / UT</th>
              <th className="px-3 py-2.5 text-left">Region</th>
              <th className="px-3 py-2.5 text-right">Deposits</th>
              <th className="px-3 py-2.5 text-right">Dep. growth</th>
              <th className="px-3 py-2.5 text-right">Credit</th>
              <th className="px-3 py-2.5 text-right">Cred. growth</th>
              <th className="px-3 py-2.5 text-right">C-D ratio</th>
              <th className="px-6 py-2.5 text-right">Screen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {statesFiltered.slice(statePage * STATE_PAGE_SIZE, (statePage + 1) * STATE_PAGE_SIZE).map((s: any) => (
              <tr key={s.name} className="hover:bg-[#F8FAFC]">
                <td className="px-6 py-2.5 font-medium text-[#0F172A]">{s.name}</td>
                <td className="px-3 py-2.5 text-[#475569]">{s.region}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[#334155]">{fmtFromCrore(s.deposits_2025_cr)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[#047857]">+{fmtPct(s.deposit_yoy_2025)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[#334155]">{fmtFromCrore(s.credit_2025_cr)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[#334155]">+{fmtPct(s.credit_yoy_2025)}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[#334155]">{fmtPct(s.cd_ratio_2025)}</td>
                <td className="px-6 py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">{s.research_screen_score.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {statesFiltered.length > STATE_PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-[#F1F5F9] px-6 py-2.5 text-[12px] text-[#475569]">
            <span className="tabular-nums">
              Showing {statePage * STATE_PAGE_SIZE + 1}–{Math.min(statesFiltered.length, (statePage + 1) * STATE_PAGE_SIZE)} of {statesFiltered.length} states &amp; UTs
            </span>
            <div className="flex items-center gap-2">
              <button disabled={statePage === 0} onClick={() => setStatePage((p) => Math.max(0, p - 1))} className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer">
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="tabular-nums">{statePage + 1} / {Math.ceil(statesFiltered.length / STATE_PAGE_SIZE)}</span>
              <button disabled={(statePage + 1) * STATE_PAGE_SIZE >= statesFiltered.length} onClick={() => setStatePage((p) => p + 1)} className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* ICICI Bank Performance */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#0F172A]">ICICI Bank Performance</h2>
            <p className="text-[13px] text-[#64748B]">Publicly reported standalone annual results (FY2022–FY2026) — separate from Bank360 campaign records.</p>
          </div>
          <Pill>Standalone · Indian GAAP</Pill>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Panel title="Deposits, advances &amp; net NPA" description="Year-ended March 31 (₹ lakh crore and %)." className="xl:col-span-7" bodyClassName="px-5 pb-4 pt-3">
            <EChart option={iciciOpt} height={260} />
          </Panel>

          <Panel title="Profitability and Asset Quality" description="Key FY2026 standalone highlights." className="xl:col-span-5" bodyClassName="px-6 pb-5 pt-4 space-y-4">
            <div className="grid grid-cols-2 gap-4 border-b border-[#F1F5F9] pb-4">
              <div>
                <div className="text-[11.5px] text-[#64748B]">Total deposits</div>
                <div className="text-[18px] font-semibold tabular-nums text-[#0F172A]">{fmtFromBillion(iciciLatest.deposits_bn)}</div>
                <div className="text-[11.5px] text-[#047857]">+{iciciLatest.deposit_yoy_pct}% YoY</div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#64748B]">Profit after tax</div>
                <div className="text-[18px] font-semibold tabular-nums text-[#0F172A]">{fmtFromBillion(iciciLatest.pat_bn)}</div>
                <div className="text-[11.5px] text-[#64748B]">RoE {iciciLatest.roe_pct.toFixed(1)}%</div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#64748B]">Net interest margin</div>
                <div className="text-[18px] font-semibold tabular-nums text-[#0F172A]">{iciciLatest.nim_pct.toFixed(2)}%</div>
                <div className="text-[11.5px] text-[#64748B]">Avg CASA {iciciLatest.avg_casa_pct.toFixed(1)}%</div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#64748B]">Asset quality &amp; capital</div>
                <div className="text-[18px] font-semibold tabular-nums text-[#0F172A]">{iciciLatest.net_npa_pct}% Net NPA</div>
                <div className="text-[11.5px] text-[#64748B]">Gross {iciciLatest.gross_npa_pct_derived}% · CAR {iciciLatest.car_pct}%</div>
              </div>
            </div>
            <div className="space-y-1.5 text-[12.5px] text-[#475569]">
              <div className="flex justify-between">
                <span>Cost of CASA vs. term deposits</span>
                <span className="font-medium tabular-nums text-[#0F172A]">{fe.cost_of_casa_pct}% vs. {fe.cost_of_term_deposits_pct}%</span>
              </div>
              <div className="flex justify-between">
                <span>Yield on advances / SLR investments</span>
                <span className="font-medium tabular-nums text-[#0F172A]">{fe.yield_on_advances_pct}% / {fe.yield_on_slr_investments_pct}%</span>
              </div>
              <div className="flex justify-between">
                <span>Branch network (Mar 2026)</span>
                <span className="font-medium tabular-nums text-[#0F172A]">{fmtNum(icici.branches_fy2026)} branches</span>
              </div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

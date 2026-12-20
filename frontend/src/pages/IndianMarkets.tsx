import React, { useMemo, useState } from 'react'
import { Info } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Badge, KpiTile, SectionCard } from '../components/UI'
import { fmtCr, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
}

const REGION_COLORS: Record<string, string> = {
  Western: '#0F2342',
  Southern: '#0F766E',
  Northern: '#2B5486',
  Eastern: '#B45309',
  Central: '#64748B',
  'North-Eastern': '#7C3AED',
}

export const IndianMarkets: React.FC<Props> = ({ data }) => {
  const [regionFilter, setRegionFilter] = useState<string>('all')
  const [sortCol, setSortCol] = useState<'deposits_2025_cr' | 'deposit_yoy_2025' | 'credit_yoy_2025' | 'cd_ratio_2025' | 'research_screen_score'>('deposits_2025_cr')

  const sb = data.state_banking
  const ai = sb.all_india
  const sys = data.system_aggregates
  const sec = data.sectoral_credit
  const icici = data.icici_benchmark
  const iciciLatest = icici.annual_series[icici.annual_series.length - 1]

  const filteredStates = useMemo(() => {
    const arr = regionFilter === 'all' ? sb.states : sb.states.filter((s: any) => s.region === regionFilter)
    return [...arr].sort((a: any, b: any) => (b[sortCol] ?? 0) - (a[sortCol] ?? 0))
  }, [sb, regionFilter, sortCol])

  const quadOpt = useMemo(() => {
    const regions = Object.keys(REGION_COLORS)
    return {
      tooltip: {
        backgroundColor: '#0F2342',
        borderWidth: 0,
        textStyle: { color: '#fff', fontSize: 12 },
        formatter: (p: any) => {
          const s = p.data.raw
          return `<div style="font-weight:600;margin-bottom:3px">${s.name} (${s.region})</div>
            <div>Deposits (Mar 2025): <b>${fmtCr(s.deposits_2025_cr)}</b> (${(s.national_deposit_share_2025 * 100).toFixed(1)}% share)</div>
            <div>Deposit YoY: <b>+${(s.deposit_yoy_2025 * 100).toFixed(1)}%</b> &nbsp;|&nbsp; Credit YoY: <b>+${(s.credit_yoy_2025 * 100).toFixed(1)}%</b></div>
            <div>C-D Ratio: <b>${(s.cd_ratio_2025 * 100).toFixed(1)}%</b> &nbsp;|&nbsp; Screen: <b>${s.research_screen_score}</b></div>`
        },
      },
      legend: { bottom: 0, left: 'center', itemWidth: 10, itemHeight: 10, textStyle: { fontSize: 10.5, color: '#475569' } },
      grid: { top: 28, right: 24, bottom: 64, left: 54 },
      xAxis: { type: 'value', name: 'FY2025 Deposit YoY Growth (%)', nameLocation: 'middle', nameGap: 22, axisLabel: { formatter: '{value}%', color: '#475569', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
      yAxis: { type: 'value', name: 'Credit YoY (%)', nameGap: 10, axisLabel: { formatter: '{value}%', color: '#475569', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
      series: regions.map((reg) => ({
        name: reg,
        type: 'scatter',
        symbolSize: (val: any) => Math.max(9, Math.min(46, Math.sqrt(val[2] / 2800))),
        itemStyle: { color: REGION_COLORS[reg], opacity: 0.78, borderColor: '#fff', borderWidth: 1 },
        data: sb.states
          .filter((s: any) => s.region === reg && (regionFilter === 'all' || regionFilter === reg))
          .map((s: any) => ({
            value: [+(s.deposit_yoy_2025 * 100).toFixed(2), +(s.credit_yoy_2025 * 100).toFixed(2), s.deposits_2025_cr],
            name: s.name,
            raw: s,
          })),
        markLine: reg === 'Western' ? {
          silent: true,
          symbol: 'none',
          lineStyle: { color: '#B45309', type: 'dashed', width: 1 },
          data: [
            { xAxis: +(ai.deposit_yoy_2025 * 100).toFixed(2), label: { formatter: 'India Dep.', fontSize: 9.5, color: '#B45309', position: 'insideEndTop' } },
            { yAxis: +(ai.credit_yoy_2025 * 100).toFixed(2), label: { formatter: 'India Cred.', fontSize: 9.5, color: '#B45309', position: 'insideEndTop' } },
          ],
        } : undefined,
      })),
    }
  }, [sb, ai, regionFilter])

  const regCdOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 34, right: 48, bottom: 26, left: 100 },
    xAxis: { type: 'value', axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
    yAxis: { type: 'category', inverse: true, data: sb.regions.map((r: any) => r.region), axisLabel: { color: '#1E293B', fontSize: 11 } },
    series: [{
      name: 'C-D Ratio %',
      type: 'bar',
      barWidth: 18,
      data: sb.regions.map((r: any) => ({ value: +(r.cd_ratio_2025 * 100).toFixed(1), itemStyle: { color: REGION_COLORS[r.region] || '#0F2342', borderRadius: [0, 3, 3, 0] } })),
      label: { show: true, position: 'right', formatter: '{c}%', fontFamily: 'IBM Plex Mono', fontSize: 11, color: '#0F2342' },
      markLine: {
        silent: true,
        symbol: 'none',
        lineStyle: { color: '#B45309', type: 'dashed', width: 1.5 },
        data: [{ xAxis: +(ai.cd_ratio_2025 * 100).toFixed(1), label: { formatter: `All-India ${(ai.cd_ratio_2025 * 100).toFixed(1)}%`, position: 'start', distance: 8, fontSize: 10, fontWeight: 600, color: '#B45309' } }],
      },
    }],
  }), [sb, ai])

  const sysTrendOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    legend: { top: 0, left: 'center', textStyle: { fontSize: 10.5, color: '#475569' } },
    grid: { top: 48, right: 52, bottom: 38, left: 54 },
    xAxis: { type: 'category', data: sys.annual_series.map((r: any) => r.fy), axisLabel: { rotate: 30, color: '#64748B', fontSize: 10 } },
    yAxis: [
      { type: 'value', name: '₹ L Cr', nameGap: 10, nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      { type: 'value', name: 'C-D %', min: 65, max: 85, nameGap: 10, nameTextStyle: { color: '#B45309', fontSize: 10 }, axisLabel: { formatter: '{value}%', color: '#B45309', fontSize: 10 }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Deposits (₹ L Cr)', type: 'bar', data: sys.annual_series.map((r: any) => r.aggregate_deposits_lakh_cr), itemStyle: { color: '#0F2342' } },
      { name: 'Bank Credit (₹ L Cr)', type: 'bar', data: sys.annual_series.map((r: any) => r.bank_credit_lakh_cr), itemStyle: { color: '#0F766E' } },
      { name: 'C-D Ratio %', type: 'line', yAxisIndex: 1, symbolSize: 5, data: sys.annual_series.map((r: any) => +(r.cd_ratio * 100).toFixed(1)), lineStyle: { color: '#B45309', width: 2 }, itemStyle: { color: '#B45309' } },
    ],
  }), [sys])

  const secMajor = sec.sectors.filter((s: any) => ['Agriculture & Allied', 'Industry (Total)', 'Services (Total)', 'Personal Loans (Total)'].includes(s.sector))
  const secOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 20, right: 86, bottom: 42, left: 148 },
    xAxis: { type: 'value', name: 'FY2025 Outstanding (₹ Lakh Crore)', nameLocation: 'middle', nameGap: 24, axisLabel: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
    yAxis: { type: 'category', inverse: true, data: secMajor.map((s: any) => s.sector), axisLabel: { color: '#1E293B', fontSize: 11 } },
    series: [{
      type: 'bar',
      barWidth: 18,
      data: secMajor.map((s: any) => ({ value: s.fy2025_lakh_cr, itemStyle: { color: s.sector.includes('Personal') ? '#0F766E' : '#1E3A5F', borderRadius: [0, 3, 3, 0] } })),
      label: { show: true, position: 'right', formatter: (p: any) => `₹${p.value}L Cr`, fontFamily: 'IBM Plex Mono', fontSize: 10.5, color: '#0F2342' },
    }],
  }), [secMajor])

  const iciciOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    legend: { top: 0, left: 'center', textStyle: { fontSize: 10.5, color: '#475569' } },
    grid: { top: 48, right: 52, bottom: 26, left: 58 },
    xAxis: { type: 'category', data: icici.annual_series.map((r: any) => r.fy), axisLabel: { color: '#475569', fontSize: 11 } },
    yAxis: [
      { type: 'value', name: '₹ Bn', nameGap: 10, nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      { type: 'value', name: 'Net NPA %', min: 0, max: 1.0, nameGap: 10, nameTextStyle: { color: '#991B1B', fontSize: 10 }, axisLabel: { formatter: '{value}%', color: '#991B1B', fontSize: 10 }, splitLine: { show: false } },
    ],
    series: [
      { name: 'Deposits (₹B)', type: 'bar', data: icici.annual_series.map((r: any) => r.deposits_bn), itemStyle: { color: '#0F2342' } },
      { name: 'Advances (₹B)', type: 'bar', data: icici.annual_series.map((r: any) => r.advances_bn), itemStyle: { color: '#2B5486' } },
      { name: 'Net NPA %', type: 'line', yAxisIndex: 1, symbolSize: 6, data: icici.annual_series.map((r: any) => r.net_npa_pct), lineStyle: { color: '#991B1B', width: 2 }, itemStyle: { color: '#991B1B' } },
    ],
  }), [icici])

  const fe = icici.fy2026_funding_economics

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2.5 rounded-md border border-[#CBD5E1] bg-white px-4 py-3 text-[12px] text-slate-600">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A5F]" />
        <span><b>Source &amp; Boundary Note:</b> {data.as_of_note} {data.boundary_note}</span>
      </div>

      {/* All-India Headline KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label="All-India Deposits (Mar 2025)" value={fmtCr(ai.deposits_2025_cr)} sub={`YoY +${fmtPct(ai.deposit_yoy_2025)} · 5Y CAGR +${fmtPct(ai.deposit_cagr_2020_2025)}`} badge="RBI BSR-2" badgeTone="navy" accent="#0F2342" />
        <KpiTile label="All-India Credit (Mar 2025)" value={fmtCr(ai.credit_2025_cr)} sub={`YoY +${fmtPct(ai.credit_yoy_2025)} · 5Y CAGR +${fmtPct(ai.credit_cagr_2020_2025)}`} badge="RBI BSR-1" badgeTone="teal" accent="#0F766E" />
        <KpiTile label="All-India C-D Ratio" value={fmtPct(ai.cd_ratio_2025)} sub={`Up +${ai.cd_ratio_change_pp_5y.toFixed(1)} pp vs Mar 2020 (${fmtPct(ai.cd_ratio_2020)})`} badge="Sanction Basis" badgeTone="amber" accent="#B45309" />
        <KpiTile label="Dec 2025 Interim (Separated)" value={`₹${sys.interim_snapshot.aggregate_deposits_lakh_cr} L Cr`} sub={`Credit ₹${sys.interim_snapshot.bank_credit_lakh_cr} L Cr · C-D ${fmtPct(sys.interim_snapshot.cd_ratio)} (Form A)`} badge="Interim" badgeTone="slate" accent="#475569" />
      </div>

      {/* Market Growth Quadrant + Regional C-D */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard
          title="State Deposit vs. Credit Growth Quadrant (FY2025)"
          subtitle="Bubble area = deposit scale (₹ Cr). Dashed lines mark All-India growth benchmarks. Accurate regional visuals used instead of unverified map geometry."
          className="xl:col-span-7"
        >
          <EChart option={quadOpt} height={310} />
        </SectionCard>
        <SectionCard
          title="Regional Credit-Deposit Ratio (Mar 2025)"
          subtitle="Lower C-D regions often represent net deposit-surplus pools; higher C-D signals credit-intensive markets."
          className="xl:col-span-5"
        >
          <EChart option={regCdOpt} height={310} />
        </SectionCard>
      </div>

      {/* System History & Sectoral Credit */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard
          title="SCBs Aggregate Balance-Sheet Growth (FY2012–FY2025)"
          subtitle="Economic Survey Table 3.1 (RBI Form 'A', end-March). Post-July 2023 includes non-bank merger effect."
          className="xl:col-span-7"
        >
          <EChart option={sysTrendOpt} height={260} />
        </SectionCard>
        <SectionCard
          title="Gross Non-Food Credit by Major Sector (FY2025)"
          subtitle="Economic Survey Table 3.2 (₹ lakh crore). Personal loans lead retail expansion."
          className="xl:col-span-5"
        >
          <EChart option={secOpt} height={220} />
          <div className="mt-2 rounded bg-[#F8FAFC] border border-[#EEF2F6] p-2.5 text-[10.5px] text-slate-500">
            Note: {sec.note}
          </div>
        </SectionCard>
      </div>

      {/* 36-State Matrix */}
      <SectionCard
        title="State & UT Banking Intelligence Matrix (36 Entities, FY2020–FY2025)"
        subtitle={sb.screening_note}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <select value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)} className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px]">
              <option value="all">All 6 Regions</option>
              {Object.keys(REGION_COLORS).map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <select value={sortCol} onChange={(e) => setSortCol(e.target.value as any)} className="rounded border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px]">
              <option value="deposits_2025_cr">Sort: Deposits Scale</option>
              <option value="research_screen_score">Sort: Research Screen</option>
              <option value="deposit_yoy_2025">Sort: Deposit YoY</option>
              <option value="credit_yoy_2025">Sort: Credit YoY</option>
              <option value="cd_ratio_2025">Sort: C-D Ratio</option>
            </select>
          </div>
        }
        bodyClassName="p-0 overflow-x-auto max-h-[380px]"
      >
        <table className="w-full min-w-[880px] text-[12px]">
          <thead className="sticky top-0 bg-[#F8FAFC] z-10">
            <tr className="border-b border-[#EEF2F6] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
              <th className="px-4 py-2.5 text-left">State / UT</th>
              <th className="px-3 py-2.5 text-left">Region</th>
              <th className="px-3 py-2.5 text-right">Deposits 2025</th>
              <th className="px-3 py-2.5 text-right">Share</th>
              <th className="px-3 py-2.5 text-right">Dep. YoY</th>
              <th className="px-3 py-2.5 text-right">5Y CAGR</th>
              <th className="px-3 py-2.5 text-right">Credit 2025</th>
              <th className="px-3 py-2.5 text-right">Cred. YoY</th>
              <th className="px-3 py-2.5 text-right">C-D Ratio</th>
              <th className="px-4 py-2.5 text-right">Screen*</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6]">
            {filteredStates.map((s: any) => (
              <tr key={s.name} className="hover:bg-[#F8FAFC]">
                <td className="px-4 py-2 font-medium text-[#0F2342]">{s.name}</td>
                <td className="px-3 py-2 text-slate-500">{s.region}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtCr(s.deposits_2025_cr)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-500">{fmtPct(s.national_deposit_share_2025, 1)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-[#0F766E]">+{fmtPct(s.deposit_yoy_2025)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">{fmtPct(s.deposit_cagr_2020_2025)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtCr(s.credit_2025_cr)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-[#1E3A5F]">+{fmtPct(s.credit_yoy_2025)}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{fmtPct(s.cd_ratio_2025)}</td>
                <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-[#0F2342]">{s.research_screen_score.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </SectionCard>

      {/* ICICI Bank Standalone Context */}
      <SectionCard
        title="Contextual Bank Benchmark: ICICI Bank Limited (Standalone, Indian GAAP)"
        subtitle={`Source: ${icici.source_doc} · Strictly standalone annual basis — never mixed with consolidated or quarterly figures.`}
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6 mb-5">
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] uppercase text-slate-500">Deposits FY26</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-[#0F2342]">₹{fmtNum(iciciLatest.deposits_bn, 0)}B</div>
            <div className="text-[10.5px] text-[#0F766E]">+{iciciLatest.deposit_yoy_pct}% YoY</div>
          </div>
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] uppercase text-slate-500">Advances FY26</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-[#0F2342]">₹{fmtNum(iciciLatest.advances_bn, 0)}B</div>
            <div className="text-[10.5px] text-[#0F766E]">+{iciciLatest.advance_yoy_pct}% YoY</div>
          </div>
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] uppercase text-slate-500">NIM / Spread</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-[#0F2342]">{iciciLatest.nim_pct.toFixed(2)}%</div>
            <div className="text-[10.5px] text-slate-500">Spread {fe.interest_spread_pct}%</div>
          </div>
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] uppercase text-slate-500">Avg CASA (FY26)</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-[#0F2342]">{iciciLatest.avg_casa_pct.toFixed(1)}%</div>
            <div className="text-[10.5px] text-slate-500">End: {icici.fy2026_period_end_deposit_mix_bn.period_end_casa_pct}%</div>
          </div>
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] uppercase text-slate-500">PAT FY26</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-[#0F2342]">₹{fmtNum(iciciLatest.pat_bn, 2)}B</div>
            <div className="text-[10.5px] text-slate-500">RoE {iciciLatest.roe_pct.toFixed(1)}%</div>
          </div>
          <div className="rounded border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div className="text-[10px] uppercase text-slate-500">Asset Quality / CAR</div>
            <div className="mt-1 font-mono text-[15px] font-semibold text-[#0F2342]">{iciciLatest.net_npa_pct}% NNPA</div>
            <div className="text-[10.5px] text-slate-500">GNPA {iciciLatest.gross_npa_pct_derived}% · CAR {iciciLatest.car_pct}%</div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <EChart option={iciciOpt} height={240} />
          </div>
          <div className="xl:col-span-5 space-y-3 text-[12px]">
            <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
              <div className="font-semibold text-[#0F2342] mb-2">FY2026 Unit Economics Reference (MD&amp;A p.119)</div>
              <div className="grid grid-cols-2 gap-y-1.5 text-[11.5px] text-slate-600">
                <span>Yield on Advances: <b className="font-mono text-[#0F2342]">{fe.yield_on_advances_pct}%</b></span>
                <span>Yield on SLR: <b className="font-mono text-[#0F2342]">{fe.yield_on_slr_investments_pct}%</b></span>
                <span>Cost of CASA: <b className="font-mono text-[#0F766E]">{fe.cost_of_casa_pct}%</b></span>
                <span>Cost of Term Dep.: <b className="font-mono text-[#991B1B]">{fe.cost_of_term_deposits_pct}%</b></span>
                <span>SLR Mandate: <b className="font-mono text-[#0F2342]">{icici.slr_requirement_pct}%</b></span>
                <span>Branches / ATMs: <b className="font-mono text-[#0F2342]">{fmtNum(icici.branches_fy2026)}</b></span>
              </div>
            </div>
            <ul className="space-y-1.5 text-[11.5px] leading-snug text-slate-600 list-disc pl-4">
              {icici.strategic_context.map((line: string) => <li key={line}>{line}</li>)}
            </ul>
            <p className="text-[10.5px] text-slate-400 italic">{icici.disclaimer}</p>
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

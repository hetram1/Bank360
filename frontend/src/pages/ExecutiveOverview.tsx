import React, { useMemo } from 'react'
import { ArrowRight, ShieldCheck, Database, TrendingUp, Target, Landmark } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Badge, KpiTile, SectionCard } from '../components/UI'
import { fmtCr, fmtPct, fmtNum, fmtEUR } from '../utils/format'

interface Props {
  data: any
  onNavigate: (tab: string) => void
}

export const ExecutiveOverview: React.FC<Props> = ({ data, onNavigate }) => {
  const { data_summary: ds, sales_headline: sh, segment_highlights: segs, india_headline: ih, data_separation_legend: legend } = data

  const segChartOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#0F2342',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
      formatter: (params: any) => {
        const p = params[0]
        const s = segs[p.dataIndex]
        return `<div style="font-weight:600;margin-bottom:4px">${s.segment}</div>
          <div>Conversion rate: <b>${(s.conversion_rate * 100).toFixed(2)}%</b> (${s.lift_vs_avg.toFixed(2)}× avg)</div>
          <div>Records: <b>${s.records.toLocaleString()}</b> &nbsp;|&nbsp; Median bal: <b>${fmtEUR(s.median_balance_eur)}</b></div>`
      },
    },
    grid: { top: 32, right: 44, bottom: 28, left: 215 },
    xAxis: {
      type: 'value',
      axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 },
      splitLine: { lineStyle: { color: '#EEF2F6' } },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: segs.map((s: any) => s.segment),
      axisLabel: { color: '#1E293B', fontSize: 11.5, fontWeight: 500 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        barWidth: 18,
        data: segs.map((s: any) => ({
          value: +(s.conversion_rate * 100).toFixed(2),
          itemStyle: { color: s.color, borderRadius: [0, 3, 3, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          formatter: (p: any) => `${p.value.toFixed(1)}%`,
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
          color: '#0F2342',
        },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: '#B45309', type: 'dashed', width: 1.5 },
          label: {
            formatter: `Avg ${(ds.overall_conversion_rate * 100).toFixed(1)}%`,
            color: '#B45309',
            fontSize: 10.5,
            fontWeight: 600,
            position: 'start',
            distance: 8,
          },
          data: [{ xAxis: +(ds.overall_conversion_rate * 100).toFixed(2) }],
        },
      },
    ],
  }), [segs, ds])

  const liftChartOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#0F2342',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
    },
    grid: { top: 44, right: 20, bottom: 34, left: 52 },
    xAxis: {
      type: 'category',
      data: ['Top 10% Capacity\n(1,103 calls)', 'Top 20% Capacity\n(2,207 calls)'],
      axisLabel: { color: '#334155', fontSize: 11 },
      axisLine: { lineStyle: { color: '#CBD5E1' } },
    },
    yAxis: {
      type: 'value',
      name: 'Conversions',
      nameTextStyle: { color: '#64748B', fontSize: 10.5 },
      splitLine: { lineStyle: { color: '#EEF2F6' } },
      axisLabel: { color: '#64748B', fontSize: 11 },
    },
    legend: {
      top: 0,
      left: 'center',
      textStyle: { color: '#475569', fontSize: 11 },
      itemWidth: 12,
      itemHeight: 8,
    },
    series: [
      {
        name: 'Untargeted Random (avg)',
        type: 'bar',
        barWidth: 28,
        data: [sh.gain_at_10pct.random_mean_conversions, sh.gain_at_20pct.random_mean_conversions],
        itemStyle: { color: '#CBD5E1', borderRadius: [3, 3, 0, 0] },
        label: {
          show: true,
          position: 'top',
          formatter: (p: any) => `${Math.round(p.value)}`,
          fontFamily: 'IBM Plex Mono',
          fontSize: 10.5,
          color: '#64748B',
        },
      },
      {
        name: `${sh.selected_model} Prioritized`,
        type: 'bar',
        barWidth: 28,
        data: [sh.gain_at_10pct.model_conversions, sh.gain_at_20pct.model_conversions],
        itemStyle: { color: '#0F2342', borderRadius: [3, 3, 0, 0] },
        label: {
          show: true,
          position: 'top',
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
          fontWeight: 600,
          color: '#0F2342',
        },
      },
    ],
  }), [sh])

  const questions = [
    { num: '01', q: 'Which customer opportunities deserve priority?', tab: 'customers', note: '6 MECE relationship segments led by Prior Converters (64.9%) & Debt-Free Savers (17.7%).', icon: Database },
    { num: '02', q: 'How can banking campaigns become more efficient?', tab: 'sales', note: `Out-of-sample ${sh.selected_model} captures +${Math.round(sh.gain_at_10pct.incremental_conversions)} conversions at 10% capacity (${sh.gain_at_10pct.lift}× lift).`, icon: TrendingUp },
    { num: '03', q: 'How should limited RM capacity be allocated?', tab: 'optimizer', note: 'HiGHS optimization balances RM hours, budget, consent, fatigue & suitability queues.', icon: Target },
    { num: '04', q: 'What financial value could a strategy generate?', tab: 'optimizer', note: 'FTP-aware net funding spread separates deposits (liabilities) from scenario contribution.', icon: ShieldCheck },
    { num: '05', q: 'Which Indian markets merit deeper investigation?', tab: 'markets', note: '36 States/UTs via RBI BSR 1 & 2 (end-Mar 2025) + ICICI Bank FY26 standalone reference.', icon: Landmark },
  ]

  return (
    <div className="space-y-6">
      {/* Executive Hero Strip */}
      <div className="rounded-md border border-[#1E3A5F]/20 bg-[#0F2342] px-6 py-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-400">
              <span>Independent Decision Intelligence</span>
              <span className="h-1 w-1 rounded-full bg-amber-400" />
              <span>Public-Data Research Platform</span>
            </div>
            <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.02em] text-white">
              Maximize sustainable banking value under capacity, financial, and customer-protection constraints.
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
              Bank360 keeps historical Portuguese campaign records (45,211 rows) strictly separated from verified
              Indian banking statistics (RBI BSR 1 &amp; 2) and ICICI Bank FY2026 standalone disclosures — uniting
              explainable propensity ranking with Funds Transfer Pricing (FTP) economics and responsible-banking gates.
            </p>
          </div>
          <button
            onClick={() => onNavigate('optimizer')}
            className="inline-flex shrink-0 items-center gap-2 rounded-md bg-amber-600 px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-amber-700 cursor-pointer"
          >
            Launch Strategy Optimizer
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          label="Campaign Records Analyzed"
          value={fmtNum(ds.campaign_records)}
          sub={`Observed conversion: ${fmtPct(ds.overall_conversion_rate)} (${fmtNum(ds.campaign_conversions)} positives) · UCI Portugal`}
          badge="Observed"
          badgeTone="navy"
          accent="#0F2342"
        />
        <KpiTile
          label="Holdout Lift @ 10% Capacity"
          value={`${sh.gain_at_10pct.lift.toFixed(2)}×`}
          sub={`${sh.gain_at_10pct.model_conversions} vs ${sh.gain_at_10pct.random_mean_conversions} random avg (+${Math.round(sh.gain_at_10pct.incremental_conversions)} conv.) · ${sh.selected_model}`}
          badge={`ROC ${sh.holdout_roc_auc.toFixed(3)}`}
          badgeTone="teal"
          accent="#0F766E"
        />
        <KpiTile
          label="All-India SCB Deposits"
          value={fmtCr(ih.all_india_deposits_2025_cr)}
          sub={`FY25 YoY +${fmtPct(ih.all_india_deposit_yoy)} · Credit ${fmtCr(ih.all_india_credit_2025_cr)} · C-D ${fmtPct(ih.all_india_cd_ratio)}`}
          badge="Mar 2025"
          badgeTone="amber"
          accent="#B45309"
        />
        <KpiTile
          label="ICICI FY26 Reference Context"
          value={`${ih.icici_fy26_context.nim_pct.toFixed(2)}% NIM`}
          sub={`Deposits ₹${fmtNum(ih.icici_fy26_context.deposits_bn, 0)}B · CAR ${ih.icici_fy26_context.car_pct}% · Net NPA ${ih.icici_fy26_context.net_npa_pct}%`}
          badge="Standalone"
          badgeTone="slate"
          accent="#475569"
        />
      </div>

      {/* Main Analytical Row */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard
          title="Conversion Rate by Relationship Segment"
          subtitle="MECE non-demographic rules across all 45,211 historical records — dashed line marks portfolio average."
          className="xl:col-span-7"
          right={
            <button onClick={() => onNavigate('customers')} className="text-[12px] font-medium text-[#1E3A5F] hover:text-amber-700 cursor-pointer">
              Explore segments →
            </button>
          }
        >
          <EChart option={segChartOpt} height={265} />
        </SectionCard>

        <SectionCard
          title="Capacity-Matched Outreach Gain (Untouched Holdout)"
          subtitle={`Strict chronological split (n=${fmtNum(ds.holdout_records)}, May 2009 – Nov 2010, base rate ${fmtPct(sh.holdout_base_rate)}).`}
          className="xl:col-span-5"
          right={
            <button onClick={() => onNavigate('sales')} className="text-[12px] font-medium text-[#1E3A5F] hover:text-amber-700 cursor-pointer">
              Model audit →
            </button>
          }
        >
          <EChart option={liftChartOpt} height={265} />
        </SectionCard>
      </div>

      {/* Five Core Questions + Indian Market Preview */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard
          title="Five Core Management Questions"
          subtitle="Every module in Bank360 maps directly to an operational banking decision."
          className="xl:col-span-7"
          bodyClassName="divide-y divide-[#EEF2F6]"
        >
          {questions.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.num}
                onClick={() => onNavigate(item.tab)}
                className="flex w-full items-start gap-4 px-5 py-3.5 text-left transition hover:bg-[#F8FAFC] cursor-pointer"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#0F2342]/6 text-[#0F2342]">
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-amber-700">{item.num}</span>
                    <span className="text-[13px] font-semibold text-[#0F2342]">{item.q}</span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-slate-500">{item.note}</p>
                </div>
                <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-slate-400" />
              </button>
            )
          })}
        </SectionCard>

        <SectionCard
          title="Top Screened Indian Banking Markets"
          subtitle="Illustrative equal-weight screen (size + deposit YoY + credit YoY) for research shortlisting only."
          className="xl:col-span-5"
          right={
            <button onClick={() => onNavigate('markets')} className="text-[12px] font-medium text-[#1E3A5F] hover:text-amber-700 cursor-pointer">
              All 36 states →
            </button>
          }
          bodyClassName="p-0"
        >
          <table className="w-full text-[12.5px]">
            <thead>
              <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                <th className="px-4 py-2.5 text-left">State / UT</th>
                <th className="px-3 py-2.5 text-right">Deposits</th>
                <th className="px-3 py-2.5 text-right">Dep. YoY</th>
                <th className="px-4 py-2.5 text-right">Screen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {ih.top_screened_states.map((st: any) => (
                <tr key={st.name} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-[#0F2342]">{st.name}</div>
                    <div className="text-[10.5px] text-slate-500">{st.region} · C-D {fmtPct(st.cd_ratio_2025)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">{fmtCr(st.deposits_2025_cr)}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#0F766E]">+{fmtPct(st.deposit_yoy_2025)}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F2342]">{st.research_screen_score.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-[#EEF2F6] bg-[#FFFBEB] px-4 py-2.5 text-[11px] text-[#92400E]">
            Temporal caveat: Campaign model Wave-1 base rate ({fmtPct(sh.train_base_rate)}) shifted to Wave-2 ({fmtPct(sh.holdout_base_rate)}). Inspect calibration inside Sales Intelligence before forward planning.
          </div>
        </SectionCard>
      </div>

      {/* Data Provenance & Integrity Legend */}
      <SectionCard
        title="Data Separation & Evidence Taxonomy"
        subtitle="Bank360 visibly distinguishes six evidence layers and never merges unrelated datasets."
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {legend.map((l: any, idx: number) => (
            <div key={l.kind} className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <Badge tone={idx <= 1 ? 'navy' : idx <= 3 ? 'teal' : 'amber'}>{l.kind}</Badge>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-snug text-slate-600">{l.example}</p>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  )
}

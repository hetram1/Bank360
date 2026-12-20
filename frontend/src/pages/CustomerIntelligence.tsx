import React, { useEffect, useMemo, useState } from 'react'
import { Search, AlertTriangle, X, ShieldAlert, CheckCircle2 } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Badge, KpiTile, SectionCard } from '../components/UI'
import { fetchJson } from '../utils/api'
import { fmtEUR, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
}

export const CustomerIntelligence: React.FC<Props> = ({ data }) => {
  const [selectedSeg, setSelectedSeg] = useState<string>('all')
  const [poutcomeFilter, setPoutcomeFilter] = useState<string>('all')
  const [consentFilter, setConsentFilter] = useState<string>('all')
  const [searchId, setSearchId] = useState<string>('')
  const [leads, setLeads] = useState<any>({ total: 0, rows: [], segments: [], jobs: [] })
  const [loadingLeads, setLoadingLeads] = useState(false)
  const [activeLead, setActiveLead] = useState<any | null>(null)

  useEffect(() => {
    let cancel = false
    setLoadingLeads(true)
    const params = new URLSearchParams({ limit: '25', sort_by: 'prob_calibrated', sort_dir: 'desc' })
    if (selectedSeg !== 'all') params.set('segment', selectedSeg)
    if (poutcomeFilter !== 'all') params.set('poutcome', poutcomeFilter)
    if (consentFilter !== 'all') params.set('consent', consentFilter)
    if (searchId.trim()) params.set('search_id', searchId.trim())
    fetchJson<any>(`/api/leads?${params.toString()}`)
      .then((res) => { if (!cancel) setLeads(res) })
      .catch(() => {})
      .finally(() => { if (!cancel) setLoadingLeads(false) })
    return () => { cancel = true }
  }, [selectedSeg, poutcomeFilter, consentFilter, searchId])

  const balanceOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 48, right: 52, bottom: 32, left: 54 },
    xAxis: { type: 'category', data: data.balance_bands.map((b: any) => b.balance_band), axisLabel: { color: '#475569', fontSize: 10 } },
    yAxis: [
      { type: 'value', name: 'Records', nameGap: 10, nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      { type: 'value', name: 'Conv. %', nameGap: 10, nameTextStyle: { color: '#0F766E', fontSize: 10 }, axisLabel: { formatter: '{value}%', color: '#0F766E', fontSize: 10 }, splitLine: { show: false } },
    ],
    legend: { top: 0, left: 'center', textStyle: { fontSize: 11, color: '#475569' } },
    series: [
      { name: 'Records', type: 'bar', barWidth: 24, data: data.balance_bands.map((b: any) => b.records), itemStyle: { color: '#CBD5E1', borderRadius: [3, 3, 0, 0] } },
      { name: 'Conv. Rate %', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 7, data: data.balance_bands.map((b: any) => +(b.conversion_rate * 100).toFixed(2)), lineStyle: { color: '#0F766E', width: 2.5 }, itemStyle: { color: '#0F766E' } },
    ],
  }), [data])

  const fatigueOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 48, right: 52, bottom: 32, left: 54 },
    xAxis: { type: 'category', data: data.campaign_fatigue.map((c: any) => c.campaign_band), axisLabel: { color: '#475569', fontSize: 10 } },
    yAxis: [
      { type: 'value', name: 'Records', nameGap: 10, nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      { type: 'value', name: 'Conv. %', nameGap: 10, nameTextStyle: { color: '#B45309', fontSize: 10 }, axisLabel: { formatter: '{value}%', color: '#B45309', fontSize: 10 }, splitLine: { show: false } },
    ],
    legend: { top: 0, left: 'center', textStyle: { fontSize: 11, color: '#475569' } },
    series: [
      { name: 'Records', type: 'bar', barWidth: 24, data: data.campaign_fatigue.map((c: any) => c.records), itemStyle: { color: '#1E3A5F', opacity: 0.35, borderRadius: [3, 3, 0, 0] } },
      { name: 'Conv. Rate %', type: 'line', yAxisIndex: 1, smooth: true, symbolSize: 7, data: data.campaign_fatigue.map((c: any) => +(c.conversion_rate * 100).toFixed(2)), lineStyle: { color: '#B45309', width: 2.5 }, itemStyle: { color: '#B45309' } },
    ],
  }), [data])

  const timelineOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 48, right: 50, bottom: 42, left: 54 },
    xAxis: { type: 'category', data: data.timeline.map((t: any) => t.inferred_period), axisLabel: { rotate: 35, interval: 1, color: '#64748B', fontSize: 9.5 } },
    yAxis: [
      { type: 'value', name: 'Volume', nameGap: 10, nameTextStyle: { color: '#64748B', fontSize: 10 }, splitLine: { lineStyle: { color: '#EEF2F6' } }, axisLabel: { color: '#64748B', fontSize: 10 } },
      { type: 'value', name: 'Conv. %', max: 70, nameGap: 10, nameTextStyle: { color: '#0F766E', fontSize: 10 }, axisLabel: { formatter: '{value}%', color: '#0F766E', fontSize: 10 }, splitLine: { show: false } },
    ],
    legend: { top: 0, left: 'center', textStyle: { fontSize: 11, color: '#475569' } },
    series: [
      {
        name: 'Campaign Volume',
        type: 'bar',
        data: data.timeline.map((t: any) => ({
          value: t.records,
          itemStyle: { color: t.month_block_id <= 10 ? '#94A3B8' : '#1E3A5F' },
        })),
      },
      { name: 'Conversion Rate %', type: 'line', yAxisIndex: 1, symbolSize: 5, data: data.timeline.map((t: any) => +(t.conversion_rate * 100).toFixed(1)), lineStyle: { color: '#0F766E', width: 2 }, itemStyle: { color: '#0F766E' } },
      { name: 'Prior Contact Share %', type: 'line', yAxisIndex: 1, symbol: 'none', lineStyle: { color: '#D97706', width: 1.5, type: 'dashed' }, data: data.timeline.map((t: any) => +(t.prior_contact_share * 100).toFixed(1)) },
    ],
  }), [data])

  const loanOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F2342', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 16, right: 50, bottom: 24, left: 148 },
    xAxis: { type: 'value', splitNumber: 4, axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 10.5 }, splitLine: { lineStyle: { color: '#EEF2F6' } } },
    yAxis: { type: 'category', inverse: true, data: data.loan_profiles.map((l: any) => l.loan_profile), axisLabel: { color: '#1E293B', fontSize: 11 } },
    series: [{
      type: 'bar',
      barWidth: 16,
      data: data.loan_profiles.map((l: any) => ({ value: +(l.conversion_rate * 100).toFixed(2), itemStyle: { color: l.loan_profile === 'No Recorded Loan' ? '#0F766E' : '#3B5998', borderRadius: [0, 3, 3, 0] } })),
      label: { show: true, position: 'right', formatter: '{c}%', fontFamily: 'IBM Plex Mono', fontSize: 11, color: '#0F2342' },
    }],
  }), [data])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label="Total Historical Records" value={fmtNum(data.total_records)} sub="No unique customer ID — records ≠ unique households" badge="Observed" badgeTone="navy" accent="#0F2342" />
        <KpiTile label="Overall Conversion Rate" value={fmtPct(data.overall_conversion_rate)} sub={`${fmtNum(data.total_conversions)} subscriptions · Median balance ${fmtEUR(data.median_balance_eur)}`} accent="#0F766E" />
        <KpiTile label="High-Frequency Outreach (4+)" value={fmtPct(data.pct_high_contact_fatigue)} sub={`${fmtNum(data.high_fatigue_records)} records · Conv. ${fmtPct(data.high_fatigue_conversion_rate)} vs ${fmtPct(data.low_touch_conversion_rate)} (1–2 calls)`} badge="Fatigue Signal" badgeTone="amber" accent="#B45309" />
        <KpiTile label="Credit-Stress / Negative Bal." value={fmtNum(data.segments.find((s: any) => s.code === 'SEG-06')?.records)} sub="Shielded from outbound deposit lock-in pitches" badge="Protected" badgeTone="crimson" accent="#991B1B" />
      </div>

      {/* Segment Matrix */}
      <SectionCard
        title="MECE Customer Relationship Segments"
        subtitle="Non-discriminatory, auditable banking rules prioritized with customer protection first. Click a row to filter the Lead Explorer below."
        bodyClassName="p-0 overflow-x-auto"
      >
        <table className="w-full min-w-[920px] text-[12.5px]">
          <thead>
            <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
              <th className="px-4 py-2.5 text-left">Segment</th>
              <th className="px-3 py-2.5 text-right">Records</th>
              <th className="px-3 py-2.5 text-right">Conv. Rate (95% CI)</th>
              <th className="px-3 py-2.5 text-right">Lift</th>
              <th className="px-3 py-2.5 text-right">Median Bal.</th>
              <th className="px-3 py-2.5 text-right">Loan %</th>
              <th className="px-4 py-2.5 text-left">Recommended Engagement Approach</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6]">
            {data.segments.map((s: any) => {
              const active = selectedSeg === s.segment
              return (
                <tr
                  key={s.code}
                  onClick={() => setSelectedSeg(active ? 'all' : s.segment)}
                  className={`cursor-pointer transition ${active ? 'bg-[#FFFBEB]' : 'hover:bg-[#F8FAFC]'}`}
                >
                  <td className="px-4 py-3 align-top">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                      <span className="font-mono text-[10.5px] font-semibold text-slate-400">{s.code}</span>
                      <span className="font-semibold text-[#0F2342]">{s.segment}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500">{s.limitations}</div>
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                    <div>{fmtNum(s.records)}</div>
                    <div className="text-[10.5px] text-slate-400">{fmtPct(s.record_share)}</div>
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                    <div className="font-semibold text-[#0F2342]">{fmtPct(s.conversion_rate, 2)}</div>
                    <div className="text-[10.5px] text-slate-400">[{fmtPct(s.conversion_ci_95[0], 1)}–{fmtPct(s.conversion_ci_95[1], 1)}]</div>
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                    <Badge tone={s.lift_vs_avg >= 1.4 ? 'teal' : s.lift_vs_avg < 0.7 ? 'crimson' : 'slate'}>
                      {s.lift_vs_avg.toFixed(2)}×
                    </Badge>
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums text-slate-700">{fmtEUR(s.median_balance_eur)}</td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums text-slate-600">{fmtPct(s.housing_loan_share, 0)} H / {fmtPct(s.personal_loan_share, 0)} P</td>
                  <td className="px-4 py-3 align-top text-[11.5px] leading-snug text-slate-600 max-w-[300px]">{s.engagement_approach}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </SectionCard>

      {/* Diagnostic Visuals */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <SectionCard title="Balance Band vs. Conversion Rate" subtitle="Debt-free liquidity matters more than raw balance alone — average balance ≠ investable surplus.">
          <EChart option={balanceOpt} height={250} />
        </SectionCard>
        <SectionCard title="Outreach Frequency & Fatigue Pattern" subtitle="Associative signal: 6+ contacts correlate with sharply lower conversion and elevated annoyance risk.">
          <EChart option={fatigueOpt} height={250} />
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <SectionCard
          title="Chronological Campaign Regime Shift (30 Month Blocks)"
          subtitle="Grey bars = Wave 1 (Train: May 2008 – Apr 2009, 6.6% conv.) · Navy bars = Wave 2 (Holdout: May 2009 – Nov 2010, 27.4% conv.)."
          className="xl:col-span-8"
        >
          <EChart option={timelineOpt} height={270} />
        </SectionCard>

        <SectionCard
          title="Existing Loan Burden Effect"
          subtitle="Even high-balance borrowers convert at < half the rate of debt-free savers."
          className="xl:col-span-4"
        >
          <EChart option={loanOpt} height={200} />
          <div className="mt-3 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] leading-relaxed text-slate-600">
            <div className="font-semibold text-[#0F2342]">Unsupervised Clustering Diagnostic</div>
            K-Means (best k={data.clustering_diagnostic.best_k}, silhouette={data.clustering_diagnostic.best_silhouette})
            mostly separates binary loan/contact flags. Bank360 retains auditable MECE business rules as primary segmentation.
          </div>
        </SectionCard>
      </div>

      {/* Lead Profile Explorer */}
      <SectionCard
        title="Holdout Lead Profile Explorer (Explainable Scoring)"
        subtitle={`Showing ${fmtNum(leads.total)} matching records from untouched chronological holdout (n=11,034). Click any lead for SHAP drivers & verification checklist.`}
        right={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                placeholder="Row ID…"
                className="w-28 rounded-md border border-[#CBD5E1] bg-white py-1.5 pl-8 pr-2 text-[12px] outline-none focus:border-[#0F2342]"
              />
            </div>
            <select value={selectedSeg} onChange={(e) => setSelectedSeg(e.target.value)} className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px] outline-none">
              <option value="all">All Segments</option>
              {(data.segments || []).map((s: any) => <option key={s.segment} value={s.segment}>{s.segment}</option>)}
            </select>
            <select value={poutcomeFilter} onChange={(e) => setPoutcomeFilter(e.target.value)} className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px] outline-none">
              <option value="all">Any Prior Outcome</option>
              <option value="success">success</option>
              <option value="failure">failure</option>
              <option value="other">other</option>
              <option value="unknown">unknown</option>
            </select>
            <select value={consentFilter} onChange={(e) => setConsentFilter(e.target.value)} className="rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px] outline-none">
              <option value="all">Any Consent (Hyp.)</option>
              <option value="granted">granted</option>
              <option value="missing">missing</option>
              <option value="withdrawn_dnc">withdrawn_dnc</option>
            </select>
          </div>
        }
        bodyClassName="p-0 overflow-x-auto"
      >
        <table className="w-full min-w-[860px] text-[12px]">
          <thead>
            <tr className="border-b border-[#EEF2F6] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase tracking-[0.05em] text-slate-500">
              <th className="px-4 py-2.5 text-left">Record</th>
              <th className="px-3 py-2.5 text-left">Segment</th>
              <th className="px-3 py-2.5 text-right">Balance</th>
              <th className="px-3 py-2.5 text-left">Loans</th>
              <th className="px-3 py-2.5 text-left">Prior</th>
              <th className="px-3 py-2.5 text-left">Consent (Hyp.)</th>
              <th className="px-3 py-2.5 text-right">Wave-1 Score</th>
              <th className="px-3 py-2.5 text-right">Observed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EEF2F6]">
            {loadingLeads ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-400">Filtering leads…</td></tr>
            ) : leads.rows.map((r: any) => (
              <tr key={r.row_id} onClick={() => setActiveLead(r)} className="cursor-pointer hover:bg-[#F8FAFC]">
                <td className="px-4 py-2.5 font-mono text-[11.5px] text-[#0F2342]">
                  #{r.row_id} <span className="text-slate-400">· {r.inferred_period}</span>
                </td>
                <td className="px-3 py-2.5 font-medium text-slate-800">{r.segment}</td>
                <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">{fmtEUR(r.balance_eur)}</td>
                <td className="px-3 py-2.5 text-slate-600">{r.housing === 'yes' ? 'H' : '—'} / {r.loan === 'yes' ? 'P' : '—'}</td>
                <td className="px-3 py-2.5">
                  <Badge tone={r.poutcome === 'success' ? 'teal' : r.poutcome === 'failure' ? 'amber' : 'slate'}>{r.poutcome}</Badge>
                </td>
                <td className="px-3 py-2.5">
                  <Badge tone={r.consent_status_hyp === 'granted' ? 'teal' : 'crimson'}>{r.consent_status_hyp}</Badge>
                </td>
                <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums text-[#0F2342]">{fmtPct(r.prob_calibrated, 1)}</td>
                <td className="px-3 py-2.5 text-right">{r.observed_y === 1 ? <Badge tone="teal">yes</Badge> : <Badge tone="slate">no</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </SectionCard>

      {/* Slide-over Lead Detail Drawer */}
      {activeLead && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#091529]/40" onClick={() => setActiveLead(null)}>
          <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-[#E2E8F0] pb-4">
              <div>
                <div className="font-mono text-[11px] font-semibold text-amber-700">LEAD RECORD #{activeLead.row_id}</div>
                <h3 className="mt-0.5 text-[18px] font-semibold text-[#0F2342]">{activeLead.segment}</h3>
                <p className="text-[12px] text-slate-500">Observed period: {activeLead.inferred_period} · Rank #{fmtNum(activeLead.rank_holdout)} of 11,034</p>
              </div>
              <button onClick={() => setActiveLead(null)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="text-[10.5px] uppercase text-slate-500">Wave-1 Calibrated Prob.</div>
                <div className="mt-1 font-mono text-[20px] font-semibold text-[#0F2342]">{fmtPct(activeLead.prob_calibrated, 1)}</div>
              </div>
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="text-[10.5px] uppercase text-slate-500">Wave-2 Recalibrated (Diag.)</div>
                <div className="mt-1 font-mono text-[20px] font-semibold text-[#0F766E]">{fmtPct(activeLead.prob_prior_adjusted_diag, 1)}</div>
              </div>
            </div>

            <div className="mt-4 rounded-md border border-[#E2E8F0] p-3.5 text-[12px]">
              <div className="font-semibold text-[#0F2342] mb-2">Observed Profile Attributes</div>
              <div className="grid grid-cols-2 gap-y-1.5 text-slate-600">
                <span>Age: <b className="text-slate-900">{activeLead.age}</b></span>
                <span>Balance: <b className="text-slate-900 font-mono">{fmtEUR(activeLead.balance_eur)}</b></span>
                <span>Job: <b className="text-slate-900">{activeLead.job}</b></span>
                <span>Education: <b className="text-slate-900">{activeLead.education}</b></span>
                <span>Housing loan: <b className="text-slate-900">{activeLead.housing}</b></span>
                <span>Personal loan: <b className="text-slate-900">{activeLead.loan}</b></span>
                <span>Prior outcome: <b className="text-slate-900">{activeLead.poutcome}</b></span>
                <span>Channel: <b className="text-slate-900">{activeLead.contact}</b></span>
                <span>Wave attempts: <b className="text-slate-900">{activeLead.campaign}</b></span>
                <span>Actual y: <b className="text-slate-900">{activeLead.observed_y === 1 ? 'Subscribed' : 'Not subscribed'}</b></span>
              </div>
            </div>

            <div className="mt-4">
              <div className="text-[12.5px] font-semibold text-[#0F2342]">Why Did This Record Score Here? (SHAP Log-Odds)</div>
              <p className="text-[11px] text-slate-500 mt-0.5">Associative prediction drivers — not causal proof of customer intent.</p>
              <div className="mt-2.5 space-y-2">
                {(activeLead.drivers || []).map((d: any) => (
                  <div key={d.feature} className="rounded-md border border-[#EEF2F6] bg-[#F8FAFC] px-3 py-2">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-medium text-slate-800">{d.label} <span className="text-slate-400">({d.value})</span></span>
                      <span className={`font-mono font-semibold ${d.impact >= 0 ? 'text-[#0F766E]' : 'text-[#991B1B]'}`}>
                        {d.impact >= 0 ? '+' : ''}{d.impact.toFixed(3)}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-slate-200">
                      <div
                        className={`h-1.5 rounded-full ${d.impact >= 0 ? 'bg-[#0F766E]' : 'bg-[#991B1B]'}`}
                        style={{ width: `${Math.min(100, Math.abs(d.impact) * 110)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 rounded-md border border-amber-200 bg-[#FFFBEB] p-3.5 text-[11.5px] text-[#92400E]">
              <div className="flex items-center gap-1.5 font-semibold">
                {activeLead.consent_status_hyp === 'granted' ? <CheckCircle2 className="h-4 w-4 text-[#0F766E]" /> : <ShieldAlert className="h-4 w-4 text-[#991B1B]" />}
                Hypothetical Policy &amp; Suitability Check
              </div>
              <ul className="mt-1.5 list-disc pl-4 space-y-1">
                <li>Simulated consent: <b>{activeLead.consent_status_hyp}</b> (synthetic overlay — NOT real authorization).</li>
                <li>Open grievance flag: <b>{activeLead.open_grievance_hyp ? 'Yes — hold outreach' : 'No'}</b>.</li>
                <li>Suitability review flag: <b>{activeLead.requires_review ? 'Required before offer' : 'Standard disclosure'}</b>.</li>
                <li>Verify investable surplus, lock-in liquidity needs, and existing debt cost before proposing a term deposit.</li>
              </ul>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-slate-500">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>Bank360 is a historical research tool. Never initiates real customer outreach.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

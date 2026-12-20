import React, { useEffect, useMemo, useState } from 'react'
import { Search, X, ChevronDown, ChevronRight, ChevronLeft } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Panel, Pill } from '../components/UI'
import { fetchJson } from '../utils/api'
import { fmtEUR, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
}

const PAGE_SIZE = 20

const getStatusBadge = (r: any): { label: string; tone: 'emerald' | 'amber' | 'rose' } => {
  if (r.consent_status_hyp === 'withdrawn' || r.consent_status_hyp === 'dnc') {
    return { label: 'Blocked · DNC', tone: 'rose' }
  }
  if (r.consent_status_hyp !== 'granted') {
    return { label: 'Blocked · no consent', tone: 'rose' }
  }
  if (r.open_grievance_hyp) {
    return { label: 'Blocked · grievance', tone: 'rose' }
  }
  if (r.segment === 'Review Required') {
    return { label: 'Blocked · review req.', tone: 'rose' }
  }
  if (r.requires_review) {
    return { label: 'Manual review', tone: 'amber' }
  }
  return { label: 'Eligible (sim.)', tone: 'emerald' }
}

export const Customers: React.FC<Props> = ({ data }) => {
  const [selectedSeg, setSelectedSeg] = useState<string>('all')
  const [priorFilter, setPriorFilter] = useState<string>('all')
  const [searchId, setSearchId] = useState<string>('')
  const [pageIdx, setPageIdx] = useState<number>(0)
  const [leads, setLeads] = useState<any>({ total: 0, rows: [] })
  const [loading, setLoading] = useState(false)
  const [activeLead, setActiveLead] = useState<any | null>(null)
  const [showAdvShap, setShowAdvShap] = useState(false)

  const activeSegmentObj = useMemo(
    () => (selectedSeg === 'all' ? null : data.segments.find((s: any) => s.segment === selectedSeg)),
    [selectedSeg, data.segments]
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const p = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(pageIdx * PAGE_SIZE),
      sort_by: 'prob_calibrated',
      sort_dir: 'desc',
    })
    if (selectedSeg !== 'all') p.set('segment', selectedSeg)
    if (priorFilter !== 'all') p.set('poutcome', priorFilter)
    if (searchId.trim()) p.set('search_id', searchId.trim())
    fetchJson<any>(`/api/leads?${p.toString()}`)
      .then((res) => { if (!cancelled) setLeads(res) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [selectedSeg, priorFilter, searchId, pageIdx])

  const totalPages = Math.max(1, Math.ceil((leads.total || 0) / PAGE_SIZE))
  const startRow = leads.total > 0 ? pageIdx * PAGE_SIZE + 1 : 0
  const endRow = Math.min(leads.total || 0, (pageIdx + 1) * PAGE_SIZE)

  const segOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: '#0F172A',
      borderWidth: 0,
      textStyle: { color: '#fff', fontSize: 12 },
    },
    grid: { top: 20, right: 52, bottom: 26, left: 205 },
    xAxis: { type: 'value', max: 72, splitNumber: 4, axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 }, splitLine: { lineStyle: { color: '#F1F5F9' } } },
    yAxis: { type: 'category', inverse: true, data: data.segments.map((s: any) => s.segment), axisLabel: { color: '#1E293B', fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false } },
    series: [{
      type: 'bar',
      barWidth: 16,
      data: data.segments.map((s: any) => ({
        value: +(s.conversion_rate * 100).toFixed(1),
        itemStyle: {
          color: selectedSeg === 'all' || selectedSeg === s.segment ? s.color : '#E2E8F0',
          borderRadius: [0, 4, 4, 0],
        },
      })),
      label: { show: true, position: 'right', formatter: '{c}%', color: '#334155', fontSize: 11.5, fontWeight: 500 },
    }],
  }), [data.segments, selectedSeg])

  const fatigueOpt = useMemo(() => ({
    tooltip: { trigger: 'axis', backgroundColor: '#0F172A', borderWidth: 0, textStyle: { color: '#fff', fontSize: 12 } },
    grid: { top: 24, right: 20, bottom: 28, left: 48 },
    xAxis: { type: 'category', data: data.campaign_fatigue.map((c: any) => c.campaign_band.replace(' contacts', '').replace(' contact', '')), axisLabel: { color: '#475569', fontSize: 11 }, axisLine: { lineStyle: { color: '#E5E7EB' } } },
    yAxis: { type: 'value', splitNumber: 4, axisLabel: { formatter: '{value}%', color: '#64748B', fontSize: 11 }, splitLine: { lineStyle: { color: '#F1F5F9' } } },
    series: [{
      name: 'Historical response rate',
      type: 'line',
      smooth: true,
      symbolSize: 7,
      data: data.campaign_fatigue.map((c: any) => +(c.conversion_rate * 100).toFixed(1)),
      lineStyle: { color: '#047857', width: 2.5 },
      itemStyle: { color: '#047857' },
      areaStyle: { color: 'rgba(4, 120, 87, 0.08)' },
    }],
  }), [data.campaign_fatigue])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-[#0F172A]">Customers</h1>
          <p className="mt-1 text-[14px] text-[#64748B]">
            Historical campaign records grouped by relationship and balance profile. Records are not verified unique current customers.
          </p>
        </div>
        {selectedSeg !== 'all' && (
          <button onClick={() => { setSelectedSeg('all'); setPageIdx(0) }} className="text-[12.5px] font-medium text-[#047857] hover:underline cursor-pointer">
            Clear segment filter
          </button>
        )}
      </div>

      {/* Interactive Segment Filter Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.segments.map((s: any) => {
          const active = selectedSeg === s.segment
          return (
            <button
              key={s.code}
              onClick={() => { setSelectedSeg(active ? 'all' : s.segment); setPageIdx(0) }}
              className={`rounded-xl border p-4 text-left transition cursor-pointer ${
                active
                  ? 'border-[#047857] bg-emerald-50/40 ring-1 ring-[#047857]'
                  : 'border-[#E5E7EB] bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-[#0F172A]">{s.segment}</span>
                <span className="text-[13px] font-semibold tabular-nums" style={{ color: s.segment === 'Review Required' ? '#B45309' : '#047857' }}>
                  {fmtPct(s.conversion_rate)}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-snug text-[#475569]">{s.summary}</p>
              <div className="mt-3 flex items-center justify-between text-[11.5px] text-[#64748B] tabular-nums">
                <span>{fmtNum(s.records)} records ({fmtPct(s.record_share, 0)})</span>
                <span>Median {fmtEUR(s.median_balance_eur)}</span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Selected segment context bar */}
      {activeSegmentObj && (
        <div className="rounded-xl border border-[#E5E7EB] bg-white px-6 py-4 flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-[13.5px] font-semibold text-[#0F172A]">{activeSegmentObj.segment} — Recommended Approach</div>
            <p className="mt-1 text-[13px] text-[#475569]">{activeSegmentObj.engagement_approach}</p>
            <p className="mt-1 text-[12px] text-[#64748B]">Note: {activeSegmentObj.limitations}</p>
          </div>
          <Pill tone={activeSegmentObj.lift_vs_avg >= 1.2 ? 'emerald' : 'neutral'}>
            {activeSegmentObj.lift_vs_avg.toFixed(2)}× average response
          </Pill>
        </div>
      )}

      {/* Clean visual comparison row */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Panel title="Historical response rate by segment" description="Click any segment card above to filter both chart highlight and lead table." className="xl:col-span-7" bodyClassName="px-6 pb-4 pt-3">
          <EChart option={segOpt} height={240} onClick={(p) => { if (p?.name) { setSelectedSeg(p.name === selectedSeg ? 'all' : p.name); setPageIdx(0) } }} />
        </Panel>

        <Panel title="Response rate by contact attempts" description="Number of calls during the recorded wave (associative pattern, not causal)." className="xl:col-span-5" bodyClassName="px-6 pb-4 pt-3">
          <EChart option={fatigueOpt} height={240} />
        </Panel>
      </div>

      {/* Lead Explorer */}
      <Panel
        title="Lead Explorer"
        description={`${fmtNum(leads.total)} matching records from the retrospective evaluation pool. Select a row for details.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={searchId}
                onChange={(e) => { setSearchId(e.target.value); setPageIdx(0) }}
                placeholder="Record ID"
                className="w-28 rounded-lg border border-[#E5E7EB] bg-white py-1.5 pl-8 pr-2.5 text-[12.5px] outline-none focus:border-[#047857]"
              />
            </div>
            <select
              value={priorFilter}
              onChange={(e) => { setPriorFilter(e.target.value); setPageIdx(0) }}
              className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-[12.5px] text-[#334155] outline-none focus:border-[#047857]"
            >
              <option value="all">All prior outcomes</option>
              <option value="success">Subscribed previously</option>
              <option value="failure">Declined previously</option>
              <option value="unknown">No prior outcome</option>
            </select>
          </div>
        }
        bodyClassName="pt-3 pb-3 overflow-x-auto"
      >
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-y border-[#F1F5F9] bg-[#F8FAFC] text-[11.5px] font-medium text-[#475569]">
              <th className="px-6 py-2.5 text-left">Record</th>
              <th className="px-3 py-2.5 text-left">Segment</th>
              <th className="px-3 py-2.5 text-right">Avg. balance</th>
              <th className="px-3 py-2.5 text-left">Prior outcome</th>
              <th className="px-3 py-2.5 text-right">Predicted likelihood</th>
              <th className="px-3 py-2.5 text-left">Status (simulated)</th>
              <th className="px-6 py-2.5 text-right">Historical result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-[#64748B]">Loading records…</td></tr>
            ) : leads.rows.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-[#64748B]">No matching records found.</td></tr>
            ) : leads.rows.map((r: any) => {
              const badge = getStatusBadge(r)
              return (
              <tr
                key={r.row_id}
                onClick={() => { setActiveLead(r); setShowAdvShap(false) }}
                className="cursor-pointer transition hover:bg-[#F8FAFC]"
              >
                <td className="px-6 py-2.5 font-medium tabular-nums text-[#0F172A]">#{r.row_id}</td>
                <td className="px-3 py-2.5 text-[#334155]">{r.segment}</td>
                <td className="px-3 py-2.5 text-right tabular-nums text-[#334155]">{fmtEUR(r.balance_eur)}</td>
                <td className="px-3 py-2.5 text-[#475569] capitalize">{r.poutcome === 'unknown' ? 'None recorded' : r.poutcome}</td>
                <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#0F172A]">{fmtPct(r.prob_calibrated, 1)}</td>
                <td className="px-3 py-2.5">
                  <Pill tone={badge.tone}>{badge.label}</Pill>
                </td>
                <td className="px-6 py-2.5 text-right">
                  {r.observed_y === 1 ? <Pill tone="emerald">Subscribed</Pill> : <span className="text-[12px] text-[#64748B]">No subscription</span>}
                </td>
              </tr>
              )
            })}
          </tbody>
        </table>
        {leads.total > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F5F9] px-6 pt-3 text-[12.5px] text-[#475569]">
            <span className="tabular-nums">
              Showing <b className="text-[#0F172A]">{fmtNum(startRow)}–{fmtNum(endRow)}</b> of <b className="text-[#0F172A]">{fmtNum(leads.total)}</b> records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pageIdx === 0}
                onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] transition hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-1.5 text-[12px] tabular-nums text-[#64748B]">
                Page {pageIdx + 1} of {fmtNum(totalPages)}
              </span>
              <button
                type="button"
                disabled={pageIdx + 1 >= totalPages}
                onClick={() => setPageIdx((i) => Math.min(totalPages - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-medium text-[#334155] transition hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* Slide-over Lead Detail Drawer — Plain business English first, advanced model weights tucked away */}
      {activeLead && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[1px]" onClick={() => setActiveLead(null)}>
          <div className="h-full w-full max-w-md overflow-y-auto bg-white border-l border-[#E5E7EB] shadow-2xl p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-[#F1F5F9] pb-4">
              <div>
                <div className="text-[12px] font-medium text-[#64748B]">Historical Record #{activeLead.row_id}</div>
                <h3 className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] text-[#0F172A]">{activeLead.segment}</h3>
              </div>
              <button onClick={() => setActiveLead(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F8FAFC] p-4">
              <div>
                <div className="text-[11.5px] text-[#64748B]">Predicted likelihood</div>
                <div className="mt-1 text-[24px] font-semibold tabular-nums text-[#047857]">{fmtPct(activeLead.prob_calibrated, 1)}</div>
                <div className="text-[11px] text-[#64748B]">Before outreach</div>
              </div>
              <div>
                <div className="text-[11.5px] text-[#64748B]">Historical outcome</div>
                <div className="mt-1.5">
                  {activeLead.observed_y === 1 ? <Pill tone="emerald">Subscribed</Pill> : <Pill>Did not subscribe</Pill>}
                </div>
                <div className="mt-1.5 text-[11px] text-[#64748B]">Observed separately</div>
              </div>
            </div>

            <div>
              <h4 className="text-[13px] font-semibold text-[#0F172A] mb-2">Available profile (pre-outreach)</h4>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] text-[#475569]">
                <span>Balance: <b className="text-[#0F172A] tabular-nums">{fmtEUR(activeLead.balance_eur)}</b></span>
                <span>Housing loan: <b className="text-[#0F172A] capitalize">{activeLead.housing}</b></span>
                <span>Personal loan: <b className="text-[#0F172A] capitalize">{activeLead.loan}</b></span>
                <span>Credit default: <b className="text-[#0F172A] capitalize">{activeLead.default}</b></span>
                <span>Prior outcome: <b className="text-[#0F172A] capitalize">{activeLead.poutcome === 'unknown' ? 'None recorded' : activeLead.poutcome}</b></span>
                <span>Prior attempts: <b className="text-[#0F172A]">{activeLead.previous}</b></span>
                <span className="col-span-2">Last contact: <b className="text-[#0F172A]">{activeLead.pdays === -1 ? 'Not previously contacted' : `${activeLead.pdays} days ago`}</b></span>
              </div>
            </div>

            <div>
              <h4 className="text-[13px] font-semibold text-[#0F172A] mb-2">Main factors influencing this score</h4>
              <ul className="space-y-1.5 text-[13px] text-[#334155]">
                {(activeLead.drivers || []).slice(0, 4).map((d: any) => (
                  <li key={d.feature} className="flex items-center justify-between border-b border-[#F1F5F9] pb-1.5">
                    <span>{d.label}: <span className="text-[#64748B]">{d.value}</span></span>
                    <Pill tone={d.impact >= 0 ? 'emerald' : 'amber'}>{d.impact >= 0 ? 'Supports' : 'Lowers'}</Pill>
                  </li>
                ))}
              </ul>
              <button
                onClick={() => setShowAdvShap(!showAdvShap)}
                className="mt-2.5 inline-flex items-center gap-1 text-[12px] font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                {showAdvShap ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Advanced model factor weights
              </button>
              {showAdvShap && (
                <div className="mt-2 rounded-lg bg-[#F8FAFC] p-3 space-y-1.5 text-[11.5px] font-mono text-[#475569]">
                  {(activeLead.drivers || []).map((d: any) => (
                    <div key={d.feature} className="flex justify-between">
                      <span>{d.feature}</span>
                      <span className={d.impact >= 0 ? 'text-[#047857]' : 'text-[#B45309]'}>
                        {d.impact >= 0 ? '+' : ''}{d.impact.toFixed(4)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1 text-[10.5px] font-sans text-[#64748B]">Log-odds contribution from non-demographic Logistic Regression. Predictive association, not causation.</div>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-amber-50/60 border border-amber-200/70 p-4 text-[12.5px] text-[#92400E] space-y-1.5">
              <div className="font-semibold text-[#78350F]">Before any real outreach, verify</div>
              <ul className="list-disc pl-4 space-y-1">
                <li>Actual consent status (simulated value here: <b>{activeLead.consent_status_hyp}</b>).</li>
                <li>Current liquid surplus — yearly average balance is not spendable cash.</li>
                <li>Whether a locked term deposit suits existing loan obligations.</li>
              </ul>
            </div>

            <div className="rounded-lg bg-[#F8FAFC] p-3.5 text-[12.5px] text-[#334155]">
              <b className="text-[#0F172A]">Suggested next step:</b>{' '}
              {activeLead.consent_status_hyp !== 'granted'
                ? 'Blocked — hold outreach until verified consent is on file.'
                : activeLead.open_grievance_hyp
                  ? 'Blocked — resolve open grievance before any commercial contact.'
                  : activeLead.segment === 'Review Required'
                    ? 'Blocked — route for manual account review before offering a deposit.'
                    : activeLead.requires_review
                      ? 'Pending manual review — complete suitability review before scheduling contact (not pre-authorized).'
                      : 'Eligible under hypothetical scenario rules with clear terms disclosure.'}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import React, { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { EChart } from '../components/EChart'
import { Panel, Pill, SectionEyebrow } from '../components/UI'
import { fetchJson } from '../utils/api'
import { fmtEUR, fmtNum, fmtPct } from '../utils/format'

interface Props {
  data: any
  initialSegment?: string
  onSegmentConsumed?: (seg: string) => void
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

export const Customers: React.FC<Props> = ({ data, initialSegment = 'all', onSegmentConsumed }) => {
  const [selectedSeg, setSelectedSeg] = useState<string>(initialSegment)
  const [priorFilter, setPriorFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [sortOption, setSortOption] = useState<string>('prob_calibrated:desc')
  const [searchId, setSearchId] = useState<string>('')
  const [pageIdx, setPageIdx] = useState<number>(0)
  const [leads, setLeads] = useState<any>({ total: 0, rows: [] })
  const [loading, setLoading] = useState(false)
  const [activeLead, setActiveLead] = useState<any | null>(null)
  const [showAdvWeights, setShowAdvWeights] = useState(false)

  useEffect(() => {
    if (initialSegment !== selectedSeg) {
      setSelectedSeg(initialSegment)
      setPageIdx(0)
    }
  }, [initialSegment])

  const setSeg = (seg: string) => {
    setSelectedSeg(seg)
    setPageIdx(0)
    if (onSegmentConsumed) onSegmentConsumed(seg)
  }

  const orderedSegs = useMemo(
    () => [...data.segments].sort((a: any, b: any) => b.conversion_rate - a.conversion_rate),
    [data.segments]
  )

  const activeSegObj = useMemo(
    () => (selectedSeg === 'all' ? null : data.segments.find((s: any) => s.segment === selectedSeg)),
    [selectedSeg, data.segments]
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const [sort_by, sort_dir] = sortOption.split(':')
    const p = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(pageIdx * PAGE_SIZE),
      sort_by,
      sort_dir,
    })
    if (selectedSeg !== 'all') p.set('segment', selectedSeg)
    if (priorFilter !== 'all') p.set('poutcome', priorFilter)
    if (statusFilter !== 'all') p.set('status', statusFilter)
    if (searchId.trim()) p.set('search_id', searchId.trim())
    fetchJson<any>(`/api/leads?${p.toString()}`)
      .then((res) => { if (!cancelled) setLeads(res) })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [selectedSeg, priorFilter, statusFilter, sortOption, searchId, pageIdx])

  const totalPages = Math.max(1, Math.ceil((leads.total || 0) / PAGE_SIZE))
  const startRow = leads.total > 0 ? pageIdx * PAGE_SIZE + 1 : 0
  const endRow = Math.min(leads.total || 0, (pageIdx + 1) * PAGE_SIZE)

  const fatigueOpt = useMemo(() => ({
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#111816',
      borderWidth: 0,
      textStyle: { color: '#F7F7F5', fontSize: 12 },
      formatter: (p: any) => `<b>${p[0].name} attempts</b><br/>Historical response: <b>${p[0].value}%</b>`,
    },
    grid: { top: 18, right: 16, bottom: 26, left: 42 },
    xAxis: {
      type: 'category',
      data: data.campaign_fatigue.map((c: any) => c.campaign_band.replace(' contacts', '').replace(' contact', '')),
      axisLabel: { color: '#525854', fontSize: 11 },
      axisLine: { lineStyle: { color: '#E4E2DA' } },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      splitNumber: 3,
      axisLabel: { formatter: '{value}%', color: '#7B827D', fontSize: 10.5 },
      splitLine: { lineStyle: { color: '#EFECE6' } },
    },
    series: [{
      name: 'Historical response rate',
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: data.campaign_fatigue.map((c: any) => +(c.conversion_rate * 100).toFixed(1)),
      lineStyle: { color: '#0B5D47', width: 2.2 },
      itemStyle: { color: '#0B5D47' },
      areaStyle: { color: 'rgba(11, 93, 71, 0.08)' },
    }],
  }), [data.campaign_fatigue])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.032em] text-[#111816] leading-tight">Customers</h1>
          <p className="mt-1 text-[13.5px] text-[#5C635F]">
            Explore historical campaign records by segment, balance, and prior engagement. Records are not verified unique current customers.
          </p>
        </div>
        {selectedSeg !== 'all' && (
          <button onClick={() => setSeg('all')} className="text-[12.5px] font-medium text-[#0B5D47] hover:underline cursor-pointer">
            Show all segments
          </button>
        )}
      </div>

      {/* Master-Detail Opportunity Discovery Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 rounded-lg border border-[#E4E2DA] bg-white overflow-hidden">
        {/* Left: Compact Ranked Segment Navigator */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#EDEBE4] bg-[#FAF9F6]">
          <div className="flex items-center justify-between px-5 py-3 border-b border-[#EDEBE4]">
            <SectionEyebrow>Segments ranked by response rate</SectionEyebrow>
            <button
              type="button"
              onClick={() => setSeg('all')}
              className={`text-[11.5px] font-medium cursor-pointer ${selectedSeg === 'all' ? 'text-[#0B5D47]' : 'text-[#5C635F] hover:text-[#111816]'}`}
            >
              All ({fmtNum(data.total_records)})
            </button>
          </div>
          <div className="divide-y divide-[#EDEBE4]">
            {orderedSegs.map((s: any) => {
              const active = selectedSeg === s.segment
              return (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => setSeg(active ? 'all' : s.segment)}
                  className={`relative flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition cursor-pointer ${
                    active ? 'bg-[#EAF3EF]' : 'hover:bg-[#F3F2ED]'
                  }`}
                >
                  {active && <span className="absolute left-0 inset-y-0 w-[3px] bg-[#0B5D47]" />}
                  <div className="min-w-0 flex-1">
                    <div className={`text-[13px] ${active ? 'font-semibold text-[#111816]' : 'font-medium text-[#111816]'}`}>
                      {s.segment}
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-1.5 flex-1 max-w-[140px] rounded-full bg-[#E4E2DA] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, (s.conversion_rate / 0.68) * 100)}%`,
                            backgroundColor: s.segment === 'Review Required' ? '#C27803' : active ? '#0B5D47' : '#647C73',
                          }}
                        />
                      </div>
                      <span className="text-[11px] tabular-nums text-[#5C635F]">{fmtNum(s.records)} ({fmtPct(s.record_share, 0)})</span>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className={`text-[13.5px] font-semibold ${s.segment === 'Review Required' ? 'text-[#92400E]' : 'text-[#0B5D47]'}`}>
                      {fmtPct(s.conversion_rate)}
                    </div>
                    <div className="text-[10.5px] text-[#5C635F]">Med {fmtEUR(s.median_balance_eur)}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right: Focused Segment Brief + Contact Frequency Pattern */}
        <div className="lg:col-span-7 p-6 flex flex-col justify-between">
          {activeSegObj ? (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <SectionEyebrow>Selected segment</SectionEyebrow>
                  <h2 className="mt-1 text-[21px] font-semibold tracking-[-0.025em] text-[#111816]">{activeSegObj.segment}</h2>
                  <p className="mt-1 text-[13px] text-[#5C635F]">{activeSegObj.summary}</p>
                </div>
                <Pill tone={activeSegObj.lift_vs_avg >= 1.2 ? 'emerald' : activeSegObj.segment === 'Review Required' ? 'amber' : 'neutral'}>
                  {activeSegObj.lift_vs_avg.toFixed(2)}× overall avg
                </Pill>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-4 border-y border-[#EDEBE4] py-3.5 tabular-nums">
                <div>
                  <div className="text-[11px] text-[#5C635F]">Historical response</div>
                  <div className={`mt-0.5 text-[22px] font-semibold ${activeSegObj.segment === 'Review Required' ? 'text-[#92400E]' : 'text-[#0B5D47]'}`}>
                    {fmtPct(activeSegObj.conversion_rate)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C635F]">Records in dataset</div>
                  <div className="mt-0.5 text-[22px] font-semibold text-[#111816]">{fmtNum(activeSegObj.records)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C635F]">Median balance</div>
                  <div className="mt-0.5 text-[22px] font-semibold text-[#111816]">{fmtEUR(activeSegObj.median_balance_eur)}</div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12.5px] leading-relaxed">
                <div>
                  <div className="font-semibold text-[#111816]">Suggested approach</div>
                  <p className="mt-1 text-[#3D4440]">{activeSegObj.engagement_approach}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#111816]">Key limitation</div>
                  <p className="mt-1 text-[#5C635F]">{activeSegObj.limitations}</p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <SectionEyebrow>All historical records</SectionEyebrow>
              <h2 className="mt-1 text-[21px] font-semibold tracking-[-0.025em] text-[#111816]">
                {fmtNum(data.total_records)} records across six groups
              </h2>
              <p className="mt-1 text-[13px] text-[#5C635F]">
                Select any segment on the left to inspect its response pattern, recommended approach, and data limitations — and automatically filter the lead table below.
              </p>
              <div className="mt-4 grid grid-cols-3 gap-4 border-y border-[#EDEBE4] py-3.5 tabular-nums">
                <div>
                  <div className="text-[11px] text-[#5C635F]">Overall response</div>
                  <div className="mt-0.5 text-[22px] font-semibold text-[#0B5D47]">{fmtPct(data.overall_conversion_rate)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C635F]">Highest group</div>
                  <div className="mt-0.5 text-[22px] font-semibold text-[#111816]">{fmtPct(orderedSegs[0]?.conversion_rate)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5C635F]">Flagged for review</div>
                  <div className="mt-0.5 text-[22px] font-semibold text-[#92400E]">
                    {fmtNum(data.segments.find((s: any) => s.segment === 'Review Required')?.records || 0)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-[#EDEBE4]">
            <div className="flex items-baseline justify-between mb-1">
              <span className="text-[12px] font-semibold text-[#111816]">Response rate by contact attempts</span>
              <span className="text-[11px] text-[#7B827D]">Associative pattern, not causal</span>
            </div>
            <EChart option={fatigueOpt} height={155} />
          </div>
        </div>
      </section>

      {/* Lead Discovery Explorer */}
      <Panel
        title="Lead Explorer"
        description={`${fmtNum(leads.total)} matching records from the evaluation pool. Select a row to inspect details.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#7B827D]" />
              <input
                value={searchId}
                onChange={(e) => { setSearchId(e.target.value); setPageIdx(0) }}
                placeholder="Record ID"
                className="w-28 rounded-md border border-[#DCDAD2] bg-white py-1.5 pl-8 pr-2.5 text-[12px] outline-none focus:border-[#0B5D47]"
              />
            </div>
            <select
              value={priorFilter}
              onChange={(e) => { setPriorFilter(e.target.value); setPageIdx(0) }}
              className="rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1.5 text-[12px] text-[#3D4440] outline-none focus:border-[#0B5D47]"
            >
              <option value="all">All prior outcomes</option>
              <option value="success">Subscribed previously</option>
              <option value="failure">Declined previously</option>
              <option value="unknown">No prior outcome</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPageIdx(0) }}
              className="rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1.5 text-[12px] text-[#3D4440] outline-none focus:border-[#0B5D47]"
            >
              <option value="all">All statuses</option>
              <option value="eligible">Eligible (sim.)</option>
              <option value="review">Manual review</option>
              <option value="blocked">Blocked</option>
            </select>
            <select
              value={sortOption}
              onChange={(e) => { setSortOption(e.target.value); setPageIdx(0) }}
              className="rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1.5 text-[12px] text-[#3D4440] outline-none focus:border-[#0B5D47]"
            >
              <option value="prob_calibrated:desc">Sort: Score (high → low)</option>
              <option value="balance:desc">Sort: Balance (high → low)</option>
              <option value="balance:asc">Sort: Balance (low → high)</option>
              <option value="previous:desc">Sort: Most prior attempts</option>
              <option value="row_id:asc">Sort: Record ID</option>
            </select>
          </div>
        }
        bodyClassName="pt-3 pb-3 overflow-x-auto"
      >
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-y border-[#EDEBE4] bg-[#F7F7F5] text-[11px] font-medium text-[#525854]">
              <th className="px-6 py-2.5 text-left">Record</th>
              <th className="px-3 py-2.5 text-left">Segment</th>
              <th className="px-3 py-2.5 text-right">Avg. balance</th>
              <th className="px-3 py-2.5 text-left">Prior outcome</th>
              <th className="px-3 py-2.5 text-right">Opportunity score</th>
              <th className="px-3 py-2.5 text-left">Status (simulated)</th>
              <th className="px-6 py-2.5 text-right">Historical result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EDEBE4]">
            {loading ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-[#5C635F]">Loading records…</td></tr>
            ) : leads.rows.length === 0 ? (
              <tr><td colSpan={7} className="px-6 py-10 text-center text-[#5C635F]">No matching records found.</td></tr>
            ) : leads.rows.map((r: any) => {
              const badge = getStatusBadge(r)
              return (
                <tr
                  key={r.row_id}
                  onClick={() => { setActiveLead(r); setShowAdvWeights(false) }}
                  className="cursor-pointer transition hover:bg-[#FAF9F6]"
                >
                  <td className="px-6 py-2.5 mono-id text-[12px] font-medium text-[#111816]">#{r.row_id}</td>
                  <td className="px-3 py-2.5 text-[#3D4440]">{r.segment}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums text-[#3D4440]">{fmtEUR(r.balance_eur)}</td>
                  <td className="px-3 py-2.5 text-[#5C635F] capitalize">{r.poutcome === 'unknown' ? 'None recorded' : r.poutcome}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#111816]">{fmtPct(r.prob_calibrated, 1)}</td>
                  <td className="px-3 py-2.5"><Pill tone={badge.tone}>{badge.label}</Pill></td>
                  <td className="px-6 py-2.5 text-right">
                    {r.observed_y === 1 ? <Pill tone="emerald">Subscribed</Pill> : <span className="text-[12px] text-[#7B827D]">No subscription</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {leads.total > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#EDEBE4] px-6 pt-3 text-[12px] text-[#525854]">
            <span className="tabular-nums">
              Showing <b className="text-[#111816]">{fmtNum(startRow)}–{fmtNum(endRow)}</b> of <b className="text-[#111816]">{fmtNum(leads.total)}</b> records
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pageIdx === 0}
                onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 text-[12px] font-medium text-[#3D4440] transition hover:bg-[#F7F7F5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-1.5 text-[12px] tabular-nums text-[#5C635F]">
                Page {pageIdx + 1} of {fmtNum(totalPages)}
              </span>
              <button
                type="button"
                disabled={pageIdx + 1 >= totalPages}
                onClick={() => setPageIdx((i) => Math.min(totalPages - 1, i + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD2] bg-white px-2.5 py-1 text-[12px] font-medium text-[#3D4440] transition hover:bg-[#F7F7F5] disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* Redesigned Lead Detail Drawer */}
      {activeLead && (() => {
        const stBadge = getStatusBadge(activeLead)
        return (
          <div className="fixed inset-0 z-50 flex justify-end bg-[#111816]/30 backdrop-blur-[1px]" onClick={() => setActiveLead(null)}>
            <div className="h-full w-full max-w-md overflow-y-auto bg-white border-l border-[#E4E2DA] shadow-2xl p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between border-b border-[#EDEBE4] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="mono-id text-[12px] text-[#5C635F]">Record #{activeLead.row_id}</span>
                    <Pill tone={stBadge.tone}>{stBadge.label}</Pill>
                  </div>
                  <h3 className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#111816]">{activeLead.segment}</h3>
                </div>
                <button onClick={() => setActiveLead(null)} className="rounded-md p-1.5 text-[#7B827D] hover:bg-[#F1F0EB] hover:text-[#111816] cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Opportunity Score strictly separated from Historical Outcome */}
              <div className="grid grid-cols-2 gap-4 rounded-lg bg-[#F7F7F5] border border-[#EDEBE4] p-4">
                <div>
                  <div className="text-[11px] font-medium text-[#5C635F]">Opportunity score</div>
                  <div className="mt-1 text-[26px] font-semibold leading-none tabular-nums text-[#0B5D47]">{fmtPct(activeLead.prob_calibrated, 1)}</div>
                  <div className="mt-1.5 text-[10.5px] leading-snug text-[#7B827D]">Historical model score — not a live Indian probability</div>
                </div>
                <div className="border-l border-[#E4E2DA] pl-4">
                  <div className="text-[11px] font-medium text-[#5C635F]">Historical outcome</div>
                  <div className="mt-1.5">
                    {activeLead.observed_y === 1 ? <Pill tone="emerald">Subscribed</Pill> : <Pill>Did not subscribe</Pill>}
                  </div>
                  <div className="mt-2 text-[10.5px] leading-snug text-[#7B827D]">Observed after call (not used in scoring)</div>
                </div>
              </div>

              <div>
                <h4 className="text-[12.5px] font-semibold text-[#111816] mb-2">Available profile &amp; prior relationship</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px] text-[#525854]">
                  <span>Balance: <b className="text-[#111816] tabular-nums">{fmtEUR(activeLead.balance_eur)}</b></span>
                  <span>Housing loan: <b className="text-[#111816] capitalize">{activeLead.housing}</b></span>
                  <span>Personal loan: <b className="text-[#111816] capitalize">{activeLead.loan}</b></span>
                  <span>Credit default: <b className="text-[#111816] capitalize">{activeLead.default}</b></span>
                  <span>Prior outcome: <b className="text-[#111816] capitalize">{activeLead.poutcome === 'unknown' ? 'None recorded' : activeLead.poutcome}</b></span>
                  <span>Prior attempts: <b className="text-[#111816] tabular-nums">{activeLead.previous}</b></span>
                  <span className="col-span-2">Last contact: <b className="text-[#111816]">{activeLead.pdays === -1 ? 'Not previously contacted' : `${activeLead.pdays} days ago`}</b></span>
                </div>
              </div>

              <div>
                <h4 className="text-[12.5px] font-semibold text-[#111816] mb-2">Main factors influencing this score</h4>
                <ul className="space-y-1.5 text-[12.5px] text-[#3D4440]">
                  {(activeLead.drivers || []).slice(0, 4).map((d: any) => (
                    <li key={d.feature} className="flex items-center justify-between gap-2 border-b border-[#EDEBE4] pb-1.5">
                      <span className="min-w-0">{d.label}: <span className="text-[#5C635F]">{d.value}</span></span>
                      <Pill tone={d.impact >= 0 ? 'emerald' : 'amber'}>{d.impact >= 0 ? 'Supports' : 'Lowers'}</Pill>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setShowAdvWeights(!showAdvWeights)}
                  className="mt-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#5C635F] hover:text-[#111816] cursor-pointer"
                >
                  {showAdvWeights ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  Show mathematical model weights
                </button>
                {showAdvWeights && (
                  <div className="mt-2 rounded-md bg-[#F7F7F5] border border-[#EDEBE4] p-3 space-y-1 text-[11.5px] mono-id text-[#3D4440]">
                    {(activeLead.drivers || []).map((d: any) => (
                      <div key={d.feature} className="flex justify-between">
                        <span>{d.feature}</span>
                        <span className={d.impact >= 0 ? 'text-[#0B5D47]' : 'text-[#92400E]'}>
                          {d.impact >= 0 ? '+' : ''}{d.impact.toFixed(4)}
                        </span>
                      </div>
                    ))}
                    <div className="pt-1 font-sans text-[10.5px] text-[#7B827D]">Log-odds contribution from the logistic model. Association, not causation.</div>
                  </div>
                )}
              </div>

              <div className="rounded-md bg-[#F3F2ED] p-3.5 text-[12.5px] text-[#3D4440]">
                <b className="text-[#111816]">Suggested approach:</b>{' '}
                {activeLead.consent_status_hyp !== 'granted'
                  ? 'Blocked — do not contact until verified consent is on file.'
                  : activeLead.open_grievance_hyp
                    ? 'Blocked — resolve open grievance before any sales outreach.'
                    : activeLead.segment === 'Review Required'
                      ? 'Blocked — complete account-standing review before proposing a deposit.'
                      : activeLead.requires_review
                        ? 'Pending manual review — complete suitability check before scheduling contact.'
                        : 'Eligible in this scenario — lead with liquidity needs, tenure, and withdrawal terms.'}
              </div>

              <div className="rounded-md bg-[#FEF4E1]/70 border border-amber-200/80 p-3.5 text-[12px] text-[#92400E] space-y-1">
                <div className="font-semibold text-[#78350F]">Verify before any real outreach</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Real consent &amp; DNC status (simulated value: <b>{activeLead.consent_status_hyp}</b>).</li>
                  <li>Current liquid funds — average yearly balance is not spendable cash.</li>
                  <li>Suitability of deposit lock-in against external obligations.</li>
                </ul>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}

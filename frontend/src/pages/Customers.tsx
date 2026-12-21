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

  // Real per-segment curve when a segment is selected, always clearly compared to overall dataset
  const segCurve = selectedSeg !== 'all' ? data.segment_campaign_fatigue?.[selectedSeg] : null
  const fatigueOpt = useMemo(() => {
    const overall = data.campaign_fatigue
    const labels = overall.map((c: any) => c.campaign_band.replace(' contacts', '').replace(' contact', ''))
    const series: any[] = []
    if (segCurve) {
      series.push({
        name: selectedSeg,
        type: 'line',
        smooth: true,
        symbolSize: 6,
        data: segCurve.map((c: any) => (c.conversion_rate !== null ? +(c.conversion_rate * 100).toFixed(1) : null)),
        lineStyle: { color: '#065F46', width: 2.3 },
        itemStyle: { color: '#065F46' },
        areaStyle: { color: 'rgba(6, 95, 70, 0.08)' },
      })
      series.push({
        name: 'All records',
        type: 'line',
        smooth: true,
        symbol: 'none',
        data: overall.map((c: any) => +(c.conversion_rate * 100).toFixed(1)),
        lineStyle: { color: '#94A3B8', width: 1.5, type: 'dashed' },
        itemStyle: { color: '#94A3B8' },
      })
    } else {
      series.push({
        name: 'All records',
        type: 'line',
        smooth: true,
        symbolSize: 6,
        data: overall.map((c: any) => +(c.conversion_rate * 100).toFixed(1)),
        lineStyle: { color: '#065F46', width: 2.3 },
        itemStyle: { color: '#065F46' },
        areaStyle: { color: 'rgba(6, 95, 70, 0.08)' },
      })
    }

    return {
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#0C1118',
        borderWidth: 0,
        textStyle: { color: '#F5F6F8', fontSize: 12 },
        formatter: (params: any) => {
          const i = params[0].dataIndex
          const ov = overall[i]
          let html = `<div style="font-weight:600;margin-bottom:3px">${labels[i]} attempts</div>`
          if (segCurve && segCurve[i]?.conversion_rate !== null) {
            html += `<div>${selectedSeg}: <b>${(segCurve[i].conversion_rate * 100).toFixed(1)}%</b> (n=${fmtNum(segCurve[i].records)})</div>`
          }
          html += `<div style="color:#CBD5E1">All records: <b>${(ov.conversion_rate * 100).toFixed(1)}%</b> (n=${fmtNum(ov.records)})</div>`
          return html
        },
      },
      legend: segCurve ? { top: 0, right: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 10.5, color: '#475467' } } : undefined,
      grid: { top: segCurve ? 26 : 16, right: 14, bottom: 24, left: 40 },
      xAxis: {
        type: 'category',
        data: labels,
        axisLabel: { color: '#475467', fontSize: 10.5 },
        axisLine: { lineStyle: { color: '#E4E7EC' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        splitNumber: 3,
        axisLabel: { formatter: '{value}%', color: '#667085', fontSize: 10.5 },
        splitLine: { lineStyle: { color: '#EFF1F5' } },
      },
      series,
    }
  }, [data.campaign_fatigue, segCurve, selectedSeg])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-semibold tracking-[-0.03em] text-[#0D1117] leading-tight">Customers</h1>
          <p className="mt-1 text-[13px] text-[#5A6577]">
            Research historical campaign segments and inspect individual records. Records are not verified unique current customers.
          </p>
        </div>
        {selectedSeg !== 'all' && (
          <button onClick={() => setSeg('all')} className="text-[12.5px] font-medium text-[#065F46] hover:underline cursor-pointer">
            View all segments
          </button>
        )}
      </div>

      {/* Master-Detail Opportunity Research Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 rounded-xl border border-[#E4E7EC] bg-white overflow-hidden">
        {/* Left: Ranked Segment Navigator (true 0–100% scale bars!) */}
        <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[#EFF1F5] bg-[#FAFBFD]">
          <div className="flex items-center justify-between px-5 py-3 border-b border-[#EFF1F5]">
            <SectionEyebrow>Segments · 0–100% response scale</SectionEyebrow>
            <button
              type="button"
              onClick={() => setSeg('all')}
              className={`text-[11px] font-medium cursor-pointer ${selectedSeg === 'all' ? 'text-[#065F46]' : 'text-[#5A6577] hover:text-[#0D1117]'}`}
            >
              All ({fmtNum(data.total_records)})
            </button>
          </div>
          <div className="divide-y divide-[#EFF1F5]">
            {orderedSegs.map((s: any) => {
              const active = selectedSeg === s.segment
              return (
                <button
                  key={s.code}
                  type="button"
                  onClick={() => setSeg(active ? 'all' : s.segment)}
                  className={`relative flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left transition cursor-pointer ${
                    active ? 'bg-[#ECFDF5]' : 'hover:bg-[#F2F4F7]/70'
                  }`}
                >
                  {active && <span className="absolute left-0 inset-y-0 w-[3px] bg-[#065F46]" />}
                  <div className="min-w-0 flex-1">
                    <div className={`text-[12.5px] ${active ? 'font-semibold text-[#0D1117]' : 'font-medium text-[#0D1117]'}`}>
                      {s.segment}
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 max-w-[140px] rounded-full bg-[#E4E7EC] overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, s.conversion_rate * 100)}%`,
                            backgroundColor: s.segment === 'Review Required' ? '#D97706' : active ? '#065F46' : '#64748B',
                          }}
                        />
                      </div>
                      <span className="text-[11px] tabular-nums text-[#667085]">{fmtNum(s.records)} ({fmtPct(s.record_share, 0)})</span>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className={`text-[13px] font-semibold ${s.segment === 'Review Required' ? 'text-[#B45309]' : 'text-[#065F46]'}`}>
                      {fmtPct(s.conversion_rate)}
                    </div>
                    <div className="text-[10.5px] text-[#667085]">Med {fmtEUR(s.median_balance_eur)}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Right: Focused Segment Brief + Segment-Specific Response Curve */}
        <div className="lg:col-span-7 p-5 flex flex-col justify-between">
          {activeSegObj ? (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <SectionEyebrow>Selected segment</SectionEyebrow>
                  <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#0D1117]">{activeSegObj.segment}</h2>
                  <p className="mt-0.5 text-[12.5px] text-[#5A6577]">{activeSegObj.summary}</p>
                </div>
                <Pill tone={activeSegObj.lift_vs_avg >= 1.2 ? 'emerald' : activeSegObj.segment === 'Review Required' ? 'amber' : 'neutral'}>
                  {activeSegObj.lift_vs_avg.toFixed(2)}× overall avg
                </Pill>
              </div>

              <div className="mt-3.5 grid grid-cols-3 gap-4 border-y border-[#EFF1F5] py-3 tabular-nums">
                <div>
                  <div className="text-[11px] text-[#5A6577]">Historical response</div>
                  <div className={`mt-0.5 text-[21px] font-semibold ${activeSegObj.segment === 'Review Required' ? 'text-[#B45309]' : 'text-[#065F46]'}`}>
                    {fmtPct(activeSegObj.conversion_rate)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5A6577]">Records</div>
                  <div className="mt-0.5 text-[21px] font-semibold text-[#0D1117]">{fmtNum(activeSegObj.records)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5A6577]">Median balance</div>
                  <div className="mt-0.5 text-[21px] font-semibold text-[#0D1117]">{fmtEUR(activeSegObj.median_balance_eur)}</div>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[12px] leading-relaxed">
                <div>
                  <div className="font-semibold text-[#0D1117]">Recommended engagement</div>
                  <p className="mt-0.5 text-[#344054]">{activeSegObj.engagement_approach}</p>
                </div>
                <div>
                  <div className="font-semibold text-[#0D1117]">Key limitation</div>
                  <p className="mt-0.5 text-[#5A6577]">{activeSegObj.limitations}</p>
                </div>
              </div>
            </div>
          ) : (
            <div>
              <SectionEyebrow>All records summary</SectionEyebrow>
              <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#0D1117]">
                {fmtNum(data.total_records)} campaign records across six segments
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[#5A6577]">
                Select any segment on the left to view its own response curve, engagement approach, and filtered lead records.
              </p>
              <div className="mt-3.5 grid grid-cols-3 gap-4 border-y border-[#EFF1F5] py-3 tabular-nums">
                <div>
                  <div className="text-[11px] text-[#5A6577]">Overall response</div>
                  <div className="mt-0.5 text-[21px] font-semibold text-[#065F46]">{fmtPct(data.overall_conversion_rate)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5A6577]">Highest group</div>
                  <div className="mt-0.5 text-[21px] font-semibold text-[#0D1117]">{fmtPct(orderedSegs[0]?.conversion_rate)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#5A6577]">Review required</div>
                  <div className="mt-0.5 text-[21px] font-semibold text-[#B45309]">
                    {fmtNum(data.segments.find((s: any) => s.segment === 'Review Required')?.records || 0)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 pt-3.5 border-t border-[#EFF1F5]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
              <span className="text-[12px] font-semibold text-[#0D1117]">
                Response rate by contact attempts — {activeSegObj ? `${activeSegObj.segment} (n=${fmtNum(activeSegObj.records)})` : `All records (n=${fmtNum(data.total_records)})`}
              </span>
              <span className="text-[10.5px] text-[#667085]">Associative pattern, not causal</span>
            </div>
            <EChart option={fatigueOpt} height={152} />
          </div>
        </div>
      </section>

      {/* Opportunity Records Table */}
      <Panel
        title="Lead Explorer"
        description={`${fmtNum(leads.total)} matching records from the evaluation pool. Click a row to open its full brief.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#667085]" />
              <input
                value={searchId}
                onChange={(e) => { setSearchId(e.target.value); setPageIdx(0) }}
                placeholder="Record ID"
                className="w-26 rounded-lg border border-[#D0D5DD] bg-white py-1.5 pl-8 pr-2.5 text-[12px] outline-none focus:border-[#065F46]"
              />
            </div>
            <select
              value={priorFilter}
              onChange={(e) => { setPriorFilter(e.target.value); setPageIdx(0) }}
              className="rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-[12px] text-[#344054] outline-none focus:border-[#065F46]"
            >
              <option value="all">All prior outcomes</option>
              <option value="success">Subscribed previously</option>
              <option value="failure">Declined previously</option>
              <option value="unknown">No prior outcome</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPageIdx(0) }}
              className="rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-[12px] text-[#344054] outline-none focus:border-[#065F46]"
            >
              <option value="all">All statuses</option>
              <option value="eligible">Eligible (sim.)</option>
              <option value="review">Manual review</option>
              <option value="blocked">Blocked</option>
            </select>
            <select
              value={sortOption}
              onChange={(e) => { setSortOption(e.target.value); setPageIdx(0) }}
              className="rounded-lg border border-[#D0D5DD] bg-white px-2.5 py-1.5 text-[12px] text-[#344054] outline-none focus:border-[#065F46]"
            >
              <option value="prob_calibrated:desc">Sort: Score ↓</option>
              <option value="balance:desc">Sort: Balance ↓</option>
              <option value="balance:asc">Sort: Balance ↑</option>
              <option value="previous:desc">Sort: Prior attempts ↓</option>
              <option value="row_id:asc">Sort: Record ID</option>
            </select>
          </div>
        }
        bodyClassName="pt-2.5 pb-3 overflow-x-auto"
      >
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-y border-[#EFF1F5] bg-[#F8F9FB] text-[11px] font-medium text-[#5A6577]">
              <th className="px-5 py-2 text-left">Record</th>
              <th className="px-3 py-2 text-left">Segment</th>
              <th className="px-3 py-2 text-right">Avg. balance</th>
              <th className="px-3 py-2 text-left">Prior outcome</th>
              <th className="px-3 py-2 text-right">Opportunity score</th>
              <th className="px-3 py-2 text-left">Status (simulated)</th>
              <th className="px-5 py-2 text-right">Historical result</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFF1F5]">
            {loading ? (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-[#5A6577]">Loading records…</td></tr>
            ) : leads.rows.length === 0 ? (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-[#5A6577]">No matching records found.</td></tr>
            ) : leads.rows.map((r: any) => {
              const badge = getStatusBadge(r)
              return (
                <tr
                  key={r.row_id}
                  onClick={() => { setActiveLead(r); setShowAdvWeights(false) }}
                  className="cursor-pointer transition hover:bg-[#F9FAFB]"
                >
                  <td className="px-5 py-2 mono-id text-[12px] font-medium text-[#0D1117]">#{r.row_id}</td>
                  <td className="px-3 py-2 text-[#344054]">{r.segment}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#344054]">{fmtEUR(r.balance_eur)}</td>
                  <td className="px-3 py-2 text-[#5A6577] capitalize">{r.poutcome === 'unknown' ? 'None recorded' : r.poutcome}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-[#0D1117]">{fmtPct(r.prob_calibrated, 1)}</td>
                  <td className="px-3 py-2"><Pill tone={badge.tone}>{badge.label}</Pill></td>
                  <td className="px-5 py-2 text-right">
                    {r.observed_y === 1 ? <Pill tone="emerald">Subscribed</Pill> : <span className="text-[12px] text-[#667085]">No subscription</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {leads.total > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#EFF1F5] px-5 pt-2.5 text-[12px] text-[#475467]">
            <span className="tabular-nums">
              Showing <b className="text-[#0D1117]">{fmtNum(startRow)}–{fmtNum(endRow)}</b> of <b className="text-[#0D1117]">{fmtNum(leads.total)}</b> records
            </span>
            <div className="flex items-center gap-2">
              <button disabled={pageIdx === 0} onClick={() => setPageIdx((i) => Math.max(0, i - 1))} className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] bg-white px-2.5 py-1 text-[12px] font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer">
                <ChevronLeft className="h-3.5 w-3.5" /> Prev
              </button>
              <span className="px-1 text-[12px] tabular-nums text-[#5A6577]">Page {pageIdx + 1} of {fmtNum(totalPages)}</span>
              <button disabled={pageIdx + 1 >= totalPages} onClick={() => setPageIdx((i) => Math.min(totalPages - 1, i + 1))} className="inline-flex items-center gap-1 rounded-md border border-[#D0D5DD] bg-white px-2.5 py-1 text-[12px] font-medium text-[#344054] hover:bg-[#F9FAFB] disabled:opacity-40 cursor-pointer">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* Opportunity Record Detail Drawer */}
      {activeLead && (() => {
        const stBadge = getStatusBadge(activeLead)
        return (
          <div className="fixed inset-0 z-50 flex justify-end bg-[#0C1118]/35 backdrop-blur-[1px]" onClick={() => setActiveLead(null)}>
            <div className="h-full w-full max-w-md overflow-y-auto bg-white border-l border-[#E4E7EC] shadow-2xl p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between border-b border-[#EFF1F5] pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="mono-id text-[12px] text-[#5A6577]">Record #{activeLead.row_id}</span>
                    <Pill tone={stBadge.tone}>{stBadge.label}</Pill>
                  </div>
                  <h3 className="mt-1 text-[20px] font-semibold tracking-[-0.025em] text-[#0D1117]">{activeLead.segment}</h3>
                </div>
                <button onClick={() => setActiveLead(null)} className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F2F4F7] hover:text-[#0D1117] cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F5F6F8] border border-[#E4E7EC] p-4">
                <div>
                  <div className="text-[11px] font-medium text-[#5A6577]">Opportunity score</div>
                  <div className="mt-1 font-display text-[26px] font-semibold leading-none tabular-nums text-[#065F46]">{fmtPct(activeLead.prob_calibrated, 1)}</div>
                  <div className="mt-1.5 text-[10.5px] leading-snug text-[#667085]">Historical model score — not a live Indian forecast</div>
                </div>
                <div className="border-l border-[#E4E7EC] pl-4">
                  <div className="text-[11px] font-medium text-[#5A6577]">Historical outcome</div>
                  <div className="mt-1.5">
                    {activeLead.observed_y === 1 ? <Pill tone="emerald">Subscribed</Pill> : <Pill>Did not subscribe</Pill>}
                  </div>
                  <div className="mt-2 text-[10.5px] leading-snug text-[#667085]">Observed post-call (never used in scoring)</div>
                </div>
              </div>

              <div>
                <h4 className="text-[12.5px] font-semibold text-[#0D1117] mb-2">Available profile &amp; prior relationship</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px] text-[#475467]">
                  <span>Balance: <b className="text-[#0D1117] tabular-nums">{fmtEUR(activeLead.balance_eur)}</b></span>
                  <span>Housing loan: <b className="text-[#0D1117] capitalize">{activeLead.housing}</b></span>
                  <span>Personal loan: <b className="text-[#0D1117] capitalize">{activeLead.loan}</b></span>
                  <span>Credit default: <b className="text-[#0D1117] capitalize">{activeLead.default}</b></span>
                  <span>Prior outcome: <b className="text-[#0D1117] capitalize">{activeLead.poutcome === 'unknown' ? 'None recorded' : activeLead.poutcome}</b></span>
                  <span>Prior attempts: <b className="text-[#0D1117] tabular-nums">{activeLead.previous}</b></span>
                  <span className="col-span-2">Last contact: <b className="text-[#0D1117]">{activeLead.pdays === -1 ? 'Not previously contacted' : `${activeLead.pdays} days ago`}</b></span>
                </div>
              </div>

              <div>
                <h4 className="text-[12.5px] font-semibold text-[#0D1117] mb-2">Main score drivers</h4>
                <ul className="space-y-1.5 text-[12.5px] text-[#344054]">
                  {(activeLead.drivers || []).slice(0, 4).map((d: any) => (
                    <li key={d.feature} className="flex items-center justify-between gap-2 border-b border-[#EFF1F5] pb-1.5">
                      <span className="min-w-0">{d.label}: <span className="text-[#5A6577]">{d.value}</span></span>
                      <Pill tone={d.impact >= 0 ? 'emerald' : 'amber'}>{d.impact >= 0 ? 'Supports' : 'Lowers'}</Pill>
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setShowAdvWeights(!showAdvWeights)}
                  className="mt-2.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#5A6577] hover:text-[#0D1117] cursor-pointer"
                >
                  {showAdvWeights ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  Mathematical model weights
                </button>
                {showAdvWeights && (
                  <div className="mt-2 rounded-lg bg-[#F5F6F8] border border-[#E4E7EC] p-3 space-y-1 text-[11.5px] mono-id text-[#344054]">
                    {(activeLead.drivers || []).map((d: any) => (
                      <div key={d.feature} className="flex justify-between">
                        <span>{d.feature}</span>
                        <span className={d.impact >= 0 ? 'text-[#065F46]' : 'text-[#B45309]'}>
                          {d.impact >= 0 ? '+' : ''}{d.impact.toFixed(4)}
                        </span>
                      </div>
                    ))}
                    <div className="pt-1 font-sans text-[10.5px] text-[#667085]">Log-odds contribution from the logistic model. Association, not causation.</div>
                  </div>
                )}
              </div>

              <div className="rounded-lg bg-[#F5F6F8] border border-[#E4E7EC] p-3.5 text-[12.5px] text-[#344054]">
                <b className="text-[#0D1117]">Recommended next step:</b>{' '}
                {activeLead.consent_status_hyp !== 'granted'
                  ? 'Blocked — hold outreach until verified consent is on file.'
                  : activeLead.open_grievance_hyp
                    ? 'Blocked — resolve open grievance before commercial contact.'
                    : activeLead.segment === 'Review Required'
                      ? 'Blocked — complete account-standing review before proposing a deposit.'
                      : activeLead.requires_review
                        ? 'Pending review — verify suitability before scheduling contact.'
                        : 'Eligible in this scenario — lead with liquidity needs, tenure, and withdrawal terms.'}
              </div>

              <div className="rounded-lg bg-[#FFFAEB] border border-amber-200 p-3.5 text-[12px] text-[#92400E] space-y-1">
                <div className="font-semibold text-[#78350F]">Verify before any real outreach</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>Real consent &amp; DNC status (simulated value: <b>{activeLead.consent_status_hyp}</b>).</li>
                  <li>Current liquid surplus — average yearly balance is not spendable cash.</li>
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

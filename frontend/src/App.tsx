import React, { useEffect, useState } from 'react'
import { BookOpen, Globe2, LayoutGrid, Menu, Target, Users, X } from 'lucide-react'
import { MethodologyDrawer } from './components/MethodologyDrawer'
import { Bank360Mark, PageLoader } from './components/UI'
import { CampaignPlanner } from './pages/CampaignPlanner'
import { Customers } from './pages/Customers'
import { MarketInsights } from './pages/MarketInsights'
import { Overview } from './pages/Overview'
import { fetchJson } from './utils/api'

type TabId = 'overview' | 'customers' | 'planner' | 'markets'

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<any> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'planner', label: 'Campaign Planner', icon: Target },
  { id: 'markets', label: 'Market Insights', icon: Globe2 },
]

export default function App() {
  const [tab, setTab] = useState<TabId>('overview')
  const [customerSegment, setCustomerSegment] = useState<string>('all')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [methodOpen, setMethodOpen] = useState(false)
  const [overview, setOverview] = useState<any | null>(null)
  const [customers, setCustomers] = useState<any | null>(null)
  const [sales, setSales] = useState<any | null>(null)
  const [markets, setMarkets] = useState<any | null>(null)
  const [quality, setQuality] = useState<any | null>(null)
  const [policy, setPolicy] = useState<any | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      fetchJson<any>('/api/overview'),
      fetchJson<any>('/api/customer-intelligence'),
      fetchJson<any>('/api/sales-intelligence'),
      fetchJson<any>('/api/indian-markets'),
      fetchJson<any>('/api/data-quality'),
      fetchJson<any>('/api/policy-framework'),
    ])
      .then(([ov, ci, sm, im, dq, pf]) => {
        setOverview(ov)
        setCustomers(ci)
        setSales(sm)
        setMarkets(im)
        setQuality(dq)
        setPolicy(pf)
      })
      .catch((e) => setError(String(e)))
  }, [])

  const ready = overview && customers && sales && markets && policy

  return (
    <div className="min-h-screen flex bg-[#F5F6F8] text-[#0D1117]">
      {/* Distinctive Obsidian Rail — Mercury / Bloomberg / Linear aesthetic */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[214px] shrink-0 border-r border-[#1C2430] bg-[#0C1118] text-white flex flex-col transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 pt-5 pb-5">
          <button onClick={() => setTab('overview')} className="flex items-center gap-2.5 cursor-pointer group">
            <Bank360Mark className="h-7 w-7" />
            <div className="text-left leading-none">
              <div className="font-display text-[15.5px] font-semibold tracking-[-0.025em] text-white">Bank360</div>
              <div className="mt-1 text-[10px] font-medium tracking-[0.04em] text-[#7D8A9C]">DECISION DESK</div>
            </div>
          </button>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden rounded p-1 text-[#8B95A5] hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-1 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id)
                  setMobileOpen(false)
                }}
                className={`relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition duration-150 cursor-pointer ${
                  active
                    ? 'bg-white/[0.09] text-white font-medium'
                    : 'text-[#94A0B2] font-normal hover:bg-white/[0.05] hover:text-[#E2E8F0]'
                }`}
              >
                {active && <span className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-r bg-[#10B981]" />}
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#34D399]' : 'text-[#64748B]'}`} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="border-t border-[#1C2430] px-2.5 py-3.5">
          <button
            onClick={() => setMethodOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] font-medium text-[#94A0B2] transition hover:bg-white/[0.05] hover:text-white cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#64748B]" />
            Data &amp; Methodology
          </button>
          <p className="mt-2 px-3 text-[10.5px] leading-snug text-[#5C687A]">
            Independent research tool using public data. Not affiliated with any bank.
          </p>
        </div>
      </aside>

      {/* Crisp Gallery-White Working Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-[#1C2430] bg-[#0C1118] px-4 py-3 text-white">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setMobileOpen(true)} className="rounded p-1 text-[#94A0B2] hover:text-white">
              <Menu className="h-5 w-5" />
            </button>
            <Bank360Mark className="h-6 w-6" />
            <span className="font-display text-[15px] font-semibold tracking-[-0.02em]">Bank360</span>
          </div>
          <button onClick={() => setMethodOpen(true)} className="text-[12px] font-medium text-[#94A0B2]">
            Sources
          </button>
        </div>

        <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 py-6 lg:px-8 lg:py-6">
          {error && (
            <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-800">
              Unable to reach Bank360 API: {error}
            </div>
          )}

          {!ready ? (
            <PageLoader />
          ) : (
            <>
              {tab === 'overview' && (
                <Overview
                  data={overview}
                  onNavigate={setTab}
                  onSelectSegment={(seg) => {
                    setCustomerSegment(seg)
                    setTab('customers')
                  }}
                  onOpenMethodology={() => setMethodOpen(true)}
                />
              )}
              {tab === 'customers' && (
                <Customers data={customers} initialSegment={customerSegment} onSegmentConsumed={setCustomerSegment} />
              )}
              {tab === 'planner' && <CampaignPlanner />}
              {tab === 'markets' && <MarketInsights data={markets} />}
            </>
          )}
        </main>
      </div>

      <MethodologyDrawer
        open={methodOpen}
        onClose={() => setMethodOpen(false)}
        sales={sales}
        quality={quality}
        policy={policy}
      />
    </div>
  )
}

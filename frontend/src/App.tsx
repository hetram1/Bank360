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
    <div className="min-h-screen flex bg-[#F7F7F5] text-[#111816]">
      {/* Warm architectural rail — calm, memorable, zero heavy boxes */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[224px] shrink-0 border-r border-[#E4E2DA] bg-[#F1F0EB] flex flex-col transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 pt-6 pb-5">
          <button onClick={() => setTab('overview')} className="flex items-center gap-2.5 cursor-pointer group">
            <Bank360Mark className="h-7 w-7 transition-transform group-hover:scale-[1.03]" />
            <div className="text-left leading-none">
              <div className="text-[16px] font-semibold tracking-[-0.03em] text-[#111816]">Bank360</div>
              <div className="mt-0.5 text-[10.5px] font-medium text-[#5C635F]">Campaign &amp; Market Desk</div>
            </div>
          </button>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden rounded p-1 text-[#5C635F] hover:text-[#111816]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-1 space-y-0.5">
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
                className={`relative flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-[13.5px] transition cursor-pointer ${
                  active
                    ? 'bg-white text-[#111816] font-semibold shadow-[0_1px_2px_rgba(17,24,22,0.05)] ring-1 ring-[#E4E2DA]'
                    : 'text-[#525854] font-medium hover:bg-[#E9E7E0]/70 hover:text-[#111816]'
                }`}
              >
                {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[#0B5D47]" />}
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#0B5D47]' : 'text-[#7B827D]'}`} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="border-t border-[#E4E2DA] px-3 py-3.5">
          <button
            onClick={() => setMethodOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-[12.5px] font-medium text-[#525854] transition hover:bg-[#E9E7E0]/70 hover:text-[#111816] cursor-pointer"
          >
            <BookOpen className="h-4 w-4 text-[#7B827D]" />
            Data &amp; Methodology
          </button>
          <p className="mt-2 px-3 text-[11px] leading-snug text-[#7B827D]">
            Independent research tool using public data. Not affiliated with any bank.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile header only */}
        <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-[#E4E2DA] bg-[#F1F0EB] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setMobileOpen(true)} className="rounded p-1 text-[#3D4440] hover:bg-[#E4E2DA]">
              <Menu className="h-5 w-5" />
            </button>
            <Bank360Mark className="h-6 w-6" />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#111816]">Bank360</span>
          </div>
          <button onClick={() => setMethodOpen(true)} className="text-[12px] font-medium text-[#5C635F]">
            Sources
          </button>
        </div>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-6 py-7 lg:px-10 lg:py-8">
          {error && (
            <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-800">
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

import React, { useEffect, useState } from 'react'
import { BarChart3, BookOpen, Globe2, LayoutGrid, Menu, Target, Users, X } from 'lucide-react'
import { MethodologyDrawer } from './components/MethodologyDrawer'
import { PageLoader } from './components/UI'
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
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Refined Light Sidebar — Stripe / Ramp / Mercury aesthetic */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[232px] shrink-0 border-r border-[#E5E7EB] bg-white flex flex-col transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5">
          <button onClick={() => setTab('overview')} className="flex items-center gap-2.5 cursor-pointer">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#047857] text-white">
              <BarChart3 className="h-4 w-4" />
            </div>
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-[#0F172A]">Bank360</span>
          </button>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden rounded p-1 text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1">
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
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[13.5px] font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[#F1F5F9] text-[#0F172A]'
                    : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#047857]' : 'text-[#94A3B8]'}`} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        {/* Quiet unobtrusive footer link to Data & Methodology */}
        <div className="border-t border-[#F1F5F9] p-3">
          <button
            onClick={() => setMethodOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[12.5px] font-medium text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#0F172A] cursor-pointer"
          >
            <BookOpen className="h-4 w-4 text-[#94A3B8]" />
            Data &amp; Methodology
          </button>
          <p className="mt-2 px-3 text-[11px] leading-snug text-[#94A3B8]">
            Independent public-data research tool. Not affiliated with any bank.
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile header only */}
        <div className="lg:hidden sticky top-0 z-30 flex items-center justify-between border-b border-[#E5E7EB] bg-white px-4 py-3">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setMobileOpen(true)} className="rounded p-1 text-slate-600 hover:bg-slate-100">
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-[15px] font-semibold text-[#0F172A]">Bank360</span>
          </div>
          <button onClick={() => setMethodOpen(true)} className="text-[12px] font-medium text-[#64748B]">
            Sources
          </button>
        </div>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-6 py-8 lg:px-10">
          {error && (
            <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-800">
              Unable to reach Bank360 API: {error}
            </div>
          )}

          {!ready ? (
            <PageLoader />
          ) : (
            <>
              {tab === 'overview' && (
                <Overview data={overview} onNavigate={setTab} onOpenMethodology={() => setMethodOpen(true)} />
              )}
              {tab === 'customers' && <Customers data={customers} />}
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

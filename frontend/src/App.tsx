import React, { useEffect, useState } from 'react'
import {
  LayoutDashboard,
  Users,
  TrendingUp,
  Sliders,
  Landmark,
  ShieldCheck,
  Menu,
  X,
} from 'lucide-react'
import { LoadingPanel } from './components/UI'
import { ExecutiveOverview } from './pages/ExecutiveOverview'
import { CustomerIntelligence } from './pages/CustomerIntelligence'
import { SalesIntelligence } from './pages/SalesIntelligence'
import { StrategyOptimizer } from './pages/StrategyOptimizer'
import { IndianMarkets } from './pages/IndianMarkets'
import { fetchJson } from './utils/api'

type TabId = 'overview' | 'customers' | 'sales' | 'optimizer' | 'markets'

const NAV_ITEMS: { id: TabId; label: string; sub: string; icon: React.ComponentType<any> }[] = [
  { id: 'overview', label: 'Executive Overview', sub: 'Summary & evidence map', icon: LayoutDashboard },
  { id: 'customers', label: 'Customer Intelligence', sub: 'Segments & lead explorer', icon: Users },
  { id: 'sales', label: 'Sales Intelligence', sub: 'Models, lift & calibration', icon: TrendingUp },
  { id: 'optimizer', label: 'Strategy Optimizer', sub: 'Virtual Bank Manager', icon: Sliders },
  { id: 'markets', label: 'Indian Market Intel', sub: 'RBI BSR & ICICI FY26', icon: Landmark },
]

export default function App() {
  const [tab, setTab] = useState<TabId>('overview')
  const [mobileNav, setMobileNav] = useState(false)
  const [overview, setOverview] = useState<any | null>(null)
  const [customers, setCustomers] = useState<any | null>(null)
  const [sales, setSales] = useState<any | null>(null)
  const [markets, setMarkets] = useState<any | null>(null)
  const [policy, setPolicy] = useState<any | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      fetchJson<any>('/api/overview'),
      fetchJson<any>('/api/customer-intelligence'),
      fetchJson<any>('/api/sales-intelligence'),
      fetchJson<any>('/api/indian-markets'),
      fetchJson<any>('/api/policy-framework'),
    ])
      .then(([ov, ci, sm, im, pf]) => {
        setOverview(ov)
        setCustomers(ci)
        setSales(sm)
        setMarkets(im)
        setPolicy(pf)
      })
      .catch((e) => setError(String(e)))
  }, [])

  const activeNav = NAV_ITEMS.find((n) => n.id === tab)!

  return (
    <div className="min-h-screen flex bg-[#F4F6F9]">
      {/* Deep Navy Enterprise Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[252px] shrink-0 bg-[#0C1B33] text-slate-200 flex flex-col transition-transform lg:static lg:translate-x-0 ${
          mobileNav ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md bg-amber-600 font-mono text-[15px] font-bold text-white shadow">
              B3
            </div>
            <div>
              <div className="text-[16px] font-bold tracking-[-0.02em] text-white leading-none">
                Bank<span className="text-amber-400">360</span>
              </div>
              <div className="mt-1 text-[10px] tracking-[0.04em] text-slate-400 uppercase">
                Decision Intelligence
              </div>
            </div>
          </div>
          <button onClick={() => setMobileNav(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                onClick={() => {
                  setTab(item.id)
                  setMobileNav(false)
                }}
                className={`group flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition cursor-pointer relative ${
                  active
                    ? 'bg-[#142747] text-white'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-amber-500" />}
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-amber-400' : 'text-slate-400 group-hover:text-slate-200'}`} />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-semibold leading-tight flex items-center gap-1.5">
                    {item.label}
                    {item.id === 'optimizer' && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">Core</span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-400 leading-tight mt-0.5">{item.sub}</div>
                </div>
              </button>
            )
          })}
        </nav>

        <div className="border-t border-white/10 p-4 text-[10.5px] leading-relaxed text-slate-400">
          <div className="flex items-center gap-1.5 font-semibold text-slate-200 mb-1">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            Governance Notice
          </div>
          Acquire Smarter. Serve Better. Grow Responsibly. Independent public-data research tool — not an official app of any bank.
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#E2E8F0] bg-white/95 backdrop-blur px-6 py-3.5">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileNav(true)} className="lg:hidden rounded p-1.5 text-slate-600 hover:bg-slate-100">
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-[17px] font-semibold tracking-[-0.015em] text-[#0F2342] leading-tight">
                {activeNav.label}
              </h1>
              <p className="text-[11.5px] text-slate-500">
                Acquire Smarter. Serve Better. Grow Responsibly.
              </p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-[11px] font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
              Offline Public-Data Engine
            </span>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-6 max-w-[1440px] w-full mx-auto">
          {error && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-4 text-[13px] text-red-800">
              Unable to load Bank360 API: {error}. Ensure the FastAPI server is running on port 8000.
            </div>
          )}

          {!overview || !customers || !sales || !markets || !policy ? (
            <LoadingPanel label="Loading Bank360 analytical store…" />
          ) : (
            <>
              {tab === 'overview' && <ExecutiveOverview data={overview} onNavigate={(t) => setTab(t as TabId)} />}
              {tab === 'customers' && <CustomerIntelligence data={customers} />}
              {tab === 'sales' && <SalesIntelligence data={sales} />}
              {tab === 'optimizer' && <StrategyOptimizer policyPillars={policy.pillars} />}
              {tab === 'markets' && <IndianMarkets data={markets} />}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

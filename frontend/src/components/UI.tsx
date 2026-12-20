import React from 'react'

export const Badge: React.FC<{
  children: React.ReactNode
  tone?: 'navy' | 'teal' | 'amber' | 'crimson' | 'slate'
  className?: string
}> = ({ children, tone = 'slate', className = '' }) => {
  const styles = {
    navy: 'bg-[#0F2342]/10 text-[#0F2342] border-[#0F2342]/20',
    teal: 'bg-[#0F766E]/10 text-[#0F766E] border-[#0F766E]/25',
    amber: 'bg-[#B45309]/10 text-[#92400E] border-[#D97706]/30',
    crimson: 'bg-[#991B1B]/10 text-[#991B1B] border-[#991B1B]/25',
    slate: 'bg-slate-100 text-slate-600 border-slate-200',
  }[tone]
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-sm border px-2 py-0.5 text-[11px] font-medium tracking-wide ${styles} ${className}`}
    >
      {children}
    </span>
  )
}

export const SectionCard: React.FC<{
  title?: string
  subtitle?: string
  right?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}> = ({ title, subtitle, right, children, className = '', bodyClassName = 'p-5' }) => (
  <section className={`rounded-md border border-[#E2E8F0] bg-white ${className}`}>
    {(title || right) && (
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2F6] px-5 py-3.5">
        <div>
          {title && <h3 className="text-[14px] font-semibold tracking-[-0.01em] text-[#0F2342]">{title}</h3>}
          {subtitle && <p className="mt-0.5 text-[12px] text-slate-500">{subtitle}</p>}
        </div>
        {right && <div className="flex items-center gap-2">{right}</div>}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
)

export const KpiTile: React.FC<{
  label: string
  value: string
  sub?: string
  badge?: string
  badgeTone?: 'navy' | 'teal' | 'amber' | 'crimson' | 'slate'
  accent?: string
}> = ({ label, value, sub, badge, badgeTone = 'slate', accent }) => (
  <div
    className="rounded-md border border-[#E2E8F0] bg-white px-4 py-3.5"
    style={accent ? { borderTop: `2.5px solid ${accent}` } : undefined}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{label}</span>
      {badge && <Badge tone={badgeTone}>{badge}</Badge>}
    </div>
    <div className="mt-1.5 font-mono text-[22px] font-semibold tracking-[-0.02em] text-[#0F2342] tabular-nums">
      {value}
    </div>
    {sub && <p className="mt-1 text-[11.5px] leading-snug text-slate-500">{sub}</p>}
  </div>
)

export const LoadingPanel: React.FC<{ label?: string }> = ({ label = 'Loading verified analytics…' }) => (
  <div className="flex h-64 items-center justify-center rounded-md border border-[#E2E8F0] bg-white">
    <div className="flex items-center gap-3 text-[13px] text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0F2342] border-t-transparent" />
      {label}
    </div>
  </div>
)

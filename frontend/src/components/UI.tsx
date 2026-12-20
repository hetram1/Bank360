import React from 'react'

export const Pill: React.FC<{
  children: React.ReactNode
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose'
  className?: string
}> = ({ children, tone = 'neutral', className = '' }) => {
  const cls = {
    neutral: 'bg-slate-100 text-slate-600',
    emerald: 'bg-emerald-50 text-emerald-800',
    amber: 'bg-amber-50 text-amber-800',
    rose: 'bg-rose-50 text-rose-800',
  }[tone]
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${cls} ${className}`}
    >
      {children}
    </span>
  )
}

/** Calm, border-light content surface (avoid nested card clutter). */
export const Panel: React.FC<{
  title?: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}> = ({ title, description, action, children, className = '', bodyClassName = 'p-6' }) => (
  <section className={`rounded-xl border border-[#E5E7EB] bg-white ${className}`}>
    {(title || action) && (
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5 pb-1">
        <div>
          {title && <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#0F172A]">{title}</h2>}
          {description && <p className="mt-0.5 text-[13px] text-[#64748B]">{description}</p>}
        </div>
        {action && <div className="flex items-center gap-2">{action}</div>}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
)

/** Flat metric block — sits cleanly inside a horizontal hairline strip, NOT heavy boxed cards. */
export const MetricStat: React.FC<{
  label: string
  value: string
  detail?: string
  tone?: 'default' | 'emerald' | 'amber' | 'rose'
}> = ({ label, value, detail, tone = 'default' }) => {
  const valColor = {
    default: 'text-[#0F172A]',
    emerald: 'text-[#047857]',
    amber: 'text-[#B45309]',
    rose: 'text-[#BE123C]',
  }[tone]
  return (
    <div className="min-w-0">
      <div className="text-[12px] font-medium text-[#64748B]">{label}</div>
      <div className={`mt-1.5 text-[23px] font-semibold leading-tight tracking-[-0.025em] tabular-nums ${valColor}`}>
        {value}
      </div>
      {detail && <div className="mt-1.5 text-[11.5px] leading-snug text-[#64748B]">{detail}</div>}
    </div>
  )
}

export const PageLoader: React.FC<{ label?: string }> = ({ label = 'Loading Bank360…' }) => (
  <div className="flex h-72 items-center justify-center">
    <div className="flex items-center gap-2.5 text-[13px] text-[#64748B]">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#047857] border-t-transparent" />
      {label}
    </div>
  </div>
)

export const ToggleSwitch: React.FC<{
  label: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-start justify-between gap-4 py-1.5 cursor-pointer">
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-[#0F172A]">{label}</div>
      {hint && <div className="mt-0.5 text-[12px] leading-snug text-[#64748B]">{hint}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-[#047857]' : 'bg-slate-300'
      }`}
    >
      <span
        className={`block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  </label>
)

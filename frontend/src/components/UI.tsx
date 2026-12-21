import React from 'react'

export const Bank360Mark: React.FC<{ className?: string }> = ({ className = 'h-7 w-7' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#141E2B" stroke="#253244" strokeWidth="1" />
    <path d="M7.5 19V13.5" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round" />
    <path d="M12.2 19V9" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
    <path d="M16.9 19V12" stroke="#34D399" strokeWidth="2" strokeLinecap="round" />
    <circle cx="20.8" cy="9.2" r="1.9" fill="#10B981" />
    <path d="M6.5 21.4H21.5" stroke="#475569" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
)

export const Pill: React.FC<{
  children: React.ReactNode
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'dark'
  className?: string
}> = ({ children, tone = 'neutral', className = '' }) => {
  const cls = {
    neutral: 'bg-[#F2F4F7] text-[#344054]',
    emerald: 'bg-[#ECFDF5] text-[#065F46]',
    amber: 'bg-[#FFFAEB] text-[#B45309]',
    rose: 'bg-[#FFF1F3] text-[#BE123C]',
    dark: 'bg-[#0D1117] text-white',
  }[tone]
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${cls} ${className}`}
    >
      {children}
    </span>
  )
}

export const Panel: React.FC<{
  title?: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}> = ({ title, description, action, children, className = '', bodyClassName = 'p-6' }) => (
  <section className={`rounded-xl border border-[#E4E7EC] bg-white ${className}`}>
    {(title || action) && (
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 px-5 pt-4 pb-1">
        <div className="min-w-0">
          {title && <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-[#0D1117]">{title}</h2>}
          {description && <p className="mt-0.5 text-[12px] leading-snug text-[#5A6577]">{description}</p>}
        </div>
        {action && <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">{action}</div>}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
)

export const MetricStat: React.FC<{
  label: string
  value: string
  detail?: string
  tone?: 'default' | 'emerald' | 'amber' | 'rose'
  size?: 'md' | 'lg'
}> = ({ label, value, detail, tone = 'default', size = 'md' }) => {
  const valColor = {
    default: 'text-[#0D1117]',
    emerald: 'text-[#065F46]',
    amber: 'text-[#B45309]',
    rose: 'text-[#BE123C]',
  }[tone]
  const valSize = size === 'lg' ? 'text-[28px]' : 'text-[21px]'
  return (
    <div className="min-w-0">
      <div className="text-[11px] font-medium text-[#5A6577]">{label}</div>
      <div className={`mt-1 ${valSize} font-semibold leading-tight tracking-[-0.03em] tabular-nums ${valColor}`}>
        {value}
      </div>
      {detail && <div className="mt-1 text-[11px] leading-snug text-[#667085]">{detail}</div>}
    </div>
  )
}

export const PageLoader: React.FC<{ label?: string }> = ({ label = 'Loading Bank360…' }) => (
  <div className="flex h-72 items-center justify-center">
    <div className="flex items-center gap-2.5 text-[13px] text-[#5A6577]">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#065F46] border-t-transparent" />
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
  <label className="flex items-start justify-between gap-3 py-1.5 cursor-pointer">
    <div className="min-w-0">
      <div className="text-[12px] font-medium text-[#0D1117]">{label}</div>
      {hint && <div className="mt-0.5 text-[11px] leading-snug text-[#667085]">{hint}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative mt-0.5 h-[18px] w-8 shrink-0 rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-[#065F46]' : 'bg-[#CBD2DC]'
      }`}
    >
      <span
        className={`block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[16px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  </label>
)

export const SectionEyebrow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-[#667085]">{children}</div>
)

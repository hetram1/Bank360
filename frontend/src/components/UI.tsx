import React from 'react'

export const Bank360Mark: React.FC<{ className?: string }> = ({ className = 'h-7 w-7' }) => (
  <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect width="28" height="28" rx="7" fill="#0B5D47" />
    <path d="M7.5 18.5V12.5" stroke="#ECF5F1" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M12.2 18.5V9.2" stroke="#ECF5F1" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M16.9 18.5V13.8" stroke="#A7D3C2" strokeWidth="2.1" strokeLinecap="round" />
    <circle cx="20.7" cy="10.2" r="2.1" fill="#F2C879" />
    <path d="M6.5 21.2H21.5" stroke="#A7D3C2" strokeOpacity="0.65" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
)

export const Pill: React.FC<{
  children: React.ReactNode
  tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'dark'
  className?: string
}> = ({ children, tone = 'neutral', className = '' }) => {
  const cls = {
    neutral: 'bg-[#F0EFEA] text-[#4C524E]',
    emerald: 'bg-[#EAF3EF] text-[#0B5D47]',
    amber: 'bg-[#FEF4E1] text-[#92400E]',
    rose: 'bg-[#FDF1F3] text-[#9F1239]',
    dark: 'bg-[#111816] text-white',
  }[tone]
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium tracking-[0.005em] ${cls} ${className}`}
    >
      {children}
    </span>
  )
}

/** Crisp editorial sheet — minimal borders, zero shadows, subtle tonal hierarchy. */
export const Panel: React.FC<{
  title?: string
  description?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  bodyClassName?: string
}> = ({ title, description, action, children, className = '', bodyClassName = 'p-6' }) => (
  <section className={`rounded-lg border border-[#E4E2DA] bg-white ${className}`}>
    {(title || action) && (
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3 px-6 pt-5 pb-1">
        <div className="min-w-0">
          {title && <h2 className="text-[14.5px] font-semibold tracking-[-0.015em] text-[#111816]">{title}</h2>}
          {description && <p className="mt-0.5 text-[12.5px] leading-snug text-[#5C635F]">{description}</p>}
        </div>
        {action && <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">{action}</div>}
      </div>
    )}
    <div className={bodyClassName}>{children}</div>
  </section>
)

/** Flat architectural metric column — sits on hairline strips, never boxed cards. */
export const MetricStat: React.FC<{
  label: string
  value: string
  detail?: string
  tone?: 'default' | 'emerald' | 'amber' | 'rose'
  size?: 'md' | 'lg'
}> = ({ label, value, detail, tone = 'default', size = 'md' }) => {
  const valColor = {
    default: 'text-[#111816]',
    emerald: 'text-[#0B5D47]',
    amber: 'text-[#92400E]',
    rose: 'text-[#9F1239]',
  }[tone]
  const valSize = size === 'lg' ? 'text-[28px]' : 'text-[22px]'
  return (
    <div className="min-w-0">
      <div className="text-[11.5px] font-medium text-[#5C635F]">{label}</div>
      <div className={`mt-1 ${valSize} font-semibold leading-tight tracking-[-0.03em] tabular-nums ${valColor}`}>
        {value}
      </div>
      {detail && <div className="mt-1 text-[11.5px] leading-snug text-[#5C635F]">{detail}</div>}
    </div>
  )
}

export const PageLoader: React.FC<{ label?: string }> = ({ label = 'Loading Bank360…' }) => (
  <div className="flex h-72 items-center justify-center">
    <div className="flex items-center gap-2.5 text-[13px] text-[#5C635F]">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0B5D47] border-t-transparent" />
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
      <div className="text-[12.5px] font-medium text-[#111816]">{label}</div>
      {hint && <div className="mt-0.5 text-[11.5px] leading-snug text-[#5C635F]">{hint}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-[#0B5D47]' : 'bg-[#CBC8BE]'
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

export const SectionEyebrow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5C635F]">{children}</div>
)

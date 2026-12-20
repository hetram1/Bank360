export function fmtINR(val: number | null | undefined, compact = true): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val < 0 ? '−' : ''
  const abs = Math.abs(val)
  if (compact) {
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(2)} L`
    if (abs >= 1e3) return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`
}

export function fmtCr(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  if (Math.abs(val) >= 1e5) return `₹${(val / 1e5).toFixed(2)} L Cr`
  return `₹${Math.round(val).toLocaleString('en-IN')} Cr`
}

export function fmtEUR(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val < 0 ? '−' : ''
  return `${sign}€${Math.abs(Math.round(val)).toLocaleString('en-US')}`
}

export function fmtPct(val: number | null | undefined, digits = 1, alreadyPct = false): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const v = alreadyPct ? val : val * 100
  return `${v.toFixed(digits)}%`
}

export function fmtNum(val: number | null | undefined, digits = 0): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  return val.toLocaleString('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

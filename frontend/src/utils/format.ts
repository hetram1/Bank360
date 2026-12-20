/** Consistent Indian financial formatting — zero ambiguous abbreviations like "L Cr". */

export function fmtINR(val: number | null | undefined, style: 'prose' | 'short' | 'exact' = 'prose'): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const sign = val < 0 ? '−' : ''
  const abs = Math.abs(val)

  if (style === 'exact') {
    return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`
  }
  if (abs >= 1e7) {
    return `${sign}₹${(abs / 1e7).toFixed(2)} ${style === 'short' ? 'cr' : 'crore'}`
  }
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(2)} lakh`
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')}`
}

/** Format values already denominated in ₹ crore (RBI BSR Table 3.3). */
export function fmtFromCrore(val: number | null | undefined, short = false): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  const abs = Math.abs(val)
  const sign = val < 0 ? '−' : ''
  if (abs >= 1e5) {
    return `${sign}₹${(abs / 1e5).toFixed(2)} ${short ? 'lakh cr' : 'lakh crore'}`
  }
  return `${sign}₹${Math.round(abs).toLocaleString('en-IN')} ${short ? 'cr' : 'crore'}`
}

/** Format values already denominated in ₹ billion (ICICI Bank standalone MD&A). */
export function fmtFromBillion(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  // 1 billion = ₹100 crore; convert cleanly for Indian readers OR show lakh crore when huge
  const crore = val * 100
  if (Math.abs(crore) >= 1e5) {
    return `₹${(crore / 1e5).toFixed(2)} lakh crore`
  }
  return `₹${Math.round(crore).toLocaleString('en-IN')} crore`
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

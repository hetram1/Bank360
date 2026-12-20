export interface OptimizePayload {
  num_rms: number
  working_days: number
  contacts_per_day: number
  campaign_budget_inr: number
  deposit_target_inr: number
  min_prob_mode: 'calibrated' | 'prior_adjusted_diag'
  skip_negative_ev: boolean
  objective: 'max_contribution' | 'max_deposits' | 'min_cost_target'
  avg_deposit_inr: number
  holding_period_years: number
  use_ftp_model: boolean
  loan_yield_pct: number
  slr_pct: number
  slr_yield_pct: number
  crr_pct: number
  deposit_cost_pct: number
  risk_ops_drag_pct: number
  direct_net_spread_pct: number
  outreach_cost_inr: number
  onboarding_cost_inr: number
  fixed_campaign_cost_inr: number
  differentiated_economics: boolean
  rm_outreach_cost_inr: number
  assisted_outreach_cost_inr: number
  digital_outreach_cost_inr: number
  conversion_multiplier: number
  enforce_responsible_policy: boolean
  require_explicit_consent: boolean
  block_credit_stress: boolean
  block_open_grievance: boolean
  block_unknown_channel: boolean
  enforce_fatigue_cap: boolean
  max_campaign_contacts: number
  enforce_suitability_review_cap: boolean
  suitability_review_capacity: number
}

export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    const txt = await res.text()
    throw new Error(`API ${res.status}: ${txt.slice(0, 220)}`)
  }
  return res.json() as Promise<T>
}

export async function downloadReport(endpoint: string, payload: OptimizePayload, filename: string): Promise<void> {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

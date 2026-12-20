"""Bank360 FastAPI Application.

Serves clean JSON analytical endpoints, live HiGHS MILP optimization,
financial sensitivity stress testing, PDF/Markdown decision report exports,
and (when built) the compiled React frontend from `frontend/dist`.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.data_store import get_store
from engine.finance import PRESET_SCENARIOS, FinancialAssumptions, compute_spread_breakdown
from engine.optimizer import OperationalConfig, optimize_campaign
from engine.policy import RBI_CHARTER_PILLARS, PolicyConfig
from engine.reporting import generate_markdown_report, generate_pdf_report

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIST = ROOT / "frontend" / "dist"

app = FastAPI(
    title="Bank360 API",
    description="Banking Strategy, Customer Intelligence & Business Decision Optimization",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8000", "http://127.0.0.1:8000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class OptimizeRequest(BaseModel):
    # Operational parameters
    num_rms: int = Field(default=8, ge=0, le=500)
    working_days: int = Field(default=20, ge=0, le=365)
    contacts_per_day: int = Field(default=25, ge=0, le=500)
    campaign_budget_inr: float = Field(default=1_500_000.0, ge=0, le=1e11)
    deposit_target_inr: float = Field(default=80_000_000.0, ge=0, le=1e13)
    min_prob_mode: str = Field(default="calibrated")
    skip_negative_ev: bool = Field(default=True)
    objective: str = Field(default="max_contribution")
    # Financial assumptions
    avg_deposit_inr: float = Field(default=200_000.0, ge=0, le=1e9)
    holding_period_years: float = Field(default=1.5, gt=0, le=20)
    use_ftp_model: bool = Field(default=True)
    loan_yield_pct: float = Field(default=9.19, ge=0, le=40)
    slr_pct: float = Field(default=18.0, ge=0, le=50)
    slr_yield_pct: float = Field(default=7.07, ge=0, le=30)
    crr_pct: float = Field(default=4.0, ge=0, le=25)
    deposit_cost_pct: float = Field(default=6.41, ge=0, le=30)
    risk_ops_drag_pct: float = Field(default=0.50, ge=0, le=15)
    direct_net_spread_pct: float = Field(default=1.50, ge=-10, le=20)
    outreach_cost_inr: float = Field(default=350.0, ge=0, le=1e6)
    onboarding_cost_inr: float = Field(default=650.0, ge=0, le=1e6)
    fixed_campaign_cost_inr: float = Field(default=100_000.0, ge=0, le=1e9)
    differentiated_economics: bool = Field(default=False)
    rm_outreach_cost_inr: float = Field(default=450.0, ge=0, le=1e6)
    assisted_outreach_cost_inr: float = Field(default=220.0, ge=0, le=1e6)
    digital_outreach_cost_inr: float = Field(default=60.0, ge=0, le=1e6)
    conversion_multiplier: float = Field(default=1.0, ge=0.0, le=3.0)
    # Responsible banking policy
    enforce_responsible_policy: bool = Field(default=True)
    require_explicit_consent: bool = Field(default=True)
    block_credit_stress: bool = Field(default=True)
    block_open_grievance: bool = Field(default=True)
    block_unknown_channel: bool = Field(default=True)
    enforce_fatigue_cap: bool = Field(default=True)
    max_campaign_contacts: int = Field(default=5, ge=1, le=50)
    enforce_suitability_review_cap: bool = Field(default=True)
    suitability_review_capacity: int = Field(default=1200, ge=0, le=50000)


def _unpack_configs(req: OptimizeRequest) -> tuple[OperationalConfig, FinancialAssumptions, PolicyConfig]:
    ops = OperationalConfig(
        num_rms=req.num_rms,
        working_days=req.working_days,
        contacts_per_day=req.contacts_per_day,
        campaign_budget_inr=req.campaign_budget_inr,
        deposit_target_inr=req.deposit_target_inr,
        min_prob_mode=req.min_prob_mode,
        skip_negative_ev=req.skip_negative_ev,
        objective=req.objective,
    )
    fin = FinancialAssumptions(
        avg_deposit_inr=req.avg_deposit_inr,
        holding_period_years=req.holding_period_years,
        use_ftp_model=req.use_ftp_model,
        loan_yield_pct=req.loan_yield_pct,
        slr_pct=req.slr_pct,
        slr_yield_pct=req.slr_yield_pct,
        crr_pct=req.crr_pct,
        deposit_cost_pct=req.deposit_cost_pct,
        risk_ops_drag_pct=req.risk_ops_drag_pct,
        direct_net_spread_pct=req.direct_net_spread_pct,
        outreach_cost_inr=req.outreach_cost_inr,
        onboarding_cost_inr=req.onboarding_cost_inr,
        fixed_campaign_cost_inr=req.fixed_campaign_cost_inr,
        differentiated_economics=req.differentiated_economics,
        rm_outreach_cost_inr=req.rm_outreach_cost_inr,
        assisted_outreach_cost_inr=req.assisted_outreach_cost_inr,
        digital_outreach_cost_inr=req.digital_outreach_cost_inr,
        conversion_multiplier=req.conversion_multiplier,
    )
    pol = PolicyConfig(
        enforce_responsible_policy=req.enforce_responsible_policy,
        require_explicit_consent=req.require_explicit_consent,
        block_credit_stress=req.block_credit_stress,
        block_open_grievance=req.block_open_grievance,
        block_unknown_channel=req.block_unknown_channel,
        enforce_fatigue_cap=req.enforce_fatigue_cap,
        max_campaign_contacts=req.max_campaign_contacts,
        enforce_suitability_review_cap=req.enforce_suitability_review_cap,
        suitability_review_capacity=req.suitability_review_capacity,
    )
    return ops, fin, pol


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok", "product": "Bank360"}


@app.get("/api/overview")
def overview() -> dict[str, Any]:
    return get_store().get_executive_overview()


@app.get("/api/data-quality")
def data_quality() -> dict[str, Any]:
    return get_store().data_quality


@app.get("/api/customer-intelligence")
def customer_intelligence() -> dict[str, Any]:
    return get_store().customer_intelligence


@app.get("/api/sales-intelligence")
def sales_intelligence() -> dict[str, Any]:
    return get_store().sales_model_report


@app.get("/api/policy-framework")
def policy_framework() -> dict[str, Any]:
    st = get_store()
    consent_counts = st.policy_overlay["consent_status"].value_counts().to_dict()
    return {
        "pillars": RBI_CHARTER_PILLARS,
        "overlay_disclaimer": (
            "Consent, DNC, and open-grievance attributes are deterministically simulated in a separate hypothetical "
            "overlay table aligned to holdout records. They NEVER represent actual customer authorization."
        ),
        "holdout_overlay_counts": {
            "total": int(len(st.policy_overlay)),
            "consent_status": {k: int(v) for k, v in consent_counts.items()},
            "open_grievance": int(st.policy_overlay["open_grievance"].sum()),
            "cooling_off": int(st.policy_overlay["cooling_off"].sum()),
            "requires_suitability_review": int(st.policy_overlay["requires_suitability_review"].sum()),
        },
    }


def _sanitize_drivers(drivers: list[dict[str, Any]], pdays: int) -> list[dict[str, Any]]:
    """Ensure encoded pdays_clean=0 for never-contacted records (pdays == -1) never shows '0'."""
    out = []
    for d in drivers:
        if d.get("feature") == "pdays_clean":
            item = dict(d)
            if pdays == -1:
                item["value"] = "Not previously contacted"
            elif isinstance(item.get("value"), str) and not item["value"].endswith("days") and item["value"].isdigit():
                item["value"] = f"{item['value']} days"
            out.append(item)
        else:
            out.append(d)
    return out


@app.get("/api/leads")
def search_leads(
    segment: str | None = None,
    job: str | None = None,
    poutcome: str | None = None,
    consent: str | None = None,
    status: str | None = None,
    min_prob: float = Query(default=0.0, ge=0.0, le=1.0),
    min_balance: float | None = None,
    search_id: str | None = None,
    sort_by: str = Query(default="prob_calibrated"),
    sort_dir: str = Query(default="desc"),
    limit: int = Query(default=40, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    st = get_store()
    df = st.holdout_leads.copy()
    ov = st.policy_overlay
    df["consent_status_hyp"] = ov["consent_status"].values
    df["open_grievance_hyp"] = ov["open_grievance"].values
    df["requires_review"] = ov["requires_suitability_review"].values

    if segment and segment != "all":
        df = df[df["segment"] == segment]
    if job and job != "all":
        df = df[df["job"] == job]
    if poutcome and poutcome != "all":
        df = df[df["poutcome"] == poutcome]
    if consent and consent != "all":
        df = df[df["consent_status_hyp"] == consent]
    if status and status != "all":
        blocked_mask = (
            (df["consent_status_hyp"] != "granted")
            | df["open_grievance_hyp"].astype(bool)
            | (df["segment"] == "Review Required")
        )
        if status == "blocked":
            df = df[blocked_mask]
        elif status == "review":
            df = df[(~blocked_mask) & df["requires_review"].astype(bool)]
        elif status == "eligible":
            df = df[(~blocked_mask) & (~df["requires_review"].astype(bool))]
    if min_prob > 0:
        df = df[df["prob_calibrated"] >= min_prob]
    if min_balance is not None:
        df = df[df["balance"] >= min_balance]
    if search_id and search_id.strip().isdigit():
        df = df[df["row_id"] == int(search_id.strip())]

    allowed_sorts = {"prob_calibrated", "prob_prior_adjusted_diag", "balance", "age", "campaign", "previous", "row_id", "rank_holdout"}
    col = sort_by if sort_by in allowed_sorts else "prob_calibrated"
    asc = sort_dir.lower() == "asc"
    df = df.sort_values(col, ascending=asc)

    total = int(len(df))
    page = df.iloc[offset : offset + limit]
    rows = []
    for _, r in page.iterrows():
        raw_drivers = json.loads(r["top_drivers_json"]) if isinstance(r["top_drivers_json"], str) else []
        drivers = _sanitize_drivers(raw_drivers, int(r["pdays"]))
        rows.append({
            "row_id": int(r["row_id"]),
            "rank_holdout": int(r["rank_holdout"]),
            "inferred_period": str(r["inferred_period"]),
            "segment": str(r["segment"]),
            "age": int(r["age"]),
            "job": str(r["job"]),
            "marital": str(r["marital"]),
            "education": str(r["education"]),
            "default": str(r["default"]),
            "balance_eur": float(r["balance"]),
            "housing": str(r["housing"]),
            "loan": str(r["loan"]),
            "contact": str(r["contact"]),
            "campaign": int(r["campaign"]),
            "pdays": int(r["pdays"]),
            "previous": int(r["previous"]),
            "poutcome": str(r["poutcome"]),
            "prob_calibrated": float(r["prob_calibrated"]),
            "prob_prior_adjusted_diag": float(r["prob_prior_adjusted_diag"]),
            "observed_y": int(r["target"]),
            "consent_status_hyp": str(r["consent_status_hyp"]),
            "open_grievance_hyp": bool(r["open_grievance_hyp"]),
            "requires_review": bool(r["requires_review"]),
            "drivers": drivers,
        })

    return {
        "total": total,
        "offset": offset,
        "limit": limit,
        "segments": st.segments_list,
        "jobs": st.jobs_list,
        "rows": rows,
    }


@app.get("/api/indian-markets")
def indian_markets() -> dict[str, Any]:
    return get_store().indian_markets


@app.get("/api/scenarios")
def get_scenarios() -> dict[str, Any]:
    base_fin = FinancialAssumptions()
    return {
        "defaults": {
            "operational": OperationalConfig().__dict__,
            "financial": base_fin.__dict__,
            "policy": PolicyConfig().__dict__,
            "spread_breakdown": compute_spread_breakdown(base_fin),
        },
        "presets": PRESET_SCENARIOS,
    }


@app.post("/api/optimize")
def run_optimize(req: OptimizeRequest) -> dict[str, Any]:
    st = get_store()
    try:
        ops, fin, pol = _unpack_configs(req)
        return optimize_campaign(st.holdout_leads, st.policy_overlay, ops, fin, pol, include_lead_rows=True)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/report/markdown")
def export_markdown(req: OptimizeRequest) -> PlainTextResponse:
    st = get_store()
    try:
        ops, fin, pol = _unpack_configs(req)
        res = optimize_campaign(st.holdout_leads, st.policy_overlay, ops, fin, pol, include_lead_rows=False)
        md = generate_markdown_report(res)
        return PlainTextResponse(
            content=md,
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="bank360_decision_brief.md"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/report/pdf")
def export_pdf(req: OptimizeRequest) -> Response:
    st = get_store()
    try:
        ops, fin, pol = _unpack_configs(req)
        res = optimize_campaign(st.holdout_leads, st.policy_overlay, ops, fin, pol, include_lead_rows=False)
        pdf_bytes = generate_pdf_report(res)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": 'attachment; filename="bank360_decision_brief.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/report/json")
def export_json(req: OptimizeRequest) -> dict[str, Any]:
    st = get_store()
    try:
        ops, fin, pol = _unpack_configs(req)
        return optimize_campaign(st.holdout_leads, st.policy_overlay, ops, fin, pol, include_lead_rows=True, max_preview_rows=200)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# Serve built React frontend if available (single-command offline launch!)
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str) -> Response:
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        target = (FRONTEND_DIST / full_path).resolve()
        if full_path and target.is_file() and FRONTEND_DIST.resolve() in target.parents:
            return FileResponse(str(target))
        index_html = FRONTEND_DIST / "index.html"
        if index_html.exists():
            return FileResponse(str(index_html))
        raise HTTPException(status_code=404, detail="Frontend build not found.")

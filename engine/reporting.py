"""Management Decision Report Generator (PDF via ReportLab + Markdown).

Generates publication-grade executive briefs directly from live optimizer results,
capturing objective, selected strategy, alternatives, financials, policy impact,
assumptions, risks, and limitations.
"""

from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

NAVY = colors.HexColor("#121A18")
AMBER = colors.HexColor("#B45309")
SLATE = colors.HexColor("#525866")
LIGHT_BG = colors.HexColor("#F7F7F5")
BORDER = colors.HexColor("#DDDCD6")
TEAL = colors.HexColor("#0B5D47")


def _fmt_inr(val: float | None) -> str:
    if val is None:
        return "N/A"
    sign = "-" if val < 0 else ""
    av = abs(val)
    if av >= 1e7:
        return f"{sign}INR {av / 1e7:.2f} crore"
    if av >= 1e5:
        return f"{sign}INR {av / 1e5:.2f} lakh"
    return f"{sign}INR {av:,.0f}"


def generate_markdown_report(result: dict[str, Any]) -> str:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    st = result["strategies"]
    opt = st["responsible_optimal"]
    rank = st["propensity_ranking"]
    rand = st["untargeted"]
    cap = result["capacity"]
    fin = result["inputs"]["financial"]
    ops = result["inputs"]["operational"]
    pol = result["inputs"]["policy"]
    cor = result["customer_protection_impact"]
    objs = result.get("objectives", {})
    resil = result.get("resilience", {})

    lines = [
        "# Bank360 — Campaign Strategy Decision Brief",
        f"*Generated: {now} | Independent Public-Data Decision-Support Output*",
        "",
        "## 1. Management Objective & Resilience",
        f"- **Selected Objective:** {result.get('objective_label', 'Maximize Net Contribution')}",
        f"- **Target Deposit Mobilization (Scenario):** {_fmt_inr(ops['deposit_target_inr'])}",
        f"- **Resilience Status:** {resil.get('label', 'ACHIEVED' if opt['target_achieved'] else 'SHORTFALL')} — {resil.get('reason', '')}",
        f"- **Score Basis:** `{result['prob_mode_used']}` — {result['prob_mode_note']}",
        f"- **Solver Status:** `{result['solver_label']}`",
        "",
        "## 2. Objective & Baseline Comparison (Same Population & Operational Limits)",
        "| Strategy / Objective | Contacts | Expected Subs | Deposits (INR) | Campaign Spend | Total Spend* | Net Contrib. | All-In ROI |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    rows_md = [rand] + ([objs[k] for k in ("max_contribution", "max_deposits", "min_cost_target") if k in objs] if objs else [rank, opt])
    for s in rows_md:
        roi_str = f"{s['primary_roi_pct']:.1f}%" if s.get("primary_roi_pct") is not None else "N/A"
        tag = f" *(active)*" if s.get("id") == result.get("objective") else ""
        if s.get("feasible", True) is False:
            lines.append(f"| {s.get('short_label', s['label'])}{tag} | — | — | Infeasible | — | — | — | — |")
        else:
            lines.append(
                f"| {s.get('short_label', s['label'])}{tag} | {s['contacts_selected']:,} | {s['expected_conversions']:.0f} | "
                f"{_fmt_inr(s['expected_deposit_mobilization_inr'])} | {_fmt_inr(s['campaign_expenditure_inr'])} | "
                f"{_fmt_inr(s['total_all_in_cost_inr'])} | {_fmt_inr(s['estimated_contribution_inr'])} | {roi_str} |"
            )
    lines.append("")
    lines.append("*Campaign Spend = variable outreach + fixed setup (governed by Campaign Budget). Total Spend = Campaign Spend + expected onboarding & servicing costs (denominator of All-In ROI over the holding period).")
    if resil:
        ro = resil["ready_only_subset"]
        rer = resil["ready_only_reoptimized"]
        dc = resil["downside_conversion_15pct"]
        df = resil["downside_funding_50bps"]
        lines += [
            "",
            "## 2b. Target Resilience & Manual-Review Counterfactuals",
            f"- **Selected plan excluding review leads (no replacement):** {ro['contacts']:,} calls, {_fmt_inr(ro['expected_deposits_inr'])} deposits, {_fmt_inr(ro['estimated_contribution_inr'])} contribution.",
            f"- **Re-optimized with pre-cleared leads only:** {'Feasible' if rer['feasible'] else 'Infeasible'} — {rer['contacts']:,} calls, {_fmt_inr(rer['expected_deposits_inr'])} deposits, {_fmt_inr(rer['estimated_contribution_inr'])} contribution.",
            f"- **{dc['label']}:** {_fmt_inr(dc['expected_deposits_inr'])} deposits, {_fmt_inr(dc['estimated_contribution_inr'])} contribution ({'Meets target' if dc['target_achieved'] else 'Below target'}).",
            f"- **{df['label']}:** {_fmt_inr(df['expected_deposits_inr'])} deposits, {_fmt_inr(df['estimated_contribution_inr'])} contribution ({'Meets target' if df['target_achieved'] else 'Below target'}).",
        ]
    if result["recommendation"].get("conditional_note"):
        lines.append(f"*{result['recommendation']['conditional_note']}*")

    lines += [
        "",
        "## 3. Resource Requirements & Responsible Banking Impact",
        f"- **Raw RM Capacity:** {cap['raw_rm_capacity']:,} ({ops['num_rms']} RMs × {ops['working_days']} days × {ops['contacts_per_day']}/day) — Utilization: {cap['utilization_pct']:.1f}%",
        f"- **Budget:** {_fmt_inr(ops['campaign_budget_inr'])} — Utilization: {cap['budget_utilization_pct']:.1f}%",
        f"- **Eligible Leads (after policy gates):** {cap['eligible_pool']:,} / {cap['total_pool']:,} ({cor['leads_protected_or_paused']:,} protected/paused)",
        f"- **Review Queue:** {cap['review_used']:,} used" + (f" / {cap['review_capacity']:,} cap" if cap["review_capacity"] is not None else " (uncapped)"),
        f"- **Customer Protection Impact:** {cor['note']}",
        "",
        "## 4. Binding Constraints",
    ]
    for b in (result.get("binding_constraints") or ["No hard constraints are binding under the active configuration."]):
        lines.append(f"- {b}")

    lines += [
        "",
        "## 5. Key Financial & Operational Assumptions",
        f"- Avg Assumed Deposit Ticket: {_fmt_inr(fin['avg_deposit_inr'])} (hypothetical — dataset lacks actual deposit amounts)",
        f"- Retention Period: {fin['holding_period_years']} years",
        f"- Annual Net Funding Spread: {opt['spread_breakdown']['annual_net_spread_pct']:.2f}% (FTP Credit {opt['spread_breakdown']['effective_ftp_credit_pct']:.2f}% − Deposit Cost {opt['spread_breakdown']['deposit_cost_pct']:.2f}% − Risk/Ops {opt['spread_breakdown']['risk_ops_drag_pct']:.2f}%)",
        f"- Outreach Cost: {_fmt_inr(fin['outreach_cost_inr'])}/contact (Tiered mode: {'ON' if fin['differentiated_economics'] else 'OFF'}) | Onboarding: {_fmt_inr(fin['onboarding_cost_inr'])}/conv | Fixed: {_fmt_inr(fin['fixed_campaign_cost_inr'])}",
        f"- Policy Enforcement: {'ON' if pol['enforce_responsible_policy'] else 'OFF'} | Max Contact Cap: {pol['max_campaign_contacts']}",
        "",
        "## 6. Segment Allocation (Selected Portfolio)",
        "| Segment | Contacts | Share | Avg Prob. | Expected Deposit | Contribution (pre-fixed) |",
        "| :--- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for seg in result.get("segment_allocation", []):
        lines.append(
            f"| {seg['segment']} | {seg['contacts']:,} | {seg['share_pct']:.1f}% | {seg['avg_prob']*100:.1f}% | "
            f"{_fmt_inr(seg['expected_deposit_inr'])} | {_fmt_inr(seg['contribution_before_fixed_inr'])} |"
        )

    lines += [
        "",
        "## 7. Risks, Data Boundaries & Limitations",
        "- **No conflation of datasets:** Lead probabilities come from historical Portuguese telemarketing records (UCI Bank Marketing, May 2008–Nov 2010), NOT Indian or ICICI Bank customers.",
        "- **Deposits ≠ Profit:** Mobilized deposits are balance-sheet liabilities; scenario contribution is an illustrative funding-spread estimate, NOT audited bank profit.",
        "- **Hypothetical Policy Overlay:** Consent, DNC, and grievance flags are synthetically simulated for demonstration and are NOT real customer authorizations.",
        "- **No Causal Proof:** Retrospective ranking and historical lift reflect associative patterns, not guaranteed causal incremental sales.",
        "- **No Real Outreach:** Bank360 is a decision-support research tool and never initiates customer communications.",
        "",
        f"*Reverse Planning Assessment:* {result['reverse_plan'].get('note') or result['reverse_plan'].get('reason', '')}",
    ]
    return "\n".join(lines)


def generate_pdf_report(result: dict[str, Any]) -> bytes:
    """Build a clean, boardroom-ready PDF decision report from live optimization state."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf, pagesize=A4,
        leftMargin=1.8 * cm, rightMargin=1.8 * cm,
        topMargin=1.8 * cm, bottomMargin=1.8 * cm,
        title="Bank360 Campaign Strategy Decision Brief",
    )
    styles = getSampleStyleSheet()
    title_s = ParagraphStyle("Title", parent=styles["Heading1"], fontSize=20, textColor=NAVY, spaceAfter=4, fontName="Helvetica-Bold")
    sub_s = ParagraphStyle("Sub", parent=styles["Normal"], fontSize=9.5, textColor=SLATE, spaceAfter=10)
    h2_s = ParagraphStyle("H2", parent=styles["Heading2"], fontSize=12, textColor=NAVY, spaceBefore=12, spaceAfter=5, fontName="Helvetica-Bold")
    body_s = ParagraphStyle("Body", parent=styles["Normal"], fontSize=8.8, leading=12.5, textColor=colors.HexColor("#1E293B"))
    small_s = ParagraphStyle("Small", parent=styles["Normal"], fontSize=7.8, leading=10.5, textColor=SLATE)

    st = result["strategies"]
    opt = st["responsible_optimal"]
    cap = result["capacity"]
    fin = result["inputs"]["financial"]
    ops = result["inputs"]["operational"]
    cor = result["customer_protection_impact"]
    sp = opt["spread_breakdown"]
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    story = [
        Paragraph("BANK360  |  Campaign Decision Brief", title_s),
        Paragraph(f"Objective: <b>{result.get('objective_label', 'Maximize Net Contribution')}</b> &nbsp;&bull;&nbsp; Generated {now} &nbsp;&bull;&nbsp; Independent Research Output", sub_s),
        HRFlowable(width="100%", thickness=1.5, color=TEAL, spaceAfter=10),
        Paragraph("1. Executive Snapshot", h2_s),
    ]

    resil = result.get("resilience", {})
    objs = result.get("objectives", {})
    kpi_data = [
        ["Contacts", "Expected Subs", "Est. Deposit Mob.", "Net Contribution", "Target Status"],
        [
            f"{opt['contacts_selected']:,} / {cap['raw_rm_capacity']:,}",
            f"{opt['expected_conversions']:.1f}",
            _fmt_inr(opt["expected_deposit_mobilization_inr"]),
            _fmt_inr(opt["estimated_contribution_inr"]),
            resil.get("label", "On target" if opt["target_achieved"] else "Shortfall"),
        ],
    ]
    kpi_tbl = Table(kpi_data, colWidths=[3.0 * cm, 2.5 * cm, 3.6 * cm, 3.6 * cm, 4.7 * cm])
    kpi_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, 0), 8),
        ("BACKGROUND", (0, 1), (-1, 1), LIGHT_BG),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 1), (-1, 1), 9.2),
        ("TEXTCOLOR", (4, 1), (4, 1), TEAL if resil.get("status_code") == "expected_to_meet" else AMBER if resil.get("status_code") in ("at_risk", "conditional_on_review") else colors.HexColor("#991B1B")),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.append(kpi_tbl)
    story.append(Spacer(1, 8))

    story.append(Paragraph("2. Objective & Baseline Comparison (Equal Population & Constraints)", h2_s))
    comp_rows = [["Objective / Strategy", "Contacts", "Exp. Subs", "Deposits", "Campaign", "Total Spend", "Net Contrib.", "All-In ROI"]]
    pdf_list = [st["untargeted"]] + ([objs[k] for k in ("max_contribution", "max_deposits", "min_cost_target") if k in objs] if objs else [st["propensity_ranking"], opt])
    active_row_idx = 0
    for idx_r, s in enumerate(pdf_list, start=1):
        lbl = s.get("short_label", s["label"])
        if s.get("id") == result.get("objective"):
            active_row_idx = idx_r
            lbl = f"{lbl} *"
        if s.get("feasible", True) is False:
            comp_rows.append([lbl, "—", "—", "Infeasible", "—", "—", "—", "—"])
        else:
            comp_rows.append([
                lbl,
                f"{s['contacts_selected']:,}",
                f"{s['expected_conversions']:.0f}",
                _fmt_inr(s["expected_deposit_mobilization_inr"]),
                _fmt_inr(s["campaign_expenditure_inr"]),
                _fmt_inr(s["total_all_in_cost_inr"]),
                _fmt_inr(s["estimated_contribution_inr"]),
                f"{s['primary_roi_pct']:.1f}%" if s.get("primary_roi_pct") is not None else "N/A",
            ])
    comp_tbl = Table(comp_rows, colWidths=[4.5 * cm, 1.6 * cm, 1.6 * cm, 2.2 * cm, 1.9 * cm, 2.2 * cm, 1.9 * cm, 1.5 * cm])
    tbl_styles = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7.5),
        ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if active_row_idx > 0:
        tbl_styles.append(("BACKGROUND", (0, active_row_idx), (-1, active_row_idx), colors.HexColor("#ECF5F1")))
        tbl_styles.append(("FONTNAME", (0, active_row_idx), (-1, active_row_idx), "Helvetica-Bold"))
    comp_tbl.setStyle(TableStyle(tbl_styles))
    story.append(comp_tbl)
    if resil:
        ro = resil["ready_only_subset"]
        rer = resil["ready_only_reoptimized"]
        dc = resil["downside_conversion_15pct"]
        df = resil["downside_funding_50bps"]
        story.append(Spacer(1, 6))
        story.append(Paragraph("2b. Target Resilience & Review-Exclusion Checks", h2_s))
        res_rows = [
            ["Check", "Contacts", "Est. Deposits", "Net Contrib.", "Target Check"],
            ["Selected plan without review leads", f"{ro['contacts']:,}", _fmt_inr(ro["expected_deposits_inr"]), _fmt_inr(ro["estimated_contribution_inr"]), "Meets" if ro["target_achieved"] else "Short"],
            ["Re-optimized (pre-cleared only)", f"{rer['contacts']:,}", _fmt_inr(rer["expected_deposits_inr"]), _fmt_inr(rer["estimated_contribution_inr"]), "Meets" if rer["target_achieved"] else "Short"],
            [dc["label"], f"{opt['contacts_selected']:,}", _fmt_inr(dc["expected_deposits_inr"]), _fmt_inr(dc["estimated_contribution_inr"]), "Meets" if dc["target_achieved"] else "Short"],
            [df["label"], f"{opt['contacts_selected']:,}", _fmt_inr(df["expected_deposits_inr"]), _fmt_inr(df["estimated_contribution_inr"]), "Meets" if df["target_achieved"] else "Short"],
        ]
        res_tbl = Table(res_rows, colWidths=[5.8 * cm, 2.0 * cm, 3.4 * cm, 3.4 * cm, 2.8 * cm])
        res_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#22302C")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.6),
            ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(res_tbl)

    story.append(Paragraph("3. Key Assumptions & Funding Spread Breakdown", h2_s))
    story.append(Paragraph(
        f"<b>Probability basis:</b> {result['prob_mode_used']} &mdash; {result['prob_mode_note']}<br/>"
        f"<b>Operational envelope:</b> {ops['num_rms']} RMs &times; {ops['working_days']} days &times; {ops['contacts_per_day']} contacts/day "
        f"= {cap['raw_rm_capacity']:,} capacity | Budget: {_fmt_inr(ops['campaign_budget_inr'])} | Solver: {result['solver_status']}<br/>"
        f"<b>FTP funding spread:</b> Effective FTP credit {sp['effective_ftp_credit_pct']:.2f}% &minus; Deposit cost {sp['deposit_cost_pct']:.2f}% "
        f"&minus; Risk/Ops buffer {sp['risk_ops_drag_pct']:.2f}% = <b>{sp['annual_net_spread_pct']:.2f}% p.a.</b> over {fin['holding_period_years']} yrs.<br/>"
        f"<b>Conditional status:</b> {result['recommendation']['conditional_note'] or 'All selected prospects clear automated checks (simulated).'}<br/>"
        f"<b>Budget &amp; ROI basis:</b> Campaign budget covers outreach + fixed setup only. All-In ROI = net contribution &divide; (campaign spend + expected onboarding &amp; servicing) over {fin['holding_period_years']} yrs. Annualized ROI is not reported.<br/>"
        f"<b>Customer Protection Impact:</b> {cor['leads_protected_or_paused']:,} records protected/paused under simulated consent, grievance, review, and contact limits (applied equally across all three strategies).",
        body_s,
    ))

    if result.get("binding_constraints"):
        story.append(Paragraph("4. Binding Constraints", h2_s))
        for b in result["binding_constraints"]:
            story.append(Paragraph(f"&bull; {b}", body_s))

    if result.get("segment_allocation"):
        story.append(Paragraph("5. Selected Portfolio by Segment", h2_s))
        seg_rows = [["Segment", "Contacts", "Share", "Avg Prob.", "Exp. Deposit", "Contrib. (pre-fixed)"]]
        for seg in result["segment_allocation"]:
            seg_rows.append([
                seg["segment"], f"{seg['contacts']:,}", f"{seg['share_pct']:.1f}%",
                f"{seg['avg_prob']*100:.1f}%", _fmt_inr(seg["expected_deposit_inr"]),
                _fmt_inr(seg["contribution_before_fixed_inr"]),
            ])
        seg_tbl = Table(seg_rows, colWidths=[5.6 * cm, 1.9 * cm, 1.5 * cm, 1.8 * cm, 3.1 * cm, 3.5 * cm])
        seg_tbl.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7.8),
            ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
            ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))
        story.append(seg_tbl)

    story.append(Paragraph("6. Risks, Boundaries & Governance Disclaimer", h2_s))
    story.append(Paragraph(
        "&bull; <b>Independent research tool:</b> Bank360 is not affiliated with any bank and never initiates customer contact.<br/>"
        "&bull; <b>Dataset boundary:</b> Propensity models are trained on historical Portuguese telemarketing records (UCI Bank Marketing, 2008–2010). "
        "Actual deposit sizes are unobserved; INR ticket amounts are illustrative planning inputs.<br/>"
        "&bull; <b>Financial distinction:</b> Mobilized deposits are banking liabilities, not profit. Estimated contribution is not audited bank profit.<br/>"
        "&bull; <b>Hypothetical policy overlay:</b> Consent, DNC, and grievance flags are synthetically generated for governance demonstration and never represent real customer authorization.<br/>"
        "&bull; <b>Non-causal predictions:</b> Historical ranking performance does not establish causal commercial improvement.",
        small_s,
    ))

    doc.build(story)
    return buf.getvalue()

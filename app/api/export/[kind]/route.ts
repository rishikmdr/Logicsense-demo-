import { requireUser } from "@/lib/auth";
import { Problem, today, TZ } from "@/lib/core";
import { workbook, template } from "@/lib/excel";
import { respond } from "@/lib/http";
import { read } from "@/lib/work";
import { quantityText } from "@/lib/words";
import type { Row } from "@/lib/db";
import { STAGE_LABEL, UNITS } from "@/lib/catalog";

/** The words people see on the screens, not the short names used inside. */
const ENQUIRY: Record<string, string> = { new: "New", matched: "Being priced", quoted: "Quoted", won: "Won", lost: "Lost", withdrawn: "Withdrawn" }, BILL: Record<string, string> = { received: "Waiting for approval", approved: "Ready to pay", disputed: "Disputed", paid: "Paid" };
type Col = { key: string; label: string; money?: boolean; width?: number };
const c = (key: string, label: string, width?: number, money = false): Col => ({ key, label, width, money });
const SHEETS: Record<string, { view: string; params?: Row; rows: (d: any) => Row[]; cols: (d: any) => Col[] }> = {
  loads: { view: "loads", params: { open: "0", limit: "10000" }, rows: (d) => d.rows.map((l: Row) => ({ ...l, stage: STAGE_LABEL[l.stage] ?? l.stage, quantity: quantityText(l as any) })), cols: () => [c("ref", "Load"), c("title", "Cargo and route", 46), c("stage", "Stage"), c("quantity", "Quantity", 28), c("weight_t", "Tonnes"), c("origin", "From", 24), c("destination", "To", 24), c("ready_on", "Ready"), c("deliver_by", "Deliver by"), c("vendor", "Vendor", 26), c("owner", "Run by", 20), c("branch", "Branch"), c("price", "Price (INR)", 18, true)] },
  enquiries: { view: "enquiries", params: { limit: "10000" }, rows: (d) => d.rows.map((e: Row) => ({ ...e, status: ENQUIRY[e.status] ?? e.status, unit: UNITS[e.unit]?.plural ?? e.unit })), cols: () => [c("ref", "Enquiry"), c("load_ref", "Load"), c("vendor", "Vendor", 26), c("cargo_type", "Cargo type", 24), c("cargo_text", "Cargo", 34), c("quantity", "Quantity"), c("unit", "Unit"), c("origin", "From", 24), c("destination", "To", 24), c("ready_on", "Ready"), c("status", "Status"), c("created_at", "Received", 14)] },
  invoices: { view: "money", rows: (d) => d.invoices.map((i: Row) => ({ ...i, left: i.total - i.credited - i.paid })), cols: () => [c("ref", "Invoice"), c("load_ref", "Load"), c("vendor", "Vendor", 28), c("issued_on", "Issued"), c("due_on", "Due"), c("total", "Total (INR)", 18, true), c("paid", "Received (INR)", 18, true), c("left", "Owed (INR)", 18, true)] },
  bills: { view: "money", rows: (d) => d.bills.map((b: Row) => ({ ...b, status: BILL[b.status] ?? b.status })), cols: () => [c("number", "Bill", 16), c("load_ref", "Load"), c("partner", "Partner", 28), c("status", "Status"), c("due_on", "Due"), c("agreed", "Agreed (INR)", 18, true), c("billed", "Billed (INR)", 18, true), c("paid", "Paid (INR)", 18, true)] },
  rates: { view: "rates", rows: (d) => d.rows, cols: () => [c("partner", "Partner", 28), c("mode", "Mode"), c("from", "From", 24), c("to", "To", 24), c("category", "Cargo"), c("unit", "Unit"), c("band_from", "From amount"), c("band_to", "To amount"), c("rate", "Rate", 14, true), c("currency", "Currency"), c("min_charge", "Minimum charge", 16, true), c("valid_from", "Valid from"), c("valid_to", "Valid to"), c("transit_days", "Days")] },
  vendors: { view: "vendors", rows: (d) => d.rows, cols: (d) => [c("name", "Name", 28), c("contact", "Contact", 24), c("email", "Email", 30), c("phone", "Phone", 18), c("city", "City"), c("enquiries", "Enquiries"), c("won", "Won"), ...(d.rows[0]?.credit_limit !== undefined ? [c("credit_limit", "Credit limit", 16, true), c("credit_days", "Credit days"), c("owed", "Owed (INR)", 16, true), c("overdue", "Overdue (INR)", 16, true)] : [])] },
  partners: { view: "partners", rows: (d) => d.rows.map((p: Row) => ({ ...p, kinds: p.kinds.join(", "), problem: p.problems.stop[0] ?? "" })), cols: () => [c("name", "Name", 30), c("kinds", "Carries by"), c("contact", "Contact", 20), c("email", "Email", 30), c("phone", "Phone", 18), c("city", "City"), c("done", "Legs done"), c("on_time", "On time %"), c("problem", "Problem", 44)] },
  company: { view: "company", rows: (d) => d.quarters.map((q: Row) => ({ ...q, label: q.label + (q.current ? " so far" : "") })), cols: (d) => [c("label", "Quarter", 16), c("loads", "Loads"), c("revenue", "Revenue (INR)", 20, true), ...(d.sees_profit ? [c("cost", "Cost (INR)", 20, true), c("profit", "Profit (INR)", 20, true), c("margin", "Margin %"), c("target_margin", "Target margin %")] : []), c("target_revenue", "Target revenue (INR)", 22, true)] },
  history: { view: "history", params: { limit: "20000" }, rows: (d) => d.rows.map((h: Row) => ({ ...h, at: new Date(h.at).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16) })), cols: () => [c("at", "When", 18), c("actor", "Who", 22), c("summary", "What", 70), c("reason", "Reason", 50)] },
};
export const GET = (req: Request, { params }: { params: Promise<{ kind: string }> }) => respond(async () => {
  const u = await requireUser(), kind = (await params).kind, tpl = kind.startsWith("template-"); if (!u.permissions.includes(tpl ? "import.data" : "export.data")) throw new Problem("You don't have permission to download data.", 403);
  const s = SHEETS[kind]; if (!tpl && !s) throw new Problem("There is no such download.", 404);
  let data: Buffer; if (tpl) data = await template(kind.slice(9)); else { const d = await read(s.view, u, { ...s.params, ...Object.fromEntries([...new URL(req.url).searchParams].map(([k, v]) => [k, v.replaceAll("\0", "")])) }); data = await workbook(kind[0].toUpperCase() + kind.slice(1), s.cols(d), s.rows(d)); }
  return new Response(new Uint8Array(data), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="logisense-${kind}-${today()}.xlsx"`, "cache-control": "no-store" } });
});

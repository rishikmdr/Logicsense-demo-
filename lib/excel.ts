import { inflateRawSync } from "node:zlib";
import ExcelJS from "exceljs";
import { Problem, TZ, type User } from "./core";
import { query, type Row } from "./db";
import { UNITS } from "./catalog";
import { execute } from "./core";

type Buf = Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0];
const cell = (v: unknown): string => {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") { const o = v as Row; if ("result" in o) return cell(o.result); if ("text" in o) return cell(o.text); if (Array.isArray(o.richText)) return o.richText.map((t: Row) => t.text).join(""); return ""; }
  // The mark that keeps formula-like text as text is not part of the value.
  return String(v).trim().replace(/^'(?=[=+\-@])/, "");
};
const localDay = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const UNPACKED = 30_000_000;
/** An Excel file is a zip. A tiny one can unpack to gigabytes, or name ranges of billions of cells that the reader would list one by one. So each part is unpacked here first, up to a limit, and packed again without those names. */
function safeZip(d: Buffer): Buffer {
  const bad = () => new Problem("This file can't be opened. Save it as an .xlsx file and try again."), end = d.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (end < 0 || end + 22 > d.length) throw bad();
  const n = d.readUInt16LE(end + 10), heads: Buffer[] = [], parts: Buffer[] = []; let at = d.readUInt32LE(end + 16), room = UNPACKED, offset = 0; if (n > 2000) throw bad();
  for (let i = 0; i < n; i++) {
    if (at + 46 > d.length || d.readUInt32LE(at) !== 0x02014b50) throw bad();
    const how = d.readUInt16LE(at + 10), size = d.readUInt32LE(at + 20), nl = d.readUInt16LE(at + 28), start = d.readUInt32LE(at + 42), name = d.subarray(at + 46, at + 46 + nl); at += 46 + nl + d.readUInt16LE(at + 30) + d.readUInt16LE(at + 32);
    if (start + 30 > d.length || (how !== 0 && how !== 8)) throw bad(); const from = start + 30 + d.readUInt16LE(start + 26) + d.readUInt16LE(start + 28), packed = d.subarray(from, from + size);
    let out: Buffer; try { out = how ? inflateRawSync(packed, { maxOutputLength: Math.max(1, room) }) : packed; } catch (e: any) { throw e?.code === "ERR_BUFFER_TOO_LARGE" ? new Problem("This file is too large once it is opened. Keep only the rows you need and try again.", 413) : bad(); }
    if ((room -= out.length) < 0) throw new Problem("This file is too large once it is opened. Keep only the rows you need and try again.", 413);
    if (/workbook\.xml$/i.test(name.toString("latin1"))) out = Buffer.from(out.toString("utf8").replaceAll("definedName", "leftOutName"));
    const local = Buffer.alloc(30), head = Buffer.alloc(46); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(out.length, 18); local.writeUInt32LE(out.length, 22); local.writeUInt16LE(nl, 26);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(20, 6); head.writeUInt32LE(out.length, 20); head.writeUInt32LE(out.length, 24); head.writeUInt16LE(nl, 28); head.writeUInt32LE(offset, 42);
    parts.push(local, name, out); heads.push(head, name); offset += 30 + nl + out.length;
  }
  const list = Buffer.concat(heads), tail = Buffer.alloc(22); tail.writeUInt32LE(0x06054b50, 0); tail.writeUInt16LE(n, 8); tail.writeUInt16LE(n, 10); tail.writeUInt32LE(list.length, 12); tail.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, list, tail]);
}
/** Parts of a sheet that can stand for huge ranges and hold no values. */
const SKIP = { ignoreNodes: ["mergeCells", "dataValidations", "cols", "conditionalFormatting", "extLst"] };
/** Rows of the first sheet as text, with a size limit so one file can't exhaust the server. */
export async function sheetRows(data: Buffer, limit = 5000): Promise<string[][]> {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(safeZip(data) as unknown as Buf, SKIP as any); const ws = wb.worksheets[0]; if (!ws) return [];
  if (ws.rowCount > limit + 1) throw new Problem(`Use at most ${limit} rows in one file.`);
  const out: string[][] = [];
  ws.eachRow({ includeEmpty: true }, (r) => { const row: string[] = []; for (let i = 1; i <= Math.min(40, r.cellCount); i++) row.push(cell(r.getCell(i).value)); out.push(row); }); return out;
}
/** Text that starts like a formula is stored as text, so an opened file can never run anything. */
const safe = (v: unknown) => (typeof v === "string" && /^[=+\-@\t\r\n＝＋－＠]/.test(v) && !/^\+[\d ()-]+$/.test(v) ? "'" + v : v ?? "");
export async function workbook(title: string, cols: { key: string; label: string; money?: boolean; width?: number }[], rows: Row[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(/^history$/i.test(title) ? "History log" : title.slice(0, 31), // Excel keeps the name "History" for itself.
    { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.label, key: c.key, width: c.width ?? Math.max(12, c.label.length + 3), style: c.money ? { numFmt: "#,##0.00" } : {} }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } }; ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12262B" } };
  for (const r of rows) ws.addRow(Object.fromEntries(cols.map((c) => [c.key, safe(r[c.key] instanceof Date ? localDay(r[c.key]) : r[c.key])])));
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------------------------------- Import ---------------------------------- */
interface Kind { label: string; permission: string; command: string; cols: { key: string; label: string; example: string; need?: boolean }[]; make(r: Row, look: Look): Row; /** Headings for details whose own name differs from the column's. */ as?: Record<string, string> }
interface Look { place(n: string): number; partner(n: string): number; branch(n: string): number | null; type(n: string): string }
/** People write "tonnes", "MT" or "Kgs". All of them mean a unit we know. */
const unitOf = (s: string) => { const w = s.toLowerCase(); return Object.entries(UNITS).find(([k, u]) => k.toLowerCase() === w || u.plural.toLowerCase() === w || u.words.includes(w))?.[0] ?? s; };
const yes = (s: string) => /^(y|yes|true|1)$/i.test(s), num = (s: string) => (s === "" ? null : Number(s.replace(/[, ₹]/g, "")));
export const IMPORTS: Record<string, Kind> = {
  vendors: { label: "Vendors", permission: "vendor.manage", command: "vendor.save", cols: [{ key: "name", label: "Name", example: "Example Freight", need: true }, { key: "contact", label: "Contact", example: "A. Example" }, { key: "email", label: "Email", example: "desk@example.com" }, { key: "phone", label: "Phone", example: "+91 90000 00000" }, { key: "city", label: "City", example: "Mumbai" }, { key: "credit_limit", label: "Credit limit", example: "500000" }, { key: "credit_days", label: "Credit days", example: "30" }], make: (r) => ({ name: r.name, contact: r.contact, email: r.email, phone: r.phone, city: r.city, credit_limit: num(r.credit_limit), credit_days: num(r.credit_days) ?? 0 }) },
  partners: { label: "Partners", permission: "partner.manage", command: "partner.save", cols: [{ key: "name", label: "Name", example: "Example Roadways", need: true }, { key: "kinds", label: "Carries by", example: "road, rail", need: true }, { key: "contact", label: "Contact", example: "B. Example" }, { key: "email", label: "Email", example: "ops@example.com" }, { key: "phone", label: "Phone", example: "+91 90000 00001" }, { key: "city", label: "City", example: "Delhi" }, { key: "contact_checked", label: "Contact checked", example: "yes" }, { key: "history_checked", label: "History checked", example: "yes" }], make: (r) => ({ name: r.name, kinds: r.kinds.toLowerCase().split(/[,;/ ]+/).filter(Boolean), contact: r.contact, email: r.email, phone: r.phone, city: r.city, checks: { contact: yes(r.contact_checked), history: yes(r.history_checked) } }) },
  rates: { label: "Rate card", permission: "rates.manage", command: "rate.save", cols: [{ key: "partner", label: "Partner", example: "Example Roadways", need: true }, { key: "mode", label: "Mode", example: "road", need: true }, { key: "from", label: "From", example: "Pune", need: true }, { key: "to", label: "To", example: "Mumbai (Nhava Sheva)", need: true }, { key: "category", label: "Cargo", example: "any" }, { key: "unit", label: "Unit", example: "tonne", need: true }, { key: "band_from", label: "From amount", example: "0" }, { key: "band_to", label: "To amount", example: "" }, { key: "rate", label: "Rate", example: "1200", need: true }, { key: "currency", label: "Currency", example: "INR" }, { key: "min_charge", label: "Minimum charge", example: "15000" }, { key: "valid_from", label: "Valid from", example: "2027-01-01", need: true }, { key: "valid_to", label: "Valid to", example: "2027-03-31", need: true }, { key: "transit_days", label: "Days", example: "1", need: true }], make: (r, k) => ({ partner_id: k.partner(r.partner), mode: r.mode.toLowerCase(), origin_id: k.place(r.from), dest_id: k.place(r.to), category: r.category || "any", unit: unitOf(r.unit), band_from: num(r.band_from) ?? 0, band_to: num(r.band_to), rate: num(r.rate), currency: r.currency || "INR", min_charge: num(r.min_charge) ?? 0, valid_from: r.valid_from, valid_to: r.valid_to, transit_days: num(r.transit_days) ?? 1 }), as: { partner_id: "Partner", origin_id: "From", dest_id: "To" } },
  messages: { label: "Enquiry messages", permission: "inbox.work", command: "message.add", cols: [{ key: "channel", label: "Channel", example: "email", need: true }, { key: "sender_name", label: "From", example: "Example Freight" }, { key: "sender_address", label: "Address or number", example: "desk@example.com" }, { key: "subject", label: "Subject", example: "20 t steel" }, { key: "body", label: "Message", example: "Need 20 tonnes steel coils from Pune to Dubai, ready 12 Jan", need: true }], make: (r) => ({ channel: r.channel.toLowerCase(), sender_name: r.sender_name, sender_address: r.sender_address, subject: r.subject, body: r.body }) },
};
export async function template(kind: string) { const k = IMPORTS[kind]; if (!k) throw new Problem("There is no such template.", 404); return workbook(k.label, k.cols.map((c) => ({ key: c.key, label: c.label, width: 20 })), [Object.fromEntries(k.cols.map((c) => [c.key, c.example]))]); }
/** Check every row first, then bring in the good ones. Rows with problems are listed so they can be fixed and sent again. */
export async function importRows(kind: string, data: Buffer, user: User, save: boolean): Promise<Row> {
  const k = IMPORTS[kind]; if (!k) throw new Problem("Choose what to import."); if (!user.permissions.includes("import.data") || !user.permissions.includes(k.permission)) throw new Problem("You don't have permission to import this.", 403);
  let rows: string[][]; try { rows = await sheetRows(data, 2000); } catch (e) { if (e instanceof Problem) throw e; throw new Problem("This file can't be opened. Save it as an .xlsx file and try again."); }
  const head = (rows.shift() ?? []).map((h) => h.toLowerCase().trim()), at = k.cols.map((c) => head.indexOf(c.label.toLowerCase())), lost = k.cols.filter((c, i) => c.need && at[i] < 0);
  if (lost.length) throw new Problem(`The first row must have these headings: ${lost.map((c) => c.label).join(", ")}. Download the template to see them all.`);
  const [places, partners, branches] = await Promise.all([query("select id, name, aliases from locations"), query("select id, name from partners"), query("select id, name from branches")]);
  const find = (list: Row[], n: string, what: string) => { const x = list.find((p) => p.name.toLowerCase() === n.toLowerCase() || (p.aliases ?? []).includes(n.toLowerCase())); if (!x) throw new Problem(`${what} "${n}" is not in LogiSense yet.`); return x.id as number; };
  const look: Look = { place: (n) => find(places, n, "The place"), partner: (n) => find(partners, n, "The partner"), branch: (n) => (n ? find(branches, n, "The branch") : null), type: (n) => n };
  const labels = { ...Object.fromEntries(k.cols.map((c) => [c.key, c.label])), ...k.as }, { check } = await import("./work/index"); const problems: { row: number; problem: string }[] = []; let good = 0;
  for (const [i, r] of rows.entries()) {
    if (r.every((x) => !x)) continue;
    try {
      const o = Object.fromEntries(k.cols.map((c, j) => [c.key, at[j] >= 0 ? r[at[j]] ?? "" : ""])), empty = k.cols.filter((c) => c.need && !o[c.key]); if (empty.length) throw new Problem(`${empty.map((c) => c.label).join(", ")} ${empty.length === 1 ? "is" : "are"} empty.`);
      const args = k.make(o, look); check(k.command, args, labels); if (save) await execute(k.command, args, user, "Imported from Excel"); good++;
    } catch (e) { if (!(e instanceof Problem)) throw e; problems.push({ row: i + 2, problem: e.message }); }
  }
  return { good, problems, saved: save };
}

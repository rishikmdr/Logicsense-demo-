import { qty } from "@/lib/words";
import { amount, day, Missing, paper, Sheet, Sums, Top } from "../../sheet";

export const dynamic = "force-dynamic";
/** Add ?vendor=<id> to show the price and enquiry number of one vendor. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params, v = (await searchParams).vendor, vendor = typeof v === "string" ? v : "", got = await paper("quote", { id, vendor }, `/print/quote/${encodeURIComponent(id)}${vendor ? `?vendor=${encodeURIComponent(vendor)}` : ""}`); if ("error" in got) return <Missing text={got.error} />;
  const q = got.d, route = `${q.origin ?? "Not set"} to ${q.destination ?? "Not set"}`;
  return <Sheet company={q.company} back={`/loads/${q.load_id}`} kind="Quote" title={q.ref}>
    <Top label="Prepared for" who={[q.vendor, q.contact]} rows={[["Quote number", q.ref], ["Your enquiry", q.enquiry_ref], ["Quote date", day(q.created_at)], ["Valid until", day(q.valid_until)]]} />
    <div className="stack"><table><thead><tr><th>Cargo and route</th><th>Quantity</th><th className="num">Price</th></tr></thead><tbody><tr><td>{q.cargo ?? "As described"}<span className="muted" style={{ display: "block" }}>{route}</span></td><td>{qty(q.quantity, q.unit)}</td><td className="num">{amount(q.total, q.currency)}</td></tr></tbody></table>
      <Sums rows={[{ k: "Total price", v: amount(q.total, q.currency), big: true }]} /></div>
    <section className="sheet-pay"><div><h3>How to book</h3><p>Reply with your written acceptance and mention {q.ref}. This price holds until {day(q.valid_until)}.</p></div></section>
    <footer className="last muted">{q.company.name}{q.currency === "INR" ? ". All amounts are in Indian rupees." : `. All amounts are in ${q.currency}.`}</footer></Sheet>;
}

import { qty } from "@/lib/words";
import { amount, day, Facts, Missing, paper, Sheet } from "../../sheet";

export const dynamic = "force-dynamic";
/** Add ?vendor=<id> to show the price and enquiry number of one vendor. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params, v = (await searchParams).vendor, vendor = typeof v === "string" ? v : "", got = await paper("quote", { id, vendor }, `/print/quote/${encodeURIComponent(id)}${vendor ? `?vendor=${encodeURIComponent(vendor)}` : ""}`); if ("error" in got) return <Missing text={got.error} />;
  const q = got.d, route = `${q.origin ?? "Not set"} to ${q.destination ?? "Not set"}`;
  return <Sheet company={q.company} back={`/loads/${q.load_id}`} kind="Quote" title={q.ref}>
    <Facts rows={[["For", q.vendor && <span key="v">{q.vendor}{q.contact && <><br />{q.contact}</>}</span>], ["Your enquiry", q.enquiry_ref], ["Quote date", day(q.created_at)], ["Valid until", day(q.valid_until)]]} />
    <table><thead><tr><th>Cargo and route</th><th>Quantity</th><th className="num">Price</th></tr></thead><tbody><tr><td>{q.cargo ?? "As described"}<br /><span className="muted">{route}</span></td><td>{qty(q.quantity, q.unit)}</td><td className="num">{amount(q.total, q.currency)}</td></tr><tr className="total"><td colSpan={2}>Price for the full quantity</td><td className="num">{amount(q.total, q.currency)}</td></tr></tbody></table>
    <footer className="last"><p>This price holds until {day(q.valid_until)}. To book, reply with your written acceptance and quote {q.ref}.</p></footer></Sheet>;
}

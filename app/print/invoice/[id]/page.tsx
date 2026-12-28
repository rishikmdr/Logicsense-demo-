import { amount, day, Missing, paper, Sheet, Sums, Top } from "../../sheet";

export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, got = await paper("invoice", { id }, `/print/invoice/${encodeURIComponent(id)}`); if ("error" in got) return <Missing text={got.error} />;
  const i = got.d, less = i.credited ?? 0, left = i.total - less - i.paid;
  return <Sheet company={i.company} back={`/money?invoice=${i.id}`} kind="Invoice" title={i.ref} stamp={i.status === "cancelled" ? "Cancelled" : i.status === "paid" ? "Paid in full" : undefined}>
    <Top label="Bill to" who={[i.vendor, i.contact, i.city]} rows={[["Invoice number", i.ref], ["Invoice date", day(i.issued_on)], ["Due date", day(i.due_on)], ["Our load number", i.load_ref]]} />
    <div className="stack"><table><thead><tr><th>Description</th><th className="num">Amount (₹)</th></tr></thead><tbody>{i.lines.map((l: { text: string; amount: number }, k: number) => <tr key={k}><td>{l.text}{k === 0 && <span className="muted" style={{ display: "block" }}>{i.load_title}</span>}</td><td className="num">{amount(l.amount).replace("₹", "")}</td></tr>)}</tbody></table>
      <Sums rows={[{ k: "Total before tax", v: amount(i.subtotal) }, ...(i.tax_pct > 0 ? [{ k: `Tax at ${i.tax_pct}%`, v: amount(i.total - i.subtotal) }] : []), { k: "Total", v: amount(i.total), big: i.paid <= 0 && less <= 0 }, ...i.credits.map((n: { ref: string; total: number }) => ({ k: `Credit note ${n.ref}`, v: amount(-n.total) })), ...(i.paid > 0 ? [{ k: "Received so far", v: amount(-i.paid) }] : []), ...(i.paid > 0 || less > 0 ? [{ k: "Still to pay", v: amount(left), big: true }] : [])]} /></div>
    {i.status === "open" && <section className="sheet-pay"><div><h3>How to pay</h3><p>Please pay {amount(left)} by {day(i.due_on)} and write {i.ref} with the payment.</p></div>{i.company.bank && <div><h3>Bank details</h3><p className="pre">{i.company.bank}</p></div>}</section>}
    <footer className="last muted">{i.company.name}. All amounts are in Indian rupees.</footer></Sheet>;
}

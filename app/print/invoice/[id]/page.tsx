import { amount, day, Facts, Missing, paper, Sheet } from "../../sheet";

export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, got = await paper("invoice", { id }, `/print/invoice/${encodeURIComponent(id)}`); if ("error" in got) return <Missing text={got.error} />;
  const i = got.d, left = i.total - i.paid;
  return <Sheet company={i.company} back={`/money?invoice=${i.id}`} kind="Invoice" title={i.ref} stamp={i.status === "cancelled" ? "Cancelled" : i.status === "paid" ? "Paid in full" : undefined}>
    <Facts rows={[["To", <span key="to">{i.vendor}{i.contact && <><br />{i.contact}</>}{i.city && <><br />{i.city}</>}</span>], ["Invoice date", day(i.issued_on)], ["Due date", day(i.due_on)], ["Load", i.load_ref], ["Cargo and route", i.load_title]]} />
    <table><thead><tr><th>Description</th><th className="num">Amount</th></tr></thead><tbody>{i.lines.map((l: { text: string; amount: number }, k: number) => <tr key={k}><td>{l.text}</td><td className="num">{amount(l.amount)}</td></tr>)}
      <tr><td className="muted">Total before tax</td><td className="num">{amount(i.subtotal)}</td></tr>{i.tax_pct > 0 && <tr><td className="muted">Tax at {i.tax_pct}%</td><td className="num">{amount(i.total - i.subtotal)}</td></tr>}<tr className="total"><td>Total</td><td className="num">{amount(i.total)}</td></tr>
      {i.paid > 0 && <><tr><td className="muted">Received so far</td><td className="num">{amount(-i.paid)}</td></tr><tr><td className="strong">Still to pay</td><td className="num strong">{amount(left)}</td></tr></>}</tbody></table>
    <footer className="last stack tight">{i.status === "open" && <p>Please pay {amount(left)} by {day(i.due_on)} and quote {i.ref}.</p>}{i.company.bank && <p className="pre"><span className="strong">Bank details</span><br />{i.company.bank}</p>}</footer></Sheet>;
}

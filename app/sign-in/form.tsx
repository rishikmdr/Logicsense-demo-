"use client";
import { useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";

export function SignIn({ people, back }: { people: { id: number; name: string; persona: string; description: string }[]; back: string | null }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [error, setError] = useState(""), [typed, setTyped] = useState(false), [busy, setBusy] = useState<number | "form" | null>(null);
  const go = async (body: object, key: number | "form") => {
    setBusy(key); setTyped(key === "form"); setError("");
    try { const r = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), b = await r.json().catch(() => ({})); if (!r.ok) { setError(b.error ?? "That didn't work. Try again."); setBusy(null); return; } location.href = key === "form" && back ? back : `/${b.home}`; }
    catch { setError("LogiSense can't be reached. Check your connection."); setBusy(null); }
  };
  return <main className="signin"><section className="signin-l"><div className="row"><img src="/icon.svg" width={36} height={36} alt="" /><b style={{ fontSize: 21, letterSpacing: "-.01em" }}>LogiSense</b></div>
      <h1>Every load, from enquiry to payment.</h1><p>One place to answer enquiries, spot the same load asked twice, price it, book it, follow it across road, rail, sea and air, and get paid.</p></section>
    <section className="signin-r"><div className="stack loose">
      {error && !typed && <div className="note bad" role="alert"><span>{error}</span></div>}
      {people.length > 0 && <div className="stack"><div><h2>Look around the example company</h2><p className="muted">Pick a job to see what that person sees. No password needed.</p></div>
        <div className="panel rows signin-jobs">{people.map((p) => <button key={p.id} disabled={busy !== null} onClick={() => go({ demo: p.id }, p.id)}><span className="grow"><b className="strong">{p.persona}</b><br /><span className="small muted">{p.description}</span></span>{busy === p.id ? <Loader2 className="spin" size={18} /> : <ArrowRight size={18} className="faint" />}</button>)}</div></div>}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); go({ email, password }, "form"); }}><h2>Sign in with your account</h2><label className="field"><span className="label">Email</span><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label><label className="field"><span className="label">Password</span><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>{error && typed && <div className="note bad" role="alert"><span>{error}</span></div>}<button className="btn primary" disabled={busy !== null}>{busy === "form" && <Loader2 className="spin" size={16} />}Sign in</button></form>
    </div></section></main>;
}

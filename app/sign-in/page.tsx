import { redirect } from "next/navigation";
import { currentUser, demoMode } from "@/lib/auth";
import { query } from "@/lib/db";
import { SignIn } from "./form";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: "Sign in" };
export default async function Page({ searchParams }: { searchParams: Promise<{ back?: string }> }) {
  const u = await currentUser(), back = (await searchParams).back, safe = typeof back === "string" && /^\/(?![/\\])[^\s\\\x00-\x1f]*$/.test(back) ? back : null; if (u) redirect(safe ?? `/${u.home}`);
  const people = demoMode() ? await query("select distinct on (p.id) u.id, u.name, p.name persona, p.description, coalesce(b.city,'') city from personas p join user_personas x on x.persona_id=p.id join users u on u.id=x.user_id and u.active left join branches b on b.id=u.branch_id where p.active order by p.id, u.id") : [];
  return <SignIn people={people as any} back={safe} />;
}

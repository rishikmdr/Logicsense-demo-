import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function Home() { const u = await currentUser(); redirect(u ? `/${u.home}` : "/sign-in"); }

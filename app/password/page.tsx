import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { ChangePassword } from "./form";
export const dynamic = "force-dynamic";
export const metadata = { title: "Change password" };
export default async function Page() { const u = await currentUser(); if (!u) redirect("/sign-in"); return <ChangePassword home={u.home} must={u.must_change_password} />; }

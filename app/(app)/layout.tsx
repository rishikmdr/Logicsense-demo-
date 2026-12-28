import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { currentUser, demoMode } from "@/lib/auth";
import { Shell } from "@/components/shell";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export default async function Layout({ children }: { children: React.ReactNode }) {
  await headers(); const user = await currentUser(); if (!user) redirect("/sign-in"); if (user.must_change_password) redirect("/password");
  return <Shell user={user} demo={demoMode()} memory={!(process.env.DATABASE_URL || process.env.POSTGRES_URL)}>{children}</Shell>;
}

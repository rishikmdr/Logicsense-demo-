/** A long-running server checks everything that is moving every two minutes. On hosts that sleep between visits, the same check runs when someone opens Monitoring. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VERCEL) return;
  const { watch } = await import("./lib/work/watch"); await import("./lib/work"); setTimeout(() => void watch(), 5_000).unref(); setInterval(() => void watch(), 120_000).unref();
}

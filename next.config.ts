import type { NextConfig } from "next";
const dev = process.env.NODE_ENV === "development";
const csp = `default-src 'self'; script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'${dev ? " ws:" : ""}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
const config: NextConfig = {
  distDir: process.env.NEXT_DIST || ".next",
  output: process.env.VERCEL ? undefined : "standalone", poweredByHeader: false, serverExternalPackages: ["@electric-sql/pglite", "pg", "exceljs", "nodemailer"],
  headers: async () => [{ source: "/((?!api/files).*)", headers: [{ key: "Content-Security-Policy", value: csp }] }, { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "same-origin" }, { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }, { key: "Strict-Transport-Security", value: "max-age=31536000" }] }],
};
export default config;

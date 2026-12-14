// Post-build: adds a strict Content-Security-Policy <meta> to every exported HTML page.
// Next.js emits inline bootstrap scripts, so instead of 'unsafe-inline' each page gets the sha256
// hashes of exactly the inline scripts it contains. Run after `next build` (see package.json).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const outDir = path.resolve(process.argv[2] ?? "out");
if (!existsSync(outDir)) {
  console.error(`csp: ${outDir} not found (run next build first)`);
  process.exit(1);
}

// Load .env.local / .env like Next does, so local builds get the same origins.
for (const file of [".env.production.local", ".env.local", ".env.production", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim();
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!supabaseUrl) {
  console.error("csp: NEXT_PUBLIC_SUPABASE_URL is not set");
  process.exit(1);
}
const supabase = new URL(supabaseUrl);
const supabaseOrigin = supabase.origin;
const supabaseWs = `${supabase.protocol === "https:" ? "wss:" : "ws:"}//${supabase.host}`;
const turnstile = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? "https://challenges.cloudflare.com" : "";

function policy(scriptHashes) {
  const d = {
    "default-src": ["'self'"],
    "script-src": ["'self'", ...scriptHashes, turnstile],
    "style-src": ["'self'", "'unsafe-inline'"], // React/Radix set inline style attributes
    "img-src": ["'self'", "data:", "blob:", "https://media.valorant-api.com", supabaseOrigin],
    "font-src": ["'self'"],
    "connect-src": ["'self'", "data:", "blob:", supabaseOrigin, supabaseWs, "https://valorant-api.com", "https://media.valorant-api.com", turnstile],
    "frame-src": turnstile ? [turnstile] : ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'none'"],
    "form-action": ["'self'"],
  };
  const parts = Object.entries(d).map(([k, v]) => `${k} ${v.filter(Boolean).join(" ")}`);
  if (supabase.protocol === "https:") parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith(".html")) yield p;
  }
}

const inlineScript = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let pages = 0;
for (const file of htmlFiles(outDir)) {
  let html = readFileSync(file, "utf8");
  html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/i, "");
  const hashes = new Set();
  for (const m of html.matchAll(inlineScript)) {
    hashes.add(`'sha256-${createHash("sha256").update(m[1], "utf8").digest("base64")}'`);
  }
  const meta = `<meta http-equiv="Content-Security-Policy" content="${policy([...hashes])}">`;
  if (!/<head[^>]*>/i.test(html)) continue;
  html = html.replace(/<head[^>]*>/i, (h) => h + meta);
  writeFileSync(file, html);
  pages++;
}
console.log(`csp: added Content-Security-Policy to ${pages} page(s)`);

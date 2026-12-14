import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard: the browser bundle must only ever contain the publishable key. A Supabase secret key
 * (sb_secret_…) or a legacy service_role key would bypass every security rule.
 */
const FORBIDDEN = [/sb_secret_[A-Za-z0-9_-]{10,}/, /service_role/i, /SUPABASE_SECRET/i];

function* files(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(ts|tsx|js|mjs|html|json|txt)$/.test(name) && !name.endsWith(".test.ts")) yield p;
  }
}

function jwtRole(token: string): string | undefined {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).role;
  } catch {
    return undefined;
  }
}

describe("no secret keys in client code or build output", () => {
  for (const dir of ["src", "out", "public"]) {
    it(`${dir}/ is clean`, () => {
      const hits: string[] = [];
      for (const file of files(dir)) {
        const text = readFileSync(file, "utf8");
        for (const re of FORBIDDEN) if (re.test(text)) hits.push(`${file}: ${re}`);
        for (const jwt of text.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g) ?? []) {
          if (jwtRole(jwt) === "service_role") hits.push(`${file}: service_role JWT`);
        }
      }
      expect(hits).toEqual([]);
    });
  }
});

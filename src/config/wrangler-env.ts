import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_API_BASE_URL =
  'https://likely-ecology-refused-letters.trycloudflare.com/api';

/**
 * Strips JSONC comments (`//`, `/* ... *\/`) and trailing commas while
 * preserving string literals intact (including `https://...` URLs).
 */
export function stripJsonComments(input: string): string {
  const withoutComments = input.replace(
    /"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g,
    (match) => (match.startsWith('"') ? match : ''),
  );
  return withoutComments.replace(
    /"(?:\\.|[^"\\])*"|,(\s*[}\]])/g,
    (match, closing: string | undefined) => (closing ? closing : match),
  );
}

/**
 * Reads a named string variable from `wrangler.jsonc`'s `vars` block.
 */
export function readWranglerVar(
  varName: string,
  wranglerPath: string = path.join(process.cwd(), 'wrangler.jsonc'),
  warn: (message: string) => void = console.warn,
): string | undefined {
  if (!fs.existsSync(wranglerPath)) return undefined;
  try {
    const raw = fs.readFileSync(wranglerPath, 'utf8');
    const parsed = JSON.parse(stripJsonComments(raw)) as {
      vars?: Record<string, unknown>;
    };
    const value = parsed?.vars?.[varName];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
    return undefined;
  } catch (error) {
    warn(
      `[next.config] Failed to read ${varName} from ${wranglerPath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return undefined;
  }
}

/**
 * Reads `vars.NEXT_PUBLIC_API_BASE_URL` from `wrangler.jsonc`.
 */
export function readWranglerApiBaseUrl(
  wranglerPath: string = path.join(process.cwd(), 'wrangler.jsonc'),
  warn: (message: string) => void = console.warn,
): string | undefined {
  return readWranglerVar('NEXT_PUBLIC_API_BASE_URL', wranglerPath, warn);
}

export interface ResolveBuildApiBaseUrlOptions {
  env?: Record<string, string | undefined>;
  wranglerApiBaseUrl?: string;
  fallback?: string;
  warn?: (message: string) => void;
}

/**
 * Resolves `NEXT_PUBLIC_API_BASE_URL` for Next.js build-time inlining & CSP:
 *   1. `process.env.NEXT_PUBLIC_API_BASE_URL` (e.g. `.env.local` or shell env)
 *   2. `wrangler.jsonc` `vars.NEXT_PUBLIC_API_BASE_URL`
 *   3. `fallback`
 *
 * On CI / Cloudflare Workers Builds (`CI` or `WORKERS_CI`), logs a warning if
 * an external Build Variable overrides a different value in `wrangler.jsonc`.
 */
export function resolveBuildApiBaseUrl(
  options: ResolveBuildApiBaseUrlOptions = {},
): string {
  const {
    env = process.env,
    wranglerApiBaseUrl,
    fallback = DEFAULT_API_BASE_URL,
    warn = console.warn,
  } = options;

  const envUrl = env.NEXT_PUBLIC_API_BASE_URL?.trim() || undefined;
  const wranglerUrl = wranglerApiBaseUrl?.trim() || undefined;
  const isCI = Boolean(env.CI || env.WORKERS_CI);

  if (isCI && envUrl && wranglerUrl && envUrl !== wranglerUrl) {
    warn(
      `[next.config] NEXT_PUBLIC_API_BASE_URL from environment (${envUrl}) overrides wrangler.jsonc (${wranglerUrl}). Remove the Cloudflare Build Variable if you want wrangler.jsonc to be the single source of truth.`,
    );
  }

  return envUrl || wranglerUrl || fallback;
}

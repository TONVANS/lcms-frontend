import { z } from 'zod';

const schema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().min(1).default('LCMS'),
  NEXT_PUBLIC_API_MODE: z.enum(['mock', 'live']).default('live'),
  NEXT_PUBLIC_API_BASE_URL: z
    .string()
    .min(1)
    .default('https://likely-ecology-refused-letters.trycloudflare.com/api'),
  NEXT_PUBLIC_COMPRESS_THRESHOLD_MB: z.coerce.number().positive().default(20),
  NEXT_PUBLIC_MAX_REQUEST_MB: z.coerce.number().positive().default(95),
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof schema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  return schema.parse({
    NEXT_PUBLIC_APP_NAME: raw.NEXT_PUBLIC_APP_NAME || undefined,
    NEXT_PUBLIC_API_MODE: raw.NEXT_PUBLIC_API_MODE || undefined,
    NEXT_PUBLIC_API_BASE_URL: raw.NEXT_PUBLIC_API_BASE_URL || undefined,
    NEXT_PUBLIC_COMPRESS_THRESHOLD_MB: raw.NEXT_PUBLIC_COMPRESS_THRESHOLD_MB || undefined,
    NEXT_PUBLIC_MAX_REQUEST_MB: raw.NEXT_PUBLIC_MAX_REQUEST_MB || undefined,
    NEXT_PUBLIC_SITE_URL: raw.NEXT_PUBLIC_SITE_URL || undefined,
  });
}

// Literal process.env.NEXT_PUBLIC_* expressions so Next.js can inline them.
export const env: Env = parseEnv({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
  NEXT_PUBLIC_API_MODE: process.env.NEXT_PUBLIC_API_MODE,
  NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
  NEXT_PUBLIC_COMPRESS_THRESHOLD_MB: process.env.NEXT_PUBLIC_COMPRESS_THRESHOLD_MB,
  NEXT_PUBLIC_MAX_REQUEST_MB: process.env.NEXT_PUBLIC_MAX_REQUEST_MB,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_API_BASE_URL,
  readWranglerApiBaseUrl,
  resolveBuildApiBaseUrl,
  stripJsonComments,
} from './wrangler-env';

describe('stripJsonComments', () => {
  it('strips line comments, block comments, and trailing commas without corrupting URLs', () => {
    const jsonc = `{
      // single-line comment
      "vars": {
        /* multi-line
           comment */
        "NEXT_PUBLIC_API_BASE_URL": "https://berlin-monkey-semiconductor-arabic.trycloudflare.com/api", // inline comment
        "NOTE": "keep, /* not a comment */ and // also kept",
      },
    }`;

    const parsed = JSON.parse(stripJsonComments(jsonc)) as {
      vars: Record<string, string>;
    };

    expect(parsed.vars.NEXT_PUBLIC_API_BASE_URL).toBe(
      'https://berlin-monkey-semiconductor-arabic.trycloudflare.com/api',
    );
    expect(parsed.vars.NOTE).toBe('keep, /* not a comment */ and // also kept');
  });
});

describe('readWranglerApiBaseUrl', () => {
  it('reads NEXT_PUBLIC_API_BASE_URL from the repository wrangler.jsonc', () => {
    const url = readWranglerApiBaseUrl(path.join(process.cwd(), 'wrangler.jsonc'));
    expect(url).toMatch(/^https?:\/\/.+\/api$/);
  });

  it('returns undefined when the file does not exist', () => {
    expect(readWranglerApiBaseUrl(path.join(os.tmpdir(), 'does-not-exist-wrangler.jsonc'))).toBeUndefined();
  });

  it('warns and returns undefined on invalid JSONC', () => {
    const tmpFile = path.join(os.tmpdir(), `bad-wrangler-${Date.now()}.jsonc`);
    fs.writeFileSync(tmpFile, '{ invalid json', 'utf8');
    const warn = vi.fn();
    try {
      expect(readWranglerApiBaseUrl(tmpFile, warn)).toBeUndefined();
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });
});

describe('resolveBuildApiBaseUrl', () => {
  const wranglerUrl = 'https://berlin-monkey-semiconductor-arabic.trycloudflare.com/api';
  const envUrl = 'https://local-override.trycloudflare.com/api';

  it('uses wrangler.jsonc when process.env is unset (Cloudflare Workers Builds)', () => {
    const warn = vi.fn();
    expect(
      resolveBuildApiBaseUrl({
        env: { WORKERS_CI: '1' },
        wranglerApiBaseUrl: wranglerUrl,
        warn,
      }),
    ).toBe(wranglerUrl);
    expect(warn).not.toHaveBeenCalled();
  });

  it('prefers process.env over wrangler.jsonc locally without warning', () => {
    const warn = vi.fn();
    expect(
      resolveBuildApiBaseUrl({
        env: { NEXT_PUBLIC_API_BASE_URL: envUrl },
        wranglerApiBaseUrl: wranglerUrl,
        warn,
      }),
    ).toBe(envUrl);
    expect(warn).not.toHaveBeenCalled();
  });

  it('prefers process.env and warns on CI when it differs from wrangler.jsonc', () => {
    const warn = vi.fn();
    expect(
      resolveBuildApiBaseUrl({
        env: { WORKERS_CI: '1', NEXT_PUBLIC_API_BASE_URL: envUrl },
        wranglerApiBaseUrl: wranglerUrl,
        warn,
      }),
    ).toBe(envUrl);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain(envUrl);
    expect(warn.mock.calls[0]?.[0]).toContain(wranglerUrl);
  });

  it('does not warn on CI when process.env matches wrangler.jsonc', () => {
    const warn = vi.fn();
    expect(
      resolveBuildApiBaseUrl({
        env: { CI: 'true', NEXT_PUBLIC_API_BASE_URL: wranglerUrl },
        wranglerApiBaseUrl: wranglerUrl,
        warn,
      }),
    ).toBe(wranglerUrl);
    expect(warn).not.toHaveBeenCalled();
  });

  it('falls back to DEFAULT_API_BASE_URL when both env and wrangler.jsonc are empty', () => {
    expect(resolveBuildApiBaseUrl({ env: {}, wranglerApiBaseUrl: undefined })).toBe(
      DEFAULT_API_BASE_URL,
    );
  });
});

import { describe, expect, it, vi } from 'vitest';
import { createServerApp } from '../apps/server/src/app.js';
import { getServerConfig } from '../apps/server/src/config.js';

describe('server access', () => {
  it('uses loopback when HOST is unset', () => {
    vi.stubEnv('HOST', undefined);
    try {
      expect(getServerConfig().host).toBe('127.0.0.1');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(['::', '0.0.0.0', '192.168.1.10'])('requires a password for %s', async (host) => {
    await expect(createServerApp({
      dbPath: ':memory:',
      config: { host, accessPassword: '  ' },
    })).rejects.toThrow('KAZUMI_ACCESS_PASSWORD');
  });

  it('protects the UI, API, event streams and media, including writes', async () => {
    const ctx = await createServerApp({
      dbPath: ':memory:',
      config: { host: '0.0.0.0', accessPassword: 'test:secret' },
    });
    const basic = (credentials: string) => 'Basic ' + Buffer.from(credentials).toString('base64');
    try {
      for (const url of ['/', '/video', '/api/settings', '/api/video/resolve/stream', '/api/stream/id/media']) {
        const res = await ctx.app.inject({ url });
        expect(res.statusCode).toBe(401);
        expect(res.headers['www-authenticate']).toContain('Basic');
      }
      const write = { method: 'PATCH', url: '/api/settings', payload: { onboardingCompleted: true } } as const;
      const denied = await ctx.app.inject({
        ...write, headers: { authorization: basic('kazumi:test:wrong!') },
      });
      expect(denied.statusCode).toBe(401);
      expect(ctx.db.getSettings().onboardingCompleted).toBe(false);
      const allowed = await ctx.app.inject({
        ...write, headers: { authorization: basic('kazumi:test:secret') },
      });
      expect(allowed.statusCode).toBe(200);
      expect(ctx.db.getSettings().onboardingCompleted).toBe(true);
    } finally {
      await ctx.close();
    }
  });
});

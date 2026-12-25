import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OFFICIAL_REPO,
  compareVersions,
  normalizeRepoUrl,
  rewriteRepoUrl,
} from '@kazumi/shared';

describe('rules-repository-config', () => {
  it('normalizes valid directory and index.json URLs', () => {
    expect(normalizeRepoUrl('https://raw.githubusercontent.com/Predidit/KazumiRules/main')).toBe(
      'https://raw.githubusercontent.com/Predidit/KazumiRules/main/',
    );
    expect(
      normalizeRepoUrl('https://raw.githubusercontent.com/Predidit/KazumiRules/main/index.json'),
    ).toBe('https://raw.githubusercontent.com/Predidit/KazumiRules/main/');
    expect(normalizeRepoUrl('https://example.com/rules/')).toBe('https://example.com/rules/');
  });

  it('rejects github.com webpage URLs, userInfo, query, fragment, and non-directory files', () => {
    expect(() => normalizeRepoUrl('https://github.com/Predidit/KazumiRules')).toThrow();
    expect(() => normalizeRepoUrl('https://www.github.com/Predidit/KazumiRules/')).toThrow();
    expect(() => normalizeRepoUrl('https://user:pass@example.com/rules/')).toThrow();
    expect(() => normalizeRepoUrl('https://example.com/rules/?v=1')).toThrow();
    expect(() => normalizeRepoUrl('https://example.com/rules/#hash')).toThrow();
    expect(() => normalizeRepoUrl('https://example.com/rules/other.json')).toThrow();
    expect(() => normalizeRepoUrl('ftp://example.com/rules/')).toThrow();
  });

  it('rewrites official repo URLs by mirrorType and forces direct for custom repos', () => {
    const raw = `${DEFAULT_OFFICIAL_REPO}AGE.json`;
    expect(rewriteRepoUrl(raw, 'ghProxy', false)).toBe(`https://gh-proxy.org/${raw}`);
    expect(rewriteRepoUrl(raw, 'ghfast', false)).toBe(`https://ghfast.top/${raw}`);
    expect(rewriteRepoUrl(raw, 'gitcode', false)).toBe(
      'https://raw.gitcode.com/gh_mirrors/ka/KazumiRules/raw/main/AGE.json',
    );
    expect(rewriteRepoUrl(raw, 'direct', false)).toBe(raw);
    expect(rewriteRepoUrl('https://custom.example.com/AGE.json', 'ghProxy', true)).toBe(
      'https://custom.example.com/AGE.json',
    );
  });

  it('compares version numbers accurately', () => {
    expect(compareVersions('1.10', '1.2')).toBe(1);
    expect(compareVersions('1.5', '1.5.0')).toBe(0);
    expect(compareVersions('1.4', '2.0')).toBe(-1);
  });
});

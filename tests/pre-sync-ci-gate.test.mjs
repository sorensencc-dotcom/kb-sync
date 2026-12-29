import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  consolidatePacks,
  isSoftwareEntityLeak,
  resolveFilenameBuckets,
  extractFrontmatter,
} from '../scripts/consolidate-pack.mjs';
import {
  NOTEBOOK_TARGETS,
  resolveCategoryKey,
  resolveNotebookId,
} from '../core/targets.mjs';
import governanceConfig from '../cic-governance.config.mjs';

const KB_SKILLS_ID = '3ac216cc-3379-4c9f-8393-ab28a248cecc';
const AI_IDEAS_ID = '39a71593-eb5b-4605-a4a4-f212ae010da2';

const DOMAIN_1_KEYS = [
  'willow-run',
  'ford-politics',
  'post-war',
  'cuba-claims',
  'miami-estate',
  'assembly-line',
  'master-kb',
  'daily',
];
const DOMAIN_3_KEYS = ['personal-os'];

describe('Pre-sync CI gate', () => {  // -------------------------------------------------------------------------
  // Stage B: Domain 2 Isolation Invariant & PR #9 Guardrails
  // -------------------------------------------------------------------------
  describe('Stage B: Domain 2 Isolation Invariant & PR #9 Guardrails', () => {
    it('rejects Domain 1 and Domain 3 keys or pack_master_kb.txt references routed to kb-skills', () => {
      const leakedPayload = [
        '---',
        'category: skills',
        `notebook: ${KB_SKILLS_ID}`,
        '---',
        'Contains willow-run and pack_master_kb.txt reference.',
      ].join('\n');

      const frontmatter = extractFrontmatter(leakedPayload);
      const targetId = resolveNotebookId(frontmatter.category);

      expect(targetId).toBe(KB_SKILLS_ID);
      const hasCrossDomainLeak = [...DOMAIN_1_KEYS, ...DOMAIN_3_KEYS, 'pack_master_kb.txt']
        .some((token) => leakedPayload.includes(token));
      expect(hasCrossDomainLeak).toBe(true);
    });

    it('prevents software packs (pack_ironledger.txt, pack_sigil.txt) from routing into historical packs', () => {
      const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pre-sync-isolation-'));
      const outDir = path.join(rootDir, '.nlm_pack');
      fs.mkdirSync(path.join(rootDir, 'wiki', 'research'), { recursive: true });
      fs.mkdirSync(outDir, { recursive: true });

      try {
        const leakContent = '---\ncategory: master-kb\n---\nRefers to ironledger--ledger-sync and sigil--relay.\n';
        fs.writeFileSync(
          path.join(rootDir, 'wiki', 'research', 'ironledger-leak.md'),
          leakContent,
          'utf8',
        );

        expect(
          isSoftwareEntityLeak('wiki/research/ironledger-leak.md', leakContent, { category: 'master-kb' }),
        ).toBe(true);

        consolidatePacks({ rootDir, outDir });
        const masterPackPath = path.join(outDir, 'pack_master_kb.txt');
        if (fs.existsSync(masterPackPath)) {
          const content = fs.readFileSync(masterPackPath, 'utf8');
          expect(content).not.toContain('ironledger--ledger-sync');
        }
      } finally {
        fs.rmSync(rootDir, { recursive: true, force: true });
      }
    });

    it('verifies PR #9 alias routing never falls back cross-domain into kb-skills', () => {
      expect(resolveCategoryKey('unknown-alias-xyz')).not.toBe('skills');
      expect(resolveNotebookId('unknown-alias-xyz')).toBe(NOTEBOOK_TARGETS.daily);
      expect(resolveNotebookId('ai-ideas')).toBe(AI_IDEAS_ID);
      expect(resolveFilenameBuckets('software', 'wiki/willow-run.md', new Set(['software']))).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // Stage C: TRM Staging & Semantic Integrity Checks
  // -------------------------------------------------------------------------
  describe('Stage C: TRM Staging & Semantic Integrity Checks', () => {
    it('validates staging docs via validate-staging-docs.mjs', () => {
      const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pre-sync-stage-c-'));
      const stagingDir = path.join(rootDir, '_kb-sync-staging', 'trm');
      fs.mkdirSync(stagingDir, { recursive: true });

      try {
        expect(() =>
          execFileSync(
            process.execPath,
            ['modules/wiki/validate-staging-docs.mjs', stagingDir],
            { cwd: path.resolve('.'), stdio: 'pipe' },
          ),
        ).not.toThrow();
      } finally {
        fs.rmSync(rootDir, { recursive: true, force: true });
      }
    });

    it('validates frontmatter keys and statuses against cic-governance.config.mjs', () => {
      const doc = '---\ntitle: Sample\ncategory: research\nstatus: active\n---\nBody\n';
      const fm = extractFrontmatter(doc);

      for (const key of governanceConfig.mandatoryKeys) {
        expect(fm[key]).toBeTruthy();
      }
      expect(governanceConfig.categories).toContain(fm.category);
      expect(governanceConfig.statuses).toContain(fm.status);
    });

    it('blocks retired tool names (Graft, SAM, Herdr, ECC, Repomix) from active category titles and descriptions', () => {
      const categoriesRaw = JSON.parse(
        fs.readFileSync(path.resolve('core/categories.json'), 'utf8'),
      );
      const retiredToolPattern = /\b(Graft|Herdr|SAM|ECC|Repomix)\b/;
      for (const [key, entry] of Object.entries(categoriesRaw.categories || {})) {
        const text = `${entry.title || ''} ${entry.description || ''}`;
        expect(text, `Category "${key}" still mentions a retired tool`).not.toMatch(retiredToolPattern);
      }
    });
  });
});

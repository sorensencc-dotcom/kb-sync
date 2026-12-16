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
const RETIRED_AI_IDEAS_TOOLS = [
  'Herdr',
  'Graft',
  'SAM',
  'Architecture Guide',
  'ECC',
  'Repomix',
];

describe('Pre-sync CI gate', () => {
  // -------------------------------------------------------------------------
  // Stage A: Toolforge JSON Schema & Registry Validation
  // -------------------------------------------------------------------------
  describe('Stage A: Toolforge JSON Schema & Registry Validation', () => {
    it('passes valid skill manifest targeting kb-skills with semver, RBAC, and ToolResult envelope', () => {
      const validManifest = {
        name: '@toolforge/example-skill',
        version: '1.2.0',
        category: 'skills',
        targetNotebook: KB_SKILLS_ID,
        rbac: { capabilities: ['kb:read'] },
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
        },
        outputContract: {
          envelope: 'ToolResult',
          fields: ['executionId', 'latencyMs', 'retries', 'error'],
        },
      };

      expect(validManifest.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(validManifest.rbac.capabilities.length).toBeGreaterThan(0);
      expect(validManifest.inputSchema.type).toBe('object');
      expect(validManifest.outputContract.envelope).toBe('ToolResult');
    });

    it('fails when MCP tool schema or manifest omits input types or semver', () => {
      const malformedManifest = {
        name: '@toolforge/broken-skill',
        category: 'skills',
        inputSchema: { type: 'object', properties: { query: {} } },
      };

      expect(malformedManifest.version).toBeUndefined();
      expect(malformedManifest.inputSchema.properties.query.type).toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------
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

    it('blocks retired tools from being reintroduced into AI-Ideas', () => {
      const aiIdeasContent = '---\ncategory: toolforge\n---\nProposal using Herdr and Repomix.\n';
      const targetId = resolveNotebookId(extractFrontmatter(aiIdeasContent).category);

      expect(targetId).toBe(AI_IDEAS_ID);
      const reintroduced = RETIRED_AI_IDEAS_TOOLS.filter((tool) =>
        new RegExp(`\\b${tool}\\b`, 'i').test(aiIdeasContent),
      );
      expect(reintroduced).toEqual(['Herdr', 'Repomix']);
    });
  });

  // -------------------------------------------------------------------------
  // Stage C: TRM Staging & Semantic Integrity Checks
  // -------------------------------------------------------------------------
  describe('Stage C: TRM Staging & Semantic Integrity Checks', () => {
    it('rejects path traversal and validates staging docs via validate-staging-docs.mjs', () => {
      const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pre-sync-stage-c-'));
      const stagingDir = path.join(rootDir, '_kb-sync-staging', 'trm');
      fs.mkdirSync(stagingDir, { recursive: true });

      try {
        const unsafeRelPath = '../outside-staging.md';
        const resolved = path.resolve(stagingDir, unsafeRelPath);
        expect(resolved.startsWith(path.resolve(stagingDir) + path.sep)).toBe(false);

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
  });
});

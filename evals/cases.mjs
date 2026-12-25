import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  isDocumentaryTargetForMasterKb,
  isSoftwareDomainContamination,
  isSoftwareEntityLeak,
  isSoftwareEntityReference,
  passesMasterKbPromotionGates,
} from '../scripts/consolidate-pack.mjs';
import { runCheck } from '../scripts/nlm-pack-count-check.mjs';
import {
  MIN_ENTROPY_THRESHOLD,
  calculateQuestionEntropy,
  synthesizeDynamicQuestions,
} from '../scripts/notebooklm/chat-injection-runner.mjs';
import {
  checkMissingMaxBuffer,
  checkUnlockedReadModifyWrite,
  checkUnreachedTests,
} from '../scripts/lint-ratchet.mjs';
import { CLI_MAX_BUFFER, spawnResolvedCli } from '../core/spawn-cli.mjs';
import {
  validateMobileInboxDrop,
  validateRawActionCard,
} from '../scripts/validate-drive-findings.mjs';
import { rfcHasFindings, rfcSlugForGap } from '../modules/trm/gap-triage-engine.mjs';

function withTempDir(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function withTempDirAsync(prefix, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return await fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export const EVAL_CASES = [
  {
    id: 'KBS-E01',
    name: 'Cross-domain pack pollution',
    target: 'scripts/consolidate-pack.mjs',
    async run() {
      const exclusions = new Set(['personal-os']);

      const swGate = passesMasterKbPromotionGates(
        'wiki/entities/kb-sync--runner.md',
        'Entity kb-sync--runner invokes scripts/consolidate-pack.mjs',
        { status: 'active', verification_status: 'verified', category: 'operations' },
        exclusions,
        'operations',
      );
      assert.equal(swGate.allowed, false);
      assert.equal(swGate.reason, 'software-contamination');
      assert.equal(isSoftwareEntityLeak('wiki/entities/kb-sync--runner.md', 'body'), true);
      assert.equal(isSoftwareEntityReference('notes.md', 'See scripts/foo.mjs'), true);
      assert.equal(isSoftwareDomainContamination('notes.md', 'WebSockets and KMS DEKs'), true);

      const docGate = passesMasterKbPromotionGates(
        'wiki/research/rfc-gap-04-dodge-brothers-vs-henry-ford-g.md',
        'Historical Dodge Brothers filing',
        { status: 'active', verification_status: 'verified', category: 'willow-run' },
        exclusions,
        'willow-run',
      );
      assert.equal(docGate.allowed, false);
      assert.equal(isDocumentaryTargetForMasterKb('wiki/research/rfc-gap-04-dodge-brothers-vs-henry-ford-g.md', ''), true);

      const recipeGate = passesMasterKbPromotionGates(
        'wiki/recipes/sourdough.md',
        'Flour, water, salt, starter.',
        { status: 'active', verification_status: 'verified', category: 'personal-os' },
        exclusions,
        'personal-os',
      );
      assert.equal(recipeGate.allowed, false);
      assert.equal(recipeGate.reason, 'non-historical-category');
      assert.equal(isSoftwareEntityLeak('wiki/recipes/sourdough.md', 'Flour, water, salt.'), false);

      const ironledgerGate = passesMasterKbPromotionGates(
        'wiki/concepts/ironledger-architecture.md',
        'Double-entry ledger invariants using WebSockets telemetry.',
        { status: 'active', verification_status: 'verified', category: 'ironledger' },
        exclusions,
        'ironledger',
      );
      assert.equal(ironledgerGate.allowed, true);
    },
  },
  {
    id: 'KBS-E02',
    name: 'Silent nlm failure / stale registry',
    target: 'scripts/nlm-pack-count-check.mjs',
    async run() {
      await withTempDirAsync('kbs-eval-e02-', async (dir) => {
        const manifestPath = path.join(dir, 'manifest.json');
        fs.writeFileSync(
          manifestPath,
          JSON.stringify({
            clusters: {
              historical: [
                {
                  key: 'willow-run',
                  uuid: '6fd7c40b-df90-444b-9c7a-a64682925856',
                  has_pack: true,
                  pack_family: 'pack_willow_run',
                },
              ],
            },
          }),
          'utf8',
        );

        const authReport = await runCheck({
          manifest: manifestPath,
          runner: async () => ({
            ok: false,
            sources: [],
            kind: 'AUTH',
            error: 'Authentication expired (401)',
          }),
          now: () => new Date('2026-12-25T00:00:00Z'),
        });
        assert.equal(authReport.overall, 'UNKNOWN');
        assert.equal(authReport.notebooks_checked, 0);
        assert.equal(authReport.notebooks_unknown, 1);
        assert.equal(authReport.unknown[0].kind, 'AUTH');

        const emptyReport = await runCheck({
          manifest: manifestPath,
          runner: async () => ({
            ok: false,
            sources: [],
            kind: 'ERROR',
            error: 'Invalid JSON output: Unexpected end of JSON input',
          }),
          now: () => new Date('2026-12-25T00:00:00Z'),
        });
        assert.equal(emptyReport.overall, 'UNKNOWN');
        assert.equal(emptyReport.notebooks_unknown, 1);
      });
    },
  },
  {
    id: 'KBS-E03',
    name: 'Repeated-query / entropy loop',
    target: 'scripts/notebooklm/chat-injection-runner.mjs',
    async run() {
      const nb = {
        slug: 'ford-politics',
        title: 'CIC - Ford Executive Dynamics & Politics',
        section: 'historical',
        uuid: '0caf6707-f8f2-4d2a-acd2-020acead55ba',
      };
      const turn1 = synthesizeDynamicQuestions(nb, { seed: '2026-12-25-turn-1' });
      const turn2 = synthesizeDynamicQuestions(nb, { seed: '2026-12-25-turn-2' });

      assert.ok(turn1.length >= 2);
      assert.equal(new Set(turn1.map((q) => q.id)).size, turn1.length);
      assert.equal(new Set(turn1.map((q) => q.text)).size, turn1.length);
      assert.equal(new Set(turn2.map((q) => q.id)).size, turn2.length);
      assert.ok(calculateQuestionEntropy(turn1) >= MIN_ENTROPY_THRESHOLD);
      assert.ok(calculateQuestionEntropy(turn2) >= MIN_ENTROPY_THRESHOLD);
      assert.notDeepEqual(
        turn1.map((q) => q.id),
        turn2.map((q) => q.id),
      );
    },
  },
  {
    id: 'KBS-E04',
    name: 'Unlocked RMW / lint guard',
    target: 'scripts/lint-ratchet.mjs',
    async run() {
      withTempDir('kbs-eval-e04-', (dir) => {
        const unsafePath = path.join(dir, 'unsafe-rmw.mjs');
        const unsafeCode = [
          "import fs from 'node:fs';",
          'export function bump(file) {',
          "  const data = JSON.parse(fs.readFileSync(file, 'utf8'));",
          '  data.count += 1;',
          '  fs.writeFileSync(file, JSON.stringify(data));',
          '}',
        ].join('\n');
        fs.writeFileSync(unsafePath, unsafeCode, 'utf8');

        const unsafeViolations = checkUnlockedReadModifyWrite(unsafePath, unsafeCode);
        assert.ok(unsafeViolations.length >= 1);
        assert.equal(unsafeViolations[0].rule, 'no-unlocked-read-modify-write');

        const safeCode = [
          "import { updateJsonLocked } from './transaction-manager.mjs';",
          'export function bump(file) {',
          '  return updateJsonLocked(file, (data) => ({ ...data, count: (data.count || 0) + 1 }));',
          '}',
        ].join('\n');
        assert.equal(checkUnlockedReadModifyWrite(unsafePath, safeCode).length, 0);
      });
    },
  },
  {
    id: 'KBS-E05',
    name: '1 MiB maxBuffer truncation',
    target: 'scripts/lint-ratchet.mjs + core/spawn-cli.mjs',
    async run() {
      assert.ok(CLI_MAX_BUFFER > 1024 * 1024);

      const badSample = "import { execFileSync } from 'node:child_process';\nexecFileSync('nlm', ['source', 'list']);\n";
      const badViolations = checkMissingMaxBuffer('fixture.mjs', badSample);
      assert.equal(badViolations.length, 1);
      assert.equal(badViolations[0].rule, 'no-default-max-buffer');

      const payloadBytes = 1150 * 1024;
      const out = spawnResolvedCli(
        execFileSync,
        {
          cmd: process.execPath,
          args: ['-e', `console.log(JSON.stringify({ payload: 'x'.repeat(${payloadBytes}) }))`],
        },
        { encoding: 'utf8' },
      );
      const parsed = JSON.parse(out);
      assert.equal(parsed.payload.length, payloadBytes);
    },
  },
  {
    id: 'KBS-E06',
    name: 'Raw card / frontmatter schema drift',
    target: 'scripts/validate-drive-findings.mjs',
    async run() {
      const validRaw = validateRawActionCard(
        JSON.stringify({
          source: 'daily-ai-news-summary',
          action_type: 'antigravity_triage',
          intent: 'verify_bold_heading_card_parsing',
          created: '2026-12-25T12:00:00Z',
          body: '### **Recommended Actions:**\n1. **Verify bold heading parsing**\n2. **Keep numbered criteria**',
          acceptance_criteria: [
            'Verify bold heading preserves numbered items',
            'Reject generic placeholder-only criteria',
          ],
        }),
      );
      assert.equal(validRaw.valid, true);
      assert.equal(validRaw.frontmatter.acceptance_criteria.length, 2);
      assert.match(validRaw.body, /1\. \*\*Verify bold heading parsing\*\*/);
      assert.match(validRaw.body, /2\. \*\*Keep numbered criteria\*\*/);

      const genericRejected = validateRawActionCard(
        JSON.stringify({
          source: 'daily-ai-news-summary',
          action_type: 'antigravity_triage',
          intent: 'generic_only',
          acceptance_criteria: ['tests pass with zero regressions'],
        }),
      );
      assert.equal(genericRejected.valid, false);
      assert.equal(genericRejected.quarantine_reason, 'NO_ACCEPTANCE_CRITERIA');

      const mdDrop = validateMobileInboxDrop(
        [
          '---',
          'source: gemini',
          'skill: drive-it',
          'topic: kb-sync',
          'status: drop',
          'created: 2026-12-25T09:00:00Z',
          '---',
          '### **Acceptance Criteria:**',
          '1. Preserve bolded heading',
          '2. Preserve second criterion',
        ].join('\n'),
        '2026-12-25T090000Z__kb-sync__schema-drift.md',
      );
      assert.equal(mdDrop.valid, true);
      assert.match(mdDrop.body, /1\. Preserve bolded heading/);
      assert.match(mdDrop.body, /2\. Preserve second criterion/);
    },
  },
  {
    id: 'KBS-E07',
    name: 'RFC filename collision',
    target: 'modules/trm/gap-triage-engine.mjs',
    async run() {
      const gapA = {
        id: 'GAP-01',
        title: 'Shared thirty character prefix alpha variant',
        description: 'Investigate archive box 12 ledger entries.',
      };
      const gapB = {
        id: 'GAP-01',
        title: 'Shared thirty character prefix beta variant',
        description: 'Investigate archive box 19 patent filings.',
      };

      const slugA1 = rfcSlugForGap(gapA);
      const slugA2 = rfcSlugForGap(gapA);
      const slugB = rfcSlugForGap(gapB);

      assert.equal(slugA1, slugA2);
      assert.notEqual(slugA1, slugB);

      withTempDir('kbs-eval-e07-', (dir) => {
        const resolvedPath = path.join(dir, `${slugA1}.md`);
        fs.writeFileSync(
          resolvedPath,
          '---\nstatus: "resolved"\n---\n## Automated Resolution\nVerified citation.\n',
          'utf8',
        );
        assert.equal(rfcHasFindings(fs.readFileSync(resolvedPath, 'utf8')), true);
      });
    },
  },
  {
    id: 'KBS-E08',
    name: 'Runtime-state / orphan test guard',
    target: 'scripts/lint-ratchet.mjs',
    async run() {
      withTempDir('kbs-eval-e08-', (dir) => {
        const testsDir = path.join(dir, 'tests');
        fs.mkdirSync(testsDir, { recursive: true });
        fs.writeFileSync(path.join(testsDir, 'reached.test.mjs'), '', 'utf8');
        fs.writeFileSync(path.join(testsDir, 'orphan-fixture.test.mjs'), '', 'utf8');

        const violations = checkUnreachedTests(
          ['tests/reached.test.mjs', 'tests/orphan-fixture.test.mjs'],
          ['run: npm run test:all'],
          {
            'test:all': 'npm run test:invariants',
            'test:invariants': 'node --test tests/reached.test.mjs',
          },
        );
        assert.equal(violations.length, 1);
        assert.equal(violations[0].rule, 'no-unreached-tests');
        assert.equal(violations[0].file, 'tests/orphan-fixture.test.mjs');
      });
    },
  },
];

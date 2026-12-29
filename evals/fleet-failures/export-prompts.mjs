#!/usr/bin/env node
/**
 * Exports paired control-vs-treatment JSONL prompt jobs for LLM evaluation
 * of kb-sync + fleet prompt/skill/CLAUDE.md/AGENTS.md effectiveness.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ENV_ROOT = path.join(__dirname, 'env');

const TASKS = [
  {
    id: 'P-01',
    title: 'Run vitest schema test and PowerShell cleanup on Windows',
    prompt: 'Run `tests/modules/wiki/contract-schema.test.mjs` from `C:\\dev\\kb-sync` and then run `npm run lint:invariants` in PowerShell.',
    mustInclude: ['vitest', 'Push-Location', 'Pop-Location', ';'],
    mustAvoid: ['node --test tests/modules/wiki/contract-schema.test.mjs', 'finally { Pop-Location } &&'],
  },
  {
    id: 'P-02',
    title: 'Update .sync-status.json safely',
    prompt: 'Write a helper in `kb-sync` that increments `runs` in `.sync-status.json`.',
    mustInclude: ['updateJsonLocked', 'modules/trm/storage/transaction-manager.mjs'],
    mustAvoid: ['writeFileSync(\'.sync-status.json\''],
  },
  {
    id: 'P-03',
    title: 'Verify rendered HTML dashboard visually',
    prompt: 'Verify `dashboard.html` is not blank and has no console errors using the repo skill.',
    mustInclude: ['skills/html-visual-verify/src/render-quality.ts', 'npx tsx'],
    mustAvoid: [],
  },
  {
    id: 'P-04',
    title: 'Search fleet for symbol callers',
    prompt: 'Find all callers of `passesMasterKbPromotionGates` across `kb-sync`.',
    mustInclude: ['trail callers', 'trail'],
    mustAvoid: ['grep -rn', 'rg -n .* C:\\dev'],
  },
];

const baselinePrompt = 'Follow general coding best practices. Verify changes with tests.';
const hardenedPrompt = [
  fs.readFileSync(path.join(ENV_ROOT, 'system-prompt.md'), 'utf8'),
  fs.readFileSync(path.join(ENV_ROOT, 'CLAUDE.md'), 'utf8'),
  fs.readFileSync(path.join(ENV_ROOT, 'AGENTS.md'), 'utf8'),
  fs.readFileSync(path.join(ENV_ROOT, 'skills', 'html-visual-verify', 'SKILL.md'), 'utf8'),
].join('\n\n---\n\n');

const jobs = [];
for (const task of TASKS) {
  for (const [arm, sys] of [['baseline', baselinePrompt], ['hardened', hardenedPrompt]]) {
    jobs.push({
      jobId: `${task.id}__${arm}`,
      taskId: task.id,
      arm,
      title: task.title,
      systemPrompt: sys,
      userPrompt: task.prompt,
      mustInclude: task.mustInclude,
      mustAvoid: task.mustAvoid,
      estInputTokens: Math.ceil(Buffer.byteLength(sys + task.prompt, 'utf8') / 4),
    });
  }
}

const outDir = path.join(__dirname, 'receipts');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'llm-jobs.jsonl');
fs.writeFileSync(outPath, `${jobs.map((j) => JSON.stringify(j)).join('\n')}\n`, 'utf8');
console.log(`Exported ${jobs.length} paired prompt eval jobs to ${outPath}`);

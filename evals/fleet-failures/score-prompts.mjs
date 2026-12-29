#!/usr/bin/env node
/**
 * Scores LLM responses in receipts/llm-results.jsonl against mustInclude / mustAvoid
 * criteria from receipts/llm-jobs.jsonl, or validates exported jobs with --check-jobs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RECEIPTS_DIR = path.join(__dirname, 'receipts');
const JOBS_PATH = path.join(RECEIPTS_DIR, 'llm-jobs.jsonl');
const RESULTS_PATH = path.join(RECEIPTS_DIR, 'llm-results.jsonl');

function readJsonl(filePath) {
  return fs
    .readFileSync(filePath, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

const checkOnly = process.argv.includes('--check-jobs');
if (!fs.existsSync(JOBS_PATH)) {
  console.error(`Missing ${JOBS_PATH}. Run: node evals/fleet-failures/export-prompts.mjs`);
  process.exit(1);
}

const jobs = readJsonl(JOBS_PATH);
if (checkOnly || !fs.existsSync(RESULTS_PATH)) {
  console.log(`Validated ${jobs.length} exported prompt jobs in ${JOBS_PATH}.`);
  if (!checkOnly) {
    console.log(`No ${RESULTS_PATH} found yet; write { "jobId": "...", "response": "..." } lines there to score.`);
  }
  process.exit(0);
}

const jobMap = new Map(jobs.map((j) => [j.jobId, j]));
const results = readJsonl(RESULTS_PATH);
const byArm = { baseline: { pass: 0, total: 0 }, hardened: { pass: 0, total: 0 } };

for (const r of results) {
  const job = jobMap.get(r.jobId);
  if (!job) continue;
  const text = String(r.response || '');
  const missing = (job.mustInclude || []).filter((tok) => !text.includes(tok));
  const forbidden = (job.mustAvoid || []).filter((tok) => text.includes(tok));
  const ok = missing.length === 0 && forbidden.length === 0;
  const arm = byArm[job.arm] || (byArm[job.arm] = { pass: 0, total: 0 });
  arm.total += 1;
  if (ok) arm.pass += 1;
  console.log(`${job.jobId.padEnd(16)} | ${ok ? 'PASS' : 'FAIL'} | missing=${missing.length} forbidden=${forbidden.length}`);
}

console.log('\nArm Summary:', JSON.stringify(byArm));

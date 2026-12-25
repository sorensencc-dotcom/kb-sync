#!/usr/bin/env node
import { EVAL_CASES } from './cases.mjs';

function parseArgs(argv) {
  let caseFilter = null;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--case' && argv[i + 1]) caseFilter = argv[++i];
    else if (arg.startsWith('--case=')) caseFilter = arg.slice('--case='.length);
  }
  return { caseFilter, json };
}

const { caseFilter, json } = parseArgs(process.argv.slice(2));
const selected = caseFilter
  ? EVAL_CASES.filter((c) => c.id.toUpperCase() === caseFilter.toUpperCase())
  : EVAL_CASES;

if (selected.length === 0) {
  console.error(`Unknown eval case: ${caseFilter}`);
  process.exit(1);
}

const results = [];
for (const evalCase of selected) {
  const start = performance.now();
  try {
    await evalCase.run();
    results.push({
      id: evalCase.id,
      name: evalCase.name,
      target: evalCase.target,
      status: 'PASS',
      ms: Math.round(performance.now() - start),
    });
  } catch (err) {
    results.push({
      id: evalCase.id,
      name: evalCase.name,
      target: evalCase.target,
      status: 'FAIL',
      ms: Math.round(performance.now() - start),
      error: err?.message || String(err),
    });
  }
}

const passed = results.filter((r) => r.status === 'PASS').length;
const total = results.length;

if (json) {
  console.log(JSON.stringify({ passed, total, results }, null, 2));
} else {
  console.log('ID       | STATUS | MS   | EVAL                              | TARGET');
  console.log('---------|--------|------|-----------------------------------|----------------------------------------------');
  for (const r of results) {
    const id = r.id.padEnd(8);
    const status = r.status.padEnd(6);
    const ms = String(r.ms).padStart(4);
    const name = r.name.padEnd(33);
    console.log(`${id} | ${status} | ${ms} | ${name} | ${r.target}`);
    if (r.error) console.log(`         └─ ${r.error}`);
  }
  console.log(`\nSummary: ${passed}/${total} PASS`);
}

process.exit(passed === total ? 0 : 1);

#!/usr/bin/env node
import { FLEET_EVAL_CASES } from './cases.mjs';

function parseArgs(argv) {
  let caseFilter = null;
  let target = 'repo';
  let json = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') json = true;
    else if (arg === '--case' && argv[i + 1]) caseFilter = argv[++i];
    else if (arg.startsWith('--case=')) caseFilter = arg.slice('--case='.length);
    else if (arg === '--target' && argv[i + 1]) target = argv[++i];
    else if (arg.startsWith('--target=')) target = arg.slice('--target='.length);
  }
  return { caseFilter, target, json };
}

const { caseFilter, target, json } = parseArgs(process.argv.slice(2));
const selected = caseFilter
  ? FLEET_EVAL_CASES.filter((c) => c.id.toUpperCase() === caseFilter.toUpperCase())
  : FLEET_EVAL_CASES;

if (selected.length === 0) {
  console.error(`Unknown fleet eval case: ${caseFilter}`);
  process.exit(1);
}

const results = [];
for (const evalCase of selected) {
  const start = performance.now();
  try {
    await evalCase.run(target);
    results.push({
      id: evalCase.id,
      category: evalCase.category,
      name: evalCase.name,
      status: 'PASS',
      ms: Math.round(performance.now() - start),
    });
  } catch (err) {
    results.push({
      id: evalCase.id,
      category: evalCase.category,
      name: evalCase.name,
      status: 'FAIL',
      ms: Math.round(performance.now() - start),
      error: err?.message || String(err),
    });
  }
}

const passed = results.filter((r) => r.status === 'PASS').length;
const total = results.length;
const scorePct = total === 0 ? 0 : Math.round((passed / total) * 100);

if (json) {
  console.log(JSON.stringify({ target, passed, total, scorePct, results }, null, 2));
} else {
  console.log(`Target: ${target}\n`);
  console.log('ID     | STATUS | CAT           | EVAL');
  console.log('-------|--------|---------------|----------------------------------------------------------');
  for (const r of results) {
    console.log(`${r.id.padEnd(6)} | ${r.status.padEnd(6)} | ${r.category.padEnd(13)} | ${r.name}`);
    if (r.error) console.log(`       └─ ${r.error}`);
  }
  console.log(`\nScore: ${passed}/${total} (${scorePct}%)`);
}

process.exit(passed === total ? 0 : 1);

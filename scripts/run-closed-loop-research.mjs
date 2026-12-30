import * as fs from 'fs';
import * as path from 'path';
import { NOTEBOOK_TARGETS, resolveNotebookId, extractFrontmatterCategory } from '../core/targets.mjs';
import { replaceSandboxPack } from './nlm-pack-replace-gate.mjs';
import { assertLiveSandbox } from './notebooklm/sandbox-contract.mjs';
import { runClosedLoopResearch } from './run-closed-loop-research-v2.mjs';
import { writeFileAtomic } from '../core/atomic-write.mjs';
import { acquireLock } from '../modules/trm/storage/transaction-manager.mjs';

export { NOTEBOOK_TARGETS, resolveNotebookId, extractFrontmatterCategory };

const COLOR = { red: '\x1b[31m', yellow: '\x1b[33m', reset: '\x1b[0m' };
const TAG = '[TRM-CLOSED-LOOP]';

const logWarn = (msg) => console.log(`${COLOR.yellow}${TAG} [WARN]${COLOR.reset} ${msg}`);
const logError = (msg) => console.log(`${COLOR.red}${TAG} [ERROR]${COLOR.reset} ${msg}`);

async function run() {
  if (process.argv.includes('--sandbox-pack')) {
    if (process.env.NLM_REPLACE_GATE_LIVE !== '1') throw new Error('LIVE_SANDBOX_OPT_IN_REQUIRED');
    const args = process.argv.slice(2);
    const value = key => args.includes(key) ? args[args.indexOf(key) + 1] : undefined;
    const notebookId = value('--notebook');
    assertLiveSandbox(notebookId);
    const file = value('--sandbox-pack');
    if (!file || !path.isAbsolute(file)) throw new Error('SANDBOX_PACK_REQUIRED: absolute file path required');
    const oldSourceIds = args.flatMap((arg, index) => arg === '--owned-source-id' ? [args[index + 1]] : []);
    const receiptPath = `${file}.sources.json`;
    const result = await replaceSandboxPack({ notebookId, file, runId: value('--sandbox-run-id'), oldSourceIds, onUploaded: sourceId => {
      const lock = acquireLock(`${receiptPath}.lock`);
      try {
        const owned = fs.existsSync(receiptPath) ? JSON.parse(fs.readFileSync(receiptPath, 'utf8')) : [];
        writeFileAtomic(receiptPath, JSON.stringify([...owned, sourceId]));
      } finally {
        lock.release();
      }
    } });
    console.log(JSON.stringify(result));
    return;
  }

  logWarn('scripts/run-closed-loop-research.mjs is deprecated; delegating to scripts/run-closed-loop-research-v2.mjs.');
  const modeArg = process.argv.find((arg) => arg.startsWith('--mode='))?.split('=')[1]
    || (process.argv.includes('--mode') ? process.argv[process.argv.indexOf('--mode') + 1] : 'active');
  const dryRun = process.argv.includes('--dry-run');
  const results = await runClosedLoopResearch({ mode: modeArg, dryRun });
  console.log(JSON.stringify(results, null, 2));
}

run().catch(err => {
  logError(`Fatal run error: ${err.message}`);
  process.exit(1);
});

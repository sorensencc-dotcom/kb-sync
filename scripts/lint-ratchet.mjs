/**
 * Lint rules for patterns that were already common when the rule was added.
 * scripts/lint-baseline.json records how many times each file breaks each rule.
 * A file may not go above its count, and the count must drop when the file improves.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';

export const BASELINE_PATH = 'scripts/lint-baseline.json';
export const QUARANTINE_PATH = 'tests/quarantine.json';

function parse(filePath, content) {
  const kind = filePath.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  return ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, kind);
}

function calleeName(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  return '';
}

function violation(rule, code, filePath, sourceFile, node, text) {
  const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  return {
    rule,
    file: filePath,
    line: line + 1,
    col: character + 1,
    message: `[${code}] ${filePath}:${line + 1}:${character + 1}: ${text}`,
  };
}

const LOCK_CALL = /^(?:acquire\w*Lock\w*|update\w*Locked|with\w*Lock)$/;
const READ_CALL = /^(?:readFileSync|readFile|read\w*Json\w*|load\w+)$/;
const WRITE_CALL = /^(?:writeFileSync|writeFile|writeFileAtomic|atomicWriteJson|write\w*Json\w*)$/;

/**
 * Flags a write to a path that the same code also reads, when no lock is taken.
 * Read and write in one top-level function need a lock in that function. Read and
 * write in different functions need a lock somewhere in the file.
 */
export function checkUnlockedReadModifyWrite(filePath, content) {
  const sourceFile = parse(filePath, content);
  const locks = [];
  const reads = [];
  const writes = [];

  function walk(node, scope) {
    const inner = scope ?? (ts.isFunctionLike(node) ? node : null);
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      const target = node.arguments[0]?.getText(sourceFile);
      if (LOCK_CALL.test(name)) locks.push(inner);
      else if (target && READ_CALL.test(name)) reads.push({ target, scope: inner });
      else if (target && WRITE_CALL.test(name)) {
        // flag 'wx' only creates a file, so it cannot overwrite another writer.
        const createsOnly = node.arguments.slice(1).some((arg) => /flag:\s*['"]wx['"]/.test(arg.getText(sourceFile)));
        if (!createsOnly) writes.push({ target, scope: inner, node });
      }
    }
    ts.forEachChild(node, (child) => walk(child, inner));
  }
  walk(sourceFile, null);

  return writes
    .filter((write) => {
      const matching = reads.filter((read) => read.target === write.target);
      if (matching.length === 0) return false;
      if (matching.some((read) => read.scope === write.scope)) return !locks.includes(write.scope);
      return locks.length === 0;
    })
    .map((write) => violation('no-unlocked-read-modify-write', 'LINT_NO_UNLOCKED_READ_MODIFY_WRITE', filePath, sourceFile, write.node,
      `Reads and writes back '${write.target}' without a lock, so a second process loses its update. Use updateJsonLocked for JSON, or acquireLock(\`\${file}.lock\`) around the read and writeFileAtomic for text (both locks are in modules/trm/storage/transaction-manager.mjs).`));
}

const CAPTURE_CALL = /^(?:execSync|execFileSync|spawnSync|exec|execFile|execAsync|execFileAsync)$/;

/** Flags child-process calls that capture output with Node's 1 MiB default buffer. */
export function checkMissingMaxBuffer(filePath, content) {
  const sourceFile = parse(filePath, content);
  const violations = [];

  function capturesWithDefaultBuffer(node) {
    const callee = node.expression;
    // A bare name or child_process.x; `pattern.exec(text)` is a regular expression.
    const isChildProcess = ts.isIdentifier(callee)
      || (ts.isPropertyAccessExpression(callee) && /^(?:cp|childProcess|child_process)$/.test(callee.expression.getText(sourceFile)));
    if (!isChildProcess || !CAPTURE_CALL.test(calleeName(callee))) return false;

    const options = node.arguments.slice(1).find((arg) => ts.isObjectLiteralExpression(arg));
    if (!options) {
      // An options variable in the last position is out of sight for this rule.
      const optionsIndex = /^exec(?:Sync|Async)?$/.test(calleeName(callee)) ? 1 : 2;
      const candidate = node.arguments[optionsIndex];
      return !candidate || ts.isArrowFunction(candidate) || ts.isFunctionExpression(candidate);
    }
    return !options.properties.some((prop) => {
      if (ts.isSpreadAssignment(prop)) return true;
      const name = prop.name?.getText(sourceFile);
      if (name === 'maxBuffer') return true;
      return name === 'stdio' && ts.isPropertyAssignment(prop) && /^['"](?:inherit|ignore)['"]$/.test(prop.initializer.getText(sourceFile));
    });
  }

  function walk(node) {
    if (ts.isCallExpression(node) && capturesWithDefaultBuffer(node)) {
      violations.push(violation('no-default-max-buffer', 'LINT_NO_DEFAULT_MAX_BUFFER', filePath, sourceFile, node,
        `Output past Node's 1 MiB default kills the child with ENOBUFS, or reaches spawnSync callers truncated. Pass maxBuffer: CLI_MAX_BUFFER from core/spawn-cli.mjs, or use spawnResolvedCli, which sets it.`));
    }
    ts.forEachChild(node, walk);
  }
  walk(sourceFile);
  return violations;
}

const SPAWN_CALL = /^(?:execSync|execFileSync|spawnSync|spawn|exec|execFile|execAsync|execFileAsync)$/;

/** Flags child-process calls in production code that omit windowsHide: true (causes Windows console popups). */
export function checkMissingWindowsHide(filePath, content) {
  const sourceFile = parse(filePath, content);
  const violations = [];

  function omitsWindowsHide(node) {
    const callee = node.expression;
    const isChildProcess = ts.isIdentifier(callee)
      || (ts.isPropertyAccessExpression(callee) && /^(?:cp|childProcess|child_process)$/.test(callee.expression.getText(sourceFile)));
    if (!isChildProcess || !SPAWN_CALL.test(calleeName(callee))) return false;

    const options = node.arguments.slice(1).find((arg) => ts.isObjectLiteralExpression(arg));
    if (!options) {
      const optionsIndex = /^exec(?:Sync|Async)?$/.test(calleeName(callee)) ? 1 : 2;
      const candidate = node.arguments[optionsIndex];
      return !candidate || ts.isArrowFunction(candidate) || ts.isFunctionExpression(candidate);
    }
    return !options.properties.some((prop) => {
      if (ts.isSpreadAssignment(prop)) return true;
      const name = prop.name?.getText(sourceFile);
      return name === 'windowsHide' && ts.isPropertyAssignment(prop) && prop.initializer.getText(sourceFile) === 'true';
    });
  }

  function walk(node) {
    if (ts.isCallExpression(node) && omitsWindowsHide(node)) {
      violations.push(violation('no-missing-windows-hide', 'LINT_NO_MISSING_WINDOWS_HIDE', filePath, sourceFile, node,
        `Spawns a subprocess without windowsHide: true, which flashes a console window on Windows. Pass windowsHide: true or use spawnResolvedCli from core/spawn-cli.mjs.`));
    }
    ts.forEachChild(node, walk);
  }
  walk(sourceFile);
  return violations;
}

const TEST_FILE = /\.test\.(?:mjs|cjs|js|ts|sh|ps1)$|-verification\.ts$|(?:^|\/)tests\/(?:.*\/)?test[-_][^/]*\.(?:sh|ps1)$/;
const DISCOVERY_RUNNER = 'scripts/run-tests.mjs';

export const isTestFile = (file) => TEST_FILE.test(file) && !file.includes('/fixtures/');

/** Tracked files plus new ones git does not ignore, as repo-relative paths. */
export function listRepoFiles(repoRoot, dirs = []) {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', ...dirs], {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: CLI_MAX_BUFFER,
  }).split('\0').filter((file) => file && fs.existsSync(path.join(repoRoot, file)));
}

/** The commands CI runs: every workflow, plus each npm script a workflow reaches. */
function ciCommands(workflowSources, scripts) {
  const seen = new Set();
  const commands = [...workflowSources];
  for (let i = 0; i < commands.length; i++) {
    for (const [, name] of commands[i].matchAll(/npm (?:run )?(?:-s |--silent )?([\w:-]+)/g)) {
      if (seen.has(name) || !scripts[name]) continue;
      seen.add(name);
      commands.push(scripts[name]);
    }
  }
  return commands.join('\n');
}

/** ciCommands for the workflows and package.json of a repo on disk. */
export function readCiCommands(repoRoot) {
  const workflowsDir = path.join(repoRoot, '.github', 'workflows');
  const workflows = fs.readdirSync(workflowsDir).map((name) => fs.readFileSync(path.join(workflowsDir, name), 'utf8'));
  return ciCommands(workflows, JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts);
}

/**
 * Flags test files CI never runs. The discovery runner picks up every file that no
 * other command names, so with it in CI only quarantined files are left.
 */
export function checkUnreachedTests(testPaths, workflowSources, scripts, quarantine = {}) {
  const commands = ciCommands(workflowSources, scripts);
  const runsDiscovery = commands.split('\n').some((line) => line.includes(DISCOVERY_RUNNER) && !line.includes('--windows-only'));
  const runsWindows = commands.includes(`${DISCOVERY_RUNNER} --windows-only`);
  const isReached = (file) => {
    if (commands.includes(file)) return true;
    if (file in (quarantine.windowsOnly ?? {})) return runsWindows;
    return runsDiscovery && !(file in (quarantine.quarantined ?? {}));
  };
  return testPaths
    .filter((file) => isTestFile(file) && !isReached(file))
    .map((file) => ({
      rule: 'no-unreached-tests',
      file,
      message: `[LINT_NO_UNREACHED_TEST] ${file}: CI never runs this test. Fix it and delete its ${QUARANTINE_PATH} entry, or add it to a package.json script that test:all runs: test:invariants for node:test files, test:vitest for vitest files.`,
    }));
}

function stripShellComments(text) {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.replace(/(^|\s)#.*$/, '$1'))
    .join('\n');
}

function commandSegments(text) {
  return stripShellComments(text)
    .split(/\r?\n|&&|\|\||[;|]/)
    .map((segment) => segment.trim().replace(/^(?:-\s+)?run:\s*/, '').trim())
    .filter(Boolean);
}

function hasCaseFilter(args) {
  return /(?:^|\s)--case(?:=|\s|$)/.test(args);
}

function isFullEvalCommand(segment) {
  const match = segment.match(/^node\s+(?:--[\w=-]+\s+)*(?:\.\/)?evals\/run-evals\.mjs(?:\s+(.*))?$/);
  if (!match) return false;
  return !hasCaseFilter(match[1] ?? '');
}

function reachesFullEval(entryCommands, scripts) {
  const seen = new Set();
  const queue = [...entryCommands];
  for (let i = 0; i < queue.length; i++) {
    for (const segment of commandSegments(queue[i])) {
      if (isFullEvalCommand(segment)) return true;
      const npmRun = segment.match(/^npm\s+(?:(?:-s|--silent)\s+)?run(?:-script)?\s+(?:(?:-s|--silent)\s+)?([\w:-]+)(.*)$/)
        ?? segment.match(/^npm\s+(?:(?:-s|--silent)\s+)?(test)(.*)$/);
      if (!npmRun) continue;
      const [, name, rest = ''] = npmRun;
      if (hasCaseFilter(rest)) continue;
      for (const hook of [name, `pre${name}`, `post${name}`]) {
        if (!seen.has(hook) && typeof scripts[hook] === 'string') {
          seen.add(hook);
          queue.push(scripts[hook]);
        }
      }
    }
  }
  return false;
}

/**
 * Flags the eval harness (eval:kbs) if it no longer runs the full suite or is
 * disconnected from either .github/workflows/test-suite.yml or test:all.
 * Follows npm run chains as well as pre<name> / post<name> lifecycle hooks.
 */
export function checkEvalHarnessReached(workflowText, scripts = {}) {
  const fix = 'Connect npm run eval:kbs to a package.json script that both test:all and .github/workflows/test-suite.yml run.';
  const violations = [];
  const evalScript = scripts?.['eval:kbs'];
  if (typeof evalScript !== 'string' || !commandSegments(evalScript).some(isFullEvalCommand)) {
    violations.push({
      rule: 'no-unreached-eval',
      file: 'package.json',
      message: `[LINT_NO_UNREACHED_EVAL] package.json: scripts.eval:kbs must run evals/run-evals.mjs without --case. ${fix}`,
    });
  }
  if (!reachesFullEval([workflowText], scripts)) {
    violations.push({
      rule: 'no-unreached-eval',
      file: '.github/workflows/test-suite.yml',
      message: `[LINT_NO_UNREACHED_EVAL] .github/workflows/test-suite.yml: CI does not reach the full eval runner. ${fix}`,
    });
  }
  if (typeof scripts?.['test:all'] !== 'string' || !reachesFullEval(['npm run test:all'], scripts)) {
    violations.push({
      rule: 'no-unreached-eval',
      file: 'package.json',
      message: `[LINT_NO_UNREACHED_EVAL] package.json: test:all does not reach the full eval runner. ${fix}`,
    });
  }
  return violations;
}

/** Flags a lint code the rule table does not list, and a listed code no rule reports. */
export function checkRuleTable(tablePath, tableText, ruleSources) {
  const codes = (text) => new Set(text.match(/\bLINT_[A-Z_]+\b/g) ?? []);
  const listed = codes(tableText);
  const reported = codes(ruleSources.join('\n'));
  const report = (code, text) => ({ rule: 'rule-table-mismatch', file: tablePath, message: `[LINT_RULE_TABLE_MISMATCH] ${tablePath}: ${code} ${text}` });
  return [
    ...[...reported].filter((code) => !listed.has(code)).map((code) => report(code, 'is enforced but not listed. Add a row that says what to do instead.')),
    ...[...listed].filter((code) => !reported.has(code)).map((code) => report(code, 'is listed but no rule reports it. Delete the row or restore the rule.')),
  ];
}

/** Compares violations with the baseline and returns only what the change must fix. */
export function applyBaseline(violations, baseline, { requireTight = false, toKey = (file) => file } = {}) {
  const groups = new Map();
  for (const v of violations) {
    const id = `${v.rule}\0${toKey(v.file)}`;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(v);
  }

  const failures = [];
  for (const [id, found] of groups) {
    const [rule, file] = id.split('\0');
    const allowed = baseline[rule]?.[file] ?? 0;
    if (found.length <= allowed) continue;
    for (const v of found) {
      failures.push(allowed === 0 ? v : { ...v, message: `${v.message} (${file} has ${found.length}; its baseline is ${allowed}, so the change added ${found.length - allowed}.)` });
    }
  }

  if (requireTight) {
    for (const [rule, files] of Object.entries(baseline)) {
      for (const [file, allowed] of Object.entries(files)) {
        const count = groups.get(`${rule}\0${file}`)?.length ?? 0;
        if (count >= allowed) continue;
        failures.push({
          rule: 'stale-lint-baseline',
          file: BASELINE_PATH,
          message: `[LINT_STALE_BASELINE] ${BASELINE_PATH}: '${rule}' allows ${allowed} in ${file}, which now has ${count}. ${count === 0 ? 'Delete the entry' : `Lower it to ${count}`} so the old pattern cannot return.`,
        });
      }
    }
  }
  return failures;
}

/** Flags additions or count increases in the no-unreached-tests baseline relative to the base branch. */
export function checkUnreachedTestBaselineShrinks(currentBaseline, baseBaseline) {
  const current = currentBaseline?.['no-unreached-tests'] ?? {};
  const base = baseBaseline?.['no-unreached-tests'] ?? {};
  const violations = [];

  for (const [file, count] of Object.entries(current)) {
    const prev = base[file] ?? 0;
    if (count > prev) {
      const detail = prev === 0
        ? `was added to 'no-unreached-tests' (count ${count})`
        : `raised 'no-unreached-tests' from ${prev} to ${count}`;
      violations.push({
        rule: 'unreached-test-baseline-grew',
        file: BASELINE_PATH,
        message: `[LINT_UNREACHED_TEST_BASELINE_GREW] ${BASELINE_PATH}: ${file} ${detail}. Wire the test into a package.json script that both test:all and CI run instead of adding it to the baseline.`,
      });
    }
  }
  return violations;
}

/** Flags a rule whose total rose above the base branch. Totals let a file be renamed. */
export function checkBaselineShrinks(currentBaseline, baseBaseline) {
  const total = (files) => Object.values(files).reduce((sum, count) => sum + count, 0);
  return Object.entries(currentBaseline)
    .filter(([rule, files]) => baseBaseline[rule] && total(files) > total(baseBaseline[rule]))
    .map(([rule, files]) => ({
      rule: 'baseline-grew',
      file: BASELINE_PATH,
      message: `[LINT_BASELINE_GREW] ${BASELINE_PATH}: the change raised '${rule}' from ${total(baseBaseline[rule])} to ${total(files)}. Fix the new case instead of allowing it.`,
    }));
}

function runGit(repoRoot, args) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: CLI_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function commitExists(repoRoot, ref) {
  try {
    runGit(repoRoot, ['cat-file', '-e', `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

function resolveBaseCommit(repoRoot, env) {
  if (env.GITHUB_ACTIONS === 'true') {
    if (!env.GITHUB_EVENT_PATH) {
      return { error: 'GITHUB_EVENT_PATH is not set in GitHub Actions.' };
    }
    let event;
    try {
      event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
    } catch (err) {
      return { error: `Failed to read GITHUB_EVENT_PATH (${env.GITHUB_EVENT_PATH}): ${err.message}` };
    }
    let sha = event.pull_request?.base?.sha ?? event.before;
    if (!sha || typeof sha !== 'string') {
      return { error: 'GitHub event payload has neither pull_request.base.sha nor before.' };
    }
    if (!event.pull_request && /^0+$/.test(sha)) {
      try {
        return { ref: runGit(repoRoot, ['rev-parse', '--verify', 'HEAD^1']) };
      } catch (err) {
        return { error: `Push before SHA is all zeros and HEAD^1 is unavailable: ${err.message}` };
      }
    }
    if (commitExists(repoRoot, sha)) return { ref: sha };

    try {
      runGit(repoRoot, ['fetch', '--no-tags', '--depth=1', 'origin', sha]);
      if (commitExists(repoRoot, sha)) return { ref: sha };
    } catch {
      // Fall back to fetching the base branch below.
    }

    // On a push to main, the branch tip is the commit under test, so a branch
    // fallback that resolves to HEAD would compare the baseline with itself.
    const branch = env.GITHUB_BASE_REF || 'main';
    let head = null;
    try {
      head = runGit(repoRoot, ['rev-parse', 'HEAD']);
    } catch {
      // No HEAD: any fetched branch tip is a real base.
    }
    try {
      runGit(repoRoot, ['fetch', '--no-tags', '--depth=1', 'origin', branch]);
      for (const candidate of ['FETCH_HEAD', `origin/${branch}`]) {
        if (!commitExists(repoRoot, candidate)) continue;
        const ref = runGit(repoRoot, ['rev-parse', candidate]);
        if (ref === head) {
          return { error: `Could not fetch base commit ${sha}, and branch ${branch} resolves to the commit under test (${ref}), so there is nothing to compare against.` };
        }
        return { ref };
      }
    } catch {
      // Report error below.
    }
    return { error: `Could not fetch base commit ${sha} or branch ${branch} from origin.` };
  }

  for (const candidate of ['origin/main', 'main']) {
    if (!commitExists(repoRoot, candidate)) continue;
    try {
      return { ref: runGit(repoRoot, ['merge-base', 'HEAD', candidate]) };
    } catch {
      // Try next fallback candidate.
    }
  }
  if (commitExists(repoRoot, 'HEAD')) return { ref: 'HEAD' };
  return { error: 'Could not determine base commit (neither origin/main, main, nor HEAD exists).' };
}

/** Loads scripts/lint-baseline.json from the base branch commit. */
export function loadBaseBaseline(repoRoot, { env = process.env } = {}) {
  const resolved = resolveBaseCommit(repoRoot, env);
  if (resolved.error) return resolved;
  const { ref } = resolved;
  if (!commitExists(repoRoot, ref)) {
    return { error: `Base commit ${ref} does not exist locally.` };
  }
  try {
    runGit(repoRoot, ['cat-file', '-e', `${ref}:${BASELINE_PATH}`]);
  } catch {
    return { baseline: {}, ref };
  }
  try {
    const raw = runGit(repoRoot, ['show', `${ref}:${BASELINE_PATH}`]);
    return { baseline: JSON.parse(raw), ref };
  } catch (err) {
    return { error: `Failed to read ${BASELINE_PATH} from base commit ${ref}: ${err.message}` };
  }
}

export function toRepoKey(repoRoot) {
  return (file) => path.relative(repoRoot, path.resolve(repoRoot, file)).split(path.sep).join('/');
}

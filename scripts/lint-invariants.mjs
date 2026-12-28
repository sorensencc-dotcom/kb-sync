#!/usr/bin/env node
/**
 * AST Invariant Linter for kb-sync.
 * Enforces structural invariants to make repeated mistakes impossible:
 *   1. no-shell-true: Banning shell: true in child_process calls (DEP0190 & injection).
 *   2. no-unlocked-state-rmw: Banning raw writes to state files without locks.
 *   3. no-inline-atomic-write: Banning hand-rolled temp-file + rename outside core/atomic-write.mjs.
 *   4. no-inline-retired-check: Banning inline retired-notebook status checks outside core/notebook-manifest.mjs.
 *   5. no-inline-sync-sleep: Banning Atomics.wait and Date.now() busy-wait loops outside core/sleep.mjs.
 *   6. no-inline-pid-probe: Banning inline process.kill(pid, 0) liveness probes outside core/pid-lock.mjs.
 *   7. no-inline-win-spawn: Banning inline ComSpec wrappers and bare 'bash' spawns outside core/spawn-cli.mjs.
 *   8. no-unreferenced-pack-exports: Flagging named exports of scripts/consolidate-pack.mjs unreferenced in other JS/TS/MJS files.
 *   9. no-tracked-generated-wiki-stubs: Banning committed generated dot-pages and offline-template wiki stubs.
 *  10. no-inline-wiki-vocabulary: Banning copies of the wiki category and status lists outside modules/wiki/frontmatter.mjs.
 * Rules with a per-file baseline live in scripts/lint-ratchet.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { builtinModules } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { BASELINE_PATH, QUARANTINE_PATH, applyBaseline, checkBaselineShrinks, checkEvalHarnessReached, checkUnlockedReadModifyWrite, checkMissingMaxBuffer, checkMissingWindowsHide, checkRuleTable, checkUnreachedTests, checkUnreachedTestBaselineShrinks, listRepoFiles, loadBaseBaseline, toRepoKey } from './lint-ratchet.mjs';
import { CLI_MAX_BUFFER } from '../core/spawn-cli.mjs';
import { ALLOWED_CATEGORIES, ALLOWED_STATUSES } from '../modules/wiki/frontmatter.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const PROTECTED_STATE_FILES = new Set([
  '.nlm-quarantine.json',
  'quarantine.json',
  '.sync-status.json',
  'sync-status.json',
  '.nlm-sync.lock',
  'watchlist.json',
]);

const EXEMPT_STATE_FILES = new Set([
  'transaction-manager.mjs',
  'pid-lock.mjs',
  'queue.mjs',
]);

const ATOMIC_WRITE_MODULE = 'core/atomic-write.mjs';
const NOTEBOOK_MANIFEST_MODULE = 'core/notebook-manifest.mjs';
const RETIRED_SWEEP_STATUS = 'EXCLUDED_' + 'RETIRED';
const SLEEP_MODULE = 'core/sleep.mjs';
const PID_LOCK_MODULE = 'core/pid-lock.mjs';
const SPAWN_CLI_MODULE = 'core/spawn-cli.mjs';
const WIKI_VOCABULARY_MODULE = 'modules/wiki/frontmatter.mjs';
const PACK_CONSOLIDATOR_MODULE = 'scripts/consolidate-pack.mjs';

function toRepoPath(filePath) {
  return path.relative(REPO_ROOT, path.resolve(REPO_ROOT, filePath)).split(path.sep).join('/');
}

export function lintSourceFile(filePath, content) {
  const violations = [];
  const fileName = path.basename(filePath);
  const isTest = /(?:^|[\\/])tests[\\/]|\.test\.[a-z]+$/i.test(filePath);
  const isExemptStateModule = EXEMPT_STATE_FILES.has(fileName);

  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
  );

  function walk(node) {
    if (ts.isCallExpression(node)) {
      checkChildProcessCall(node, sourceFile, filePath, violations);
      if (!isTest && !isExemptStateModule) {
        checkRawStateWrite(node, sourceFile, filePath, violations);
      }
    }
    ts.forEachChild(node, walk);
  }

  walk(sourceFile);
  if (!isTest) checkInlineAtomicWrite(sourceFile, filePath, violations);
  if (!isTest) checkInlineRetiredCheck(sourceFile, filePath, violations);
  if (!isTest) checkInlineSyncSleep(sourceFile, filePath, violations);
  if (!isTest) checkInlinePidProbe(sourceFile, filePath, violations);
  if (!isTest) checkInlineWinSpawn(sourceFile, filePath, violations);
  if (!isTest) checkInlineWikiVocabulary(sourceFile, filePath, violations);
  if (!isTest) checkPrivateTsApi(sourceFile, filePath, violations);
  return violations;
}

function checkPrivateTsApi(sourceFile, filePath, violations) {
  function visit(node) {
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'parseDiagnostics') {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      violations.push({
        rule: 'no-private-ts-api',
        file: filePath,
        line: line + 1,
        col: character + 1,
        message: `[LINT_NO_PRIVATE_TS_API] ${filePath}:${line + 1}:${character + 1}: Avoid private TypeScript AST property 'parseDiagnostics'; use public ts.transpileModule diagnostics instead.`,
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
}

function checkInlineRetiredCheck(sourceFile, filePath, violations) {
  const repoPath = toRepoPath(filePath);
  if (repoPath === NOTEBOOK_MANIFEST_MODULE) return;

  function visit(node) {
    if (ts.isStringLiteral(node) && node.text === RETIRED_SWEEP_STATUS) {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      violations.push({
        rule: 'no-inline-retired-check',
        file: filePath,
        line: line + 1,
        col: character + 1,
        message: `[LINT_NO_INLINE_RETIRED_CHECK] ${filePath}:${line + 1}:${character + 1}: Inline retired-notebook check. Use isRetiredNotebook / retiredNotebookIds from ${NOTEBOOK_MANIFEST_MODULE}.`,
      });
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

function checkInlineWikiVocabulary(sourceFile, filePath, violations) {
  if (toRepoPath(filePath) === WIKI_VOCABULARY_MODULE) return;

  const copiesVocabulary = (values) => values.length >= 3 &&
    [ALLOWED_CATEGORIES, ALLOWED_STATUSES].some((vocabulary) => values.every((value) => vocabulary.has(value)));

  function visit(node) {
    let copied = false;
    if (ts.isArrayLiteralExpression(node)) {
      copied = node.elements.every((element) => ts.isStringLiteral(element)) && copiesVocabulary(node.elements.map((element) => element.text));
    } else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      // A prompt that spells the list out as "a" | "b" | "c".
      copied = (node.text.match(/"[\w-]+"(?:\s*\|\s*"[\w-]+")+/g) ?? [])
        .some((union) => copiesVocabulary(union.split('|').map((value) => value.trim().slice(1, -1))));
    }
    if (copied) {
      const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
      violations.push({
        rule: 'no-inline-wiki-vocabulary',
        file: filePath,
        line: line + 1,
        col: character + 1,
        message: `[LINT_NO_INLINE_WIKI_VOCABULARY] ${filePath}:${line + 1}:${character + 1}: Copy of the wiki category or status list. Import ALLOWED_CATEGORIES, ALLOWED_STATUSES, SYNTHESIS_CATEGORIES or SYNTHESIS_STATUSES from ${WIKI_VOCABULARY_MODULE} (promptUnion renders them for a prompt); copies miss new values.`,
      });
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

function checkInlineAtomicWrite(sourceFile, filePath, violations) {
  const repoPath = toRepoPath(filePath);
  if (repoPath === ATOMIC_WRITE_MODULE) return;

  function visitScope(scope) {
    const written = new Set();
    function walk(node) {
      if (node !== scope && ts.isFunctionLike(node)) {
        visitScope(node);
        return;
      }
      if (ts.isCallExpression(node) && node.arguments.length > 0) {
        const name = node.expression.getText(sourceFile).replace(/^(?:fs|fsp|fs\.promises|promises)\./, '');
        const target = node.arguments[0].getText(sourceFile);
        if (/^(?:writeFileSync|writeFile|copyFileSync|copyFile)$/.test(name)) {
          written.add(target);
        } else if (/^(?:renameSync|rename)$/.test(name) && written.has(target)) {
          const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
          violations.push({
            rule: 'no-inline-atomic-write',
            file: filePath,
            line: line + 1,
            col: character + 1,
            message: `[LINT_NO_INLINE_ATOMIC_WRITE] ${filePath}:${line + 1}:${character + 1}: Hand-rolled temp-file + rename. Use writeFileAtomic from ${ATOMIC_WRITE_MODULE}; inline copies drift (fixed '.tmp' names that clobber concurrent writers, no Windows EPERM/EBUSY rename retry).`,
          });
        }
      }
      ts.forEachChild(node, walk);
    }
    walk(scope);
  }

  visitScope(sourceFile);
}

function checkInlineSyncSleep(sourceFile, filePath, violations) {
  const repoPath = toRepoPath(filePath);
  if (repoPath === SLEEP_MODULE) return;

  function report(node) {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push({
      rule: 'no-inline-sync-sleep',
      file: filePath,
      line: line + 1,
      col: character + 1,
      message: `[LINT_NO_INLINE_SYNC_SLEEP] ${filePath}:${line + 1}:${character + 1}: Use sleepSync from ${SLEEP_MODULE}; busy-wait loops burn CPU and copies drift.`,
    });
  }

  function unwrap(node) {
    let current = node;
    while (current && ts.isParenthesizedExpression(current)) current = current.expression;
    return current;
  }

  function propertyNameText(node) {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    if (ts.isElementAccessExpression(node)) {
      const arg = unwrap(node.argumentExpression);
      if (arg && ts.isStringLiteral(arg)) return arg.text;
    }
    return undefined;
  }

  // Copies of the Atomics object are not violations; a later wait call is.
  function isAtomicsObject(node, aliases) {
    const value = unwrap(node);
    if (!value) return false;
    if (ts.isIdentifier(value)) return value.text === 'Atomics' || aliases.has(value.text);
    if (ts.isPropertyAccessExpression(value) || ts.isElementAccessExpression(value)) {
      const object = unwrap(value.expression);
      if (!object || !ts.isIdentifier(object)) return false;
      if (object.text !== 'globalThis' && object.text !== 'global') return false;
      return propertyNameText(value) === 'Atomics';
    }
    return false;
  }

  function isWaitAccess(node, aliases) {
    const value = unwrap(node);
    if (!value || (!ts.isPropertyAccessExpression(value) && !ts.isElementAccessExpression(value))) return false;
    return propertyNameText(value) === 'wait' && isAtomicsObject(value.expression, aliases);
  }

  function isEmptyLoopBody(statement) {
    return ts.isEmptyStatement(statement) ||
      (ts.isBlock(statement) && statement.statements.length === 0);
  }

  function textHasDateNow(node) {
    return !!node && node.getText(sourceFile).includes('Date.now()');
  }

  function isSpinLoop(node) {
    const isLoop = ts.isWhileStatement(node) || ts.isDoStatement(node) ||
      ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node);
    if (!isLoop || !isEmptyLoopBody(node.statement)) return false;
    // for(;;); and for(;;){} are spins even without Date.now().
    if (ts.isForStatement(node) && !node.initializer && !node.condition && !node.incrementor) return true;
    if (ts.isWhileStatement(node) || ts.isDoStatement(node)) return textHasDateNow(node.expression);
    if (ts.isForStatement(node)) {
      return textHasDateNow(node.initializer) || textHasDateNow(node.condition) || textHasDateNow(node.incrementor);
    }
    return textHasDateNow(node.initializer) || textHasDateNow(node.expression);
  }

  function rememberBinding(name, kind, nextAliases, nextWaits) {
    if (kind === 'alias') {
      nextAliases.add(name);
      nextWaits.delete(name);
    } else if (kind === 'wait') {
      nextWaits.add(name);
      nextAliases.delete(name);
    } else {
      nextAliases.delete(name);
      nextWaits.delete(name);
    }
  }

  function bindingKind(initializer, aliases) {
    if (initializer && isAtomicsObject(initializer, aliases)) return 'alias';
    if (initializer && isWaitAccess(initializer, aliases)) return 'wait';
    return 'other';
  }

  function isWaitBindingName(element) {
    const prop = element.propertyName ?? element.name;
    return (ts.isIdentifier(prop) || ts.isStringLiteral(prop)) && prop.text === 'wait';
  }

  function applyVariableDeclaration(decl, aliases, nextAliases, nextWaits) {
    if (ts.isIdentifier(decl.name)) {
      rememberBinding(decl.name.text, bindingKind(decl.initializer, aliases), nextAliases, nextWaits);
      return;
    }
    if (!ts.isObjectBindingPattern(decl.name)) return;
    const fromAtomics = !!(decl.initializer && isAtomicsObject(decl.initializer, aliases));
    for (const element of decl.name.elements) {
      if (!ts.isBindingElement(element) || !ts.isIdentifier(element.name)) continue;
      const kind = fromAtomics && isWaitBindingName(element) ? 'wait' : 'other';
      rememberBinding(element.name.text, kind, nextAliases, nextWaits);
    }
  }

  function applyAssignment(expression, aliases, nextAliases, nextWaits) {
    const value = unwrap(expression);
    if (!ts.isBinaryExpression(value) || value.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return;
    if (!ts.isIdentifier(value.left)) return;
    rememberBinding(value.left.text, bindingKind(value.right, aliases), nextAliases, nextWaits);
  }

  function bindingsAfterStatement(statement, aliases, waits) {
    const nextAliases = new Set(aliases);
    const nextWaits = new Set(waits);
    if (ts.isVariableStatement(statement)) {
      let lookAliases = aliases;
      for (const decl of statement.declarationList.declarations) {
        applyVariableDeclaration(decl, lookAliases, nextAliases, nextWaits);
        lookAliases = nextAliases;
      }
    } else if (ts.isExpressionStatement(statement)) {
      applyAssignment(statement.expression, aliases, nextAliases, nextWaits);
    }
    return { aliases: nextAliases, waits: nextWaits };
  }

  function walkList(statements, aliases, waits) {
    let currentAliases = aliases;
    let currentWaits = waits;
    for (const statement of statements) {
      walk(statement, currentAliases, currentWaits);
      const next = bindingsAfterStatement(statement, currentAliases, currentWaits);
      currentAliases = next.aliases;
      currentWaits = next.waits;
    }
  }

  function walk(node, aliases, waits) {
    if (ts.isCallExpression(node)) {
      const callee = unwrap(node.expression);
      if (isWaitAccess(callee, aliases) || (callee && ts.isIdentifier(callee) && waits.has(callee.text))) {
        report(node);
      }
    }
    if (isSpinLoop(node)) report(node);

    if (ts.isBlock(node) || ts.isSourceFile(node) || ts.isModuleBlock(node)) {
      walkList(node.statements, aliases, waits);
      return;
    }
    if (ts.isCaseClause(node)) {
      walk(node.expression, aliases, waits);
      walkList(node.statements, aliases, waits);
      return;
    }
    if (ts.isDefaultClause(node)) {
      walkList(node.statements, aliases, waits);
      return;
    }
    ts.forEachChild(node, (child) => walk(child, aliases, waits));
  }

  walk(sourceFile, new Set(), new Set());
}

function checkInlinePidProbe(sourceFile, filePath, violations) {
  const repoPath = toRepoPath(filePath);
  if (repoPath === PID_LOCK_MODULE) return;

  function unwrap(node) {
    let current = node;
    while (current && ts.isParenthesizedExpression(current)) current = current.expression;
    return current;
  }

  function propertyNameText(node) {
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    if (ts.isElementAccessExpression(node)) {
      const arg = unwrap(node.argumentExpression);
      if (arg && ts.isStringLiteral(arg)) return arg.text;
    }
    return undefined;
  }

  function isNumericZero(node) {
    const value = unwrap(node);
    return !!value && ts.isNumericLiteral(value) && Number(value.text) === 0;
  }

  function visit(node) {
    if (ts.isCallExpression(node) && node.arguments.length >= 2) {
      const callee = unwrap(node.expression);
      const isKillAccess = callee &&
        (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee)) &&
        propertyNameText(callee) === 'kill';
      if (isKillAccess && isNumericZero(node.arguments[1])) {
        const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        violations.push({
          rule: 'no-inline-pid-probe',
          file: filePath,
          line: line + 1,
          col: character + 1,
          message: `[LINT_NO_INLINE_PID_PROBE] ${filePath}:${line + 1}:${character + 1}: Use isPidAlive from ${PID_LOCK_MODULE}; inline process.kill(pid, 0) probes drift (a bare catch reads EPERM, a live process, as dead — fixed in #167).`,
        });
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

function checkInlineWinSpawn(sourceFile, filePath, violations) {
  const repoPath = toRepoPath(filePath);
  if (repoPath === SPAWN_CLI_MODULE) return;

  const COMSPEC_NAMES = new Set(['ComSpec', 'COMSPEC']);
  const SPAWN_NAME = /(?:spawnSync|execFileSync|execFile|spawn)(?:Async)?$/;

  function unwrap(node) {
    let current = node;
    while (current && ts.isParenthesizedExpression(current)) current = current.expression;
    return current;
  }

  function report(node) {
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push({
      rule: 'no-inline-win-spawn',
      file: filePath,
      line: line + 1,
      col: character + 1,
      message: `[LINT_NO_INLINE_WIN_SPAWN] ${filePath}:${line + 1}:${character + 1}: Use spawnResolvedCli from ${SPAWN_CLI_MODULE} (and resolveBashExecutable for bash); inline Windows spawn wrappers missed the #214 shebang fix.`,
    });
  }

  function calleeName(node) {
    const callee = unwrap(node);
    if (!callee) return undefined;
    if (ts.isIdentifier(callee)) return callee.text;
    if (ts.isPropertyAccessExpression(callee)) return callee.name.text;
    if (ts.isElementAccessExpression(callee)) {
      const arg = unwrap(callee.argumentExpression);
      if (arg && ts.isStringLiteral(arg)) return arg.text;
    }
    return undefined;
  }

  function visit(node) {
    if (ts.isPropertyAccessExpression(node) && COMSPEC_NAMES.has(node.name.text)) {
      report(node);
    } else if (ts.isElementAccessExpression(node)) {
      const arg = unwrap(node.argumentExpression);
      if (arg && ts.isStringLiteral(arg) && COMSPEC_NAMES.has(arg.text)) report(node);
    }
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression);
      const first = node.arguments.length > 0 ? unwrap(node.arguments[0]) : undefined;
      if (name && SPAWN_NAME.test(name) && first && ts.isStringLiteral(first) && (first.text === 'bash' || first.text === 'bash.exe')) {
        report(node);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

function checkChildProcessCall(node, sourceFile, filePath, violations) {
  const callText = node.expression.getText(sourceFile);
  const isProcessCall = /\b(?:spawn|spawnSync|exec|execFile|execFileSync|execFileAsync|spawnAsync)\b/.test(callText);
  if (!isProcessCall) return;

  for (const arg of node.arguments) {
    if (ts.isObjectLiteralExpression(arg)) {
      for (const prop of arg.properties) {
        if (ts.isPropertyAssignment(prop) && prop.name.getText(sourceFile) === 'shell') {
          const valText = prop.initializer.getText(sourceFile);
          if (valText !== 'false') {
            const { line, character } = sourceFile.getLineAndCharacterOfPosition(prop.getStart(sourceFile));
            violations.push({
              rule: 'no-shell-true',
              file: filePath,
              line: line + 1,
              col: character + 1,
              message: `[LINT_NO_SHELL_TRUE] ${filePath}:${line + 1}:${character + 1}: Avoid 'shell: true' in child_process calls. Use spawnResolvedCli or pass argv arrays directly to prevent Windows DEP0190 and command injection hazards.`,
            });
          }
        }
      }
    }
  }
}

function checkRawStateWrite(node, sourceFile, filePath, violations) {
  const callText = node.expression.getText(sourceFile);
  const isFsWrite = /\b(?:fs\.writeFileSync|fs\.writeFile|fsPromises\.writeFile|promises\.writeFile)\b/.test(callText) ||
    /^(?:writeFileSync|writeFile)$/.test(callText);
  if (!isFsWrite || node.arguments.length === 0) return;

  const firstArg = node.arguments[0];
  const argText = firstArg.getText(sourceFile);

  const matched = [];
  for (const stateName of PROTECTED_STATE_FILES) {
    if (argText.includes(stateName)) {
      matched.push(stateName);
    }
  }
  if (matched.length === 0) return;

  // Pick the most specific match (longest string) to avoid duplicate hits on substrings
  matched.sort((a, b) => b.length - a.length);
  const stateName = matched[0];

  const { line, character } = sourceFile.getLineAndCharacterOfPosition(firstArg.getStart(sourceFile));
  violations.push({
    rule: 'no-unlocked-state-rmw',
    file: filePath,
    line: line + 1,
    col: character + 1,
    message: `[LINT_NO_UNLOCKED_STATE_RMW] ${filePath}:${line + 1}:${character + 1}: Raw write to state file '${stateName}'. Use updateJsonLocked from modules/trm/storage/transaction-manager.mjs or core/pid-lock.mjs to prevent dual-process lost updates.`,
  });
}

/** Violations of the rules that scripts/lint-baseline.json ratchets, before the baseline is applied. */
export function lintRatchetedFiles(filePaths) {
  const violations = [];
  for (const file of filePaths) {
    const content = fs.readFileSync(file, 'utf8');
    violations.push(...checkMissingMaxBuffer(file, content));
    if (/(?:^|[\\/])tests[\\/]|\.test\.[a-z]+$/i.test(file)) continue;
    violations.push(...checkUnlockedReadModifyWrite(file, content));
    violations.push(...checkMissingWindowsHide(file, content));
  }
  return violations;
}

/** Every ratcheted violation in the repo: per-file rules plus the ones that need the whole tree. */
export function collectRatchetedViolations(repoRoot = REPO_ROOT, files = collectDefaultFiles(repoRoot)) {
  const testPaths = listRepoFiles(repoRoot, ['tests', 'modules', 'scripts']);
  const readJson = (file) => JSON.parse(fs.readFileSync(path.join(repoRoot, file), 'utf8'));
  const quarantine = fs.existsSync(path.join(repoRoot, QUARANTINE_PATH)) ? readJson(QUARANTINE_PATH) : {};
  const workflowsDir = path.join(repoRoot, '.github', 'workflows');
  const workflows = fs.readdirSync(workflowsDir).map((name) => fs.readFileSync(path.join(workflowsDir, name), 'utf8'));
  const { scripts } = readJson('package.json');
  const testFiles = [];
  collectRecursive(path.join(repoRoot, 'tests'), testFiles);
  return [...lintRatchetedFiles([...files, ...testFiles]), ...checkUnreachedTests(testPaths, workflows, scripts, quarantine)];
}

export function lintFiles(filePaths) {
  const allViolations = [];
  for (const file of filePaths) {
    try {
      const content = fs.readFileSync(file, 'utf8');
      const fileViolations = lintSourceFile(file, content);
      allViolations.push(...fileViolations);
    } catch (err) {
      console.error(`Error reading ${file}: ${err.message}`);
    }
  }
  return allViolations;
}

export function collectDefaultFiles(repoRoot = REPO_ROOT) {
  const files = [];
  const scanDirs = ['scripts', 'modules', 'core'];

  for (const entry of fs.readdirSync(repoRoot, { withFileTypes: true })) {
    if (entry.isFile() && /\.(?:mjs|ts|js|cjs)$/.test(entry.name)) files.push(path.join(repoRoot, entry.name));
  }
  for (const dir of scanDirs) {
    const fullDir = path.join(repoRoot, dir);
    if (!fs.existsSync(fullDir)) continue;
    collectRecursive(fullDir, files);
  }
  return files;
}

function collectRecursive(dir, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.git') {
        collectRecursive(full, out);
      }
    } else if (/\.(?:mjs|ts|js|cjs)$/.test(entry.name)) {
      out.push(full);
    }
  }
}

export function checkImmutableStagingChanges(diffNameStatusOutput) {
  const violations = [];
  for (const rawLine of String(diffNameStatusOutput || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const [status, ...rest] = line.split(/\s+/);
    const filePath = rest.join(' ').replace(/\\/g, '/');
    if (filePath.startsWith('_kb-sync-staging/') && /^[MD]/i.test(status)) {
      violations.push({
        rule: 'immutable-staging',
        file: filePath,
        message: `[LINT_IMMUTABLE_STAGING] ${filePath}: Staging is immutable (${status}). Add new stagings instead of modifying or deleting existing ones.`,
      });
    }
  }
  return violations;
}

const GENERATED_WIKI_DOT_PAGE_RE = /(?:^|\/)wiki\/kb-sync\/wiki\/\.[^/]+\.md$/;

// Optional suffix for the temp file core/atomic-write.mjs writes next to its
// target (`<file>.tmp-<pid>-<uuid>`); an interrupted write leaves it behind.
const ATOMIC_TMP_SUFFIX = '(?:\\.tmp-[^/]+)?';

const RUNTIME_STATE_PATTERNS = [
  new RegExp(
    `(?:^|/)\\.(?:sync-status|wiki-sync-status|wiki-sync-receipt|autoheal-receipt|repair-manifest|autoheal-report|drift-report|validation-report|pipeline-state|nightly-dag-state|performance-report|coverage-report|cross-repo-drift-report|nlm-quarantine)\\.json${ATOMIC_TMP_SUFFIX}$`,
  ),
  new RegExp(`(?:^|/)drift-triage-report\\.json${ATOMIC_TMP_SUFFIX}$`),
  /\.lock$/,
  /(?:^|\/)(?:\.kb_cache|_kb-sync-staging|_status-feed|\.autoheal-backups)\//,
  GENERATED_WIKI_DOT_PAGE_RE,
];

// Parse one `git diff --name-status` line. Fields are tab-separated; renames
// and copies (R<score>/C<score>) carry source and destination paths.
function parseNameStatusLine(rawLine) {
  const line = rawLine.replace(/\r$/, '');
  if (!line.trim()) return null;
  const fields = line.includes('\t') ? line.split('\t') : line.trim().split(/\s+/);
  const [status, ...paths] = fields;
  return { status: status.trim(), paths: paths.map((p) => p.replace(/\\/g, '/')) };
}

export function checkRuntimeStateStaging(diffNameStatusOutput) {
  const violations = [];
  for (const rawLine of String(diffNameStatusOutput || '').split(/\n/)) {
    const entry = parseNameStatusLine(rawLine);
    if (!entry) continue;
    const { status, paths } = entry;
    if (/^D/i.test(status)) continue;
    // For a rename or copy, the destination is what lands in the commit.
    const filePath = paths[paths.length - 1];
    if (!filePath) continue;
    if (RUNTIME_STATE_PATTERNS.some((re) => re.test(filePath))) {
      violations.push({
        rule: 'no-staged-runtime-state',
        file: filePath,
        message: `[LINT_NO_STAGED_RUNTIME_STATE] ${filePath}: Runtime state files must not be committed (${status}). Route to .kb_cache/ or gitignore it.`,
      });
    }
  }
  return violations;
}

export function checkTrackedGeneratedWikiStubs(trackedPaths, readFile) {
  const violations = [];
  for (const rawPath of trackedPaths || []) {
    const filePath = String(rawPath || '').replace(/\\/g, '/');
    if (!filePath) continue;
    if (GENERATED_WIKI_DOT_PAGE_RE.test(filePath)) {
      violations.push({
        rule: 'no-tracked-generated-wiki-stubs',
        file: filePath,
        message: `[LINT_NO_TRACKED_GENERATED_WIKI_STUB] ${filePath}: Generated offline-template stubs must not be committed; delete the file and let the pipeline regenerate it locally (gitignored).`,
      });
      continue;
    }
    if (filePath.startsWith('wiki/') && filePath.endsWith('.md') && typeof readFile === 'function') {
      const content = readFile(filePath);
      if (
        typeof content === 'string' &&
        /^Offline draft template for/m.test(content) &&
        content.includes('Synthesized via OfflineTemplateProvider')
      ) {
        violations.push({
          rule: 'no-tracked-generated-wiki-stubs',
          file: filePath,
          message: `[LINT_NO_TRACKED_GENERATED_WIKI_STUB] ${filePath}: Generated offline-template stubs must not be committed; delete the file and let the pipeline regenerate it locally (gitignored).`,
        });
      }
    }
  }
  return violations;
}

export function checkRepoTrackedGeneratedWikiStubs(repoRoot = REPO_ROOT) {
  const raw = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  const trackedPaths = raw.split('\0').filter(Boolean);
  return checkTrackedGeneratedWikiStubs(trackedPaths, (relPath) => {
    const fullPath = path.join(repoRoot, relPath);
    if (!fs.existsSync(fullPath)) return '';
    return fs.readFileSync(fullPath, 'utf8');
  });
}

export function checkDuplicateNotebookTargets(categoriesData, manifestData = null) {
  const violations = [];

  if (categoriesData && categoriesData.categories && typeof categoriesData.categories === 'object') {
    const byTarget = new Map();
    for (const [key, entry] of Object.entries(categoriesData.categories)) {
      const target = entry && typeof entry.target === 'string' ? entry.target.trim() : '';
      if (!target) continue;
      if (!byTarget.has(target)) byTarget.set(target, []);
      byTarget.get(target).push(key);
    }
    for (const [target, keys] of byTarget.entries()) {
      if (keys.length > 1) {
        violations.push({
          rule: 'no-duplicate-notebook-targets',
          file: 'core/categories.json',
          message: `[LINT_DUPLICATE_NOTEBOOK_TARGET] core/categories.json: Target UUID '${target}' is mapped to multiple categories (${keys.join(', ')}).`,
        });
      }
    }
  }

  if (manifestData && manifestData.clusters && typeof manifestData.clusters === 'object') {
    const byUuid = new Map();
    for (const [clusterKey, cluster] of Object.entries(manifestData.clusters)) {
      for (const nb of (cluster && Array.isArray(cluster.notebooks) ? cluster.notebooks : [])) {
        const uuid = nb && typeof nb.uuid === 'string' ? nb.uuid.trim() : '';
        if (!uuid) continue;
        if (!byUuid.has(uuid)) byUuid.set(uuid, []);
        byUuid.get(uuid).push(`${clusterKey}:${nb.key || 'unknown'}`);
      }
    }
    for (const [uuid, owners] of byUuid.entries()) {
      if (owners.length > 1) {
        violations.push({
          rule: 'no-duplicate-notebook-targets',
          file: 'state/knowledge-plane-notebooks.json',
          message: `[LINT_DUPLICATE_NOTEBOOK_TARGET] state/knowledge-plane-notebooks.json: Notebook UUID '${uuid}' is duplicated across (${owners.join(', ')}).`,
        });
      }
    }
  }

  return violations;
}

export function checkUnreferencedPackExports(exportNames, otherFileContents) {
  const violations = [];
  const contents = otherFileContents instanceof Map
    ? [...otherFileContents.values()]
    : Array.isArray(otherFileContents)
      ? otherFileContents
      : [];

  for (const name of exportNames || []) {
    if (!name || typeof name !== 'string') continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`);
    const referenced = contents.some((text) => typeof text === 'string' && re.test(text));
    if (!referenced) {
      violations.push({
        rule: 'no-unreferenced-pack-exports',
        file: PACK_CONSOLIDATOR_MODULE,
        message: `[LINT_NO_UNREFERENCED_PACK_EXPORT] ${PACK_CONSOLIDATOR_MODULE}: Export '${name}' is not referenced in any other .mjs/.ts/.js file. Wire it into consolidatePacks or delete it; unwired gates drift (see dead validateResearchFrontmatter from #235).`,
      });
    }
  }
  return violations;
}

const PACK_EXPORT_SCAN_EXCLUDES = new Set([
  PACK_CONSOLIDATOR_MODULE,
  'scripts/lint-invariants.mjs',
  'tests/lint-invariants.test.mjs',
]);

export function checkRepoUnreferencedPackExports(repoRoot = REPO_ROOT) {
  const packPath = path.join(repoRoot, PACK_CONSOLIDATOR_MODULE);
  if (!fs.existsSync(packPath)) return [];
  const packSource = fs.readFileSync(packPath, 'utf8');
  const exportNames = [
    ...packSource.matchAll(/^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/gm),
  ].map((m) => m[1]);

  const otherContents = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.(?:mjs|ts|js)$/.test(entry.name)) {
        const rel = path.relative(repoRoot, full).replace(/\\/g, '/');
        if (!PACK_EXPORT_SCAN_EXCLUDES.has(rel)) {
          otherContents.push(fs.readFileSync(full, 'utf8'));
        }
      }
    }
  }
  walk(repoRoot);
  return checkUnreferencedPackExports(exportNames, otherContents);
}

export function checkUndeclaredImports(filePath, content, declaredPackages) {
  const rel = toRepoPath(filePath);
  if (rel.startsWith('modules/wiki/_ds/') || rel.startsWith('tests/fixtures/')) return [];
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
    filePath.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
  );
  const builtins = new Set(builtinModules);
  const violations = [];

  function checkSpecifier(specifier, node) {
    if (!specifier || specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || specifier.startsWith('#')) return;
    const pkg = specifier.startsWith('@')
      ? specifier.split('/').slice(0, 2).join('/')
      : specifier.split('/')[0];
    if (builtins.has(pkg) || declaredPackages.has(pkg)) return;
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    violations.push({
      rule: 'no-undeclared-imports',
      file: filePath,
      line: line + 1,
      col: character + 1,
      message: `[LINT_NO_UNDECLARED_IMPORT] ${filePath}:${line + 1}:${character + 1}: Package '${pkg}' is imported but not declared in package.json.`,
    });
  }

  function walk(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpecifier(node.moduleSpecifier.text, node.moduleSpecifier);
    } else if (ts.isCallExpression(node)) {
      const expr = node.expression;
      const isRequire = ts.isIdentifier(expr) && expr.text === 'require';
      const isDynImport = expr.kind === ts.SyntaxKind.ImportKeyword;
      if ((isRequire || isDynImport) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
        checkSpecifier(node.arguments[0].text, node.arguments[0]);
      }
    }
    ts.forEachChild(node, walk);
  }
  walk(sourceFile);
  return violations;
}

export function checkRepoUndeclaredImports(repoRoot = REPO_ROOT, files = collectDefaultFiles(repoRoot)) {
  const pkgPath = path.join(repoRoot, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const declared = new Set([
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.optionalDependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
    ...Object.keys(pkg.peerDependencies || {}),
  ]);
  const violations = [];
  for (const file of files) {
    try {
      violations.push(...checkUndeclaredImports(file, fs.readFileSync(file, 'utf8'), declared));
    } catch {}
  }
  return violations;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(__filename)) {
  const args = process.argv.slice(2);
  if (args.includes('--check-staging')) {
    const diffOut = execFileSync('git', ['diff', '--cached', '--name-status'], {
      maxBuffer: CLI_MAX_BUFFER,
      cwd: REPO_ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    const stagingViolations = [
      ...checkImmutableStagingChanges(diffOut),
      ...checkRuntimeStateStaging(diffOut),
    ];
    if (stagingViolations.length > 0) {
      for (const v of stagingViolations) console.error(v.message);
      process.exit(1);
    }
    console.log('PASS: No immutable staging or runtime-state modifications staged.');
    process.exit(0);
  }

  const targetFiles = args.length > 0
    ? args.map((p) => path.resolve(p))
    : collectDefaultFiles();

  const violations = lintFiles(targetFiles);
  const baseline = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, BASELINE_PATH), 'utf8'));
  violations.push(...applyBaseline(args.length === 0 ? collectRatchetedViolations(REPO_ROOT, targetFiles) : lintRatchetedFiles(targetFiles), baseline, {
    requireTight: args.length === 0,
    toKey: toRepoKey(REPO_ROOT),
  }));
  if (args.length === 0) {
    const categoriesPath = path.join(REPO_ROOT, 'core', 'categories.json');
    const manifestPath = path.join(REPO_ROOT, 'state', 'knowledge-plane-notebooks.json');
    const categoriesData = fs.existsSync(categoriesPath) ? JSON.parse(fs.readFileSync(categoriesPath, 'utf8')) : null;
    const manifestData = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
    violations.push(...checkDuplicateNotebookTargets(categoriesData, manifestData));
    violations.push(...checkRepoTrackedGeneratedWikiStubs(REPO_ROOT));
    violations.push(...checkRepoUnreferencedPackExports(REPO_ROOT));
    const ciWorkflowPath = path.join(REPO_ROOT, '.github', 'workflows', 'test-suite.yml');
    // A missing workflow reads as empty, so checkEvalHarnessReached reports LINT_NO_UNREACHED_EVAL instead of the lint crashing.
    const ciWorkflowText = fs.existsSync(ciWorkflowPath) ? fs.readFileSync(ciWorkflowPath, 'utf8') : '';
    const { scripts: pkgScripts = {} } = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));
    violations.push(...checkEvalHarnessReached(ciWorkflowText, pkgScripts));
    violations.push(...checkRepoUndeclaredImports(REPO_ROOT, targetFiles));
    const baseResult = loadBaseBaseline(REPO_ROOT);
    if (baseResult.error) {
      violations.push({
        rule: 'unreached-test-baseline-grew',
        file: BASELINE_PATH,
        message: `[LINT_UNREACHED_TEST_BASELINE_GREW] ${BASELINE_PATH}: Unable to determine base baseline to verify 'no-unreached-tests' did not grow: ${baseResult.error}`,
      });
    } else {
      violations.push(...checkUnreachedTestBaselineShrinks(baseline, baseResult.baseline), ...checkBaselineShrinks(baseline, baseResult.baseline));
    }
    const ruleSources = ['lint-invariants.mjs', 'lint-ratchet.mjs'].map((name) => fs.readFileSync(path.join(__dirname, name), 'utf8'));
    violations.push(...checkRuleTable('CLAUDE.md', fs.readFileSync(path.join(REPO_ROOT, 'CLAUDE.md'), 'utf8'), ruleSources));
  }
  if (violations.length > 0) {
    console.error(`\n=== INVARIANT LINT FAILURES (${violations.length}) ===`);
    for (const v of violations) {
      console.error(v.message);
    }
    console.error('\nFix the violations above before committing.\n');
    process.exit(1);
  } else {
    console.log(`PASS: All ${targetFiles.length} files conform to repo invariants.`);
    process.exit(0);
  }
}

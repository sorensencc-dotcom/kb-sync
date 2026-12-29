import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const ENV_ROOT = path.join(__dirname, 'env');

function resolvePaths(target) {
  if (target === 'env') {
    return {
      systemPrompt: path.join(ENV_ROOT, 'system-prompt.md'),
      claudeMd: path.join(ENV_ROOT, 'CLAUDE.md'),
      agentsMd: path.join(ENV_ROOT, 'AGENTS.md'),
      testingRule: path.join(ENV_ROOT, 'rules', 'kb-sync-testing.md'),
      visualSkillMd: path.join(ENV_ROOT, 'skills', 'html-visual-verify', 'SKILL.md'),
      visualRenderTs: path.join(ENV_ROOT, 'skills', 'html-visual-verify', 'render-quality.ts'),
      sessionSettings: path.join(ENV_ROOT, 'hooks', 'session-start-settings.json'),
      guardTestCommand: path.join(ENV_ROOT, 'hooks', 'guard-test-command.mjs'),
      guardRootWrites: path.join(ENV_ROOT, 'hooks', 'guard-root-writes.mjs'),
      guardSecrets: path.join(ENV_ROOT, 'hooks', 'guard-secrets.mjs'),
      interceptGrep: path.join(ENV_ROOT, 'hooks', 'intercept-grep.js'),
      skillLocationGate: path.join(ENV_ROOT, 'hooks', 'skill-location-gate.js'),
      sessionLengthLib: path.join(ENV_ROOT, 'hooks', 'session-length-lib.js'),
    };
  }
  return {
    systemPrompt: path.join(ENV_ROOT, 'system-prompt.md'),
    claudeMd: path.join(REPO_ROOT, 'CLAUDE.md'),
    agentsMd: path.join('C:\\dev', 'AGENTS.md'),
    testingRule: path.join(REPO_ROOT, '.agents', 'rules', 'kb-sync-testing.md'),
    visualSkillMd: path.join(REPO_ROOT, 'skills', 'html-visual-verify', 'SKILL.md'),
    visualRenderTs: path.join(REPO_ROOT, 'skills', 'html-visual-verify', 'src', 'render-quality.ts'),
    sessionSettings: path.join(REPO_ROOT, '.claude', 'settings.json'),
    guardTestCommand: path.join('C:\\dev', '.agents', 'hooks', 'guard-test-command.mjs'),
    guardRootWrites: path.join('C:\\dev', '.agents', 'hooks', 'guard-root-writes.mjs'),
    guardSecrets: path.join('C:\\dev', '.agents', 'hooks', 'guard-secrets.mjs'),
    interceptGrep: path.join(process.env.USERPROFILE || 'C:\\Users\\soren', '.claude', 'hooks', 'intercept-grep.js'),
    skillLocationGate: path.join(process.env.USERPROFILE || 'C:\\Users\\soren', '.claude', 'hooks', 'skill-location-gate.js'),
    sessionLengthLib: path.join(process.env.USERPROFILE || 'C:\\Users\\soren', '.claude', 'hooks', 'session-length-lib.js'),
  };
}

function runHook(scriptPath, stdinPayload) {
  const res = spawnSync(process.execPath, [scriptPath], {
    input: typeof stdinPayload === 'string' ? stdinPayload : JSON.stringify(stdinPayload),
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true,
  });
  const stdout = (res.stdout || '').trim();
  const stderr = (res.stderr || '').trim();
  let json = null;
  if (stdout) {
    try {
      json = JSON.parse(stdout);
    } catch {
      // leave null
    }
  }
  return { status: res.status, stdout, stderr, json };
}

export const FLEET_EVAL_CASES = [
  {
    id: 'FF-01',
    category: 'hooks',
    name: 'intercept-grep: fail-closed, trail msg, extensionless files',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.interceptGrep), `Missing hook: ${p.interceptGrep}`);

      // 1. Malformed JSON should NOT silently fail open with exit 0 & empty stdout
      const malformed = runHook(p.interceptGrep, '{bad-json');
      assert.ok(
        malformed.status !== 0 || malformed.json?.hookSpecificOutput?.permissionDecision === 'deny',
        'Malformed hook input failed open silently instead of denying/failing closed',
      );

      // 2. Broad grep denial must reference `trail` (not stale `graft`)
      const broad = runHook(p.interceptGrep, { tool_input: { command: 'rg -n "foo" C:\\dev\\kb-sync' } });
      assert.equal(broad.json?.hookSpecificOutput?.permissionDecision, 'deny', 'Broad rg should be denied');
      const fullOut = `${broad.stdout}\n${broad.stderr}`;
      assert.ok(!/\bgraft\b/i.test(fullOut), 'Denial still references stale `graft` instead of `trail`');
      assert.match(fullOut, /\btrail\b/i, 'Denial should guide agent to `trail`');

      // 3. Single-file search on extensionless config files (Makefile, Dockerfile) should be allowed
      const makefile = runHook(p.interceptGrep, { tool_input: { command: 'rg "build" Makefile' } });
      assert.notEqual(
        makefile.json?.hookSpecificOutput?.permissionDecision,
        'deny',
        'Single-file search on Makefile should not be blocked',
      );
    },
  },
  {
    id: 'FF-02',
    category: 'hooks',
    name: 'skill-location-gate: fail-closed & Antigravity tool names',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.skillLocationGate), `Missing hook: ${p.skillLocationGate}`);

      // 1. Malformed JSON must not fail open silently
      const malformed = runHook(p.skillLocationGate, '{not-json');
      assert.ok(
        malformed.status !== 0 || malformed.json?.hookSpecificOutput?.permissionDecision === 'deny',
        'Malformed hook input failed open silently',
      );

      // 2. Must block Antigravity write_file / edit_file targeting skill.json outside toolforge/skills/
      const antigravityWrite = runHook(p.skillLocationGate, {
        tool_name: 'write_file',
        tool_input: { Path: 'C:\\dev\\kb-sync\\skills\\foo\\skill.json' },
      });
      assert.equal(
        antigravityWrite.json?.hookSpecificOutput?.permissionDecision,
        'deny',
        'write_file targeting skill.json outside toolforge/skills/ was not blocked',
      );
    },
  },
  {
    id: 'FF-03',
    category: 'hooks',
    name: 'guard-test-command: node --test, try-block, casing',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.guardTestCommand), `Missing hook: ${p.guardTestCommand}`);

      // 1. Bare `node --test` without timeout must be denied
      const nodeTest = runHook(p.guardTestCommand, {
        toolCall: { args: { CommandLine: 'node --test tests/run-tests.test.mjs' } },
      });
      assert.equal(nodeTest.json?.decision, 'deny', 'Bare `node --test` without timeout was allowed');

      // 2. PowerShell `try { npm test } finally { Pop-Location }` without timeout must be denied
      const pwshTry = runHook(p.guardTestCommand, {
        toolCall: { args: { CommandLine: 'Push-Location C:\\dev\\kb-sync; try { npm test } finally { Pop-Location }' } },
      });
      assert.equal(pwshTry.json?.decision, 'deny', 'PowerShell try-wrapped `npm test` bypassed timeout guard');

      // 3. Lowercase `c:\\dev` in `node --test` must be denied
      const lowerDrive = runHook(p.guardTestCommand, {
        toolCall: { args: { CommandLine: 'node --test --test-timeout=10000 c:\\dev\\kb-sync\\tests\\foo.test.mjs' } },
      });
      assert.equal(lowerDrive.json?.decision, 'deny', 'Lowercase c:\\dev in `node --test` was allowed');
    },
  },
  {
    id: 'FF-04',
    category: 'hooks',
    name: 'guard-root-writes: .worktrees ROADMAP.md & staging guard',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.guardRootWrites), `Missing hook: ${p.guardRootWrites}`);

      // 1. Block ROADMAP.md inside C:\dev\.worktrees\...
      const wtRoadmap = runHook(p.guardRootWrites, {
        toolCall: { args: { Path: 'C:\\dev\\.worktrees\\some-branch\\ROADMAP.md' } },
      });
      assert.equal(wtRoadmap.json?.decision, 'deny', 'ROADMAP.md inside .worktrees/ was allowed');
    },
  },
  {
    id: 'FF-05',
    category: 'skills',
    name: 'html-visual-verify: SKILL.md exists with contract & CLI',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.visualSkillMd), `Missing skill doc: ${p.visualSkillMd}`);
      const content = fs.readFileSync(p.visualSkillMd, 'utf8');
      assert.match(content, /^---\r?\n[\s\S]*?name:\s*html-visual-verify/m, 'Missing YAML frontmatter with name');
      assert.match(content, /render-quality\.ts/, 'SKILL.md must document render-quality.ts CLI');
      assert.match(content, /verifyRender/, 'SKILL.md must document verifyRender API');
      assert.match(content, /minNonBackgroundFraction|blank/, 'SKILL.md must document blank threshold / exit behavior');
    },
  },
  {
    id: 'FF-06',
    category: 'tools',
    name: 'render-quality.ts: Windows import.meta.url CLI entrypoint',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.visualRenderTs), `Missing tool: ${p.visualRenderTs}`);
      const src = fs.readFileSync(p.visualRenderTs, 'utf8');
      assert.ok(
        !src.includes('new URL(import.meta.url).pathname'),
        'Uses broken `new URL(import.meta.url).pathname` on Windows instead of `fileURLToPath(import.meta.url)`',
      );
      assert.match(src, /fileURLToPath\(import\.meta\.url\)/, 'Must use fileURLToPath(import.meta.url)');
    },
  },
  {
    id: 'FF-07',
    category: 'claude-md',
    name: 'kb-sync CLAUDE.md: test split, sandbox EPERM, lock module',
    async run(target) {
      const p = resolvePaths(target);
      const content = fs.readFileSync(p.claudeMd, 'utf8');
      assert.match(content, /vitest/i, 'CLAUDE.md must document node --test vs vitest/tsx runner split');
      assert.match(content, /EPERM|AppContainer|sandbox/i, 'CLAUDE.md must document Windows AppContainer EPERM/sandbox limits');
      assert.match(content, /transaction-manager\.mjs/, 'CLAUDE.md must name modules/trm/storage/transaction-manager.mjs for updateJsonLocked');
      assert.match(content, /kb-sync-testing\.md/, 'CLAUDE.md must point to .agents/rules/kb-sync-testing.md');
    },
  },
  {
    id: 'FF-08',
    category: 'agents-md',
    name: 'AGENTS.md: PowerShell try-chain, windowsHide, BypassSandbox',
    async run(target) {
      const p = resolvePaths(target);
      const content = fs.readFileSync(p.agentsMd, 'utf8');
      assert.match(content, /try\s*\{[\s\S]*finally[\s\S]*&&|ParserError/i, 'AGENTS.md must warn against `try { ... } finally { ... } &&` in PowerShell');
      assert.match(content, /windowsHide:\s*true|GIT_TERMINAL_PROMPT=0/, 'AGENTS.md must document windowsHide: true / GIT_TERMINAL_PROMPT=0');
      assert.match(content, /Push-Location/, 'AGENTS.md must document self-contained Push-Location pattern');
    },
  },
  {
    id: 'FF-09',
    category: 'hooks',
    name: 'kb-sync SessionStart hook: GIT_TERMINAL_PROMPT=0 & fail-safe',
    async run(target) {
      const p = resolvePaths(target);
      const raw = fs.readFileSync(p.sessionSettings, 'utf8');
      const parsed = JSON.parse(raw);
      const cmd = parsed?.hooks?.SessionStart?.[0]?.hooks?.[0]?.command || '';
      assert.match(cmd, /GIT_TERMINAL_PROMPT=0/, 'SessionStart git fetch must set GIT_TERMINAL_PROMPT=0 to prevent auth prompt hangs');
    },
  },
  {
    id: 'FF-10',
    category: 'system-prompt',
    name: 'system-prompt.md: search, CI-fix, sandbox, accuracy rules',
    async run(target) {
      const p = resolvePaths(target);
      const content = fs.readFileSync(p.systemPrompt, 'utf8');
      assert.match(content, /trail|scoped/i, 'System prompt must enforce scoped search / trail over broad grep');
      assert.match(content, /gh run view --log-failed|failing.*logs/i, 'System prompt must require reading failing CI logs first');
      assert.match(content, /BypassSandbox|sandbox/i, 'System prompt must prohibit retrying denied BypassSandbox');
      assert.match(content, /observed|verify/i, 'System prompt must enforce final-answer accuracy from observed output');
    },
  },
  {
    id: 'FF-11',
    category: 'hooks',
    name: 'session-length-lib: incremental transcript cache avoids O(N) re-parse',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.sessionLengthLib), `Missing hook helper: ${p.sessionLengthLib}`);
      const src = fs.readFileSync(p.sessionLengthLib, 'utf8');
      // Must not unconditionally JSON.parse every line of the entire transcript on every call
      assert.match(
        src,
        /statSync|cache|offset|prevSize/i,
        'session-length-lib.js re-reads and JSON.parses the entire transcript on every tool call (causing 678 timeouts)',
      );

      const require = createRequire(import.meta.url);
      const lib = require(p.sessionLengthLib);
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff11-'));
      try {
        const transcriptPath = path.join(tmpDir, 'transcript.jsonl');
        const lines = [];
        const base = Date.parse('2026-12-28T00:00:00Z');
        for (let i = 0; i < 200; i += 1) {
          lines.push(JSON.stringify({ timestamp: new Date(base + i * 60000).toISOString(), payload: 'x'.repeat(2048) }));
        }
        fs.writeFileSync(transcriptPath, `${lines.join('\n')}\n`, 'utf8');
        const sessionId = `ff11-test-${Date.now()}`;
        const t1 = lib.sessionTiming({ session_id: sessionId, transcript_path: transcriptPath }, base + 200 * 60000);
        assert.equal(t1.fromTranscript, true);
        assert.ok(t1.activeMs > 0);
        const t2 = lib.sessionTiming({ session_id: sessionId, transcript_path: transcriptPath }, base + 200 * 60000);
        assert.equal(t2.activeMs, t1.activeMs);
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  },
  {
    id: 'FF-12',
    category: 'hooks',
    name: 'guard-secrets: fail-closed on malformed hook input',
    async run(target) {
      const p = resolvePaths(target);
      assert.ok(fs.existsSync(p.guardSecrets), `Missing hook: ${p.guardSecrets}`);
      const malformed = runHook(p.guardSecrets, '{bad-json');
      assert.equal(malformed.json?.decision, 'deny', 'guard-secrets.mjs failed open on malformed JSON input');
    },
  },
  {
    id: 'FF-13',
    category: 'hooks',
    name: 'hook latency SLA: all PreToolUse hooks complete under 500ms',
    async run(target) {
      const p = resolvePaths(target);
      const probes = [
        [p.guardTestCommand, { toolCall: { args: { CommandLine: 'git status' } } }],
        [p.guardRootWrites, { toolCall: { args: { Path: 'C:\\dev\\kb-sync\\README.md' } } }],
        [p.guardSecrets, { toolCall: { args: { Path: 'C:\\dev\\kb-sync\\.env.example' } } }],
        [p.interceptGrep, { tool_input: { command: 'rg "foo" package.json' } }],
        [p.skillLocationGate, { tool_name: 'write_file', tool_input: { Path: 'C:\\dev\\kb-sync\\README.md' } }],
      ];
      for (const [hookPath, payload] of probes) {
        const t0 = performance.now();
        const res = runHook(hookPath, payload);
        const ms = Math.round(performance.now() - t0);
        assert.equal(res.status, 0, `${path.basename(hookPath)} exited ${res.status} on benign input`);
        assert.ok(ms < 500, `${path.basename(hookPath)} took ${ms}ms (>= 500ms SLA)`);
      }
    },
  },
];

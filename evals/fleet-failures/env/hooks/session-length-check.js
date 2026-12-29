#!/usr/bin/env node
// Hard gate for the CLAUDE.md session-length rule. A reminder alone did not
// stop long autonomous runs (2026-08-14, 2026-10-03), so past THRESHOLD_MS of
// ACTIVE time this hook DENIES tool calls that start or extend long work:
// subagent dispatch, resuming subagents, skills, and full test-suite runs.
// Read/Write/Edit/Grep and ordinary Bash stay allowed so the handoff (ledger,
// STATUS.md, commit) can still be written. Every other tool call past the
// threshold gets the periodic reminder, as before.
//
// The user lifts the gate by typing a prompt that starts with "continue"
// (session-length-unlock.js); that grants UNLOCK_GRANT_MS more active time,
// after which the gate closes again.
//
// Subagent tool calls (hook input carries agent_id) are never gated, so a
// subagent already running when the threshold passes can finish its task.
'use strict';

const fs = require('fs');
const { readStdinJson, timerFile, readNumber, sessionTiming } = require('./session-length-lib.js');

const THRESHOLD_MS = 2.5 * 60 * 60 * 1000; // 2.5 hours of ACTIVE time
const UNLOCK_GRANT_MS = 60 * 60 * 1000; // each "continue" buys 1 more active hour
const WARN_INTERVAL_MS = 30 * 60 * 1000; // re-warn every 30 minutes after threshold

const GATED_TOOLS = new Set([
  'Agent',
  'Task',
  'SendMessage',
  'Skill',
  'spawn_subagent',
  'workflow',
]);
const LONG_BASH_TOOLS = new Set(['Bash', 'PowerShell', 'run_terminal_command']);
const LONG_BASH = /\b(npm\s+(run\s+)?test(:\S+)?|node\s+--test|npx\s+(vitest|jest|playwright))\b/;

function isGated(hookInput) {
  if (hookInput.agent_id || hookInput.agentId) return false;
  const tool = hookInput.tool_name || hookInput.toolName;
  if (GATED_TOOLS.has(tool)) return true;
  if (LONG_BASH_TOOLS.has(tool)) {
    const command = String(
      hookInput.tool_input?.command ?? hookInput.toolInput?.command ?? ''
    );
    return LONG_BASH.test(command);
  }
  return false;
}

readStdinJson((hookInput) => {
  const now = Date.now();
  const timing = sessionTiming(hookInput, now);
  const unlockedAt = readNumber(timerFile(timing.sessionId, '.unlocked'));
  const limitMs = unlockedAt === null ? THRESHOLD_MS : Math.max(THRESHOLD_MS, unlockedAt + UNLOCK_GRANT_MS);
  if (timing.activeMs < limitMs) process.exit(0);

  const activeH = (timing.activeMs / 3600000).toFixed(1);
  const spanH = (timing.spanMs / 3600000).toFixed(1);
  const basis = timing.fromTranscript
    ? `~${activeH}h of active work (over a ${spanH}h wall-clock span; idle gaps excluded)`
    : `${activeH}h elapsed (wall-clock; transcript timing unavailable)`;

  if (isGated(hookInput)) {
    process.stdout.write(JSON.stringify({
      systemMessage: `Session gate: ~${activeH}h active. Blocked ${hookInput.tool_name}. Type "continue" to allow 1 more hour.`,
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `SESSION LENGTH GATE: this session has ${basis}, past the CLAUDE.md handoff point. New subagent dispatches, skills, and full test runs are blocked. Do not try to work around this with other tools. Stop now: write the handoff (progress ledger, STATUS.md, memory note, commit) and tell the user where to resume. Only the user can lift the gate, by typing a message that starts with "continue".`,
      },
    }));
    return;
  }

  const warnFile = timerFile(timing.sessionId, '.warned');
  const lastWarn = readNumber(warnFile) ?? 0;
  if (now - lastWarn < WARN_INTERVAL_MS) process.exit(0);
  fs.writeFileSync(warnFile, String(now));
  process.stdout.write(JSON.stringify({
    systemMessage: `Session at ~${activeH}h active work. Gate is closed for dispatches and test runs.`,
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      additionalContext: `SESSION LENGTH: ${basis}. This is a stop signal, not information to report and continue past. Finish the current step, write the handoff, and stop.`,
    },
  }));
});

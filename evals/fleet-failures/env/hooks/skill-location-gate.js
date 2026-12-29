#!/usr/bin/env node
/**
 * Skill-location governance hook
 * Blocks Claude Code Write/Edit tool calls targeting skill.json outside toolforge/skills/
 *
 * Hook fires on PreToolUse. If tool is Write or Edit and path contains skill.json,
 * check location. If not in C:\dev\toolforge\skills\{name}\, block with clear message.
 */

const fs = require('fs');
const path = require('path');

// Read hook input from stdin
let input = '';
process.stdin.setEncoding('utf-8');
process.stdin.on('data', chunk => { input += chunk; });
process.stdin.on('end', () => {
  try {
    const hookData = JSON.parse(input || '{}');
    const params = hookData.tool_input || hookData.toolInput || hookData.tool?.input || {};
    const toolName = String(
      hookData.tool_name || hookData.toolName || hookData.tool?.name || ''
    );
    const filePath =
      params.file_path || params.filePath || params.path || params.Path || params.TargetFile || params.AbsolutePath || '';

    const isEditTool = /^(Write|Edit|MultiEdit|search_replace|write|write_file|edit_file|write_to_file|replace_file_content|multi_replace_file_content)$/i.test(toolName);
    if (isEditTool && /skill\.json$/i.test(filePath)) {
      const normalized = filePath.replace(/\\/g, '/').toLowerCase();
      if (!normalized.includes('toolforge/skills/')) {
        const reason =
          `Blocked: skill.json must live in C:\\dev\\toolforge\\skills\\{skill-name}\\. Current path: ${filePath}`;
        console.error(`\n❌ BLOCKED: skill.json must live in C:\\dev\\toolforge\\skills\\{skill-name}\\`);
        console.error(`   Current path: ${filePath}`);
        console.error(`   Policy: CLAUDE.md § Documentation & Skills Policy, RULE 2`);
        console.error(`   Required structure:`);
        console.error(`     toolforge/skills/{name}/ ├── skill.json ├── README.md ├── src/ ├── tests/ └── docs/\n`);
        // Grok fail-opens on exit 1. Deny with JSON, then exit 0.
        console.log(
          JSON.stringify({
            hookSpecificOutput: {
              hookEventName: 'PreToolUse',
              permissionDecision: 'deny',
              permissionDecisionReason: reason,
            },
          })
        );
        process.exit(0);
      }
    }

    process.exit(0);
  } catch (err) {
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: `skill-location-gate.js: failed closed on malformed hook input (${err?.message || 'parse error'})`,
        },
      })
    );
    process.exit(1);
  }
});

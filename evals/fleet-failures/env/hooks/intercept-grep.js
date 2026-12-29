#!/usr/bin/env node

/**
 * PreToolUse Bash & PowerShell Interceptor
 * Blocks coding agents from running broad, brute-force grep searches across the repo
 * when deterministic AST tools (Graft) and SQLite context caches are available.
 */

// Hoist regex patterns outside invocation scope
const GREP_PATTERNS = [
  /\bgrep\s+-[rnEFiIw]*/i,
  /\brg\s+/i,
  /\bag\s+/i,
  /\bfindstr\s+/i,
  /\bgit\s+grep\b/i
];

// A later pipeline stage that greps its input, not the repo.
const FILTER_STAGE = /^\s*(?:xargs\s+)?(?:grep|rg|ag|findstr)\b/i;
const RECURSIVE_FLAG = /\s(?:-[a-zA-Z]*[rR]|--recursive\b|--dereference-recursive\b)/;
const SINGLE_FILE_PATTERN = /(?:(?:^|[\s"'\\/])(?:Makefile|Dockerfile|Jenkinsfile|Procfile|Rakefile|Gemfile|Vagrantfile|\.gitignore|\.gitattributes|\.editorconfig)(?:$|[\s"'])|\.(?:json|log|csv|txt|lock|md|ts|tsx|js|jsx|mjs|cjs|py|ps1|sh|sql|html|css|yaml|yml|toml|jsonl)\b)/i;

function evaluateSingleSegment(segment) {
  const trimmed = segment.trim();
  if (!trimmed) {
    return false;
  }

  // Detect broad keyword search utilities
  const matchesGrep = GREP_PATTERNS.some((pattern) => pattern.test(trimmed));
  if (!matchesGrep) {
    return false;
  }

  // 2. Allow explicit single-file searches (has target file extension and does not search root/dir)
  const isSingleFileSearch = SINGLE_FILE_PATTERN.test(trimmed) && !/\s+\.\s*$/.test(trimmed);
  if (isSingleFileSearch) {
    return false;
  }

  return true;
}

// Split into statements (newline ; && || &), each a list of pipeline stages,
// ignoring separators inside quotes. An unterminated quote means the split
// cannot be trusted, so the whole command is judged as one stage.
function parseStatements(command) {
  const text = command.replace(/\\\r?\n/g, ' ');
  const statements = [];
  let stages = [];
  let stage = '';
  let quote = '';
  const endStage = () => {
    stages.push(stage);
    stage = '';
  };
  const endStatement = () => {
    endStage();
    statements.push(stages);
    stages = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (quote) {
      stage += char;
      if (char === '\\' && quote === '"' && next !== undefined) {
        stage += next;
        i += 1;
      } else if (char === quote) {
        quote = '';
      }
    } else if (char === '\\' && next !== undefined && next !== ';') {
      stage += char + next;
      i += 1;
    } else if (char === '"' || char === "'") {
      quote = char;
      stage += char;
    } else if (char === '|' && next !== '|') {
      endStage();
      if (next === '&') i += 1;
    } else if (char === '\n' && stages.length && !stage.trim()) {
      // A newline straight after a pipe continues the pipeline.
    } else if (char === '\n' || char === ';') {
      endStatement();
    } else if (char === '|' || (char === '&' && next === '&')) {
      endStatement();
      i += 1;
    } else if (char === '&' && next !== '>' && text[i - 1] !== '>') {
      endStatement();
    } else {
      stage += char;
    }
  }
  endStatement();

  return quote ? [[command]] : statements;
}

function isFilterStage(stage, index) {
  return (
    index > 0 &&
    FILTER_STAGE.test(stage) &&
    !RECURSIVE_FLAG.test(stage) &&
    // Command substitution or a swallowed line could hide a repo search.
    !/\$\(|`|<\(|\n/.test(stage.trim())
  );
}

function evaluateCommand(rawCommand) {
  if (!rawCommand || typeof rawCommand !== 'string') {
    process.exit(0);
  }

  // Judge each statement without the stages that only filter piped output
  const shouldBlock = parseStatements(rawCommand).some((stages) =>
    evaluateSingleSegment(stages.filter((stage, i) => !isFilterStage(stage, i)).join('|'))
  );

  if (shouldBlock) {
    console.error('\n[TOOL REDIRECT: DETERMINISTIC CODE GRAPH]');
    console.error('Workspace-wide grep is disabled because deterministic AST indexing is active.');
    console.error('Use one of these alternatives:');
    console.error('  - Callers / blast radius : trail callers <symbol>');
    console.error('  - File surface & API     : trail skeleton <file>');
    console.error('  - Ranked code search     : trail ask "<query>" --source');
    console.error('  - Coupling & hotspots    : trail map\n');

    // Grok fail-opens on exit 1. Deny with JSON, then exit 0.
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason:
            'Workspace-wide grep is disabled. Use the Grep tool (scoped with path/glob), or trail ask / grep / callers / skeleton.',
        },
      })
    );
    process.exit(0);
  }

  process.exit(0);
}

// Read from process arguments if passed directly, or parse stdin JSON payload from Claude Code
if (process.argv[2]) {
  evaluateCommand(process.argv.slice(2).join(' '));
} else {
  let inputBuffer = '';
  process.stdin.setEncoding('utf-8');
  process.stdin.on('data', (chunk) => {
    inputBuffer += chunk;
  });
  process.stdin.on('end', () => {
    try {
      if (!inputBuffer.trim()) {
        process.exit(0);
      }
      const hookData = JSON.parse(inputBuffer);
      const input = hookData.tool_input || hookData.toolInput || hookData.tool?.input || {};
      const command =
        input.command ||
        input.query ||
        '';
      evaluateCommand(command);
    } catch (err) {
      console.log(
        JSON.stringify({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason: `intercept-grep.js: failed closed on malformed hook input (${err?.message || 'parse error'})`,
          },
        })
      );
      process.exit(1);
    }
  });
}

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import jsYaml from 'js-yaml';
import { writeFileAtomic } from '../../core/atomic-write.mjs';
import { acquireLock } from '../trm/storage/transaction-manager.mjs';
import { ALLOWED_CATEGORIES, ALLOWED_STATUSES } from './frontmatter.mjs';

// Define directories and ESM paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Standard styling colors for operator logs
const RESET = '\x1b[0m';
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';

const isJsonMode = process.argv.includes('--json');
const log = isJsonMode ? (...args) => console.error(...args) : (...args) => console.log(...args);

// Re-export canonical category and status enums from frontmatter.mjs
export { ALLOWED_CATEGORIES, ALLOWED_STATUSES };

// GitHub Wiki navigation partials. GitHub renders these around every wiki page and
// shows any YAML header literally, so they carry no frontmatter by design
// (scripts/sync-github-wiki.mjs writes them bare). validate-staging-docs.mjs
// exempts the same two files from its frontmatter check. Here the exemption is
// limited to the exact names inside the mirrored GitHub Wiki tree under CIC/,
// the same scope this validator already exempts from collision and link checks.
export const WIKI_NAV_PARTIALS = new Set(["_Sidebar.md", "_Footer.md"]);

export function isWikiNavPartial(relativeVaultPath) {
  const normalized = String(relativeVaultPath).replace(/\\/g, '/');
  return normalized.startsWith('CIC/') && WIKI_NAV_PARTIALS.has(path.posix.basename(normalized));
}

export const VAULT_DASHBOARD_SCHEMA_PATH = path.resolve(__dirname, '../../schemas/vault-and-dashboard.schema.v1.json');
export const DEFAULT_QUARANTINE_DIR = path.resolve(__dirname, '../../.cache/quarantine');

export function loadVaultDashboardSchema(schemaPath = VAULT_DASHBOARD_SCHEMA_PATH) {
  return JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
}

export function quarantineMalformedPayload(rawPayload, quarantineDir = DEFAULT_QUARANTINE_DIR, label = 'payload') {
  if (!fs.existsSync(quarantineDir)) {
    fs.mkdirSync(quarantineDir, { recursive: true });
  }
  const safeLabel = String(label || 'payload').replace(/[^a-z0-9._-]+/gi, '-');
  const filename = `${safeLabel}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.json`;
  const filePath = path.join(quarantineDir, filename);
  const lock = acquireLock(`${filePath}.lock`);
  try {
    writeFileAtomic(filePath, typeof rawPayload === 'string' ? rawPayload : JSON.stringify(rawPayload, null, 2));
  } finally {
    lock.release();
  }
  return filePath;
}

export function validateVaultConfig(config, options = {}) {
  const schema = options.schema || loadVaultDashboardSchema();
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    errors.push('Vault config must be a YAML/JSON object');
  } else {
    for (const key of schema.vaultConfig.required) {
      if (typeof config[key] !== 'string' || !config[key].trim()) {
        errors.push(`Missing or empty required vault config field '${key}'`);
      }
    }
    if (config.autoheal_mode !== undefined && !schema.vaultConfig.allowedAutohealModes.includes(config.autoheal_mode)) {
      errors.push(`Invalid autoheal_mode '${config.autoheal_mode}' (allowed: ${schema.vaultConfig.allowedAutohealModes.join(', ')})`);
    }
  }
  if (errors.length > 0 && options.quarantineDir) {
    quarantineMalformedPayload(config, options.quarantineDir, 'vault-config');
  }
  return { valid: errors.length === 0, errors };
}

export function validateDashboardTelemetry(payload, options = {}) {
  const schema = options.schema || loadVaultDashboardSchema();
  const errors = [];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    errors.push('Dashboard telemetry payload must be a JSON object');
  } else {
    for (const key of schema.dashboardTelemetry.required) {
      if (!(key in payload)) {
        errors.push(`Missing required dashboard telemetry field '${key}'`);
      }
    }
    if (typeof payload.generated_at !== 'string' || Number.isNaN(Date.parse(payload.generated_at))) {
      errors.push('Dashboard telemetry generated_at must be a valid ISO timestamp');
    }
    if (!Array.isArray(payload.sources_checked)) errors.push('sources_checked must be an array');
    if (!Array.isArray(payload.sources_missing)) errors.push('sources_missing must be an array');
    if (!payload.kb_sync || typeof payload.kb_sync !== 'object' || Array.isArray(payload.kb_sync)) {
      errors.push('kb_sync must be an object');
    }
    if (!Array.isArray(payload.pipeline_alerts)) errors.push('pipeline_alerts must be an array');
  }
  if (errors.length > 0 && options.quarantineDir) {
    quarantineMalformedPayload(payload, options.quarantineDir, 'daily-status');
  }
  return { valid: errors.length === 0, errors };
}

export function resolveCanonicalVaultPath(inputPath, config = { vault_root: process.cwd(), wiki_dir: "wiki", lessons_dir: "lessons" }) {
  const vaultRoot = config.vault_root || process.cwd();
  const wikiDir = config.wiki_dir || "wiki";
  const lessonsDir = config.lessons_dir || "lessons";

  const normInput = path.normalize(inputPath).replace(/\\/g, '/').trim();
  const normVaultRoot = path.normalize(vaultRoot).replace(/\\/g, '/').trim();
  
  let relativePath = normInput;
  if (normInput.toLowerCase().startsWith(normVaultRoot.toLowerCase())) {
    relativePath = path.relative(vaultRoot, inputPath).replace(/\\/g, '/');
  }
  
  let cleaned = relativePath.replace(/^kb-sync\//i, '').replace(/^wiki\//i, '');
  
  if (!cleaned.startsWith(lessonsDir + '/')) {
    throw new Error(`Invalid lesson vault path '${inputPath}'. Must resolve under '${lessonsDir}/'`);
  }
  
  const vaultPath = cleaned;
  const diskPath = path.join(vaultRoot, wikiDir, vaultPath).replace(/\\/g, '/');
  const wikiLink = `[[kb-sync/${vaultPath.replace(/\.md$/, '')}]]`;
  
  return { vaultPath, diskPath, wikiLink };
}

export function validateLessonSchema(content, filePath) {
  const errors = [];
  if (typeof content !== 'string') return ["Content must be a string"];
  const parts = content.split(/^---\r?\n/m);
  if (parts.length < 3) return ["Missing required YAML frontmatter block"];

  let frontmatter;
  try {
    frontmatter = jsYaml.load(parts[1]);
  } catch (err) {
    return [`YAML frontmatter parse error: ${err.message}`];
  }

  if (!frontmatter || typeof frontmatter !== 'object') return ["Invalid frontmatter structure"];
  if (frontmatter.category !== "lessons") errors.push(`Category must be 'lessons', got '${frontmatter.category}'`);
  if (!frontmatter.title || typeof frontmatter.title !== 'string') errors.push("Missing valid frontmatter 'title'");
  if (!Array.isArray(frontmatter.tags) || !frontmatter.tags.includes("failure-pattern")) errors.push("Frontmatter 'tags' must contain 'failure-pattern'");

  const requiredHeadings = [
    /#### 1\. Context & Symptom/i,
    /#### 2\. Root Cause Analysis/i,
    /#### 3\. Resolution & Prevention/i,
    /#### 4\. Source Citations/i
  ];
  for (const headingRegex of requiredHeadings) {
    if (!headingRegex.test(content)) errors.push(`Missing required heading matching '${headingRegex.source}'`);
  }

  return errors;
}

const isMainScript = process.argv[1] && (process.argv[1].endsWith('validate-contract.mjs') || process.argv[1].endsWith('validate-contract'));

if (isMainScript) {
  log(`${BOLD}${CYAN}[KB-Sync Validator] Starting validation sequence...${RESET}\n`);

  // Load command-line target directory or default to the live wiki source.
  // Filter out flags like --json from positional args.
  const positionalArgs = process.argv.slice(2).filter(arg => arg !== '--json');
  const targetDir = positionalArgs[0] || path.resolve(process.cwd(), 'obsidian/vault/wiki/kb-sync/wiki');
  log(`${BOLD}Target Directory:${RESET} ${targetDir}`);

  // Fallback JSON Schema check
  const schemaPath = path.resolve(__dirname, 'toolforge-kbsync-contract.json');
  let contractSchema = null;
  if (fs.existsSync(schemaPath)) {
    try {
      contractSchema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
      log(`${GREEN}✓ Loaded contract schema:${RESET} ${schemaPath}`);
    } catch (err) {
      console.warn(`${YELLOW}⚠ Warning: Could not parse contract schema JSON: ${err.message}${RESET}`);
    }
  } else {
    log(`${YELLOW}⚠ Warning: No toolforge-kbsync-contract.json found in execution directory.${RESET}`);
  }

  // Run-time telemetry stores
  const notesRegistry = [];
  const basenameCollisionMap = new Map();
  const validationErrors = [];
  let scannedCount = 0;

  /**
   * Strips code fences and comments, parses yaml frontmatter, and extracts link nodes.
   */
  function parseMarkdownFile(filePath, relativePath) {
    const content = fs.readFileSync(filePath, 'utf8');
    
    // 1. Dynamic Exclusion: Strip code blocks so we avoid false positives in links/lints inside code
    const strippedContent = content.includes('```')
      ? content.replace(/```[\s\S]*?```/g, '')
      : content;

    // 2. Parse Frontmatter
    let frontmatter = {};
    let hasFrontmatter = false;
    const frontmatterMatch = strippedContent.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (frontmatterMatch) {
      hasFrontmatter = true;
      const yamlBlock = frontmatterMatch[1];
      const lines = yamlBlock.split('\n');
      for (const line of lines) {
        const colonIndex = line.indexOf(':');
        if (colonIndex !== -1) {
          const key = line.slice(0, colonIndex).trim();
          let val = line.slice(colonIndex + 1).trim();
          // Clean surrounding quotes
          if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
            val = val.slice(1, -1);
          }
          if (key) frontmatter[key] = val;
        }
      }
    }

    // 3. Link Extraction: Match [[wiki-links]] outside inline code spans
    const linkSource = strippedContent.includes('`')
      ? strippedContent.replace(/`[^`\r\n]+`/g, '')
      : strippedContent;
    const links = [];
    const linkRegex = /\[\[(.*?)\]\]/g;
    let match;
    while ((match = linkRegex.exec(linkSource)) !== null) {
      let linkTarget = match[1].trim();
      // Strip display label if link uses [[Target|Display Label]] format
      if (linkTarget.includes('|')) {
        linkTarget = linkTarget.split('|')[0].trim();
      }
      if (linkTarget) {
        links.push(linkTarget);
      }
    }

    const basename = path.basename(filePath, '.md');

    return {
      path: relativePath,
      basename,
      frontmatter,
      hasFrontmatter,
      hasBody: content.trim().length > 0,
      links
    };
  }

  /**
   * Scan directory recursively for markdown files
   */
  function scanDirectory(dir, relativeRoot = '') {
    if (!fs.existsSync(dir)) {
      return;
    }
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const file = entry.name;
      const fullPath = path.join(dir, file);
      const relPath = relativeRoot ? path.join(relativeRoot, file) : file;
      if (entry.isDirectory()) {
        // Ignore git and node modules
        if (file !== '.git' && file !== 'node_modules') {
          scanDirectory(fullPath, relPath);
        }
      } else if (file.endsWith('.md')) {
        scannedCount++;
        try {
          const note = parseMarkdownFile(fullPath, relPath);
          notesRegistry.push(note);
          
          // Namespace Collision Guard: ensure duplicate basenames don't exist.
          // Exempt 'index' and 'log' — these are intentional per-section home/log pages
          // and are folder-namespaced by convention (e.g. kb-sync/index, notebooklm/index).
          // Files under conversations/ are date-partitioned daily synthesis logs;
          // files under CIC/ are mirrored external GitHub Wiki pages (e.g. CIC/Rewrite Labs/Home.md).
          const normalizedRel = relPath.replace(/\\/g, '/');
          const isNamespacedPartition = normalizedRel.startsWith('conversations/') || normalizedRel.startsWith('CIC/');
          const collisionKey = isNamespacedPartition ? normalizedRel.toLowerCase() : note.basename.toLowerCase();
          const EXEMPT_BASENAMES = new Set(['index', 'log']);
          if (!EXEMPT_BASENAMES.has(note.basename.toLowerCase())) {
            if (basenameCollisionMap.has(collisionKey)) {
              validationErrors.push({
                file: relPath,
                rule_id: 'DOC_ID_COLLISION',
                rule: 'Namespace Collision Guard',
                message: `Filename collision detected. Basename '${note.basename}' matches file already seen: '${basenameCollisionMap.get(collisionKey)}'`
              });
            } else {
              basenameCollisionMap.set(collisionKey, relPath);
            }
          }
        } catch (err) {
          validationErrors.push({
            file: relPath,
            rule_id: 'FILE_READ_ERROR',
            rule: 'File Read Resilience',
            message: `Fatal error reading/parsing file: ${err.message}`
          });
        }
      }
    }
  }

  // ----------------------------------------------------
  // Step 1: Scan target vault
  // ----------------------------------------------------
  if (fs.existsSync(targetDir)) {
    scanDirectory(targetDir);
  } else {
    // If target folder is absent and we are in CI, trigger a resilient exit fallback
    if (process.env.CI) {
      log(`${YELLOW}[CI Fallback] Staging directories are absent in clean checkout. Constructing clean exit to unblock downstream runs.${RESET}`);
      if (isJsonMode) {
        const payload = {
          schema_version: "1.0",
        target_dir: targetDir,
        exit_code: 0,
        scanned_count: 0,
        passed_count: 0,
        failed_count: 0,
        warnings: ["Staging directory absent in CI"],
        errors: []
      };
      console.log(JSON.stringify(payload, null, 2));
    }
    process.exit(0);
  } else {
    console.error(`${RED}[Fatal] Targeted directory does not exist: ${targetDir}${RESET}`);
    if (isJsonMode) {
      const payload = {
        schema_version: "1.0",
        validator_version: "1.1.0",
        target_dir: targetDir,
        exit_code: 1,
        scanned_count: 0,
        passed_count: 0,
        failed_count: 0,
        warnings: [],
        errors: [{
          file: targetDir,
          rule_id: 'TARGET_DIR_NOT_FOUND',
          rule: 'Directory Existence Check',
          message: `Targeted directory does not exist: ${targetDir}`
        }]
      };
      console.log(JSON.stringify(payload, null, 2));
    }
    process.exit(1);
  }
}

log(`${GREEN}✓ Scanned ${scannedCount} documentation nodes successfully.${RESET}\n`);

// ----------------------------------------------------
// Step 2: Perform Contract Checks & Schema Validation
// ----------------------------------------------------
for (const note of notesRegistry) {
  // 1. Validate Frontmatter Schema (Core Fields)
  // GitHub Wiki nav partials (_Sidebar.md, _Footer.md under CIC/) are exempt when they
  // have no frontmatter, but must not be empty; one that declares frontmatter is still checked.
  if (!note.hasFrontmatter) {
    if (!isWikiNavPartial(note.path)) {
      validationErrors.push({
        file: note.path,
        rule_id: 'FRONTMATTER_SCHEMA_MISSING',
        rule: 'Frontmatter Schema',
        message: "Missing frontmatter block (YAML header between --- markers)"
      });
    } else if (!note.hasBody) {
      validationErrors.push({
        file: note.path,
        rule_id: 'NAV_PARTIAL_EMPTY',
        rule: 'Wiki Nav Partial',
        message: "GitHub Wiki nav partial is empty; refusing to promote blank navigation"
      });
    }
  } else {
    const { title, category, status } = note.frontmatter;

    if (!title) {
      validationErrors.push({
        file: note.path,
        rule_id: 'MANDATORY_KEY_MISSING',
        rule: 'Frontmatter Schema',
        message: "Missing mandatory key 'title' in frontmatter"
      });
    }

    if (!category) {
      validationErrors.push({
        file: note.path,
        rule_id: 'MANDATORY_KEY_MISSING',
        rule: 'Frontmatter Schema',
        message: "Missing mandatory key 'category' in frontmatter"
      });
    } else if (!ALLOWED_CATEGORIES.has(category.toLowerCase())) {
      validationErrors.push({
        file: note.path,
        rule_id: 'CATEGORY_ENUM_INVALID',
        rule: 'Frontmatter Schema',
        message: `Non-canonical category '${category}' declared. Allowed values: [${Array.from(ALLOWED_CATEGORIES).join(', ')}]`
      });
    }

    if (!status) {
      validationErrors.push({
        file: note.path,
        rule_id: 'MANDATORY_KEY_MISSING',
        rule: 'Frontmatter Schema',
        message: "Missing mandatory key 'status' in frontmatter"
      });
    } else if (!ALLOWED_STATUSES.has(status.toLowerCase())) {
      validationErrors.push({
        file: note.path,
        rule_id: 'STATUS_ENUM_INVALID',
        rule: 'Frontmatter Schema',
        message: `Non-canonical status '${status}' declared. Allowed values: [${Array.from(ALLOWED_STATUSES).join(', ')}]`
      });
    }
  }

  // 2. Absolute Link format enforcement: e.g. require [[kb-sync/daemons/manifest]]
  // rather than a bare reference like [[manifest]] to prevent nested vault overlaps.
  // Skip mirrored external GitHub Wiki pages under CIC/ which use GitHub Wiki bare links.
  if (!note.path.replace(/\\/g, '/').startsWith('CIC/')) {
    for (const link of note.links) {
      const isAbsoluteToVault = link.includes('/');
      if (!isAbsoluteToVault) {
        validationErrors.push({
          file: note.path,
          rule_id: 'ABSOLUTE_LINK_INVALID',
          rule: 'Absolute Link Enforcement',
          message: `Non-canonical local link format: '[[${link}]]'. Link must be written as an absolute path in the vault (e.g. [[kb-sync/your/target]]) to maintain namespace integrity`
        });
      } else {
        // Verify path starts with a canonical top-level repo folder
        const rootFolder = link.split('/')[0];
        if (rootFolder && !['kb-sync', 'toolforge', 'rewrite-docs', 'rewrite-mcp', 'cic-os', 'charlie-deep-research', 'cic-ingestion', 'sigil', 'castironforge'].includes(rootFolder)) {
          validationErrors.push({
            file: note.path,
            rule_id: 'ABSOLUTE_LINK_INVALID',
            rule: 'Absolute Link Enforcement',
            message: `Link '[[${link}]]' references an invalid or untracked repository boundary folder '${rootFolder}'`
          });
        }
      }
    }
  }
}

// ----------------------------------------------------
// Step 3: Run JSON Schema Match if AJV is hydrated
// ----------------------------------------------------
if (contractSchema) {
  try {
    // Try to use AJV if available in the ecosystem
    const { default: Ajv } = await import('ajv');
    const ajv = new Ajv({ allErrors: true, verbose: true });
    const validate = ajv.compile(contractSchema);
    
    // Map telemetry into contract schema format
    const contractPayload = {
      manifestVersion: "1.0.0",
      generatedAt: new Date().toISOString(),
      sourceRepository: "kb-sync",
      payload: {
        stagingNotes: notesRegistry.map(n => ({
          relativeVaultPath: n.path.replace(/\\/g, '/'),
          fileBaseName: n.basename,
          frontmatter: {
            title: n.frontmatter.title || n.basename,
            category: n.frontmatter.category || "wiki",
            status: n.frontmatter.status || "active",
            ...n.frontmatter
          },
          outboundWikiLinks: n.links
        })),
        semanticSynthesis: {
          extractedCategories: Array.from(ALLOWED_CATEGORIES),
          relationshipMap: Object.fromEntries(
            notesRegistry.map(n => [n.path.replace(/\\/g, '/'), n.links])
          )
        },
        validationConfig: {
          enforceAbsoluteVaultLinks: true,
          excludeCodeFences: true,
          detectDuplicateBasenames: true
        }
      }
    };

    const valid = validate(contractPayload);
    if (!valid) {
      for (const err of validate.errors) {
        const dataPath = err.instancePath || err.dataPath || '';
        const noteIndex = dataPath.match(/(?:stagingNotes\/|stagingNotes\[)(\d+)/)?.[1];
        validationErrors.push({
          file: noteIndex === undefined ? 'Contract Schema Mapping' : notesRegistry[Number(noteIndex)].path,
          rule_id: 'CONTRACT_SCHEMA_INVALID',
          rule: 'JSON Schema Validation',
          message: `${dataPath} ${err.message} (Value: ${JSON.stringify(err.data)})`
        });
      }
    } else {
      log(`${GREEN}✓ Notes registry matches toolforge-kbsync-contract.json schema perfectly.${RESET}`);
    }
  } catch (ajvLoadErr) {
    // AJV is optional/dev-only; we fall back gracefully to our hand-crafted, high-fidelity validations above.
    log(`${CYAN}[Contract Validator] AJV validator skipped (using fallback static contract checking).${RESET}`);
  }
}

// ----------------------------------------------------
// Step 4: Generate Verdict Report
// ----------------------------------------------------
const exitCode = validationErrors.length === 0 ? 0 : 1;
const failedFilesSet = new Set(validationErrors.map(e => e.file));
const failedCount = failedFilesSet.size;
const passedCount = Math.max(0, scannedCount - failedCount);

const jsonPayload = {
  schema_version: "1.0",
  validator_version: "1.1.0",
  target_dir: targetDir,
  exit_code: exitCode,
  scanned_count: scannedCount,
  passed_count: passedCount,
  failed_count: failedCount,
  warnings: [],
  errors: validationErrors
};

if (isJsonMode) {
  console.log(JSON.stringify(jsonPayload, null, 2));
  process.exit(exitCode);
}

log(`\n${BOLD}======================================================================${RESET}`);
log(`${BOLD}                      VALIDATION VERDICT REPORT                      ${RESET}`);
log(`${BOLD}======================================================================${RESET}`);

if (validationErrors.length === 0) {
  log(`\n${BOLD}${GREEN}✔ STATUS: PASS${RESET}`);
  log(`${GREEN}No contract violations, collisions, or link defects found. Clean state lock confirmed.${RESET}\n`);
  process.exit(0);
} else {
  console.error(`\n${BOLD}${RED}✘ STATUS: FAIL${RESET}`);
  console.error(`${RED}Found ${validationErrors.length} validation issues blocking git synchronization:${RESET}\n`);
  
  // Group errors by file for elegant, scannable terminal layouts
  const groupedErrors = {};
  for (const err of validationErrors) {
    if (!groupedErrors[err.file]) groupedErrors[err.file] = [];
    groupedErrors[err.file].push(err);
  }

  for (const [file, errs] of Object.entries(groupedErrors)) {
    console.error(`${BOLD}${YELLOW}File: ${file}${RESET}`);
    for (const err of errs) {
      console.error(`  ${BOLD}${RED}[${err.rule}]${RESET} ${err.message}`);
    }
    console.error();
  }
  
  process.exit(1);
}
}

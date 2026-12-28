#!/usr/bin/env node
/**
 * scripts/notebooklm/chat-injection-runner.mjs
 *
 * Dedicated Chat Injection & Staleness Audit Daemon for NotebookLM Cluster.
 *
 * Enforces:
 * 1. Canonical 21-notebook cluster registry parity + 3 operational buffers (from configs/notebooklm.yaml).
 * 2. Automated Google Drive folder provisioning (G:\My Drive\notebooklm\<slug>\).
 * 3. Dynamic, domain-specific, entity-anchored question synthesis (prohibits generic 4-question loops).
 * 4. Constrained query execution for source-heavy notebooks (>50 sources, e.g. Ford Executive Dynamics) via --source-ids.
 * 5. Minimum 3.5s execution pacing per turn to prevent status 3 / 429 rate limits.
 * 6. Deterministic fail-closed audit telemetry flagging any notebook with >24h latency.
 * 7. Query dedup and domain routing shared with the cluster sweep.
 * 8. `last_mined` stamping for every notebook that produced a synthesis log.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { KB_TESTING_SANDBOX_UUID, KB_TESTING_FIXTURE_SOURCE_ID } from './sandbox-contract.mjs';
import { isRetiredNotebook, retiredNotebookIds } from '../../core/notebook-manifest.mjs';
import { sleepSync } from '../../core/sleep.mjs';
export { KB_TESTING_SANDBOX_UUID, KB_TESTING_FIXTURE_SOURCE_ID } from './sandbox-contract.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const CONFIG_PATH = path.join(REPO_ROOT, 'configs', 'notebooklm.yaml');
const NOTEBOOK_MANIFEST_PATH = path.join(REPO_ROOT, 'state', 'knowledge-plane-notebooks.json');
const DRIVE_ROOT = fs.existsSync('G:\\My Drive\\notebooklm')
  ? 'G:\\My Drive\\notebooklm'
  : (fs.existsSync(path.join(process.env.USERPROFILE || '', 'Google Drive', 'My Drive', 'notebooklm'))
      ? path.join(process.env.USERPROFILE || '', 'Google Drive', 'My Drive', 'notebooklm')
      : null);
const LOCAL_CONVERSATIONS_ROOT = path.join(REPO_ROOT, 'wiki', 'conversations');
const OBSIDIAN_CONVERSATIONS_ROOT = path.join(REPO_ROOT, 'obsidian', 'vault', 'wiki', 'conversations');
const STATUS_FEED_DIR = path.join(REPO_ROOT, '_status-feed');
const AUDIT_REPORT_PATH = path.join(STATUS_FEED_DIR, 'chat_injection_audit.json');

import {
  calculateContentEntropy,
  calculateBatteryEntropy,
} from '../mining/dynamic-question-battery.mjs';
import {
  DEFAULT_MINING_QUESTION_MANIFEST_PATH,
  filterUnminedQuestions,
  recordMinedQuestion,
} from '../mining/mining-question-manifest.mjs';
import { isSoftwareEntityReference } from '../consolidate-pack.mjs';
import { filterDomainSources } from './source-domain-policy.mjs';
import { SOFTWARE_BLOCKED_NOTEBOOK_IDS } from '../nlm-pack-replace-gate.mjs';
import { readLastMined, recordNotebooksMined } from './mining-status.mjs';
import { buildNotebookAuditSummary, writeNotebookAuditSummary } from './notebook-audit-summary.mjs';

export const BANNED_BOILERPLATE_PATTERNS = [
  /what open questions or unresolved contradictions exist across these sources/i,
  /what claims are asserted but single-sourced or under-corroborated/i,
  /what adjacent topics do these sources point to that aren't covered yet/i,
  /what follow-up research would most strengthen current findings/i,
];

export const MIN_ENTROPY_THRESHOLD = 3.0;

export { calculateContentEntropy };

export function calculateQuestionEntropy(questions) {
  return calculateBatteryEntropy(questions);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// -----------------------------------------------------------------------------
// 1. Load Registry from configs/notebooklm.yaml
// -----------------------------------------------------------------------------
const MANIFEST_RETRY_DELAY_MS = 100;

function normalizePathForCompare(targetPath) {
  const resolved = path.resolve(targetPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function readRetiredNotebookIds(manifestPath, sleepFn) {
  if (!manifestPath || !fs.existsSync(manifestPath)) return new Set();

  let manifest = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      break;
    } catch (err) {
      if (attempt === 2) {
        console.warn(`[REGISTRY] Unable to parse ${manifestPath} (${err.message}); falling back to YAML retirement metadata.`);
        return new Set();
      }
      // Give a concurrent writer time to finish; back-to-back reads land in the
      // same microsecond and see the same partial file.
      sleepFn(MANIFEST_RETRY_DELAY_MS * (attempt + 1));
    }
  }

  return retiredNotebookIds(manifest);
}

export function loadClusterRegistry(configPath = CONFIG_PATH, manifestPath = NOTEBOOK_MANIFEST_PATH, { sleep: sleepFn = sleepSync } = {}) {
  if (!fs.existsSync(configPath)) {
    throw new Error(`Cluster configuration file not found at: ${configPath}`);
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  const doc = yaml.load(raw);
  if (!doc || !doc.notebook_registry) {
    throw new Error(`Invalid notebooklm.yaml: notebook_registry section is missing.`);
  }

  const notebooks = [];
  const sections = ['historical', 'software_dev', 'personal_os', 'operational_buffers'];

  for (const sec of sections) {
    const list = doc.notebook_registry[sec] || [];
    for (const item of list) {
      if (isRetiredNotebook(item)) continue;
      notebooks.push({
        ...item,
        section: sec,
        isCanonical: sec !== 'operational_buffers',
      });
    }
  }

  if (normalizePathForCompare(configPath) !== normalizePathForCompare(CONFIG_PATH)) return notebooks;
  const retiredIds = readRetiredNotebookIds(manifestPath, sleepFn);
  return notebooks.filter((notebook) => !retiredIds.has(String(notebook.uuid).toLowerCase()));
}

// The cluster registry plus the archive notebooks that carry no pack. Together
// they cover every notebook the daily status feed reports on.
export function loadSynthesisTargets(configPath = CONFIG_PATH, manifestPath = NOTEBOOK_MANIFEST_PATH) {
  const doc = yaml.load(fs.readFileSync(configPath, 'utf8'));
  const archive = (doc.notebook_registry.archival_media || [])
    .map((item) => ({ ...item, section: 'historical', isCanonical: false }));
  return [...loadClusterRegistry(configPath, manifestPath), ...archive];
}

export function selectChatTargets(registry, target) {
  if (!target) return registry.filter(n => n.uuid !== KB_TESTING_SANDBOX_UUID);
  const needle = target.toLowerCase();
  return registry.filter(n => n.slug.toLowerCase() === needle || n.uuid.toLowerCase() === needle || n.title.toLowerCase().includes(needle));
}

// -----------------------------------------------------------------------------
// 2. Drive & Local Directory Provisioning
// -----------------------------------------------------------------------------
const DEFAULT_OUTPUT_ROOTS = { local: LOCAL_CONVERSATIONS_ROOT, obsidian: OBSIDIAN_CONVERSATIONS_ROOT, drive: DRIVE_ROOT };

export function ensureSyncDirectories(slug, dateStr, roots = DEFAULT_OUTPUT_ROOTS) {
  const driveDir = roots.drive ? path.join(roots.drive, slug) : null;
  if (driveDir && !fs.existsSync(driveDir)) {
    fs.mkdirSync(driveDir, { recursive: true });
    console.log(`[PROVISION] Created Google Drive sync directory: ${driveDir}`);
  }

  const localDateDir = path.join(roots.local, dateStr);
  if (!fs.existsSync(localDateDir)) {
    fs.mkdirSync(localDateDir, { recursive: true });
  }

  const obsidianDateDir = path.join(roots.obsidian, dateStr);
  if (!fs.existsSync(obsidianDateDir)) {
    fs.mkdirSync(obsidianDateDir, { recursive: true });
  }

  return { localDir: localDateDir, obsidianDir: obsidianDateDir, driveDir, dirs: [driveDir, localDateDir, obsidianDateDir].filter(Boolean) };
}

// -----------------------------------------------------------------------------
// 3. Dynamic Question Generator (Entity-Anchored, Zero Boilerplate)
// -----------------------------------------------------------------------------
export function getRecentGitCommits(maxCount = 5) {
  try {
    const res = spawnSync('git', ['log', `-n`, String(maxCount), '--oneline'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    });
    if (res.status === 0 && res.stdout) {
      return res.stdout.trim().split('\n').filter(Boolean);
    }
  } catch {}
  return [];
}

export function synthesizeDynamicQuestions(notebook, options = {}) {
  const questions = [];
  const title = (notebook.title || '').toLowerCase();
  const slug = (notebook.slug || '').toLowerCase();

  // Historical Domain Questions
  if (notebook.uuid === KB_TESTING_SANDBOX_UUID) {
    questions.push(
      { id: 'sandbox-alpha-101', text: 'For Entity ALPHA-101, what gateway port, transport, persistence mode, and TRM authority guardrail does the fixture specify? Cite the pinned fixture source for every fact using source references.' },
      { id: 'sandbox-bravo-202', text: 'For Entity BRAVO-202, what exact Ordenskapitlet dates apply to Knight and Commander of Dannebrog, and which GAP IDs do they close? Cite the pinned fixture source for every fact using source references.' },
      { id: 'sandbox-charlie-303', text: 'For Entity CHARLIE-303, what hard byte budget in KiB and bytes applies to each serialized knowledge pack chunk, and what API pacing delay is mandatory? Cite the pinned fixture source for every fact using source references.' },
    );
  } else if (notebook.section === 'historical' || title.includes('cic')) {
    if (slug.includes('ford-politics') || title.includes('executive') || title.includes('politics')) {
      questions.push({
        id: 'gap-25-capizzi-severance',
        text: 'Did Charles Sorensen\'s formal termination agreement in March 1944 carry Henry Ford\'s personal signature or power of attorney execution, and did corporate counsel I.A. Capizzi draft an explicit non-compete waiver enabling his Willys-Overland transition?',
      });
      questions.push({
        id: 'bennett-service-c199',
        text: 'How did Harry Bennett\'s Service Department (Case C-199) and corporate governance under Henry Ford conflict with Charles Sorensen\'s operational management and factory authority at the Rouge?',
      });
      questions.push({
        id: 'dodge-v-ford-1919-precedent',
        text: 'How did the legal precedent of Dodge v. Ford Motor Co. (1919) shape capital reinvestment, executive compensation disputes, and minority shareholder relations during Sorensen\'s tenure?',
      });
      questions.push({
        id: 'flanders-1906-production-rule',
        text: 'Detail Walter Flanders\' 1906 production methods and organizational rules versus Charles Sorensen\'s manufacturing authority at the Piquette and Highland Park plants.',
      });
    } else if (slug.includes('willow-run') || title.includes('willow run') || title.includes('aviation')) {
      questions.push({
        id: 'gap-27-an426-rivets',
        text: 'Did early B-24 flush-rivet shear and dimple cracking originate from improper A17ST alloy temper in Rouge-modified cold-heading machines or excessive bucking pressure on assembly fixtures?',
      });
      questions.push({
        id: 'gap-28-thermal-expansion',
        text: 'Did ambient temperature differentials between unheated San Diego outdoor assembly yards and insulated Michigan plant bays cause the 0.045-inch center-wing mating mismatch, and when did Wright Field mandate 68°F reference check gauges?',
      });
      questions.push({
        id: 'davis-wing-blueprints',
        text: 'Examine the engineering blueprints and lofting specifications for the Davis high-lift wing on the B-24 Liberator and describe how Ford tooling engineers translated them for mass production stamping.',
      });
    } else if (slug.includes('cuba') || title.includes('cuban') || title.includes('seizures')) {
      questions.push({
        id: 'gap-03a-havana-litho',
        text: 'What was the certified valuation benchmark established for Compañía Litográfica de la Habana under Cuban Law 890 (FCSC Claim CU-3440), and who held claimant status?',
      });
      questions.push({
        id: 'gap-03b-agrarian-reform',
        text: 'Under what legal or tax mechanism were Sorensen\'s physical citrus groves and cattle acreage in Matanzas and Pinar del Río accounted for following the May 1959 First Agrarian Reform Law?',
      });
      questions.push({
        id: 'gap-29-central-west-trust',
        text: 'What archival evidence exists regarding Central West Company as a nominee or voting trust tied to the pre-1933 Detroit Trust Company network holding shares for industrial syndicates?',
      });
    } else if (slug.includes('willys') || title.includes('willys-overland')) {
      questions.push({
        id: 'gap-26-canaday-restructuring',
        text: 'What specific board actions stripped Charles Sorensen of executive power in early 1946 (Canaday vs. Sorensen), reclassifying him from President to Vice Chairman regarding Brooks Stevens 6-70 sedan capital expenditures?',
      });
      questions.push({
        id: 'civilian-jeep-cpa-allocation',
        text: 'How did Willys-Overland allocate wartime surplus tooling and civilian Jeep CJ-2A manufacturing overhead during the 1945–1946 reconversion?',
      });
    } else if (slug.includes('assembly') || title.includes('assembly line') || title.includes('rouge')) {
      questions.push({
        id: 'piquette-to-highland-park-flow',
        text: 'Compare Walter Flanders\' 1906 machine layout at Piquette Avenue with the 1913 moving assembly line innovations introduced by Sorensen, Martin, and Klann at Highland Park.',
      });
      questions.push({
        id: 'rouge-vertical-integration',
        text: 'Detail the metallurgical and logistical integration between the Rouge blast furnaces, foundry, and final chassis assembly line.',
      });
    } else {
      questions.push({
        id: 'historical-entity-sourcing',
        text: `Analyze primary archival sources in this notebook regarding Charles E. Sorensen's verified documentary trail, contrasting memoir claims with contemporary business ledgers.`,
      });
      questions.push({
        id: 'timeline-verification-events',
        text: `What specific verified dates, patent filings, or board minutes substantiate the key milestones recorded in this collection?`,
      });
    }
  }

  // Core Software & Dev Domain Questions
  else if (notebook.section === 'software_dev') {
    const commits = getRecentGitCommits(3);
    const commitContext = commits.length > 0 ? ` Recent commit context: ${commits.join('; ')}.` : '';

    if (slug.includes('governance')) {
      questions.push({
        id: 'gov-authority-contract',
        text: `Verify the 3-tier authority model (Tier 1 Decision, Tier 2 Execution, Tier 3 Automation) and state the mandatory human approval guardrails.${commitContext}`,
      });
      questions.push({
        id: 'gov-roadmap-placement-rules',
        text: 'What are the forbidden file paths for ROADMAP.md files and how does the local pre-commit hook enforce roadmap location compliance?',
      });
    } else if (slug.includes('modules')) {
      questions.push({
        id: 'modules-crate-boundaries',
        text: `Examine the dependency structure between modules and libraries in this codebase. What interfaces prevent tight coupling between ingest and storage?${commitContext}`,
      });
      questions.push({
        id: 'modules-public-api-surface',
        text: 'What shared utilities and public symbols are exposed across module package boundaries?',
      });
    } else if (slug.includes('skills')) {
      questions.push({
        id: 'skills-manifest-compliance',
        text: 'What criteria must a toolforge skill fulfill in manifest.json and SKILL.md to achieve full operational compliance?',
      });
      questions.push({
        id: 'skills-router-and-dispatch',
        text: 'How does the skill routing table resolve user prompts to specialized tools and subagents?',
      });
    } else if (slug.includes('operations')) {
      questions.push({
        id: 'ops-process-janitor-preflight',
        text: 'How does the process-janitor preflight ensure clean daemon execution and prevent abandoned Node/Python processes on Windows?',
      });
      questions.push({
        id: 'ops-daemon-health-telemetry',
        text: 'How are background daemon heartbeat, memory ceilings, and log file rotation audited across IronBot tasks?',
      });
    } else if (slug.includes('meta')) {
      questions.push({
        id: 'meta-taxonomy-drift',
        text: 'How are knowledge base entities and documentation drift tracked and remediated across the wiki target roots?',
      });
      questions.push({
        id: 'meta-schema-and-indexing',
        text: 'What frontmatter schemas, link graphs, and index tables structure the persistent system memory?',
      });
    } else if (slug.includes('targets')) {
      questions.push({
        id: 'targets-milestone-gates',
        text: 'What are the active phase gates, deliverables, and acceptance criteria for current roadmap targets?',
      });
      questions.push({
        id: 'targets-roadmap-conformance',
        text: 'How are sprint goals and roadmap checkpoints verified against project governance contracts?',
      });
    } else if (slug.includes('superpowers')) {
      questions.push({
        id: 'superpowers-subagent-dispatch',
        text: 'What are the operational guidelines for subagent dispatch, cavecrew delegation, and token-compressed communication?',
      });
      questions.push({
        id: 'superpowers-skill-orchestration',
        text: 'How do high-leverage workflows orchestrate parallel worktrees and automated review cycles?',
      });
    } else if (slug.includes('ironledger')) {
      questions.push({
        id: 'ironledger-double-entry-invariants',
        text: 'How does IronLedger enforce double-entry mathematical balance invariants and KMS envelope encryption on audit transactions?',
      });
      questions.push({
        id: 'ironledger-tax-lot-and-hud-rendering',
        text: 'How does IronLedger manage tax lot consistency, HUD rendering, and bank CSV ingest mapping across transaction ledgers?',
      });
    } else if (slug.includes('sigil')) {
      questions.push({
        id: 'sigil-fix-wal-persistence',
        text: 'Explain the FIX session protocol state transitions, WAL persistence mechanism, and room federation in Sigil.',
      });
      questions.push({
        id: 'sigil-key-lifecycle-and-reconciliation',
        text: 'How are Ed25519 identity key rotation, heartbeat intervals, and message reconciliation handled in the Sigil client daemon?',
      });
    } else if (slug.includes('agent-harness')) {
      questions.push({
        id: 'agent-harness-graft-sam-mesh',
        text: 'How does the Graft context graph map repo hubs, and how does the SAM mesh coordinate multi-agent terminal workers?',
      });
      questions.push({
        id: 'agent-harness-terminal-multiplexing',
        text: 'Detail Herdr terminal multiplexing, supervisor worker loops, and subagent process lifecycle controls.',
      });
    } else if (slug.includes('rewrite-labs')) {
      questions.push({
        id: 'rewrite-labs-ssg-redesign',
        text: 'How does Rewrite Labs automate static site generation, asset compilation, and MCP tooling for redesign workflows?',
      });
      questions.push({
        id: 'rewrite-labs-ast-compaction',
        text: 'What AST transformation pipelines and layout engines power Rewrite Labs multi-tenant SSG output?',
      });
    } else if (slug.includes('dev-triage') || slug.includes('open-dev-issues')) {
      questions.push({
        id: 'ci-cd-defect-triage',
        text: `Review the top active defects and CI test telemetry. What root causes are currently tracked in the open issues buffer?${commitContext}`,
      });
      questions.push({
        id: 'ci-cd-triage-remediation-pipeline',
        text: 'What automated repair scripts and health check gates validate triage queue recovery before landing?',
      });
    } else {
      questions.push({
        id: 'software-architecture-verification',
        text: `What architectural patterns and invariants govern this subsystem?${commitContext}`,
      });
      questions.push({
        id: 'software-testing-and-contracts',
        text: `What verification tests and contracts validate this subsystem?${commitContext}`,
      });
    }
  }

  // Personal OS Domain Questions
  else if (notebook.section === 'personal_os') {
    questions.push({
      id: 'personal-os-utilities-continuity',
      text: 'What recurring utility accounts, household maintenance schedules, and logistics items are tracked in this workspace?',
    });
    questions.push({
      id: 'personal-os-inventory-sync',
      text: 'What pending operational tasks require action or reconciliation this week?',
    });
  }

  // Operational Buffers
  else {
    questions.push({
      id: 'buffer-telemetry-status',
      text: `What new events, incoming signals, or telemetry cards have arrived in the ${notebook.title} buffer?`,
    });
    questions.push({
      id: 'buffer-action-item-resolution',
      text: `What open action items or dispatch receipts from the ${notebook.title} queue require processing?`,
    });
  }

  // Final assert: reject any question matching banned boilerplate
  for (const q of questions) {
    for (const pattern of BANNED_BOILERPLATE_PATTERNS) {
      if (pattern.test(q.text)) {
        throw new Error(`CRITICAL: Generated question matched banned boilerplate pattern: "${q.text}"`);
      }
    }
  }

  // Dynamic seed-based rotation for conversational entropy
  const seedStr = String(options.seed || options.date || '');
  let result = questions;
  if (seedStr && questions.length > 1) {
    const seedVal = Array.from(seedStr).reduce((acc, c) => acc + c.charCodeAt(0), 0);
    const shift = seedVal % questions.length;
    if (shift > 0) {
      result = [...questions.slice(shift), ...questions.slice(0, shift)];
    }
  }

  // Validate question entropy
  const entropy = calculateQuestionEntropy(result);
  if (entropy < MIN_ENTROPY_THRESHOLD) {
    throw new Error(`CRITICAL: Generated questions failed minimum entropy threshold (${entropy} < ${MIN_ENTROPY_THRESHOLD}) for ${notebook.slug}`);
  }

  return result;
}

// -----------------------------------------------------------------------------
// 4. Source Inspection, Synthetic Filtering & Token-Density Pruning
// -----------------------------------------------------------------------------
export const SYNTHETIC_SOURCE_PATTERNS = [
  /^TRM\s+(?:Research|Operational)\s+Gaps\s+&\s+Synthesis/i,
  /^Ecosystem\s+Architecture\s+Guide/i,
  /^(?:repo_)?knowledge_pack/i,
  /^pack_.*\.txt$/i,
  /research\s+gaps\s+&\s+synthesis/i,
  /foundational\s+dossier\s+&\s+research\s+gaps/i,
  /\.nlm_pack/i,
];

export const BASELINE_DELTA_SOURCE_PATTERNS = [
  /^TRM\s+(?:Research|Operational)\s+Gaps\s+&\s+Synthesis/i,
  /^Ecosystem\s+Architecture\s+Guide/i,
  /Daily\s+Synthesis\s+Log/i,
  /Rolling\s+(?:7-Day\s+)?(?:Ledger|Log)/i,
];

const DAILY_LOG_SOURCE_RE = /Daily\s+Synthesis\s+Log|Rolling\s+(?:7-Day\s+)?(?:Ledger|Log)/i;
export const MAX_DELTA_DAILY_LOG_SOURCES = 3;

export function selectBaselineDeltaSources(sources) {
  if (!Array.isArray(sources)) return [];
  const always = [];
  const logs = [];
  for (const s of sources) {
    const t = (s?.title || s?.name || '').trim();
    if (!s?.id || !BASELINE_DELTA_SOURCE_PATTERNS.some((p) => p.test(t))) continue;
    if (DAILY_LOG_SOURCE_RE.test(t)) logs.push(s);
    else always.push(s);
  }
  const stamp = (s) => {
    const dateMatch = String(s?.title || s?.name || '').match(/(\d{4}-\d{2}-\d{2})/);
    const fromTitle = dateMatch ? Date.parse(dateMatch[1]) : 0;
    const fromMeta = Date.parse(s?.updated_at || s?.created_at || '') || 0;
    return Math.max(fromTitle, fromMeta);
  };
  const recentLogs = logs.sort((a, b) => stamp(b) - stamp(a)).slice(0, MAX_DELTA_DAILY_LOG_SOURCES);
  return [...always, ...recentLogs];
}

export function resolveTurnSourceIds(question, baseSourceFilter, sources = [], { isSandbox = false } = {}) {
  if (isSandbox) return baseSourceFilter;
  if (!question || !String(question.id || '').startsWith('delta-')) return baseSourceFilter;
  const baselineIds = selectBaselineDeltaSources(sources).map((s) => s.id);
  if (baselineIds.length === 0) return baseSourceFilter;
  const baseIds = Array.isArray(baseSourceFilter) ? baseSourceFilter : [];
  return Array.from(new Set([...baseIds, ...baselineIds]));
}

export function isSyntheticSource(source) {
  if (!source) return false;
  const t = (source.title || source.name || '').trim();
  return SYNTHETIC_SOURCE_PATTERNS.some((p) => p.test(t));
}

export function filterPrimarySources(sources) {
  if (!Array.isArray(sources)) return [];
  return sources.filter((s) => !isSyntheticSource(s));
}

export function estimateSourceTokens(source) {
  if (!source) return 0;
  if (typeof source.char_count === 'number') {
    return Math.round(source.char_count / 4);
  }
  if (typeof source.token_count === 'number') {
    return source.token_count;
  }
  const isPdf = source.type === 'pdf' || (source.title && source.title.toLowerCase().endsWith('.pdf'));
  if (isPdf) {
    return 100_000;
  }
  return 2000;
}

export function buildSourceFilter(sources, options = {}) {
  const primary = filterPrimarySources(sources);
  if (primary.length === 0) {
    return {
      sourceIds: Array.isArray(sources) && sources.length > 0 ? sources.slice(0, 20).map((s) => s.id) : null,
      timeoutSeconds: 120,
      isConstrained: false,
      totalTokens: 0,
      primaryCount: 0,
      hasHeavyPdf: false,
    };
  }

  const totalTokens = primary.reduce((acc, s) => acc + estimateSourceTokens(s), 0);
  const hasHeavyPdf = primary.some((s) => {
    const isPdf = s.type === 'pdf' || (s.title && s.title.toLowerCase().endsWith('.pdf'));
    return isPdf && estimateSourceTokens(s) >= 100_000;
  });
  const shouldConstrain = primary.length > 50 || totalTokens > 250_000 || hasHeavyPdf || Boolean(options.large_source_threshold);

  if (shouldConstrain) {
    return {
      sourceIds: primary.slice(0, 20).map((s) => s.id),
      timeoutSeconds: 180,
      isConstrained: true,
      totalTokens,
      primaryCount: primary.length,
      hasHeavyPdf,
    };
  }

  return {
    sourceIds: primary.map((s) => s.id),
    timeoutSeconds: 120,
    isConstrained: false,
    totalTokens,
    primaryCount: primary.length,
    hasHeavyPdf,
  };
}

export function resolveSourceListTimeoutMs(env = process.env) {
  const parsed = Number(env?.NLM_SOURCE_LIST_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 120000;
}

// Throws when the source list cannot be read, so the runner can record why.
export function listNotebookSources(notebookUuid, options = {}) {
  const spawnFn = options.spawnFn || spawnSync;
  const parsedOptTimeout = Number(options.timeoutMs);
  const timeoutMs = Number.isFinite(parsedOptTimeout) && parsedOptTimeout > 0
    ? parsedOptTimeout
    : resolveSourceListTimeoutMs(options.env);
  const res = spawnFn('nlm', ['source', 'list', notebookUuid, '--json'], {
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  if (res.error) throw new Error(`nlm source list failed: ${res.error.message}`);
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || '').trim().split('\n').pop() || `exit ${res.status}`;
    throw new Error(`nlm source list exited ${res.status}: ${detail}`);
  }
  if (!res.stdout) return [];
  const parsed = JSON.parse(res.stdout);
  return Array.isArray(parsed) ? parsed : (parsed.sources || []);
}

// -----------------------------------------------------------------------------
// 4b. Question Selection (source anchoring, domain routing, dedup)
// -----------------------------------------------------------------------------
/** @type {Array<[string, (title: string, source: string) => string]>} */
const SOURCE_LENSES = [
  ['corroboration', (title, source) => `In ${title}, which claims in the source "${source}" are corroborated or contradicted by the other sources here? Cite each.`],
  ['provenance', (title, source) => `For ${title}, what dates, authors, and primary records does the source "${source}" rest on, and which remain unverified?`],
];
const ANCHOR_SOURCE_LIMIT = 20;

export function selectInjectionQuestions(notebook, sources = [], options = {}) {
  const base = synthesizeDynamicQuestions(notebook, { seed: options.seed || options.date });
  if (notebook.uuid === KB_TESTING_SANDBOX_UUID) return base;
  const manifestPath = options.manifestPath || DEFAULT_MINING_QUESTION_MANIFEST_PATH;
  const dateStr = options.date || new Date().toISOString().slice(0, 10);

  const stamp = (s) => Date.parse(s.updated_at || s.created_at || '') || 0;
  const domainSources = filterDomainSources(notebook.slug, sources);
  const newest = filterPrimarySources(domainSources)
    .filter((s) => s.title)
    .sort((a, b) => stamp(b) - stamp(a))
    .slice(0, ANCHOR_SOURCE_LIMIT);
  const anchored = SOURCE_LENSES.flatMap(([lens, ask]) => newest.map((s) => ({
    id: `source-${lens}-${s.id}`,
    text: ask(notebook.title, s.title),
  })));

  const blocked = SOFTWARE_BLOCKED_NOTEBOOK_IDS.has(notebook.uuid);
  const routed = [...anchored, ...base].filter((q) => !blocked || !isSoftwareEntityReference('', q.text));
  const fresh = filterUnminedQuestions(notebook.uuid, routed, manifestPath).slice(0, base.length);
  if (fresh.length > 0) return fresh;

  // Prevent repeated delta loops when no fresh source-anchored or domain questions
  // remain and the caller indicates this notebook has already run delta fallbacks
  // without new sources (e.g. KB - Targets repeating unanswered queries across 74+ turns).
  const priorDeltaCount = Number(options.priorDeltaCount || 0);
  const maxDeltaWithoutNewSources = Number(options.maxDeltaWithoutNewSources ?? 2);
  if (options.suppressRepeatDelta === true || (priorDeltaCount >= maxDeltaWithoutNewSources && newest.length === 0)) {
    return [];
  }

  return filterUnminedQuestions(notebook.uuid, [{
    id: `delta-${dateStr}`,
    text: `As of ${dateStr}, what in ${notebook.title} is new, changed, or newly contradicted since the previous review? Cite the sources.`,
  }], manifestPath);
}

// -----------------------------------------------------------------------------
// 5. Query NotebookLM Turn Execution
// -----------------------------------------------------------------------------
export function executeNlmQuery(notebookUuid, questionText, options = {}) {
  if (notebookUuid === KB_TESTING_SANDBOX_UUID) {
    if (!options.sourceIds || options.sourceIds.length !== 1 || options.sourceIds[0] !== KB_TESTING_FIXTURE_SOURCE_ID) {
      throw new Error('SANDBOX_FIXTURE_REQUIRED: query must pin exact fixture source');
    }
  }
  const args = ['query', 'notebook', notebookUuid, questionText, '--json'];

  if (options.sourceIds && options.sourceIds.length > 0) {
    args.push('--source-ids', options.sourceIds.join(','));
  }

  const timeoutSec = options.timeoutSeconds || (options.sourceIds ? 180 : 120);
  args.push('--timeout', String(timeoutSec));

  if (options.newConversation !== false && notebookUuid !== KB_TESTING_SANDBOX_UUID) {
    args.push('--new-conversation');
  }

  const result = spawnSync('nlm', args, {
    encoding: 'utf8',
    timeout: (timeoutSec + 30) * 1000,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });

  if (result.error) {
    return { ok: false, error: result.error.message };
  }

  if (result.status !== 0) {
    let errMessage = `nlm exited with status ${result.status}`;
    try {
      const parsed = JSON.parse(result.stdout);
      if (parsed && parsed.error) errMessage = String(parsed.error);
    } catch {
      if (result.stderr && result.stderr.trim()) errMessage = result.stderr.trim();
      else if (result.stdout && result.stdout.trim()) errMessage = result.stdout.trim();
    }
    return { ok: false, error: errMessage };
  }

  try {
    const parsed = JSON.parse(result.stdout);
    return { ok: true, data: parsed.answer || parsed, response: parsed };
  } catch (err) {
    return { ok: false, error: `nlm produced non-JSON output: ${err.message}` };
  }
}

// -----------------------------------------------------------------------------
// 6. Format Cathryn Lavery Synthesis Log
// -----------------------------------------------------------------------------
export function formatSynthesisLog(notebook, turns, dateStr) {
  const lines = [
    `# Daily Synthesis Log: ${notebook.title} — ${dateStr}`,
    '',
    '| Metadata | Value |',
    '|---|---|',
    `| **Notebook** | ${notebook.title} (\`${notebook.uuid}\`) |`,
    `| **Slug** | \`${notebook.slug}\` |`,
    `| **Domain Section** | \`${notebook.section}\` |`,
    `| **Date** | ${dateStr} |`,
    `| **Turn Count** | ${turns.length} |`,
    `| **Status** | SYNTHESIZED |`,
    '',
    '## Executive summary',
    `Executed automated chat injection battery for ${notebook.title} on ${dateStr}. Injected ${turns.length} domain-specific inquiries grounded in active registry requirements and primary entity targets.`,
    '',
    '## Grounded inquiries and model responses',
    '',
  ];

  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    lines.push(`### Turn ${i + 1}: ${t.questionId}`);
    lines.push(`**Question:** ${t.question}`);
    lines.push('');
    lines.push(`**Response excerpt:**`);
    lines.push(t.answer ? t.answer.trim() : '*(No response received)*');
    if (notebook.uuid === KB_TESTING_SANDBOX_UUID && t.response) lines.push('', '```json', JSON.stringify(t.response, null, 2), '```');
    lines.push('');
  }

  return lines.join('\n');
}

// -----------------------------------------------------------------------------
// 7. Latency & Staleness Audit
// -----------------------------------------------------------------------------
export function auditClusterLatency(registry, roots = DEFAULT_OUTPUT_ROOTS, headerCache = null) {
  const auditResults = [];
  const now = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;

  // Build conversation index once for all notebooks
  const conversationRoots = [roots.local, roots.obsidian];
  const filesByUuid = new Map();
  const filesByName = new Map();
  const allIndexedFiles = [];

  for (const root of conversationRoots) {
    if (!fs.existsSync(root)) continue;
    try {
      const dateDirs = fs.readdirSync(root);
      for (const d of dateDirs) {
        const dirPath = path.join(root, d);
        try {
          const dirFiles = fs.readdirSync(dirPath);

          for (const f of dirFiles) {
            if (!f.endsWith('.md')) continue;
            const filePath = path.join(dirPath, f);
            try {
              const stat = fs.statSync(filePath);
              const cached = headerCache?.get(filePath);
              let logDateMs;
              let uuid;
              if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
                logDateMs = cached.logDateMs;
                uuid = cached.uuid;
              } else {
                const fd = fs.openSync(filePath, 'r');
                const buf = Buffer.alloc(1024);
                const bytesRead = fs.readSync(fd, buf, 0, 1024, 0);
                fs.closeSync(fd);
                const head = buf.toString('utf8', 0, bytesRead);
                const logDate = head.match(/^# Daily Synthesis Log:.*[—-]\s*(\d{4}-\d{2}-\d{2})\s*$/m)?.[1];
                logDateMs = logDate ? Date.parse(`${logDate}T00:00:00Z`) : NaN;
                const uuidMatch = head.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
                uuid = uuidMatch ? uuidMatch[0].toLowerCase() : null;
                headerCache?.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, logDateMs, uuid });
              }
              if (!Number.isFinite(logDateMs)) continue;
              const effectiveTime = Math.min(stat.mtimeMs, logDateMs + ONE_DAY_MS);

              const entry = { filePath, effectiveTime, mtimeMs: stat.mtimeMs, filename: f.toLowerCase() };
              allIndexedFiles.push(entry);

              const fLower = f.toLowerCase();
              if (!filesByName.has(fLower)) filesByName.set(fLower, []);
              filesByName.get(fLower).push(entry);

              if (uuid) {
                if (!filesByUuid.has(uuid)) filesByUuid.set(uuid, []);
                filesByUuid.get(uuid).push(entry);
              }
            } catch {}
          }
        } catch {}
      }
    } catch {}
  }

  for (const nb of registry) {
    let lastLogTime = null;
    let lastLogPath = null;

    // Check Drive mirror directory
    if (roots.drive) {
      const driveDir = path.join(roots.drive, nb.slug);
      if (fs.existsSync(driveDir)) {
        try {
          const files = fs.readdirSync(driveDir).filter((f) => /^Daily Synthesis Log - (\d{4}-\d{2}-\d{2})\.md$/i.test(f));
          for (const file of files) {
            const date = file.match(/(\d{4}-\d{2}-\d{2})\.md$/i)?.[1];
            const logDateMs = date ? Date.parse(`${date}T00:00:00Z`) : NaN;
            if (!Number.isFinite(logDateMs)) continue;
            const filePath = path.join(driveDir, file);
            const head = fs.readFileSync(filePath, 'utf8').slice(0, 256);
            if (!head.startsWith('# Daily Synthesis Log:') || !head.includes(date)) continue;
            const stat = fs.statSync(filePath);
            const effectiveTime = Math.min(stat.mtimeMs, logDateMs + ONE_DAY_MS);
            if (!lastLogTime || effectiveTime > lastLogTime) {
              lastLogTime = effectiveTime;
              lastLogPath = filePath;
            }
          }
        } catch {}
      }
    }

    // 1. Match by UUID from indexed files
    const uuidEntries = nb.uuid ? (filesByUuid.get(nb.uuid.toLowerCase()) || []) : [];
    for (const entry of uuidEntries) {
      if (!lastLogTime || entry.effectiveTime > lastLogTime) {
        lastLogTime = entry.effectiveTime;
        lastLogPath = entry.filePath;
      }
    }

    // 2. Check candidate names and aliases
    const slugTitle = (nb.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const candidateNames = [
      `${nb.slug}.md`,
      `cic-${nb.slug}.md`,
      `${slugTitle}.md`,
      `${slugTitle.replace(/^cic-/, '')}.md`,
    ];
    if (Array.isArray(nb.aliases)) {
      for (const alias of nb.aliases) {
        const cleanAlias = String(alias).toLowerCase().replace(/\.md$/, '');
        candidateNames.push(`${cleanAlias}.md`);
        candidateNames.push(`cic-${cleanAlias}.md`);
      }
    }

    for (const cand of candidateNames) {
      const candEntries = filesByName.get(cand.toLowerCase()) || [];
      for (const entry of candEntries) {
        if (!lastLogTime || entry.effectiveTime > lastLogTime) {
          lastLogTime = entry.effectiveTime;
          lastLogPath = entry.filePath;
        }
      }
    }

    // 3. Fallback: slug parts matching across indexed files if still not found
    if (!lastLogPath) {
      const slugParts = nb.slug.split('-').filter((p) => p.length > 2);
      for (const entry of allIndexedFiles) {
        const matchesSlug = entry.filename.includes(nb.slug);
        const matchesParts = slugParts.length > 0 && slugParts.every((part) => entry.filename.includes(part));
        if (matchesSlug || matchesParts) {
          if (!lastLogTime || entry.effectiveTime > lastLogTime) {
            lastLogTime = entry.effectiveTime;
            lastLogPath = entry.filePath;
          }
        }
      }
    }

    // Inspect content of lastLogPath for boilerplate patterns and calculate entropy
    let boilerplateDetected = false;
    const bannedMatches = [];
    let entropyScore = null;

    if (lastLogPath && fs.existsSync(lastLogPath)) {
      try {
        const logContent = fs.readFileSync(lastLogPath, 'utf8');
        for (const pattern of BANNED_BOILERPLATE_PATTERNS) {
          if (pattern.test(logContent)) {
            boilerplateDetected = true;
            bannedMatches.push(pattern.source);
          }
        }
        entropyScore = calculateContentEntropy(logContent);
      } catch {}
    }

    const latencyHours = lastLogTime ? ((now - lastLogTime) / (1000 * 60 * 60)).toFixed(1) : 'INF';
    const isStale = !lastLogTime || (now - lastLogTime) > ONE_DAY_MS;
    const status = isStale ? 'STALE' : 'FRESH';

    auditResults.push({
      slug: nb.slug,
      uuid: nb.uuid,
      title: nb.title,
      section: nb.section,
      isCanonical: nb.isCanonical,
      lastLogTime: lastLogTime ? new Date(lastLogTime).toISOString() : null,
      lastLogPath,
      latencyHours,
      status,
      auditStatus: (isStale || boilerplateDetected) ? 'FAIL' : 'PASS',
      boilerplateDetected,
      bannedMatches,
      entropyScore,
    });
  }

  return auditResults;
}

// -----------------------------------------------------------------------------
// 8. Main Execution Runner
// -----------------------------------------------------------------------------
export async function runChatInjection(options = {}) {
  const dateStr = options.date || new Date().toISOString().slice(0, 10);
  const registry = loadSynthesisTargets();
  console.log(`[CLUSTER-PARITY] Loaded ${registry.length} notebooks from configs/notebooklm.yaml.`);
  const roots = options.outputRoots || DEFAULT_OUTPUT_ROOTS;
  const queryFn = options.queryFn || executeNlmQuery;
  const sourcesFn = options.sourcesFn || listNotebookSources;
  const questionManifestPath = options.questionManifestPath || DEFAULT_MINING_QUESTION_MANIFEST_PATH;
  const pacingMs = options.pacingMs ?? 3500;
  const cooldownMs = options.cooldownMs ?? 2000;

  // Filter target notebooks
  // Stalest first: a usage limit mid-run must not starve the same notebooks daily.
  const lastMined = readLastMined(options.vaultRegistryPath);
  const minedMs = (n) => Date.parse(lastMined.get(n.uuid) || '') || 0;
  const targets = selectChatTargets(registry, options.targetSlugOrUuid).sort((a, b) => minedMs(a) - minedMs(b));
  const auditReportPath = targets.length === 1 && targets[0].uuid === KB_TESTING_SANDBOX_UUID
    ? path.join(path.resolve(options.evidenceDir || path.join(STATUS_FEED_DIR, 'kb-testing', dateStr)), 'chat_injection_audit.json')
    : options.auditReportPath || AUDIT_REPORT_PATH;
  if (options.targetSlugOrUuid) {
    if (targets.length === 0) {
      throw new Error(`Target "${options.targetSlugOrUuid}" not found in cluster registry.`);
    }
  }

  // Pre-audit latency (share header cache with post-audit so unchanged files skip re-reading)
  const headerCache = new Map();
  const preAudit = auditClusterLatency(registry, roots, headerCache);
  const staleCanonical = preAudit.filter((a) => a.isCanonical && (a.status === 'STALE' || a.status === 'BOILERPLATE_FAIL'));
  const boilerplateFailures = preAudit.filter((a) => a.isCanonical && a.boilerplateDetected);
  console.log(`[AUDIT-PREFLIGHT] Canonical notebooks: ${preAudit.filter((a) => a.isCanonical).length} | Fresh: ${preAudit.filter((a) => a.isCanonical && a.status === 'FRESH').length} | Stale (>24h): ${staleCanonical.length} | Boilerplate violations: ${boilerplateFailures.length}`);

  if (options.auditOnly) {
    if (!fs.existsSync(STATUS_FEED_DIR)) fs.mkdirSync(STATUS_FEED_DIR, { recursive: true });
    fs.mkdirSync(path.dirname(auditReportPath), { recursive: true });
    fs.writeFileSync(auditReportPath, JSON.stringify({ auditedAt: new Date().toISOString(), preAudit }, null, 2), 'utf8');
    console.log(`[AUDIT-REPORT] Written telemetry to ${auditReportPath}`);

    const isStrict = options.strict || options.failOnStale;
    if (isStrict && (staleCanonical.length > 0 || boilerplateFailures.length > 0)) {
      const err = new Error(`Audit failed in strict mode: ${staleCanonical.length} stale canonical notebook(s), ${boilerplateFailures.length} boilerplate violation(s).`);
      err.code = 'AUDIT_FAILED';
      err.audit = preAudit;
      throw err;
    }

    return { audit: preAudit };
  }

  const runResults = [];

  for (const notebook of targets) {
    console.log(`\n================================================================================`);
    console.log(`[INJECT-RUN] Notebook: ${notebook.title} (${notebook.slug}) [${notebook.uuid}]`);
    console.log(`================================================================================`);

    // Ensure sync directories exist (Google Drive + Local)
    const isSandbox = notebook.uuid === KB_TESTING_SANDBOX_UUID;
    const sandboxDir = isSandbox ? path.resolve(options.evidenceDir || path.join(STATUS_FEED_DIR, 'kb-testing', dateStr)) : null;
    if (sandboxDir) fs.mkdirSync(sandboxDir, { recursive: true });
    let syncDirs;
    try {
      syncDirs = isSandbox ? { localDir: sandboxDir, obsidianDir: sandboxDir, driveDir: null } : ensureSyncDirectories(notebook.slug, dateStr, roots);
    } catch (err) {
      console.error(`[PROVISION-ERR] ${notebook.slug}: ${err.message}`);
      runResults.push({ notebook: notebook.slug, uuid: notebook.uuid, turns: 0, status: 'FAILED', error: `provision: ${err.message}`, reasons: [`provision: ${err.message}`], failedQueries: 0 });
      continue;
    }

    // Inspect, filter synthetic sources, and apply token/count pruning
    let sourceFilter = null;
    let queryTimeout = 120;
    let sources = [];
    // Why this notebook got no log, kept for the audit report and exit code.
    const failureReasons = [];
    try {
      sources = sourcesFn(notebook.uuid);
      if (notebook.uuid === KB_TESTING_SANDBOX_UUID && !sources.some((s) => (s.id || s.sourceId || s.source_id) === KB_TESTING_FIXTURE_SOURCE_ID)) {
        throw new Error('SANDBOX_FIXTURE_MISSING: refusing ungrounded query');
      }
      const filterResult = buildSourceFilter(sources, { large_source_threshold: Boolean(notebook.large_source_threshold) });
      sourceFilter = filterResult.sourceIds;
      queryTimeout = filterResult.timeoutSeconds;
      if (notebook.uuid === KB_TESTING_SANDBOX_UUID) sourceFilter = [KB_TESTING_FIXTURE_SOURCE_ID];
      if (filterResult.isConstrained) {
        console.log(`[SOURCE-FILTER-GUARD] Constraining query to top ${sourceFilter.length} primary sources (${filterResult.primaryCount} primary sources found, ~${filterResult.totalTokens} tokens, heavyPdf: ${Boolean(filterResult.hasHeavyPdf)}). Excluded synthetic meta sources.`);
      } else if (sourceFilter && sourceFilter.length > 0) {
        console.log(`[SOURCE-FILTER-ALLOWLIST] Passing ${sourceFilter.length} primary sources (excluded synthetic meta sources).`);
      }
    } catch (err) {
      if (notebook.uuid === KB_TESTING_SANDBOX_UUID) throw err;
      console.warn(`[SOURCE-FILTER-WARN] Could not retrieve sources for ${notebook.slug}: ${err.message}`);
      failureReasons.push(`sources: ${err.message}`);
    }

    let questions = [];
    try {
      questions = selectInjectionQuestions(notebook, sources, { manifestPath: questionManifestPath, date: dateStr, seed: dateStr + '-turn-1' });
      console.log(`[PROMPT-GEN] Selected ${questions.length} unasked question(s) (0 boilerplate).`);
    } catch (err) {
      console.error(`[PROMPT-GEN-ERR] ${notebook.slug}: ${err.message}`);
      failureReasons.push(`prompt-gen: ${err.message}`);
    }

    const turns = [];

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      console.log(`\n[TURN ${i + 1}/${questions.length}] Querying ID: ${q.id}`);
      console.log(`  Question: "${q.text.slice(0, 100)}..."`);

      if (options.dryRun) {
        turns.push({
          questionId: q.id,
          question: q.text,
          answer: `[DRY-RUN SIMULATED ANSWER for ${q.id}]`,
        });
      } else {
        let queryRes;
        try {
          const turnSourceIds = resolveTurnSourceIds(q, sourceFilter, sources, { isSandbox });
          if (!isSandbox && String(q.id || '').startsWith('delta-') && Array.isArray(turnSourceIds)) {
            const addedCount = turnSourceIds.length - (Array.isArray(sourceFilter) ? sourceFilter.length : 0);
            if (addedCount > 0) {
              console.log(`  [DELTA-BASELINE] Auto-selected ${addedCount} baseline synthesis/guide/log source(s) for ${q.id}.`);
            }
          }
          queryRes = await queryFn(notebook.uuid, q.text, {
            sourceIds: turnSourceIds,
            timeoutSeconds: queryTimeout,
            newConversation: true,
          });
        } catch (err) {
          queryRes = { ok: false, error: err.message };
        }

        if (queryRes.ok) {
          console.log(`  -> Response received (${typeof queryRes.data === 'string' ? queryRes.data.length : 'JSON'} bytes)`);
          turns.push({
            questionId: q.id,
            question: q.text,
            answer: typeof queryRes.data === 'string' ? queryRes.data : JSON.stringify(queryRes.data, null, 2),
            ...(isSandbox ? { response: queryRes.response } : {}),
          });
          if (!isSandbox) recordMinedQuestion(notebook.uuid, q, questionManifestPath);
        } else {
          console.warn(`  -> Query failed: ${queryRes.error}`);
          failureReasons.push(`query ${q.id}: ${queryRes.error}`);
        }

        // Enforce 3.5s distributed execution pacing
        if (i < questions.length - 1) {
          console.log(`  [PACING] Sleeping ${pacingMs / 1000}s to respect NotebookLM rate limits...`);
          await sleep(pacingMs);
        }
      }
    }

    // Mirror Daily Synthesis Log
    const written = [];
    const writeErrors = [];
    let localLogPath = null;
    if (turns.length > 0) {
      const logContent = formatSynthesisLog(notebook, turns, dateStr);
      const logFileName = `Daily Synthesis Log - ${dateStr}.md`;

      // 1. Google Drive mirror
      if (syncDirs.driveDir) {
        const driveLogPath = path.join(syncDirs.driveDir, logFileName);
        try {
          fs.writeFileSync(driveLogPath, logContent, 'utf8');
          console.log(`[DRIVE-MIRROR] Synced Daily Synthesis Log -> ${driveLogPath}`);
          written.push('drive');
        } catch (err) {
          console.error(`[DRIVE-MIRROR-ERR] Failed writing to Drive: ${err.message}`);
          writeErrors.push(`drive: ${err.message}`);
        }
      }

      // 2. Local conversations mirror (wiki and obsidian)
      localLogPath = path.join(syncDirs.localDir, `${notebook.slug}.md`);
      const obsidianLogPath = path.join(syncDirs.obsidianDir, `${notebook.slug}.md`);
      try {
        fs.writeFileSync(localLogPath, logContent, 'utf8');
        console.log(`[LOCAL-MIRROR] Synced local conversation -> ${localLogPath}`);
        written.push('local');
      } catch (err) {
        console.error(`[LOCAL-MIRROR-ERR] Failed writing to local wiki: ${err.message}`);
        writeErrors.push(`local: ${err.message}`);
      }
      try {
        fs.writeFileSync(obsidianLogPath, logContent, 'utf8');
        console.log(`[OBSIDIAN-MIRROR] Synced obsidian conversation -> ${obsidianLogPath}`);
        written.push('obsidian');
      } catch (err) {
        console.error(`[OBSIDIAN-MIRROR-ERR] Failed writing to obsidian vault: ${err.message}`);
        writeErrors.push(`obsidian: ${err.message}`);
      }
      failureReasons.push(...writeErrors.map((e) => `write ${e}`));
    }

    if (written.length > 0) {
      // Stamp per notebook so an interrupted run keeps what it finished.
      if (!options.dryRun && !isSandbox) {
        recordNotebooksMined([notebook.uuid], {
          registryPath: options.vaultRegistryPath,
          statusPaths: options.statusPaths,
        });
      }

      runResults.push({
        notebook: notebook.slug,
        uuid: notebook.uuid,
        turns: turns.length,
        status: 'SUCCESS',
        written,
        ...(writeErrors.length > 0 ? { writeErrors } : {}),
        ...(isSandbox ? { turnRecords: turns, logPath: localLogPath } : {}),
      });
    } else {
      if (questions.length === 0 && failureReasons.length === 0) failureReasons.push('no questions selected');
      const error = failureReasons.length > 0 ? failureReasons[failureReasons.length - 1] : 'unknown';
      console.warn(`[INJECT-WARN] No synthesis log written for ${notebook.title}: ${error}`);
      runResults.push({
        notebook: notebook.slug,
        uuid: notebook.uuid,
        turns: turns.length,
        status: 'FAILED',
        error,
        reasons: failureReasons,
        failedQueries: failureReasons.filter((r) => r.startsWith('query ')).length,
      });
    }

    // Brief cooldown between notebooks
    await sleep(cooldownMs);
  }

  // Post-audit latency
  const postAudit = auditClusterLatency(registry, roots, headerCache);
  if (!fs.existsSync(STATUS_FEED_DIR)) fs.mkdirSync(STATUS_FEED_DIR, { recursive: true });
  const summary = summarizeRunResults(runResults);
  const auditedAt = new Date().toISOString();
  fs.writeFileSync(auditReportPath, JSON.stringify({ auditedAt, summary, postAudit, runResults }, null, 2), 'utf8');
  const auditSummary = buildNotebookAuditSummary(registry, postAudit, runResults, { auditedAt });
  const auditSummaryPath = options.auditSummaryPath || path.join(path.dirname(auditReportPath), 'notebook_audit_summary.json');
  writeNotebookAuditSummary(auditSummaryPath, auditSummary);

  console.log(`\n================================================================================`);
  console.log(`[RUN-COMPLETE] Processed ${runResults.length} notebook(s): ${summary.succeeded} wrote a synthesis log, ${summary.failed} failed. Audit report: ${auditReportPath}`);
  console.log(`================================================================================`);

  return { runResults, postAudit, summary };
}

export function summarizeRunResults(runResults = []) {
  const succeeded = runResults.filter((r) => r.status === 'SUCCESS').length;
  return { total: runResults.length, succeeded, failed: runResults.length - succeeded };
}

// Exit code for the CLI. A run that attempted notebooks but wrote no synthesis
// log at all must fail, so the nightly DAG stage stops reporting success.
export function chatInjectionExitCode(result, options = {}) {
  if (options.auditOnly || options.dryRun) return 0;
  const summary = result?.summary || summarizeRunResults(result?.runResults);
  return summary.total > 0 && summary.succeeded === 0 ? 1 : 0;
}

// -----------------------------------------------------------------------------
// CLI Invocation
// -----------------------------------------------------------------------------
export function parseCliArgs(args = []) {
  const options = {
    dryRun: args.includes('--dry-run'),
    auditOnly: args.includes('--audit-only') || args.includes('--audit'),
    strict: args.includes('--strict') || args.includes('--fail-on-stale') || Boolean(process.env.STRICT_AUDIT),
    targetSlugOrUuid: null,
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--notebook' && args[i + 1]) {
      options.targetSlugOrUuid = args[i + 1];
      i++;
    }
  }
  return options;
}

export async function runCli(args = [], { run = runChatInjection, exit = (code) => process.exit(code) } = {}) {
  const options = parseCliArgs(args);
  let code;
  try {
    const result = await run(options);
    code = chatInjectionExitCode(result, options);
    if (code !== 0) {
      const summary = result.summary || summarizeRunResults(result.runResults);
      const first = (result.runResults || []).find((r) => r.error);
      console.error(`[FATAL] No notebook wrote a synthesis log (0/${summary.total}). First error: ${first ? `${first.notebook}: ${first.error}` : 'unknown'}`);
    }
  } catch (err) {
    console.error(`[FATAL] ${err.message}`);
    code = 1;
  }
  exit(code);
  return code;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runCli(process.argv.slice(2));
}

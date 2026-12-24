import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import { CLI_MAX_BUFFER } from "../core/spawn-cli.mjs";
import { canonicalizeJson, signSigilEnvelope } from "../watch-competitors-v2.mjs";

const MODEL = "gemini-decision-2";
const MAX_DIFF_CHARS = 24_000;

function getClient(apiKey = process.env.GEMINI_API_KEY) {
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required for kb-sync drift triage.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1beta" },
  });
}

/**
 * Evaluates a single drifted file's unified diff using gemini-decision-2
 * with zero output tokens and calibrated confidence thresholds.
 */
export async function evaluateDriftDiff({
  filePath,
  diffText,
  notebookId = "unknown",
  minConfidence = 0.75,
  client = getClient(),
}) {
  const truncatedDiff =
    diffText.length > MAX_DIFF_CHARS
      ? `${diffText.slice(0, MAX_DIFF_CHARS)}\n... [TRUNCATED AT ${MAX_DIFF_CHARS} CHARS]`
      : diffText;

  const input = JSON.stringify({
    filePath,
    notebookId,
    diff: truncatedDiff,
  });

  const result = await client.decisions.create({
    model: MODEL,
    input,
    questions: {
      drift_severity: {
        type: "score",
        instructions:
          "Rate the architectural and factual severity of the drift shown in `diff`.",
        criteria: [
          "Cosmetic: whitespace, markdown formatting, link anchors, or timestamp churn only.",
          "Minor wording: phrasing clarifications with identical technical behavior and paths.",
          "Stale reference: outdated script name, CLI flag, file path, or version number.",
          "Breaking contract: schema change, invariant violation, or contradictory system rule.",
        ],
      },
      violates_routing_invariant: {
        type: "noul",
        instructions:
          "Does `diff` indicate a violation of kb-sync invariants (software/historical domain mixing, >380 KiB pack bloat, delete-then-upload instead of atomic replace, or hardcoded secrets)?",
        criteria: {
          true_description:
            "Mixes exclude_from_master_kb software packs into historical packs, breaks atomic upload rules, or leaks credentials.",
          false_description:
            "Preserves domain isolation, atomic pack replacement, and secret boundaries.",
        },
      },
      remediation_action: {
        type: "choice",
        instructions:
          "What remediation path should kb-sync execute for this drifted file?",
        criteria: {
          auto_ignore:
            "Cosmetic or benign wording drift (severity < 1.0) requiring no pack rebuild or ticket.",
          auto_refresh_pack:
            "Routine doc/path update safe for automated replacePackFamilyAtomic refresh.",
          stage_pr_card:
            "Material spec/contract drift or invariant risk requiring a staged mobile-inbox action card.",
          other:
            "Ambiguous diff that requires manual operator inspection.",
        },
      },
      affects_public_surface: {
        type: "noul",
        instructions:
          "Does `diff` touch public-facing documentation (`rewritelabs.io` or `DESIGN.md`) rather than internal KB packs?",
        criteria: {
          true_description:
            "Modifies public-facing site copy, external API docs, rewritelabs.io pages, or DESIGN.md.",
          false_description:
            "Scoped to internal KB packs, scripts, templates, or internal operational docs.",
        },
      },
    },
  });

  const severity = result.answers.drift_severity;
  const invariant = result.answers.violates_routing_invariant;
  const action = result.answers.remediation_action;
  const publicSurface = result.answers.affects_public_surface;

  // Fail-closed escalation rules:
  // 1. Invariant violation probability >= 0.65 always escalates.
  // 2. Severity >= 2.0 or confidence below threshold escalates to stage_pr_card.
  let resolvedAction = action.choice;
  if (invariant.noul >= 0.65 || severity.score >= 2.0) {
    resolvedAction = "stage_pr_card";
  } else if (action.confidence < minConfidence || resolvedAction === "other") {
    resolvedAction = severity.score >= 1.0 ? "stage_pr_card" : "auto_ignore";
  }

  return {
    filePath,
    notebookId,
    action: resolvedAction,
    severityScore: Number(severity.score.toFixed(3)),
    severityConfidence: severity.confidence,
    severityProbabilities: severity.probabilities,
    invariantViolationProb: invariant.noul,
    affectsPublicSurfaceProb: publicSurface?.noul ?? null,
    actionChoice: action.choice,
    actionConfidence: action.confidence,
    usage: result.usage,
  };
}

/**
 * Batch-triages a list of drifted relative paths against a git base ref (default HEAD~1).
 */
export async function triageDriftedFiles({
  repoRoot = process.cwd(),
  baseRef = "HEAD~1",
  files = [],
  client = null,
}) {
  const results = [];

  for (const entry of files) {
    const filePath = typeof entry === "string" ? entry : entry.filePath;
    const notebookId =
      typeof entry === "string" ? "unknown" : entry.notebookId ?? "unknown";

    let diffText = "";
    try {
      diffText = execFileSync(
        "git",
        ["-C", repoRoot, "diff", baseRef, "--", filePath],
        { encoding: "utf8", windowsHide: true, maxBuffer: CLI_MAX_BUFFER }
      );
    } catch {
      const absPath = path.resolve(repoRoot, filePath);
      diffText = fs.existsSync(absPath) ? fs.readFileSync(absPath, "utf8") : "";
    }

    if (!diffText.trim()) {
      results.push({
        filePath,
        notebookId,
        action: "auto_ignore",
        severityScore: 0,
        reason: "empty_diff",
      });
      continue;
    }

    client ??= getClient();

    const evaluation = await evaluateDriftDiff({
      filePath,
      diffText,
      notebookId,
      client,
    });
    results.push(evaluation);
  }

  return {
    totalEvaluated: results.length,
    autoIgnore: results.filter((r) => r.action === "auto_ignore"),
    autoRefreshPack: results.filter((r) => r.action === "auto_refresh_pack"),
    stagePrCard: results.filter((r) => r.action === "stage_pr_card"),
    results,
  };
}

/**
 * Formats a stage_pr_card evaluation into a mobile-inbox drop Markdown action card
 * compatible with scripts/validate-drive-findings.mjs (validateMobileInboxDrop).
 */
export function formatMobileInboxActionCard(
  item,
  {
    created = new Date().toISOString(),
    source = "kb-sync-drift-triage",
    skill = "triage-drift",
  } = {}
) {
  const safePath = String(item.filePath || "unknown").replace(/[\r\n]/g, " ");
  const slug = safePath
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "drift-item";

  const frontmatter = [
    "---",
    `source: ${source}`,
    `skill: ${skill}`,
    "status: drop",
    `topic: "drift-triage: ${safePath}"`,
    `created: ${created}`,
    "action_type: action_card",
    `action_id: drift-${slug}`,
    `notebook_id: ${item.notebookId ?? "unknown"}`,
    `severity_score: ${item.severityScore ?? 0}`,
    `invariant_violation_prob: ${item.invariantViolationProb ?? 0}`,
    "---",
  ].join("\n");

  const body = [
    `# Drift Triage Action Card: ${safePath}`,
    "",
    `- **Notebook ID:** \`${item.notebookId ?? "unknown"}\``,
    `- **Severity Score:** ${item.severityScore ?? 0} (confidence: ${item.severityConfidence ?? "n/a"})`,
    `- **Invariant Violation Probability:** ${item.invariantViolationProb ?? 0}`,
    `- **Public Surface Probability:** ${item.affectsPublicSurfaceProb ?? "n/a"}`,
    `- **Model Choice:** \`${item.actionChoice ?? item.action}\` (resolved: \`${item.action}\`)`,
    "",
    "### Recommended Actions",
    `1. Inspect the drift diff for \`${safePath}\` and verify \`categories.json\` ownership and 380 KiB pack boundaries.`,
    "2. If pack refresh is required, execute via `replacePackFamilyAtomic` rather than delete-then-upload.",
    "",
    "### Acceptance Criteria",
    "- [ ] Drift root cause is reconciled or intentionally accepted.",
    "- [ ] `npm run lint:invariants` and `npm run test:atomic-pack-guardrail` pass.",
  ].join("\n");

  return `${frontmatter}\n${body}\n`;
}

/**
 * Formats a stage_pr_card evaluation into an RFC 8785 JCS-canonicalized Sigil v1.0.0 envelope.
 * Signs with Ed25519 when keyPair ({ privateKeyPem, keyId }) is provided.
 */
export function formatSigilDriftEnvelope(
  item,
  {
    createdAt = new Date().toISOString(),
    expiresInMs = 7 * 24 * 60 * 60 * 1000,
    senderEndpointId = "ep_kbsync_drift_triage",
    senderOwnerId = "kb-sync",
    keyPair = null,
  } = {}
) {
  const expiresAt = new Date(new Date(createdAt).getTime() + expiresInMs).toISOString();
  const unsignedEnvelope = {
    protocol: "sigil/1.0.0",
    message_id: `msg_${crypto.randomUUID()}`,
    created_at: createdAt,
    expires_at: expiresAt,
    sender: {
      endpoint_id: senderEndpointId,
      owner_id: senderOwnerId,
    },
    body: {
      type: "kb_sync_drift_action_card",
      file_path: item.filePath,
      notebook_id: item.notebookId ?? "unknown",
      action: item.action,
      severity_score: item.severityScore ?? 0,
      invariant_violation_prob: item.invariantViolationProb ?? 0,
      affects_public_surface_prob: item.affectsPublicSurfaceProb ?? null,
    },
  };

  if (keyPair?.privateKeyPem && keyPair?.keyId) {
    const signed = signSigilEnvelope(unsignedEnvelope, keyPair.privateKeyPem, keyPair.keyId);
    return {
      envelope: signed,
      canonicalJson: canonicalizeJson(signed),
    };
  }

  return {
    envelope: unsignedEnvelope,
    canonicalJson: canonicalizeJson(unsignedEnvelope),
  };
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = process.argv.slice(2);
  const filesIdx = args.indexOf("--files");
  const baseIdx = args.indexOf("--base");
  const outIdx = args.indexOf("--out");

  if (filesIdx === -1 || !args[filesIdx + 1]) {
    console.error(
      "Usage: node scripts/triage-drift.mjs --files <f1,f2,...> [--base HEAD~1] [--out report.json]"
    );
    process.exit(1);
  }

  const files = args[filesIdx + 1]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const baseRef =
    baseIdx !== -1 && args[baseIdx + 1] ? args[baseIdx + 1] : "HEAD~1";
  const report = await triageDriftedFiles({ files, baseRef });

  if (outIdx !== -1 && args[outIdx + 1]) {
    fs.writeFileSync(args[outIdx + 1], JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));
}

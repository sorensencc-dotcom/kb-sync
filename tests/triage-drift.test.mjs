import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateDriftDiff,
  formatMobileInboxActionCard,
  formatSigilDriftEnvelope,
  triageDriftedFiles,
} from "../scripts/triage-drift.mjs";
import { validateMobileInboxDrop } from "../scripts/validate-drive-findings.mjs";
import { generateSigilKeyPair, verifySigilEnvelope } from "../watch-competitors-v2.mjs";

function mockClient({
  score = 0.2,
  invariantProb = 0.02,
  publicSurfaceProb = 0.05,
  choice = "auto_ignore",
  conf = 0.94,
} = {}) {
  return {
    decisions: {
      async create() {
        return {
          answers: {
            drift_severity: {
              type: "score",
              score,
              confidence: conf,
              probabilities: { "0": 0.9, "1": 0.1, "2": 0, "3": 0 },
              legend: { "0": "Cosmetic", "1": "Minor", "2": "Stale", "3": "Breaking" },
            },
            violates_routing_invariant: {
              type: "noul",
              noul: invariantProb,
              confidence: Math.max(invariantProb, 1 - invariantProb),
            },
            remediation_action: {
              type: "choice",
              choice,
              confidence: conf,
              probabilities: { [choice]: conf },
            },
            affects_public_surface: {
              type: "noul",
              noul: publicSurfaceProb,
              confidence: Math.max(publicSurfaceProb, 1 - publicSurfaceProb),
            },
          },
          usage: { total_input_tokens: 180, total_output_tokens: 0, total_tokens: 180 },
        };
      },
    },
  };
}

test("auto-ignores cosmetic markdown drift with high confidence", async () => {
  const res = await evaluateDriftDiff({
    filePath: "docs/README.md",
    diffText: "- Trailing space \n+ Trailing space",
    client: mockClient({ score: 0.05, invariantProb: 0.01, choice: "auto_ignore", conf: 0.96 }),
  });
  assert.equal(res.action, "auto_ignore");
  assert.equal(res.usage.total_output_tokens, 0);
  assert.equal(res.affectsPublicSurfaceProb, 0.05);
});

test("forces stage_pr_card when routing invariant violation probability >= 0.65", async () => {
  const res = await evaluateDriftDiff({
    filePath: "core/categories.json",
    diffText: '+ "exclude_from_master_kb": false',
    client: mockClient({ score: 1.4, invariantProb: 0.88, choice: "auto_refresh_pack", conf: 0.81 }),
  });
  assert.equal(res.action, "stage_pr_card");
});

test("escalates low-confidence moderate drift to stage_pr_card", async () => {
  const res = await evaluateDriftDiff({
    filePath: "scripts/dispatch-multi-notebook.mjs",
    diffText: "- await replacePackFamilyAtomic()\n+ await deleteAndUpload()",
    minConfidence: 0.8,
    client: mockClient({ score: 1.5, invariantProb: 0.2, choice: "auto_refresh_pack", conf: 0.55 }),
  });
  assert.equal(res.action, "stage_pr_card");
});

test("formats stage_pr_card into a valid mobile-inbox drop action card", () => {
  const card = formatMobileInboxActionCard(
    {
      filePath: "modules/wiki/schema.md",
      notebookId: "679b8bab-2d87-42cb-a726-6dc54c83acc2",
      action: "stage_pr_card",
      actionChoice: "stage_pr_card",
      severityScore: 2.4,
      severityConfidence: 0.91,
      invariantViolationProb: 0.12,
      affectsPublicSurfaceProb: 0.04,
    },
    { created: "2026-12-15T16:00:00.000Z" }
  );
  const validation = validateMobileInboxDrop(
    card,
    "2026-12-15T160000Z__kbsync__drift-schema.md"
  );
  assert.equal(validation.valid, true, `Expected valid mobile-inbox card, got errors: ${validation.errors?.join("; ")}`);
});

test("formats and signs stage_pr_card as RFC 8785 Sigil envelope", () => {
  const keyPair = generateSigilKeyPair();
  const { envelope, canonicalJson } = formatSigilDriftEnvelope(
    {
      filePath: "core/categories.json",
      notebookId: "679b8bab-2d87-42cb-a726-6dc54c83acc2",
      action: "stage_pr_card",
      severityScore: 2.8,
      invariantViolationProb: 0.88,
      affectsPublicSurfaceProb: 0.01,
    },
    { createdAt: "2026-12-15T16:00:00.000Z", keyPair }
  );
  assert.equal(verifySigilEnvelope(envelope, keyPair.publicKeyPem), true);
  assert.equal(canonicalJson.startsWith('{"body":'), true);
});

test("triageDriftedFiles skips GEMINI_API_KEY requirement when all diffs are empty", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const report = await triageDriftedFiles({
      files: ["__nonexistent_empty_diff_test__.md"],
    });
    assert.equal(report.totalEvaluated, 1);
    assert.equal(report.autoIgnore.length, 1);
    assert.equal(report.autoIgnore[0].action, "auto_ignore");
    assert.equal(report.autoIgnore[0].reason, "empty_diff");
    assert.equal(report.autoRefreshPack.length, 0);
    assert.equal(report.stagePrCard.length, 0);
  } finally {
    if (prevKey !== undefined) {
      process.env.GEMINI_API_KEY = prevKey;
    }
  }
});

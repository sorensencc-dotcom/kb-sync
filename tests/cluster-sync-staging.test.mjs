import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { replacePackFamilyAtomic } from '../scripts/nlm-pack-replace-gate.mjs';
import {
  PACK_FAMILY_ALIASES,
  findStagedPackFiles,
  runNotebookSweep,
  clusterSyncExitCode,
} from '../scripts/pipeline/cluster-sync-runner.mjs';

test('replacePackFamilyAtomic default upload uses source add not source upload via spawn spy', async () => {
  const spawnCalls = [];
  const spawnSpy = (cli, args, opts) => {
    spawnCalls.push({ cli, args, opts });
    return {
      status: 0,
      stdout: JSON.stringify({ source_id: 'src-added-123' }),
      stderr: '',
    };
  };

  let listCall = 0;
  const mockList = async () => {
    listCall++;
    if (listCall === 1) {
      return [];
    }
    return [{ id: 'src-added-123', title: 'pack_willow_run.txt', status: 2 }];
  };

  const result = await replacePackFamilyAtomic({
    cli: 'nlm',
    notebookId: '6fd7c40b-df90-444b-9c7a-a64682925856',
    packFiles: ['/tmp/pack_willow_run.txt'],
    expectedPartCount: 1,
    spawnFn: spawnSpy,
    runList: mockList,
    runDelete: async () => true,
    waitMs: 1,
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.newSourceIds, ['src-added-123']);
  assert.equal(spawnCalls.length, 1);
  assert.equal(spawnCalls[0].cli, 'nlm');
  assert.deepEqual(spawnCalls[0].args, [
    'source',
    'add',
    '6fd7c40b-df90-444b-9c7a-a64682925856',
    '--file',
    '/tmp/pack_willow_run.txt',
    '--json',
  ]);
  assert.equal(spawnCalls[0].args.includes('upload'), false);
});

test('replacePackFamilyAtomic default upload parses id and source.id and tolerates non-JSON prefix/output', async () => {
  const outputs = [
    JSON.stringify({ id: 'src-id-1' }),
    JSON.stringify({ source: { id: 'src-id-2' } }),
    'Uploading file...\n{"source_id": "src-id-3"}\nDone.',
  ];
  let idx = 0;
  const spawnSpy = () => ({
    status: 0,
    stdout: outputs[idx++],
    stderr: '',
  });

  let listCall = 0;
  const mockList = async () => {
    listCall++;
    if (listCall === 1) return [];
    return [
      { id: 'src-id-1', status: 2 },
      { id: 'src-id-2', status: 2 },
      { id: 'src-id-3', status: 2 },
    ];
  };

  const result = await replacePackFamilyAtomic({
    cli: 'nlm',
    notebookId: '359b346c-6af7-4ba3-baef-b985c9e6e1af',
    packFiles: [
      'repo_knowledge_pack_part_aa.txt',
      'repo_knowledge_pack_part_ab.txt',
      'repo_knowledge_pack_part_ac.txt',
    ],
    expectedPartCount: 3,
    spawnFn: spawnSpy,
    runList: mockList,
    runDelete: async () => true,
    waitMs: 1,
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.newSourceIds, ['src-id-1', 'src-id-2', 'src-id-3']);
});

test('findStagedPackFiles alias finds repo_knowledge_pack_part_aa..ar for pack_agent_harness in a temp dir and excludes .bak.txt', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-staging-'));
  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  assert.deepEqual(PACK_FAMILY_ALIASES.pack_agent_harness, ['repo_knowledge_pack']);

  const parts = [
    'aa', 'ab', 'ac', 'ad', 'ae', 'af', 'ag', 'ah', 'ai',
    'aj', 'ak', 'al', 'am', 'an', 'ao', 'ap', 'aq', 'ar',
  ];
  for (const p of parts) {
    fs.writeFileSync(path.join(tmpDir, `repo_knowledge_pack_part_${p}.txt`), `part ${p}`);
  }
  // Backup files and unrelated files that must be excluded
  fs.writeFileSync(path.join(tmpDir, 'repo_knowledge_pack.bak.txt'), 'backup');
  fs.writeFileSync(path.join(tmpDir, 'repo_knowledge_pack_part_aa.bak.txt'), 'backup part');
  fs.writeFileSync(path.join(tmpDir, 'pack_agent_harness.bak.txt'), 'backup harness');
  fs.writeFileSync(path.join(tmpDir, 'unrelated_notes.txt'), 'unrelated');

  const matched = findStagedPackFiles(
    { key: 'agent_harness', pack_family: 'pack_agent_harness' },
    [tmpDir]
  );

  assert.equal(matched.length, 18);
  assert.deepEqual(
    matched.map((f) => path.basename(f)),
    parts.map((p) => `repo_knowledge_pack_part_${p}.txt`)
  );
  assert.equal(matched.some((f) => f.endsWith('.bak.txt')), false);
});

test('findStagedPackFiles still matches pack_willow_run and excludes .bak.txt', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-willow-'));
  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(tmpDir, 'pack_willow_run.txt'), 'willow run content');
  fs.writeFileSync(path.join(tmpDir, 'pack_willow_run.bak.txt'), 'willow run backup');
  fs.writeFileSync(path.join(tmpDir, 'repo_knowledge_pack_part_aa.txt'), 'software part');

  const matched = findStagedPackFiles(
    { key: 'willow_run', pack_family: 'pack_willow_run' },
    [tmpDir]
  );

  assert.deepEqual(matched, [path.join(tmpDir, 'pack_willow_run.txt')]);
});

test('findStagedPackFiles matches numeric multipart parts and prefers parts over monolithic pack file', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-master-kb-'));
  t.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(tmpDir, 'pack_master_kb_part1.txt'), 'part 1');
  fs.writeFileSync(path.join(tmpDir, 'pack_master_kb_part2.txt'), 'part 2');
  fs.writeFileSync(path.join(tmpDir, 'pack_master_kb_part3.txt'), 'part 3');
  fs.writeFileSync(path.join(tmpDir, 'pack_master_kb.txt'), 'monolithic file');
  fs.writeFileSync(path.join(tmpDir, 'pack_master_kb_part1.bak.txt'), 'backup part');

  const matched = findStagedPackFiles(
    { key: 'master-kb', pack_family: 'pack_master_kb', multipart: true },
    [tmpDir]
  );

  assert.equal(matched.length, 3);
  assert.deepEqual(
    matched.map((f) => path.basename(f)),
    ['pack_master_kb_part1.txt', 'pack_master_kb_part2.txt', 'pack_master_kb_part3.txt']
  );
  assert.equal(matched.some((f) => f.endsWith('.bak.txt')), false);
  assert.equal(matched.some((f) => path.basename(f) === 'pack_master_kb.txt'), false);
});

test('runNotebookSweep logs a clear WARN naming pack family and directories searched when nothing is staged (does not throw)', async (t) => {
  const emptyDir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-empty1-'));
  const emptyDir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-empty2-'));
  t.after(() => {
    fs.rmSync(emptyDir1, { recursive: true, force: true });
    fs.rmSync(emptyDir2, { recursive: true, force: true });
  });

  const logs = [];
  const origLog = console.log;
  console.log = (...args) => logs.push(args.join(' '));
  t.after(() => {
    console.log = origLog;
  });

  const summary = await runNotebookSweep(
    {
      key: 'agent_harness',
      uuid: '359b346c-6af7-4ba3-baef-b985c9e6e1af',
      pack_family: 'pack_agent_harness',
      has_pack: true,
    },
    {
      isDryRun: true,
      candidateDirs: [emptyDir1, emptyDir2],
    }
  );

  assert.equal(summary.status, 'SUCCESS');
  const warnLines = logs.filter((l) => l.includes('[WARN]'));
  assert.equal(warnLines.length > 0, true, 'Expected at least one WARN log line');
  assert.equal(
    warnLines.some(
      (l) =>
        l.includes('pack_agent_harness') &&
        l.includes(emptyDir1) &&
        l.includes(emptyDir2)
    ),
    true,
    `Expected WARN log to include pack_agent_harness and candidateDirs, got: ${warnLines.join('\n')}`
  );
});

test('runNotebookSweep does not clear quarantine when dryRun or when pack staging files are missing', async (t) => {
  const { recordQuarantine, loadQuarantine, clearQuarantine } = await import('../scripts/pipeline/cluster-sync-runner.mjs');
  const testId = 'test-quarantine-preservation-uuid';
  recordQuarantine(testId, 'test-key', 'Upload status 3 failed');
  t.after(() => {
    clearQuarantine(testId);
  });

  assert.ok(loadQuarantine().quarantined[testId]);

  // Dry-run should NOT clear quarantine even if sweep completes
  await runNotebookSweep(
    {
      key: 'test-key',
      uuid: testId,
      pack_family: 'pack_test',
      has_pack: true,
    },
    { isDryRun: true, candidateDirs: [] }
  );

  assert.ok(loadQuarantine().quarantined[testId], 'Quarantine must NOT be cleared on dryRun');

  // Live run with missing staged pack files should also NOT clear quarantine
  await runNotebookSweep(
    {
      key: 'test-key',
      uuid: testId,
      pack_family: 'pack_test',
      has_pack: true,
    },
    { isDryRun: false, candidateDirs: [] }
  );

  assert.ok(loadQuarantine().quarantined[testId], 'Quarantine must NOT be cleared when pack upload is skipped');
});

test('DEFAULT_PACK_CANDIDATE_DIRS prioritizes local .nlm_pack before parent ../.nlm_pack', async () => {
  const { DEFAULT_PACK_CANDIDATE_DIRS } = await import('../scripts/pipeline/cluster-sync-runner.mjs');
  assert.equal(DEFAULT_PACK_CANDIDATE_DIRS.length, 2);
  assert.equal(path.basename(DEFAULT_PACK_CANDIDATE_DIRS[0]), '.nlm_pack');
  assert.equal(DEFAULT_PACK_CANDIDATE_DIRS[0].includes('kb-sync'), true, 'Local kb-sync .nlm_pack must come first');
});

test('findStagedPackFiles multipart skips unchunked file in earlier candidate dir when parts exist in later candidate dir', (t) => {
  const dirWithUnchunked = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-unchunked-'));
  const dirWithParts = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-parts-'));
  t.after(() => {
    fs.rmSync(dirWithUnchunked, { recursive: true, force: true });
    fs.rmSync(dirWithParts, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(dirWithUnchunked, 'repo_knowledge_pack.txt'), '32MB unchunked pack');
  fs.writeFileSync(path.join(dirWithParts, 'repo_knowledge_pack_part_aa.txt'), 'part aa');
  fs.writeFileSync(path.join(dirWithParts, 'repo_knowledge_pack_part_ab.txt'), 'part ab');

  const matched = findStagedPackFiles(
    { key: 'agent-harness', pack_family: 'pack_agent_harness', multipart: true },
    [dirWithUnchunked, dirWithParts]
  );

  assert.equal(matched.length, 2);
  assert.deepEqual(
    matched.map((f) => path.basename(f)),
    ['repo_knowledge_pack_part_aa.txt', 'repo_knowledge_pack_part_ab.txt']
  );
});

test('findStagedPackFiles multipart returns empty array when no parts exist even if unchunked file is present', (t) => {
  const dirWithUnchunked = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-sync-unchunked-only-'));
  t.after(() => {
    fs.rmSync(dirWithUnchunked, { recursive: true, force: true });
  });

  fs.writeFileSync(path.join(dirWithUnchunked, 'repo_knowledge_pack.txt'), '32MB unchunked pack');

  const matched = findStagedPackFiles(
    { key: 'agent-harness', pack_family: 'pack_agent_harness', multipart: true },
    [dirWithUnchunked]
  );

  assert.equal(matched.length, 0, 'Must never return unchunked file for multipart notebook');
});

test('runNotebookSweep bypasses pack upload when pack_writer is master', async (t) => {
  const { recordQuarantine, loadQuarantine, clearQuarantine } = await import('../scripts/pipeline/cluster-sync-runner.mjs');
  const testId = 'test-master-writer-bypass-uuid';
  recordQuarantine(testId, 'agent-harness', 'prior error');
  t.after(() => {
    clearQuarantine(testId);
  });

  const summary = await runNotebookSweep(
    {
      key: 'agent-harness',
      uuid: testId,
      pack_family: 'pack_agent_harness',
      has_pack: true,
      multipart: true,
      pack_writer: 'master',
    },
    { isDryRun: false, candidateDirs: [] }
  );

  assert.equal(summary.status, 'SUCCESS');
  assert.equal(summary.packDispatched, false);
  assert.equal(Boolean(loadQuarantine().quarantined[testId]), false, 'Quarantine must be cleared on successful bypass');
});

test('runNotebookSweep injects dynamic question battery via queryNotebookFn during live sweep', async () => {
  const injectedCalls = [];
  const questionManifestPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'question-manifest-')), 'manifest.json');
  const summary = await runNotebookSweep(
    {
      key: 'dev_triage',
      uuid: 'cb0498ce-1ea5-4668-9f65-ac368753404e',
      pack_family: 'pack_dev_triage',
      has_pack: false,
    },
    {
      isDryRun: false,
      maxQuestionsToInject: 2,
      questionManifestPath,
      generateQuestionBattery: () => ({
        entropy: 4.312,
        source: 'ast_entities',
        questions: [
          { id: 'q1', text: 'Investigate recent CI triage failure in Open Dev Issues.' },
          { id: 'q2', text: 'Cross-reference quarantine healing with outbox receipt sync.' },
          { id: 'q3', text: 'Third question beyond maxQuestionsToInject.' },
        ],
      }),
      queryNotebookFn: async (notebookId, qText) => {
        injectedCalls.push({ notebookId, qText });
        return { ok: true, status: 0, stdout: '{}', stderr: '' };
      },
    }
  );

  assert.equal(summary.status, 'SUCCESS');
  assert.equal(summary.questionsMined, 3);
  assert.equal(summary.questionsInjected, 2);
  assert.equal(injectedCalls.length, 2);
  assert.equal(injectedCalls[0].notebookId, 'cb0498ce-1ea5-4668-9f65-ac368753404e');
  assert.equal(injectedCalls[0].qText, 'Investigate recent CI triage failure in Open Dev Issues.');
});

test('runNotebookSweep blocks software entity questions before injecting into historical notebooks', async () => {
  const injectedCalls = [];
  const questionManifestPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'historical-question-manifest-')), 'manifest.json');
  const summary = await runNotebookSweep(
    {
      key: 'daily',
      uuid: '1b4861a3-931f-4632-8fc1-343a8dd37df8',
      pack_family: 'pack_daily',
      has_pack: false,
    },
    {
      isDryRun: false,
      maxQuestionsToInject: 3,
      questionManifestPath,
      generateQuestionBattery: () => ({
        entropy: 4.312,
        source: 'ast_entities',
        questions: [
          {
            id: 'leaked-entity',
            entityId: 'kb-sync--scripts-schedule-task-wrapper-KB-Sync-Research.ps1--00d8ca28',
            sourcePath: 'wiki/entities/kb-sync--scripts-schedule-task-wrapper-KB-Sync-Research.ps1--00d8ca28.md',
            text: 'Investigate a recently modified software entity.',
          },
          { id: 'leaked-path', text: 'Investigate scripts/lint-invariants.mjs in CIC Daily Research.' },
          { id: 'domain', text: 'Analyze primary documentary sources for CIC Daily Research.' },
        ],
      }),
      queryNotebookFn: async (notebookId, qText) => {
        injectedCalls.push({ notebookId, qText });
        return { ok: true };
      },
    }
  );

  assert.equal(summary.status, 'SUCCESS');
  assert.equal(summary.questionsMined, 1);
  assert.equal(summary.questionsInjected, 1);
  assert.deepEqual(injectedCalls.map((call) => call.qText), ['Analyze primary documentary sources for CIC Daily Research.']);
});

test('runNotebookSweep deduplicates repeated entity questions within and across runs', async () => {
  const questionManifestPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'question-manifest-')), 'manifest.json');
  const injectedCalls = [];
  const notebook = {
    key: 'dev_triage',
    uuid: 'cb0498ce-1ea5-4668-9f65-ac368753404e',
    pack_family: 'pack_dev_triage',
    has_pack: false,
  };
  const options = {
    isDryRun: false,
    maxQuestionsToInject: 3,
    questionManifestPath,
    generateQuestionBattery: () => ({
      entropy: 4.312,
      source: 'ast_entities',
      questions: [
        { id: 'q1', entityId: 'entity-1', text: 'Investigate the same entity.' },
        { id: 'q2', entityId: 'entity-1', text: '  Investigate   the same entity. ' },
        { id: 'q3', entityId: 'entity-2', text: 'Investigate the same entity.' },
      ],
    }),
    queryNotebookFn: async (notebookId, qText) => {
      injectedCalls.push({ notebookId, qText });
      return { ok: true };
    },
  };

  const first = await runNotebookSweep(notebook, options);
  const second = await runNotebookSweep(notebook, options);

  assert.equal(first.questionsInjected, 2, 'same entity and normalized question should dispatch once');
  assert.equal(second.questionsInjected, 0, 'successfully answered keys should be skipped on the next run');
  assert.equal(injectedCalls.length, 2, 'different entity IDs remain distinct manifest keys');
  const manifest = JSON.parse(fs.readFileSync(questionManifestPath, 'utf8'));
  assert.equal(manifest.last_mined_answer_keys.length, 2);
});

test('runNotebookSweep stops querying an entity after its first failed lookup in the run', async () => {
  const injectedCalls = [];
  const summary = await runNotebookSweep(
    {
      key: 'dev_triage',
      uuid: 'cb0498ce-1ea5-4668-9f65-ac368753404e',
      pack_family: 'pack_dev_triage',
      has_pack: false,
    },
    {
      isDryRun: false,
      maxQuestionsToInject: 5,
      questionManifestPath: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'question-manifest-')), 'manifest.json'),
      generateQuestionBattery: () => ({
        entropy: 4,
        source: 'ast_entities',
        questions: [
          { id: 'q1', entityId: 'missing-entity', text: 'Look up its missing source file.' },
          { id: 'q2', entityId: 'missing-entity', text: 'Try the dead tag again.' },
          { id: 'artifact-720d6142-1787571571-16da', tag: 'artifact-720d6142-1787571571-16da', text: 'Look up the dead artifact tag.' },
          { id: 'dead-tag-repeat', tag: 'artifact-720d6142-1787571571-16da', text: 'Try the dead artifact tag again.' },
          { id: 'q3', entityId: 'live-entity', text: 'Query an unrelated entity.' },
        ],
      }),
      queryNotebookFn: async (notebookId, qText) => {
        injectedCalls.push(qText);
        if (qText.includes('missing source file')) return { ok: false, status: 1, stderr: 'ENOENT: source file not found' };
        if (qText.includes('dead artifact tag')) return { ok: false, status: 1, stderr: 'tag not found' };
        return { ok: true, status: 0 };
      },
    }
  );

  assert.equal(summary.questionsInjected, 1);
  assert.deepEqual(injectedCalls, [
    'Look up its missing source file.',
    'Look up the dead artifact tag.',
    'Query an unrelated entity.',
  ]);
});

test('runNotebookSweep reports INJECTION_FAILED when every question injection fails', async () => {
  const summary = await runNotebookSweep(
    {
      key: 'dev_triage',
      uuid: 'cb0498ce-1ea5-4668-9f65-ac368753404e',
      pack_family: 'pack_dev_triage',
      has_pack: false,
    },
    {
      isDryRun: false,
      maxQuestionsToInject: 2,
      generateQuestionBattery: () => ({
        entropy: 1,
        source: 'ast_entities',
        questions: [{ id: 'q1', text: 'First question.' }, { id: 'q2', text: 'Second question.' }],
      }),
      queryNotebookFn: async () => ({ ok: false, status: 1, stdout: '', stderr: 'non-zero exit' }),
    }
  );

  assert.equal(summary.status, 'INJECTION_FAILED');
  assert.equal(summary.questionsInjected, 0);
  assert.match(summary.error, /All 2 question injection/);
});

test('clusterSyncExitCode is non-zero when any notebook failed, zero otherwise', () => {
  assert.equal(clusterSyncExitCode({ succeeded: 11, failed: 4 }), 1);
  assert.equal(clusterSyncExitCode({ succeeded: 0, failed: 1 }), 1);
  assert.equal(clusterSyncExitCode({ succeeded: 15, failed: 0 }), 0);
  assert.equal(clusterSyncExitCode({ succeeded: 0, failed: 0 }), 0);
});

test('runNotebookSweep invokes replacePackFn with hasPack: false to purge orphan packs on live sweep', async () => {
  const replaceCalls = [];
  const summary = await runNotebookSweep(
    {
      key: 'cuba-claims',
      uuid: 'c8360946-dbee-4a2c-b622-7f89b05695b0',
      has_pack: false,
    },
    {
      isDryRun: false,
      replacePackFn: async (params) => {
        replaceCalls.push(params);
        return { bypassed: true, reason: 'HAS_PACK_FALSE_PURGED', purgedOldSourceIds: ['src-pack'] };
      },
    }
  );
  assert.equal(summary.status, 'SUCCESS');
  assert.equal(replaceCalls.length, 1);
  assert.equal(replaceCalls[0].hasPack, false);
  assert.equal(replaceCalls[0].notebookId, 'c8360946-dbee-4a2c-b622-7f89b05695b0');
});





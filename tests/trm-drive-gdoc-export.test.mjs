import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ingestDriveFindings } from '../scripts/trm-ingest-drive.mjs';
import { fetchWithDriveRateLimitBackoff, isDriveRateLimitResponse } from '../scripts/trm-drive-common.mjs';

test('gdoc finding exports successfully and appends candidate evidence when doc fetcher succeeds', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trm-gdoc-export-test-'));
  const driveRoot = path.join(tmpDir, 'TRM-Research');
  const completedDir = path.join(driveRoot, '03_grok_completed');
  const rfcDir = path.join(tmpDir, 'wiki', 'research');
  fs.mkdirSync(completedDir, { recursive: true });
  fs.mkdirSync(rfcDir, { recursive: true });

  const stubFile = path.join(completedDir, 'GAP-01-findings READY.gdoc');
  fs.writeFileSync(stubFile, JSON.stringify({ doc_id: 'doc_123_abc', url: 'https://docs.google.com/document/d/doc_123_abc/edit' }));

  const mockDocContent = `---
gap_id: GAP-01
agent_origin: grok
agent_version: grok-mobile
source_type: web
verdict: CONFIRMED
verification_status: inferred
provenance_type: remote_agent_finding
not_primary_evidence: true
ready: true
---

### Findings Summary
Exported Google Doc finding successfully parsed.
`;

  // Mock doc fetcher
  const docFetcher = async (docId) => {
    if (docId === 'doc_123_abc') {
      return { ok: true, content: mockDocContent };
    }
    return { ok: false, error: 'Not found' };
  };

  const res = await ingestDriveFindings({
    driveRoot,
    rfcDir,
    debounceMs: 10,
    commit: false,
    logPath: path.join(tmpDir, 'Log.md'),
    docFetcher
  });

  assert.equal(res.ingestedCount, 1);
  assert.ok(!fs.existsSync(stubFile));
  assert.ok(fs.existsSync(path.join(driveRoot, '04_archive', 'completed')));

  const rfcPath = path.join(rfcDir, 'rfc-gap-01.md');
  assert.ok(fs.existsSync(rfcPath));
  const rfcContent = fs.readFileSync(rfcPath, 'utf8');
  assert.ok(rfcContent.includes('Exported Google Doc finding successfully parsed.'));
  assert.ok(rfcContent.includes('Verification Status**: `inferred`'));

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('fetchWithDriveRateLimitBackoff retries 403 RATE_LIMIT_EXCEEDED and does not retry 403 forbidden', async () => {
  assert.equal(isDriveRateLimitResponse(403, 'RATE_LIMIT_EXCEEDED'), true);
  assert.equal(isDriveRateLimitResponse(403, 'insufficientFilePermissions'), false);

  let rateCalls = 0;
  const okResp = await fetchWithDriveRateLimitBackoff(
    'https://www.googleapis.com/drive/v3/files/abc/export?mimeType=text%2Fplain',
    {},
    {
      rateLimitBackoffBaseMs: 5,
      maxAttempts: 3,
      fetchFn: async () => {
        rateCalls++;
        if (rateCalls < 3) {
          return new Response(JSON.stringify({ error: { errors: [{ reason: 'rateLimitExceeded' }] } }), { status: 403 });
        }
        return new Response('recovered-body', { status: 200 });
      }
    }
  );
  assert.equal(rateCalls, 3);
  assert.equal(okResp.status, 200);
  assert.equal(await okResp.text(), 'recovered-body');

  let authCalls = 0;
  const authResp = await fetchWithDriveRateLimitBackoff(
    'https://www.googleapis.com/drive/v3/files/abc/export?mimeType=text%2Fplain',
    {},
    {
      rateLimitBackoffBaseMs: 5,
      maxAttempts: 3,
      fetchFn: async () => {
        authCalls++;
        return new Response(JSON.stringify({ error: { errors: [{ reason: 'forbidden' }] } }), { status: 403 });
      }
    }
  );
  assert.equal(authCalls, 1);
  assert.equal(authResp.status, 403);
});

test('fetchWithDriveRateLimitBackoff retries transient 503 and network errors', async () => {
  let calls = 0;
  const resp = await fetchWithDriveRateLimitBackoff(
    'https://docs.google.com/document/d/doc_retry/export?format=txt',
    {},
    {
      rateLimitBackoffBaseMs: 5,
      maxAttempts: 3,
      fetchFn: async () => {
        calls++;
        if (calls === 1) throw new Error('ECONNRESET');
        if (calls === 2) return new Response('Service Unavailable', { status: 503 });
        return new Response('ok-after-retry', { status: 200 });
      }
    }
  );
  assert.equal(calls, 3);
  assert.equal(resp.status, 200);
  assert.equal(await resp.text(), 'ok-after-retry');
});

test('mobile-inbox gdoc retries transient docFetcher errors and leaves in inbox if still transient', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trm-gdoc-transient-'));
  const driveRoot = path.join(tmpDir, 'TRM-Research');
  const mobileInboxDir = path.join(driveRoot, 'mobile-inbox');
  const archiveRejectedDir = path.join(driveRoot, '04_archive', 'rejected');
  const archiveMobileInboxDir = path.join(driveRoot, '04_archive', 'mobile-inbox');
  fs.mkdirSync(mobileInboxDir, { recursive: true });
  fs.mkdirSync(archiveRejectedDir, { recursive: true });

  const gdocPath = path.join(mobileInboxDir, '2026-12-13T120000Z__action__kb-sync__act-transient-test.md.gdoc');
  fs.writeFileSync(gdocPath, JSON.stringify({ doc_id: 'doc_transient_123' }));

  // 1. Transient failure that recovers on attempt 2
  let fetchCalls = 0;
  const recoveringFetcher = async () => {
    fetchCalls++;
    if (fetchCalls < 2) return { ok: false, error: '503 Service Unavailable' };
    return {
      ok: true,
      content: `---
source: mobile-gemini-gdoc
skill: operational-ideas-harvest
topic: kb
action_type: antigravity_triage
intent: IMPLEMENT
action_id: act-transient-test
title: "Transient Recovery Card"
created: 2026-12-13T12:00:00Z
status: drop
---

Acceptance Criteria:
- Recover on retry.
`
    };
  };

  const resOk = await ingestDriveFindings({
    driveRoot,
    mobileInboxDir,
    archiveMobileInboxDir,
    archiveRejectedDir,
    debounceMs: 5,
    rateLimitBackoffBaseMs: 5,
    maxAttempts: 3,
    commit: false,
    logPath: path.join(tmpDir, 'Log.md'),
    docFetcher: recoveringFetcher,
    topicTargets: { kb: path.join(tmpDir, 'wiki', 'concepts', '2026-12-13') }
  });
  assert.equal(fetchCalls, 2);
  assert.equal(resOk.mobileIngestedCount, 1);
  assert.equal(fs.readdirSync(archiveRejectedDir).length, 0);

  // 2. Exhausted transient failure leaves .gdoc in mobile-inbox (does not quarantine)
  const gdocPath2 = path.join(mobileInboxDir, '2026-12-13T120500Z__action__kb-sync__act-still-transient.md.gdoc');
  fs.writeFileSync(gdocPath2, JSON.stringify({ doc_id: 'doc_transient_456' }));
  let exhaustedCalls = 0;
  const always503Fetcher = async () => {
    exhaustedCalls++;
    return { ok: false, error: '503 Service Unavailable' };
  };

  const resDeferred = await ingestDriveFindings({
    driveRoot,
    mobileInboxDir,
    archiveMobileInboxDir,
    archiveRejectedDir,
    debounceMs: 5,
    rateLimitBackoffBaseMs: 5,
    maxAttempts: 2,
    commit: false,
    logPath: path.join(tmpDir, 'Log.md'),
    docFetcher: always503Fetcher
  });
  assert.equal(exhaustedCalls, 2);
  assert.equal(resDeferred.mobileIngestedCount, 0);
  assert.ok(fs.existsSync(gdocPath2), 'Transiently failing gdoc must remain in mobile-inbox for retry');
  assert.equal(fs.readdirSync(archiveRejectedDir).length, 0);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});

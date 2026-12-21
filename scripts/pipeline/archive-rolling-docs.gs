/**
 * Google Apps Script: 14-day rolling retention archiver for native Google Docs
 * in folder `1g3UQc2LM7YcXgr6f0G9H0NByns66cZ7q` (Computers > ... > trm > research-gaps).
 *
 * Targets:
 * - TRM Operational Gaps & Synthesis
 * - Operational Ideas Harvest — Rolling Log
 *
 * Setup:
 * 1. Go to https://script.google.com -> New project.
 * 2. Paste this script and save.
 * 3. Run `archiveRollingDocs()` once with `DRY_RUN = true` to inspect logs.
 * 4. Set `DRY_RUN = false` and add a weekly/daily time-driven trigger on `archiveRollingDocs`
 *    (live schedule: Mondays 1:00–2:00 AM).
 */

const FOLDER_ID = '1g3UQc2LM7YcXgr6f0G9H0NByns66cZ7q';
const RETENTION_DAYS = 14;
const DRY_RUN = true;

const TARGET_DOC_PREFIXES = [
  'TRM Operational Gaps & Synthesis',
  'Operational Ideas Harvest',
];

// Matches YYYY-MM-DD even when immediately followed by ISO timestamp 'T' (where \b fails).
const ISO_DATE_RE = /\b(\d{4}-\d{2}-\d{2})(?=[\sT—–\-):.,]|$)/;

function archiveRollingDocs() {
  const folder = DriveApp.getFolderById(FOLDER_ID);
  const cutoffIso = computeCutoffIso_(RETENTION_DAYS);
  Logger.log(`[ARCHIVE] Folder=${FOLDER_ID} cutoff=${cutoffIso} dryRun=${DRY_RUN}`);

  const files = folder.getFilesByType(MimeType.GOOGLE_DOCS);
  while (files.hasNext()) {
    const file = files.next();
    const name = file.getName();
    if (!TARGET_DOC_PREFIXES.some((prefix) => name.indexOf(prefix) === 0)) continue;
    if (name.indexOf('— Archive ') !== -1 || name.indexOf('- Archive ') !== -1) continue;
    // Only archive the active rolling docs (skip legacy Oct 2026 standalone snapshots).
    if (file.getLastUpdated().toISOString().slice(0, 10) < '2026-11-01') continue;

    archiveSingleDoc_(folder, file, cutoffIso);
  }
}

function archiveSingleDoc_(folder, file, cutoffIso) {
  const docName = file.getName();
  const docId = file.getId();
  const updated = file.getLastUpdated().toISOString().slice(0, 10);
  const doc = DocumentApp.openById(docId);
  const body = doc.getBody();
  const numChildren = body.getNumChildren();

  // Partition body elements into dated sections.
  // Matches H1-H3 headings, markdown-style ## headings, or known rolling-log header lines.
  const sections = [];
  let current = null;
  const sampleLines = [];

  for (let i = 0; i < numChildren; i++) {
    const el = body.getChild(i);
    const type = el.getType();
    let dateStr = null;
    let headingText = null;

    if (type === DocumentApp.ElementType.PARAGRAPH) {
      const p = el.asParagraph();
      const text = p.getText().trim();
      const heading = p.getHeading();
      if (text && sampleLines.length < 5) {
        sampleLines.push(`[${heading}] ${text.slice(0, 90)}`);
      }
      const isHeading =
        heading === DocumentApp.ParagraphHeading.HEADING1 ||
        heading === DocumentApp.ParagraphHeading.HEADING2 ||
        heading === DocumentApp.ParagraphHeading.HEADING3;
      const isDatedHeaderLine =
        /^(?:#{1,3}\s+|Run\s+Log\s*[—–-]|Operational\s+Gaps\s*(?:&|and)\s*Synthesis\s*[—–-]|Date\s*:)/i.test(text);

      if ((isHeading || isDatedHeaderLine) && ISO_DATE_RE.test(text)) {
        dateStr = text.match(ISO_DATE_RE)[1];
        headingText = text;
      }
    }

    if (dateStr) {
      if (current) sections.push(current);
      current = {
        date: dateStr,
        month: dateStr.slice(0, 7),
        heading: headingText,
        startIndex: i,
        endIndex: i,
      };
    } else if (current) {
      current.endIndex = i;
    }
  }
  if (current) sections.push(current);

  const toArchive = sections.filter((s) => s.date < cutoffIso);
  const keptCount = sections.length - toArchive.length;

  Logger.log(
    `[ARCHIVE] "${docName}" (id=${docId}, updated=${updated}): totalSections=${sections.length} keep=${keptCount} archive=${toArchive.length}`
  );
  if (sections.length === 0 && sampleLines.length > 0) {
    Logger.log(`  sample lines:\n    ${sampleLines.join('\n    ')}`);
  }
  if (toArchive.length === 0) return;

  // Group sections to archive by YYYY-MM.
  const byMonth = {};
  for (const s of toArchive) {
    if (!byMonth[s.month]) byMonth[s.month] = [];
    byMonth[s.month].push(s);
  }

  for (const month of Object.keys(byMonth).sort()) {
    const archiveName = `${docName} — Archive ${month}`;
    const monthSections = byMonth[month];
    Logger.log(
      `  -> ${archiveName}: ${monthSections.length} section(s) [${monthSections.map((s) => s.date).join(', ')}]`
    );

    if (DRY_RUN) continue;

    const archiveDoc = getOrCreateArchiveDoc_(folder, archiveName);
    const archiveBody = archiveDoc.getBody();
    const existingText = archiveBody.getText();

    for (const s of monthSections) {
      // Idempotency: skip if the exact section heading is already archived.
      if (existingText.indexOf(s.heading) !== -1) {
        Logger.log(`     skip duplicate heading: ${s.heading}`);
        continue;
      }
      for (let idx = s.startIndex; idx <= s.endIndex; idx++) {
        appendElementCopy_(archiveBody, body.getChild(idx));
      }
    }
    archiveDoc.saveAndClose();
  }

  if (DRY_RUN) return;

  // Remove archived elements bottom-up so earlier indices stay valid.
  // Google Docs forbids deleting the very last paragraph in a document section, so clear it instead.
  const sortedDesc = toArchive.slice().sort((a, b) => b.startIndex - a.startIndex);
  for (const s of sortedDesc) {
    for (let idx = s.endIndex; idx >= s.startIndex; idx--) {
      if (body.getNumChildren() <= 1) break;
      const el = body.getChild(idx);
      if (idx === body.getNumChildren() - 1) {
        if (el.getType() === DocumentApp.ElementType.PARAGRAPH) {
          el.asParagraph().clear();
        }
        continue;
      }
      body.removeChild(el);
    }
  }
  doc.saveAndClose();
  Logger.log(`[ARCHIVE] Updated "${docName}" (removed ${toArchive.length} section(s)).`);
}

function getOrCreateArchiveDoc_(folder, archiveName) {
  const existing = folder.getFilesByName(archiveName);
  if (existing.hasNext()) {
    return DocumentApp.openById(existing.next().getId());
  }
  const newDoc = DocumentApp.create(archiveName);
  const newFile = DriveApp.getFileById(newDoc.getId());
  folder.addFile(newFile);
  DriveApp.getRootFolder().removeFile(newFile);
  newDoc.getBody().appendParagraph(archiveName).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  return newDoc;
}

function appendElementCopy_(targetBody, el) {
  const copy = el.copy();
  const type = copy.getType();
  if (type === DocumentApp.ElementType.PARAGRAPH) {
    targetBody.appendParagraph(copy.asParagraph());
  } else if (type === DocumentApp.ElementType.LIST_ITEM) {
    targetBody.appendListItem(copy.asListItem());
  } else if (type === DocumentApp.ElementType.TABLE) {
    targetBody.appendTable(copy.asTable());
  } else if (type === DocumentApp.ElementType.HORIZONTAL_RULE) {
    targetBody.appendHorizontalRule();
  }
}

function computeCutoffIso_(retentionDays) {
  const now = new Date();
  const utc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  utc.setUTCDate(utc.getUTCDate() - retentionDays);
  return utc.toISOString().slice(0, 10);
}

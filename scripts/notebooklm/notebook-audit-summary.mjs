import { writeFileAtomic } from '../../core/atomic-write.mjs';

export const ENTROPY_LOOP_TURN_THRESHOLD = 12;

export function buildNotebookAuditSummary(registry = [], postAudit = {}, runResults = [], options = {}) {
  const auditedAt = options.auditedAt || new Date().toISOString();
  const statusMap = new Map();
  for (const entry of [...(postAudit?.stale || []), ...(postAudit?.fresh || []), ...(postAudit?.missing || []), ...(postAudit?.notebooks || [])]) {
    const key = entry?.uuid || entry?.id || entry?.slug;
    if (key) statusMap.set(String(key).toLowerCase(), entry);
  }
  const runMap = new Map();
  for (const res of runResults || []) {
    const key = res?.uuid || res?.id || res?.notebook;
    if (key) runMap.set(String(key).toLowerCase(), res);
  }

  const notebooks = registry.map((nb) => {
    const id = String(nb.uuid || nb.id || '');
    const auditEntry = statusMap.get(id.toLowerCase()) || statusMap.get(String(nb.slug || '').toLowerCase()) || {};
    const runEntry = runMap.get(id.toLowerCase()) || runMap.get(String(nb.slug || '').toLowerCase()) || {};
    const turns = Number(runEntry.turns ?? auditEntry.turns ?? 0) || 0;
    const byteSize = Number(runEntry.byteSize ?? auditEntry.byteSize ?? auditEntry.byte_size ?? 0) || 0;
    const repeatedDelta = Boolean(runEntry.entropyLoop || auditEntry.entropy_loop_flag);
    const missingSources = Array.isArray(auditEntry.missing_sources)
      ? auditEntry.missing_sources
      : (Array.isArray(runEntry.missingSources) ? runEntry.missingSources : []);

    return {
      name: nb.title || nb.name || nb.slug || id,
      id,
      in_21_cluster: Boolean(nb.isCanonical),
      last_synthesized_at: auditEntry.lastSynthesizedAt || auditEntry.last_synthesized_at || (runEntry.status === 'SUCCESS' ? auditedAt : null),
      turns,
      byte_size: byteSize,
      entropy_loop_flag: repeatedDelta || turns >= ENTROPY_LOOP_TURN_THRESHOLD,
      missing_sources: missingSources,
    };
  });

  return {
    schema_version: '1.0',
    audited_at: auditedAt,
    cluster_count: notebooks.filter((n) => n.in_21_cluster).length,
    total_notebooks: notebooks.length,
    entropy_loop_count: notebooks.filter((n) => n.entropy_loop_flag).length,
    notebooks,
  };
}

export function writeNotebookAuditSummary(outputPath, summary) {
  writeFileAtomic(outputPath, JSON.stringify(summary, null, 2));
  return outputPath;
}

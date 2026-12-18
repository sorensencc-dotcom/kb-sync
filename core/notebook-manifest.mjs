const RETIRED_SWEEP_STATUS = 'EXCLUDED_RETIRED';

export function isRetiredNotebook(entry) {
  return entry?.retired === true || entry?.sweep_status === RETIRED_SWEEP_STATUS;
}

export function notebookPartition(entry) {
  const partition = entry?.partition;
  return typeof partition === 'string' && partition.trim() ? partition.trim() : null;
}

function clusterEntries(cluster) {
  if (Array.isArray(cluster)) return cluster;
  if (cluster && typeof cluster === 'object' && Array.isArray(cluster.notebooks)) return cluster.notebooks;
  return null;
}

export function manifestNotebooks(manifest) {
  const clusters = manifest?.clusters;
  if (!clusters || typeof clusters !== 'object') return [];

  const notebooks = [];
  for (const [clusterKey, cluster] of Object.entries(clusters)) {
    const entries = clusterEntries(cluster);
    if (!entries) continue;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      notebooks.push({ ...entry, cluster: clusterKey });
    }
  }
  return notebooks;
}

export function retiredNotebookIds(manifest) {
  const ids = new Set();
  for (const entry of manifestNotebooks(manifest)) {
    if (isRetiredNotebook(entry) && entry.uuid) {
      ids.add(String(entry.uuid).toLowerCase());
    }
  }
  return ids;
}

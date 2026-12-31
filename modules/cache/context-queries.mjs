/**
 * Pure, side-effect-free query and payload-capping helpers for the local SQLite
 * knowledge cache (`kb_documents` + `kb_fts`). Shared by both the offline TRM
 * triage engine and the live MCP memory server.
 */

export const MAX_RESPONSE_BYTES = 65536;

export function stripNullish(value) {
  if (Array.isArray(value)) {
    return value.map(stripNullish);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== null && v !== undefined) {
        out[k] = stripNullish(v);
      }
    }
    return out;
  }
  return value;
}

export function capTextPayload(text, maxBytes = MAX_RESPONSE_BYTES) {
  const str = String(text ?? '');
  if (Buffer.byteLength(str, 'utf8') <= maxBytes) return str;
  const noticeReserve = 128;
  const targetBytes = Math.max(0, maxBytes - noticeReserve);
  let buf = Buffer.from(str, 'utf8').subarray(0, targetBytes);
  // Trim trailing incomplete UTF-8 continuation bytes
  while (buf.length > 0 && (buf[buf.length - 1] & 0xc0) === 0x80) {
    buf = buf.subarray(0, buf.length - 1);
  }
  if (buf.length > 0 && (buf[buf.length - 1] & 0x80) !== 0) {
    // Drop leading multi-byte start byte if it may be incomplete
    let start = buf.length - 1;
    while (start > 0 && (buf[start] & 0xc0) === 0x80) start--;
    const lead = buf[start];
    const expectedLen =
      (lead & 0xe0) === 0xc0 ? 2 : (lead & 0xf0) === 0xe0 ? 3 : (lead & 0xf8) === 0xf0 ? 4 : 1;
    if (buf.length - start < expectedLen) {
      buf = buf.subarray(0, start);
    }
  }
  const omittedBytes = Buffer.byteLength(str, 'utf8') - buf.length;
  return `${buf.toString('utf8')}\n\n[TRUNCATED: omitted ${omittedBytes} bytes; max_bytes=${maxBytes}]`;
}

export function capJsonListPayload(items, maxBytes = MAX_RESPONSE_BYTES) {
  const cleaned = stripNullish(Array.isArray(items) ? items : []);
  const fullJson = JSON.stringify(cleaned, null, 2);
  if (Buffer.byteLength(fullJson, 'utf8') <= maxBytes) {
    return fullJson;
  }
  const kept = [...cleaned];
  while (kept.length > 0) {
    kept.pop();
    const candidate = JSON.stringify(
      {
        items: kept,
        truncated: true,
        omitted_count: cleaned.length - kept.length,
        max_bytes: maxBytes
      },
      null,
      2
    );
    if (Buffer.byteLength(candidate, 'utf8') <= maxBytes) {
      return candidate;
    }
  }
  return JSON.stringify(
    {
      items: [],
      truncated: true,
      omitted_count: cleaned.length,
      max_bytes: maxBytes
    },
    null,
    2
  );
}

function recordSpurSearchHits(options, results) {
  if (!options?.spurSession || !Array.isArray(results) || results.length === 0) return;
  for (const row of results) {
    const contentId = row.file_path || String(row.id);
    if (!contentId) continue;
    options.spurSession.recordRetrieved({
      contentId,
      sourceRole: 'cache',
      mediaType: 'text/markdown'
    });
    options.spurSession.recordGrounded({
      contentId,
      scope: row.category || 'all',
      cached: true
    });
  }
}

export function handleQueryContextCache(dbInstance, { query, category = 'all', limit = 5 }, options = {}) {
  if (!query || typeof query !== 'string' || !query.trim()) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Error: A valid query string is required.' }]
    };
  }

  let cleanQuery = query.trim();
  if (!/[*":]/.test(cleanQuery) && !/\b(AND|OR|NOT)\b/.test(cleanQuery)) {
    const tokens = cleanQuery.split(/\s+/).filter(Boolean);
    cleanQuery = tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' OR ');
  }

  let sql = `
    SELECT 
      d.id,
      d.topic,
      d.category,
      d.file_path,
      snippet(kb_fts, 2, '[MATCH]', '[/MATCH]', '...', 32) AS snippet,
      bm25(kb_fts) AS rank
    FROM kb_fts
    JOIN kb_documents d ON d.id = kb_fts.id
    WHERE kb_fts MATCH ?
  `;

  const params = [cleanQuery];

  if (category && category !== 'all') {
    sql += ' AND d.category = ?';
    params.push(category);
  }

  sql += ' ORDER BY rank LIMIT ?';
  params.push(Number(limit) || 5);

  try {
    const stmt = dbInstance.prepare(sql);
    const results = stmt.all(...params);
    recordSpurSearchHits(options, results);

    return {
      content: [
        {
          type: 'text',
          text: capJsonListPayload(results)
        }
      ]
    };
  } catch (err) {
    try {
      const fallbackSql = `
        SELECT 
          d.id,
          d.topic,
          d.category,
          d.file_path,
          snippet(kb_fts, 2, '[MATCH]', '[/MATCH]', '...', 32) AS snippet,
          bm25(kb_fts) AS rank
        FROM kb_fts
        JOIN kb_documents d ON d.id = kb_fts.id
        WHERE kb_fts MATCH ?
        ${category && category !== 'all' ? 'AND d.category = ?' : ''}
        ORDER BY rank LIMIT ?
      `;
      const fallbackParams = [`"${query.replace(/"/g, '""')}"`];
      if (category && category !== 'all') fallbackParams.push(category);
      fallbackParams.push(Number(limit) || 5);

      const stmt = dbInstance.prepare(fallbackSql);
      const results = stmt.all(...fallbackParams);
      recordSpurSearchHits(options, results);

      return {
        content: [
          {
            type: 'text',
            text: capJsonListPayload(results)
          }
        ]
      };
    } catch {
      return {
        isError: true,
        content: [{ type: 'text', text: `Search failed: ${err.message}` }]
      };
    }
  }
}

export function handleFetchTopicNote(dbInstance, { topic }, options = {}) {
  if (!topic || typeof topic !== 'string') {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Error: A valid topic parameter is required.' }]
    };
  }

  const cleanTopic = topic.trim().toLowerCase();
  let result = dbInstance.prepare(`
    SELECT id, category, topic, file_path, content, sha256, last_updated
    FROM kb_documents
    WHERE id = ? OR topic = ? OR topic = ?
    LIMIT 1
  `).get(topic, topic, cleanTopic);

  if (!result) {
    result = dbInstance.prepare(`
      SELECT id, category, topic, file_path, content, sha256, last_updated
      FROM kb_documents
      WHERE LOWER(topic) = ? OR file_path LIKE ?
      LIMIT 1
    `).get(cleanTopic, `%${cleanTopic}%`);
  }

  if (!result) {
    return {
      isError: true,
      content: [{ type: 'text', text: `Topic "${topic}" not found in local cache.` }]
    };
  }

  if (options.spurSession && result) {
    options.spurSession.recordRetrieved({
      contentId: result.file_path || result.topic || String(result.id),
      sourceRole: 'vault',
      mediaType: 'text/markdown'
    });
  }

  return {
    content: [
      {
        type: 'text',
        text: capTextPayload(result.content)
      }
    ]
  };
}

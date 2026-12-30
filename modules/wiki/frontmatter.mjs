import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { writeFileAtomic } from '../../core/atomic-write.mjs';
import { acquireLock } from '../trm/storage/transaction-manager.mjs';

export const ALLOWED_CATEGORIES = new Set([
  'daemons', 'utilities', 'sync-tools', 'adapters', 'mcp-servers', 'scaffolds', 'prototypes', 'wiki', 'research', 'lessons'
]);

export const ALLOWED_STATUSES = new Set([
  'active', 'beta', 'archived', 'draft', 'proposed',
  'resolved', 'closed_noise', 'quarantined'
]);

// What a synthesis model may propose. The other values are set by people or by the
// gap and lesson pipelines, and a category also picks the page's vault folder.
export const SYNTHESIS_CATEGORIES = [...ALLOWED_CATEGORIES].filter((value) => !['research', 'lessons'].includes(value));
export const SYNTHESIS_STATUSES = ['active', 'beta', 'archived'];

/** Renders values as a union for a prompt's JSON schema: "a" | "b". */
export const promptUnion = (values) => values.map((value) => JSON.stringify(value)).join(' | ');

function invalid(message) {
  const error = new Error(`Invalid wiki frontmatter: ${message}`);
  error.code = 'WIKI_METADATA_INVALID';
  return error;
}

function sanitizeYamlScalarLines(rawHeader) {
  return rawHeader
    .replace(
      /^([ \t]*(?:title|source_title|description|summary):[ \t]+)(?!["'\[{|>-])(.+:[ \t]+.+)$/gm,
      (_, prefix, value) => `${prefix}${JSON.stringify(value.trim())}`
    )
    .replace(
      /^([ \t]*(?:title|source_title|description|summary):[ \t]+)"(.*)"[ \t]*$/gm,
      (line, prefix, inner) => {
        if (!inner.includes('\\$') && !/(?<!\\)"/.test(inner)) return line;
        const cleaned = inner.replace(/\\\$/g, '$').replace(/\\"/g, '"');
        return `${prefix}${JSON.stringify(cleaned)}`;
      }
    );
}

export function parseWikiFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)([\s\S]*)$/);
  if (!match) {
    if (/^---(?:\r?\n|$)/.test(content)) throw invalid('missing closing YAML delimiter');
    return { frontmatter: {}, body: content, hasFrontmatter: false, sanitizedYaml: false };
  }
  let frontmatter;
  let sanitizedYaml = false;
  try {
    frontmatter = match[1].trim() === '' ? {} : yaml.load(match[1]);
  } catch (error) {
    const sanitized = sanitizeYamlScalarLines(match[1]);
    if (sanitized !== match[1]) {
      try {
        frontmatter = yaml.load(sanitized);
        sanitizedYaml = true;
      } catch {
        throw invalid(error.message);
      }
    } else {
      throw invalid(error.message);
    }
  }
  if (!frontmatter || typeof frontmatter !== 'object' || Array.isArray(frontmatter) || frontmatter instanceof Date) throw invalid('YAML header must be a mapping');
  if (typeof frontmatter.title === 'number' || typeof frontmatter.title === 'boolean') {
    frontmatter.title = String(frontmatter.title);
    sanitizedYaml = true;
  }
  for (const key of ['title', 'source_title', 'category', 'status', 'sourceRepository']) {
    if (frontmatter[key] !== undefined && typeof frontmatter[key] !== 'string') throw invalid(`${key} must be a string`);
  }
  return { frontmatter, body: match[2], hasFrontmatter: true, sanitizedYaml };
}

export function formatWikiFrontmatter(frontmatter, body, eol = '\n') {
  if (!ALLOWED_CATEGORIES.has(frontmatter.category)) throw invalid(`unsupported category '${frontmatter.category}'`);
  if (!ALLOWED_STATUSES.has(frontmatter.status)) throw invalid(`unsupported status '${frontmatter.status}'`);
  let header;
  try { header = yaml.dump(frontmatter, { lineWidth: -1, noRefs: true }).replace(/\n/g, eol); }
  catch (error) { throw invalid(error.message); }
  return `---${eol}${header}${eol}---${eol}${body}`;
}

/**
 * Normalizes legacy frontmatter values ("knowledge" -> "wiki", "drop" -> "draft")
 * and injects a default frontmatter header when missing.
 *
 * @param {string} content
 * @param {{ title: string, defaultCategory: string, createdAt: string }} defaults
 * @returns {{ content: string, changed: boolean, action: 'added'|'fixed'|'unchanged' }}
 */
export function normalizeLegacyFrontmatterContent(content, { title, defaultCategory, createdAt }) {
  if (!content.startsWith('---')) {
    const header = `---\ntitle: "${title}"\ncategory: "${defaultCategory}"\nstatus: "active"\ncreated_at: "${createdAt}"\ntags:\n  - auto-healed\n  - ${defaultCategory}\n---\n\n`;
    return { content: header + content.trimStart(), changed: true, action: 'added' };
  }

  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) {
    return { content, changed: false, action: 'unchanged' };
  }

  let fm = match[1];
  const body = match[2];
  let changed = false;

  if (fm.includes('category: "knowledge"') || fm.includes('category: knowledge')) {
    fm = fm.replace(/category:\s*["']?knowledge["']?/g, 'category: "wiki"');
    changed = true;
  }
  if (!/category:\s*/.test(fm)) {
    fm += `\ncategory: "${defaultCategory}"`;
    changed = true;
  }
  if (fm.includes('status: "drop"') || fm.includes('status: drop')) {
    fm = fm.replace(/status:\s*["']?drop["']?/g, 'status: "draft"');
    changed = true;
  }

  if (!changed) {
    return { content, changed: false, action: 'unchanged' };
  }

  return { content: `---\n${fm}\n---\n${body}`, changed: true, action: 'fixed' };
}

/**
 * Recursively normalizes legacy frontmatter across markdown files in a directory.
 *
 * @param {string} rootDir
 * @param {{ skipDirPrefix?: string, useConversationDate?: boolean, onFileUpdated?: (relPath: string, action: 'added'|'fixed') => void }} [options]
 */
export function sanitizeDirectoryFrontmatter(rootDir, options = {}) {
  const { skipDirPrefix = '', useConversationDate = false, onFileUpdated } = options;

  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (skipDirPrefix && entry.name.startsWith(skipDirPrefix)) continue;
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        const lock = acquireLock(`${fullPath}.lock`);
        try {
          const content = fs.readFileSync(fullPath, 'utf8');
          const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          const base = path.basename(entry.name, '.md');
          const title = base.replace(/[-_]+/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
          const defaultCategory = rel.includes('research/') ? 'research' : 'wiki';
          const dateMatch = useConversationDate ? rel.match(/conversations\/(\d{4}-\d{2}-\d{2})\//) : null;
          const createdAt = dateMatch ? dateMatch[1] : new Date().toISOString().slice(0, 10);

          const result = normalizeLegacyFrontmatterContent(content, { title, defaultCategory, createdAt });
          if (result.changed) {
            writeFileAtomic(fullPath, result.content);
            onFileUpdated?.(rel, result.action);
          }
        } finally {
          lock.release();
        }
      }
    }
  }

  walk(rootDir);
}

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sanitizeDirectoryFrontmatter } from '../modules/wiki/frontmatter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wikiDir = path.resolve(__dirname, '../obsidian/vault/wiki');

sanitizeDirectoryFrontmatter(wikiDir, {
  skipDirPrefix: '.transact',
  useConversationDate: true,
  onFileUpdated(rel, action) {
    console.log(action === 'added' ? 'Added FM to:' : 'Fixed FM in:', rel);
  }
});

console.log('Vault frontmatter scan & healing complete.');

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

// RFC pages that were never committed. Restore the page or drop the link, then delete its entry here.
const KNOWN_BROKEN = [
  'wiki/research/rfc-gap-05-cic-ford-executive-dynamics-politics--cic-ford-executive-dynamics-p-ca5b88f3.md',
  'wiki/research/rfc-gap-06-willow-run-videos--willow-run-videos-dynamic-gap-4523529f.md',
  'wiki/research/rfc-gap-04-cic-willys-overland--cic-willys-overland-dynamic-g-98f4fc3e.md',
  'wiki/research/rfc-gap-05-cic-reddit--cic-reddit-dynamic-gap-063217-be7d75a4.md',
  'wiki/research/rfc-gap-01-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-9e16714a.md',
  'wiki/research/rfc-gap-02-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-371e3430.md',
  'wiki/research/rfc-gap-03-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-e9cc58fc.md',
  'wiki/research/rfc-gap-04-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-16d25ab8.md',
  'wiki/research/rfc-gap-05-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-96ee3978.md',
  'wiki/research/rfc-gap-06-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-5dd0b0f5.md',
  'wiki/research/rfc-gap-07-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-d94976ca.md',
  'wiki/research/rfc-gap-08-cic-rouge-model-t-moving-assembly-line--cic-rouge-model-t-moving-asse-2356fe91.md',
  'wiki/research/rfc-gap-01-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-2f918efc.md',
  'wiki/research/rfc-gap-02-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-f11cb311.md',
  'wiki/research/rfc-gap-03-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-087f2acf.md',
  'wiki/research/rfc-gap-04-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-aadfce7f.md',
  'wiki/research/rfc-gap-05-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-d4b4effe.md',
  'wiki/research/rfc-gap-06-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-dbc167b3.md',
  'wiki/research/rfc-gap-07-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-0a2d2bb2.md',
  'wiki/research/rfc-gap-08-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-18cc9fb3.md',
  'wiki/research/rfc-gap-09-cic-miami-estate-florida-retirement--cic-miami-estate-florida-reti-b674e600.md',
  'wiki/research/rfc-gap-01-cic-ford-executive-dynamics-politics--cic-ford-executive-dynamics-p-383f3bbd.md',
  'wiki/research/rfc-gap-02-cic-ford-executive-dynamics-politics--cic-ford-executive-dynamics-p-b039a035.md',
  'wiki/research/rfc-gap-03-cic-ford-executive-dynamics-politics--cic-ford-executive-dynamics-p-d99c869e.md',
  'wiki/research/rfc-gap-04-cic-ford-executive-dynamics-politics--cic-ford-executive-dynamics-p-4d7bede4.md',
  'wiki/research/rfc-gap-06-cic-ford-executive-dynamics-politics--cic-ford-executive-dynamics-p-7ae47585.md',
  'wiki/research/rfc-gap-03-cic-reddit--cic-reddit-dynamic-gap-d65a2f-afbb892e.md',
  'wiki/research/rfc-gap-04-cic-reddit--cic-reddit-dynamic-gap-686bd2-482b5da4.md',
  'wiki/research/rfc-gap-01-cic-willys-overland--cic-willys-overland-dyn-src-e-65f4bcf2.md',
  'wiki/research/rfc-gap-02-cic-willys-overland--cic-willys-overland-dyn-src-e-dd170f59.md',
  'wiki/research/rfc-gap-03-cic-willys-overland--cic-willys-overland-dyn-src-e-a3544476.md',
  'wiki/research/rfc-gap-05-cic-willys-overland--cic-willys-overland-dynamic-g-b0a8f029.md',
  'wiki/research/rfc-gap-06-cic-willys-overland--cic-willys-overland-dynamic-g-3b3523c6.md',
  'wiki/research/rfc-gap-01-cic-post-war--cic-post-war-dyn-src-85652703-4c3c9d18.md',
  'wiki/research/rfc-gap-02-cic-post-war--cic-post-war-dyn-src-85652703-05d0ab03.md',
  'wiki/research/rfc-gap-03-cic-post-war--cic-post-war-dynamic-gap-8a58-b221f29f.md',
  'wiki/research/rfc-gap-04-cic-post-war--cic-post-war-dynamic-gap-8a58-7f84467e.md',
  'wiki/research/rfc-gap-05-cic-post-war--cic-post-war-dynamic-gap-5160-a0fb4c85.md',
  'wiki/research/rfc-gap-06-cic-post-war--cic-post-war-dynamic-gap-5160-a0e05133.md',
  'wiki/research/rfc-gap-07-cic-post-war--cic-post-war-dynamic-gap-5160-9317e0b3.md',
  'wiki/research/rfc-gap-08-cic-post-war--cic-post-war-dynamic-gap-b50b-f6a481c5.md',
  'wiki/research/rfc-gap-01-cic-willow-run-aviation-engineering--cic-willow-run-aviation-engin-fec06913.md',
  'wiki/research/rfc-gap-02-cic-willow-run-aviation-engineering--cic-willow-run-aviation-engin-ba1c1110.md',
  'wiki/research/rfc-gap-03-cic-willow-run-aviation-engineering--cic-willow-run-aviation-engin-6bd571a8.md',
  'wiki/research/rfc-gap-04-cic-willow-run-aviation-engineering--cic-willow-run-aviation-engin-f5f6196d.md',
  'wiki/research/rfc-gap-05-cic-willow-run-aviation-engineering--cic-willow-run-aviation-engin-665b6515.md',
  'wiki/research/rfc-gap-06-cic-willow-run-aviation-engineering--cic-willow-run-aviation-engin-fc0c5001.md',
  'wiki/research/rfc-gap-02-cic-reddit--cic-reddit-dyn-src-30c1804e-t-d124d626.md',
];

test('all RFC links in trm-research-gaps.md resolve to existing files', () => {
  const gapsPath = path.join(REPO_ROOT, 'trm-research-gaps.md');
  const content = fs.readFileSync(gapsPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const broken = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const matches = line.matchAll(/\[RFC\]\(([^)]+)\)/g);
    for (const match of matches) {
      const target = match[1].split('#')[0];
      if (/^https?:\/\//i.test(target)) continue;
      const resolved = path.resolve(REPO_ROOT, target);
      if (!fs.existsSync(resolved)) {
        broken.push(target);
      }
    }
  }

  assert.deepEqual(broken.filter((target) => !KNOWN_BROKEN.includes(target)), [], 'New broken RFC links in trm-research-gaps.md');
  assert.deepEqual(KNOWN_BROKEN.filter((target) => !broken.includes(target)), [], 'These links work now. Delete them from KNOWN_BROKEN');
});

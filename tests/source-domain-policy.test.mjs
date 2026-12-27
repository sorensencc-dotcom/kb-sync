import test from 'node:test';
import assert from 'node:assert/strict';
import { filterDomainSources } from '../scripts/notebooklm/source-domain-policy.mjs';

test('filterDomainSources keeps only IronLedger core sources for ironledger slug', () => {
  const sources = [
    { id: '1', title: 'IronLedger Double-Entry Architecture.md' },
    { id: '2', name: 'KMS Envelope Encryption Design' },
    { id: '3', displayName: 'Prometheus Metrics & Accounting' },
    { id: '4', title: 'Willow Run B-24 Assembly Line.md' },
  ];

  const filtered = filterDomainSources('ironledger', sources);
  assert.deepEqual(filtered.map(s => s.id), ['1', '2', '3']);
});

test('filterDomainSources filters recipe noise from willys-overland slug', () => {
  const sources = [
    { id: '1', title: 'Willys Overland CJ-2A Restoration Notes' },
    { id: '2', name: 'Jeep CJ2A Engine Rebuild' },
    { id: '3', title: 'Overland Campfire Recipe Cookbook' },
    { id: '4', displayName: 'Willys Kitchen Meal Prep Recipes' },
    { id: '5', title: 'Ford Politics Memo' },
  ];

  const filtered = filterDomainSources('Willys-Overland', sources);
  assert.deepEqual(filtered.map(s => s.id), ['1', '2']);
});

test('filterDomainSources returns list unchanged for other slugs and handles invalid inputs', () => {
  const sources = [{ id: 'a', title: 'Anything' }];
  assert.deepEqual(filterDomainSources('sigil', sources), sources);
  assert.deepEqual(filterDomainSources('', sources), sources);
  assert.deepEqual(filterDomainSources('ironledger', null), []);
});

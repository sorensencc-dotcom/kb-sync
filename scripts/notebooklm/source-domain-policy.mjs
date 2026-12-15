const IRONLEDGER_CORE = /(?:ironledger|double[- ]entry|ledger|kms|envelope encryption|prometheus|accounting)/i;
const RECIPE_SOURCE = /(?:recipe|recipes|cook(?:book|ing)|food|cuisine|meal|kitchen)/i;
const WILLYS_SOURCE = /(?:willys|overland|jeep|cj[- ]?2a)/i;

export function filterDomainSources(notebookSlug, sources) {
  const list = Array.isArray(sources) ? sources : [];
  const slug = String(notebookSlug || '').toLowerCase();
  if (slug === 'ironledger') {
    return list.filter((source) => IRONLEDGER_CORE.test(String(
      source?.title || source?.name || source?.displayName || '',
    )));
  }
  if (slug === 'willys-overland') {
    return list.filter((source) => {
      const title = String(source?.title || source?.name || source?.displayName || '');
      return WILLYS_SOURCE.test(title) && !RECIPE_SOURCE.test(title);
    });
  }
  return list;
}

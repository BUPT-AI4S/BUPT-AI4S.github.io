// Pure helpers for build_paper_rankings.mjs, kept separate so tests can import them.

const DAY = 86400000;

// Best known publication date as YYYY-MM-DD. Month-only dates use the 15th and
// year-only dates use 1 July, so the age estimate errs by at most half a period.
export function publicationDate(paper = {}, row = {}, year) {
  for (const value of [paper.published, row.publication_date, paper.dateRaw]) {
    const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value || '');
    if (!match || match[1] !== String(year)) continue;
    if (match[3]) return `${match[1]}-${match[2]}-${match[3]}`;
    if (match[2]) return `${match[1]}-${match[2]}-15`;
  }
  return `${year}-07-01`;
}

// Months between publication and the snapshot, never less than one so that a
// paper published last week is not ranked by dividing by almost zero.
export function monthsSince(date, retrievedAt) {
  const elapsed = (Date.parse(retrievedAt) - Date.parse(date + 'T00:00:00Z')) / DAY / 30.4375;
  return Math.max(1, Number.isFinite(elapsed) ? elapsed : 1);
}

export const monthlyCitations = (citations, date, retrievedAt) =>
  Math.round(citations / monthsSince(date, retrievedAt) * 10) / 10;

// Top `limit` ids overall and per discipline, ordered by `score` then id.
export function rankGroups(rows, disciplinesOf, disciplineIds, score, limit = 100) {
  const ordered = [...rows].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  const groups = { all: ordered.slice(0, limit).map(row => row.id) };
  for (const id of disciplineIds) {
    const ids = ordered.filter(row => disciplinesOf(row.id).includes(id)).slice(0, limit).map(row => row.id);
    if (ids.length) groups[id] = ids;
  }
  return groups;
}

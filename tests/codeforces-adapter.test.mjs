import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

// Reuse the same TypeScript-transpile helper from leetcode-adapter.test.mjs
async function importTypeScript(path) {
  const source = await readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  return import(`data:text/javascript,${encodeURIComponent(output)}`);
}

// ── Lightweight DOM stub ───────────────────────────────────────────────────────

/**
 * Simulates the Element API subset used by isAcceptedRow, submissionIdFromRow,
 * and acceptedIdsFromTable without requiring JSDOM.
 */
class RowStub {
  constructor(html) { this._html = html; }

  querySelector(selector) {
    if (selector === '.verdict-accepted') {
      return /class="[^"]*verdict-accepted[^"]*"/.test(this._html)
        ? { textContent: 'Accepted' } : null;
    }
    if (selector.includes('verdict-waiting') || selector.includes('verdict-testing') || selector.includes('status-waiting')) {
      return /class="[^"]*(?:verdict-waiting|verdict-testing|status-waiting)[^"]*"/.test(this._html)
        ? { textContent: 'Running' } : null;
    }
    if (selector === '.status-verdict-cell, td.status-small') {
      const m = this._html.match(
        /<td[^>]*class="[^"]*(?:status-verdict-cell|status-small)[^"]*"[^>]*>([\s\S]*?)<\/td>/i
      );
      if (!m) return null;
      return { textContent: m[1].replace(/<[^>]+>/g, '').trim() };
    }
    if (selector === 'a[href*="/submission/"]') {
      const m = this._html.match(/<a[^>]+href="([^"]*\/submission\/[^"]*)"[^>]*>/i);
      if (!m) return null;
      const raw = m[1];
      const href = raw.startsWith('/') ? `https://codeforces.com${raw}` : raw;
      return { href };
    }
    return null;
  }

  querySelectorAll() { return []; }

  get dataset() {
    const m = this._html.match(/data-submission-id="(\d+)"/);
    return { submissionId: m?.[1] };
  }
}

// ── isAcceptedRow ─────────────────────────────────────────────────────────────

test('isAcceptedRow detects .verdict-accepted CSS class (modern Codeforces)', async () => {
  const { isAcceptedRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = new RowStub('<tr><td><span class="verdict-accepted">Accepted</span></td></tr>');
  assert.equal(isAcceptedRow(row), true);
});

test('isAcceptedRow detects "Accepted" text in status-verdict-cell (older pages)', async () => {
  const { isAcceptedRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = new RowStub('<tr><td class="status-verdict-cell">Accepted</td></tr>');
  assert.equal(isAcceptedRow(row), true);
});

test('isAcceptedRow detects "OK" text in status-small (gym/older contest pages)', async () => {
  const { isAcceptedRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = new RowStub('<tr><td class="status-small">OK</td></tr>');
  assert.equal(isAcceptedRow(row), true);
});

test('isAcceptedRow is case-insensitive for both accepted and ok verdicts', async () => {
  const { isAcceptedRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(isAcceptedRow(new RowStub('<tr><td class="status-verdict-cell">ACCEPTED</td></tr>')), true);
  assert.equal(isAcceptedRow(new RowStub('<tr><td class="status-small">Ok</td></tr>')), true);
});

test('isAcceptedRow rejects Wrong Answer, TLE, and other non-accepted verdicts', async () => {
  const { isAcceptedRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(isAcceptedRow(new RowStub('<tr><td class="status-verdict-cell">Wrong answer on test 3</td></tr>')), false);
  assert.equal(isAcceptedRow(new RowStub('<tr><td class="status-verdict-cell">Time limit exceeded</td></tr>')), false);
  assert.equal(isAcceptedRow(new RowStub('<tr><td>Pending</td></tr>')), false);
});

test('isAcceptedRow does not match "Not accepted" as a substring of "accepted"', async () => {
  const { isAcceptedRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  // ACCEPTED_VERDICTS uses Set.has(), so only exact lowercase matches pass
  assert.equal(isAcceptedRow(new RowStub('<tr><td class="status-verdict-cell">Not accepted</td></tr>')), false);
});

// ── submissionIdFromRow ───────────────────────────────────────────────────────

test('submissionIdFromRow extracts ID from /contest/.../submission/... href', async () => {
  const { submissionIdFromRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = new RowStub('<tr><td><a href="/contest/1999/submission/274503821">274503821</a></td></tr>');
  assert.equal(submissionIdFromRow(row), '274503821');
});

test('submissionIdFromRow extracts ID from /problemset/submission/.../... href', async () => {
  const { submissionIdFromRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = new RowStub('<tr><td><a href="/problemset/submission/tourist/123456789">123456789</a></td></tr>');
  assert.equal(submissionIdFromRow(row), '123456789');
});

test('submissionIdFromRow returns null when no submission link is present', async () => {
  const { submissionIdFromRow } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = new RowStub('<tr><td><a href="/profile/tourist">tourist</a></td></tr>');
  assert.equal(submissionIdFromRow(row), null);
});

// ── isSubmissionsPage ─────────────────────────────────────────────────────────

test('isSubmissionsPage matches all known Codeforces submission URL patterns', async () => {
  const { isSubmissionsPage } = await importTypeScript('src/content/codeforces-adapter.ts');
  const matching = [
    '/contest/1999/my',
    '/contest/1999/my/',
    '/gym/104941/my',
    '/problemset/status',
    '/problemset/status/',
    '/problemset/status/tourist',
    '/submissions/tourist',
    '/profile/tourist',
  ];
  for (const pathname of matching) {
    assert.equal(isSubmissionsPage(pathname), true, `Expected match for ${pathname}`);
  }
});

test('isSubmissionsPage recognizes /problemset/status with various query strings and hashes', async () => {
  const { isSubmissionsPage } = await importTypeScript('src/content/codeforces-adapter.ts');
  const queryVariants = [
    '/problemset/status?my=on',
    '/problemset/status/?my=on',
    '/problemset/status?page=2&order=BY_ARRIVED_DESC',
    '/problemset/status/?page=2&order=BY_ARRIVED_DESC',
    '/problemset/status/tourist?page=3',
    '/problemset/status?my=on#table',
    '/problemset/status/?my=on#table',
    '/contest/1999/my?filter=accepted',
    '/contest/1999/my/?filter=accepted',
    '/submissions/tourist?page=2',
    '/profile/tourist?tab=submissions',
  ];
  for (const pathname of queryVariants) {
    assert.equal(isSubmissionsPage(pathname), true, `Expected match for ${pathname}`);
  }
});

test('isSubmissionsPage does not match problem, blog, or standings pages', async () => {
  const { isSubmissionsPage } = await importTypeScript('src/content/codeforces-adapter.ts');
  const nonMatching = [
    '/problemset/problem/1/A',
    '/problemset/problem/1/A?my=on',
    '/problemset/statusfake',
    '/problemset/status_overview',
    '/contest/1999/problem/A',
    '/contest/1999/standings',
    '/blog/entry/12345',
    '/group/abc/contest/1234',
  ];
  for (const pathname of nonMatching) {
    assert.equal(isSubmissionsPage(pathname), false, `Expected no match for ${pathname}`);
  }
});

// ── Phase 3: sourceCodeFromHtml ───────────────────────────────────────────────

test('sourceCodeFromHtml extracts source from <pre id="program-source-text">', async () => {
  const { sourceCodeFromHtml } = await importTypeScript('src/content/codeforces-adapter.ts');
  const html = `<html><body>
    <pre id="program-source-text" class="prettyprint">def solve():
    print("hello")</pre>
  </body></html>`;
  assert.equal(sourceCodeFromHtml(html), 'def solve():\n    print("hello")');
});

test('sourceCodeFromHtml decodes HTML entities in source code', async () => {
  const { sourceCodeFromHtml } = await importTypeScript('src/content/codeforces-adapter.ts');
  const html = `<pre id="program-source-text">if (a &lt; b &amp;&amp; c &gt; d) { x = &quot;hi&quot;; }</pre>`;
  assert.equal(sourceCodeFromHtml(html), 'if (a < b && c > d) { x = "hi"; }');
});

test('sourceCodeFromHtml falls back to first <pre class="prettyprint"> when id is absent', async () => {
  const { sourceCodeFromHtml } = await importTypeScript('src/content/codeforces-adapter.ts');
  const html = `<html><body>
    <pre class="prettyprint linenums">int main() { return 0; }</pre>
  </body></html>`;
  assert.equal(sourceCodeFromHtml(html), 'int main() { return 0; }');
});

test('sourceCodeFromHtml returns null when no source block is found', async () => {
  const { sourceCodeFromHtml } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(sourceCodeFromHtml('<html><body><p>No code here</p></body></html>'), null);
  assert.equal(sourceCodeFromHtml(''), null);
});

test('sourceCodeFromHtml returns null for an empty source block', async () => {
  const { sourceCodeFromHtml } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(sourceCodeFromHtml('<pre id="program-source-text">   </pre>'), null);
});

// ── htmlDecode ────────────────────────────────────────────────────────────────

test('htmlDecode handles all common HTML entities and numeric codes', async () => {
  const { htmlDecode } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(htmlDecode('&lt;&gt;&amp;&quot;&#39;'), `<>&"'`);
  assert.equal(htmlDecode('&#65;&#66;&#67;'), 'ABC');
  assert.equal(htmlDecode('no entities here'), 'no entities here');
});

// ── parseCodeforcesDate ───────────────────────────────────────────────────────

test('parseCodeforcesDate converts Sep/30/2024 17:30:45 format to ISO 8601', async () => {
  const { parseCodeforcesDate } = await importTypeScript('src/content/codeforces-adapter.ts');
  const iso = parseCodeforcesDate('Sep/30/2024 17:30:45');
  assert.ok(iso.startsWith('2024-09-30'), `Got: ${iso}`);
  assert.ok(iso.includes('T'), 'Should be ISO 8601 with T separator');
});

test('parseCodeforcesDate falls back to current time for unrecognised formats', async () => {
  const { parseCodeforcesDate } = await importTypeScript('src/content/codeforces-adapter.ts');
  const before = Date.now();
  const iso = parseCodeforcesDate('not a date');
  const after = Date.now();
  const parsed = new Date(iso).getTime();
  assert.ok(parsed >= before && parsed <= after, 'Should fall back to current time');
});

// ── rowDataFromElement ────────────────────────────────────────────────────────

/**
 * Lightweight row stub that covers the selectors used by rowDataFromElement.
 * Cells are passed as an array of plain strings for the language scanner.
 */
function makeRow({ submHref, probHref = '', probText = '', cells = [], dataSubmId = null }) {
  const makeLink = (href, text) => ({
    href: href.startsWith('http') ? href : `https://codeforces.com${href}`,
    getAttribute: () => href,
    textContent: text,
    querySelector: () => null,
  });

  return {
    querySelector(selector) {
      if (selector === 'a[href*="/submission/"]') return submHref ? makeLink(submHref, '') : null;
      if (selector === 'a[href*="/problem/"]')    return probHref ? makeLink(probHref, probText) : null;
      if (selector === 'span[data-timestamp], td[data-timestamp]') return null;
      if (selector === 'span.format-time') return null;
      return null;
    },
    querySelectorAll(selector) {
      if (selector !== 'td') return [];
      return cells.map(text => ({
        textContent: text,
        // Each cell exposes querySelector so the positional language lookup
        // can identify the problem-link cell (cells[probIdx]) via
        // cell.querySelector('a[href*="/problem/"]').
        querySelector: (sel) => {
          if (sel === 'a[href*="/problem/"]' && probHref && text === probText)
            return makeLink(probHref, probText);
          return null;
        },
        dataset: {},
      }));
    },
    dataset: { submissionId: dataSubmId },
  };
}


test('rowDataFromElement extracts contest submission metadata correctly', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/contest/1999/submission/274503821',
    probHref: '/contest/1999/problem/A',
    probText: 'A. Greeting',
    cells: ['274503821', 'Sep/30/2024 17:30:45', 'tourist', 'A. Greeting', 'GNU C++17', 'Accepted', '15 ms', '256 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.submissionId, '274503821');
  assert.equal(data?.contestId, '1999');
  assert.equal(data?.problemId, '1999A');
  assert.equal(data?.problemTitle, 'Greeting');
  assert.equal(data?.language, 'GNU C++17');
  assert.equal(data?.submissionUrl, 'https://codeforces.com/contest/1999/submission/274503821');
  assert.equal(data?.problemUrl, 'https://codeforces.com/contest/1999/problem/A');
});

test('rowDataFromElement handles problemset submission URL pattern', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/problemset/submission/tourist/123456789',
    cells: ['Python 3', '150 ms'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.submissionId, '123456789');
  assert.equal(data?.contestId, null);
  assert.equal(data?.language, 'Python 3');
});

test('rowDataFromElement parses /contest/4/problem/A producing contestId=4, problemIndex=A, problemId=4A', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/contest/4/submission/393260173',
    probHref: '/contest/4/problem/A',
    probText: 'A. Watermelon',
    cells: ['393260173', 'Oct/05/2026 12:50:43', 'senthil._spain22', 'A. Watermelon', 'Python 3', 'Accepted', '46 ms', '0 KB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.submissionId, '393260173');
  assert.equal(data?.contestId, '4');
  assert.equal(data?.problemId, '4A');
  assert.equal(data?.problemTitle, 'Watermelon');
  assert.equal(data?.problemUrl, 'https://codeforces.com/contest/4/problem/A');
});

test('rowDataFromElement parses /problemset/problem/4/A producing contestId=4, problemIndex=A, problemId=4A', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/contest/4/submission/393260173',
    probHref: '/problemset/problem/4/A',
    probText: '4A - Watermelon',
    cells: ['393260173', 'Oct/05/2026 12:50:43', 'senthil._spain22', '4A - Watermelon', 'Python 3', 'Accepted', '46 ms', '0 KB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.submissionId, '393260173');
  assert.equal(data?.contestId, '4');
  assert.equal(data?.problemId, '4A');
  assert.equal(data?.problemTitle, 'Watermelon');
  assert.equal(data?.problemUrl, 'https://codeforces.com/problemset/problem/4/A');
});

test('rowDataFromElement handles problemset problem URL with /problemset/submission link', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/problemset/submission/senthil._spain22/393260173',
    probHref: '/problemset/problem/4/A',
    probText: '4A - Watermelon',
    cells: ['393260173', 'Oct/05/2026 12:50:43', 'senthil._spain22', '4A - Watermelon', 'Python 3', 'Accepted', '46 ms', '0 KB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.submissionId, '393260173');
  assert.equal(data?.contestId, '4');
  assert.equal(data?.problemId, '4A');
  assert.equal(data?.problemTitle, 'Watermelon');
});

test('both problem link formats allow rating lookup to resolve rating 800 for Watermelon', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const { parseContestRatings, problemRatingKey } = await importTypeScript('src/lib/codeforces-rating.ts');

  const mockStandingsResponse = {
    status: 'OK',
    result: {
      problems: [
        { contestId: 4, index: 'A', name: 'Watermelon', rating: 800 },
        { contestId: 4, index: 'B', name: 'Before an Exam', rating: 1200 },
      ],
    },
  };
  const ratings = parseContestRatings(mockStandingsResponse);

  const contestRow = makeRow({
    submHref: '/contest/4/submission/393260173',
    probHref: '/contest/4/problem/A',
    probText: 'A. Watermelon',
  });
  const problemsetRow = makeRow({
    submHref: '/problemset/submission/senthil._spain22/393260173',
    probHref: '/problemset/problem/4/A',
    probText: '4A - Watermelon',
  });

  const contestData = rowDataFromElement(contestRow, 'https://codeforces.com');
  const problemsetData = rowDataFromElement(problemsetRow, 'https://codeforces.com');

  assert.equal(contestData?.problemId, '4A');
  assert.equal(problemsetData?.problemId, '4A');

  const key1 = problemRatingKey(contestData.contestId, contestData.problemId);
  const key2 = problemRatingKey(problemsetData.contestId, problemsetData.problemId);

  assert.equal(key1, '4A');
  assert.equal(key2, '4A');
  assert.equal(ratings[key1], 800);
  assert.equal(ratings[key2], 800);
});

test('rowDataFromElement returns null when no submission link is present', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({ submHref: '' });
  assert.equal(rowDataFromElement(row, 'https://codeforces.com'), null);
});

test('rowDataFromElement strips index prefix from problem title', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  for (const [raw, expected] of [
    ['A. Two Sum', 'Two Sum'],
    ['B1 - Hard Version', 'Hard Version'],
    ['C – Another Problem', 'Another Problem'],
  ]) {
    const row = makeRow({
      submHref: '/contest/1/submission/1',
      probHref: '/contest/1/problem/A',
      probText: raw,
    });
    const data = rowDataFromElement(row, 'https://codeforces.com');
    assert.equal(data?.problemTitle, expected, `Expected "${expected}" for raw "${raw}"`);
  }
});

// ── submissionFromRowData ─────────────────────────────────────────────────────

test('submissionFromRowData builds a complete Submission for the sync queue', async () => {
  const { submissionFromRowData } = await importTypeScript('src/content/codeforces-adapter.ts');
  const data = {
    submissionId: '274503821',
    submissionUrl: 'https://codeforces.com/contest/1999/submission/274503821',
    contestId: '1999',
    problemId: '1999A',
    problemTitle: 'Greeting',
    problemUrl: 'https://codeforces.com/contest/1999/problem/A',
    language: 'GNU C++17',
    submittedAt: '2024-09-30T12:00:00.000Z',
  };
  const submission = submissionFromRowData(data, '#include <bits/stdc++.h>');
  assert.equal(submission.platform, 'codeforces');
  assert.equal(submission.submissionId, '274503821');
  assert.equal(submission.problemId, '1999A');
  assert.equal(submission.problemTitle, 'Greeting');
  assert.equal(submission.language, 'GNU C++17');
  assert.equal(submission.sourceCode, '#include <bits/stdc++.h>');
  assert.equal(submission.verdict, 'accepted');
  assert.equal(submission.contest, '1999');
  assert.equal(submission.submittedAt, '2024-09-30T12:00:00.000Z');
});

test('submissionFromRowData uses fallback problemUrl when row had no problem link', async () => {
  const { submissionFromRowData } = await importTypeScript('src/content/codeforces-adapter.ts');
  const sub = submissionFromRowData(
    { submissionId: '1', submissionUrl: '', contestId: null, problemId: '1', problemTitle: 'X', problemUrl: '', language: 'Python 3', submittedAt: new Date().toISOString() },
    'pass'
  );
  assert.equal(sub.problemUrl, 'https://codeforces.com');
  assert.equal(sub.contest, undefined);
});


// ── Language extraction regression tests ─────────────────────────────────────
//
// These tests guard against the bug where extractLanguage returned 'Unknown'
// on the /submissions/<handle> page because Codeforces wraps language names
// in filter-anchor tags (<a href="?lang=54">PyPy 3-64</a>), and the old code
// had `!cell.querySelector('a')` which excluded every language cell.
// The fix uses positional lookup (cell after the problem-link cell) so anchors
// are irrelevant, then falls back to LANGUAGE_RE without the anchor guard.

test('extractLanguage (via rowDataFromElement): Python 3 — plain cell', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/contest/1607/submission/389923455',
    probHref: '/contest/1607/problem/B',
    probText: 'B. Odd Grasshopper',
    cells: ['389923455', 'Oct/01/2026', 'tourist', 'B. Odd Grasshopper', 'Python 3', 'Accepted', '77 ms', '256 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.language, 'Python 3');
});

test('extractLanguage (via rowDataFromElement): PyPy 3-64 — was broken by anchor guard', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  // This is the exact layout of /submissions/<handle> where the language cell
  // contains an anchor link; positional lookup reads textContent regardless.
  const row = makeRow({
    submHref: '/contest/1896/submission/391889278',
    probHref: '/contest/1896/problem/B',
    probText: 'B. AB Flipping',
    cells: ['391889278', 'Oct/01/2026', 'tourist', 'B. AB Flipping', 'PyPy 3-64', 'Accepted', '31 ms', '0.51 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.language, 'PyPy 3-64');
});

test('extractLanguage (via rowDataFromElement): GNU C++17 (64)', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/contest/1999/submission/274503821',
    probHref: '/contest/1999/problem/A',
    probText: 'A. Greeting',
    cells: ['274503821', 'Oct/01/2026', 'tourist', 'A. Greeting', 'GNU C++17 (64)', 'Accepted', '15 ms', '256 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.language, 'GNU C++17 (64)');
});

test('extractLanguage (via rowDataFromElement): Java 21', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  const row = makeRow({
    submHref: '/contest/2000/submission/399999999',
    probHref: '/contest/2000/problem/C',
    probText: 'C. Hard Problem',
    cells: ['399999999', 'Oct/03/2026', 'tourist', 'C. Hard Problem', 'Java 21', 'Accepted', '201 ms', '512 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.language, 'Java 21');
});

test('extractLanguage: LANGUAGE_RE fallback fires when no problem link is present', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  // No probHref → positional lookup skipped; LANGUAGE_RE must pick up "Kotlin 1.7".
  const row = makeRow({
    submHref: '/contest/1/submission/1',
    probHref: '',
    probText: '',
    cells: ['1', 'Oct/03/2026', 'tourist', 'A. Title', 'Kotlin 1.7', 'Accepted', '55 ms', '256 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.language, 'Kotlin 1.7');
});

test('extractLanguage: returns Unknown when no language can be detected', async () => {
  const { rowDataFromElement } = await importTypeScript('src/content/codeforces-adapter.ts');
  // No problem link and no recognisable language text in any cell.
  const row = makeRow({
    submHref: '/contest/1/submission/1',
    cells: ['1', '01-01-2024', 'user', 'A. Title', '???', 'Accepted', '15 ms', '256 MB'],
  });
  const data = rowDataFromElement(row, 'https://codeforces.com');
  assert.equal(data?.language, 'Unknown');
});

// ── Same-session source extraction tests ──────────────────────────────────────

test('extractCsrfToken extracts token from DOM meta[name="X-Csrf-Token"]', async () => {
  const { extractCsrfToken } = await importTypeScript('src/content/codeforces-adapter.ts');
  const doc = {
    querySelector(selector) {
      if (selector === 'meta[name="X-Csrf-Token"]') {
        return { getAttribute: (attr) => attr === 'content' ? '29a92b8221e77eed6b9ccc6291788d75' : null };
      }
      return null;
    },
  };
  assert.equal(extractCsrfToken(doc), '29a92b8221e77eed6b9ccc6291788d75');
});

test('extractCsrfToken extracts token from DOM span.csrf-token[data-csrf]', async () => {
  const { extractCsrfToken } = await importTypeScript('src/content/codeforces-adapter.ts');
  const doc = {
    querySelector(selector) {
      if (selector === 'span.csrf-token') {
        return { getAttribute: (attr) => attr === 'data-csrf' ? '3fa85f64cfc24e3bc3136a6e2978082e' : null };
      }
      return null;
    },
  };
  assert.equal(extractCsrfToken(doc), '3fa85f64cfc24e3bc3136a6e2978082e');
});

test('extractCsrfToken extracts token from DOM input[name="csrf_token"][value]', async () => {
  const { extractCsrfToken } = await importTypeScript('src/content/codeforces-adapter.ts');
  const doc = {
    querySelector(selector) {
      if (selector === 'input[name="csrf_token"]') {
        return { value: '7c4a8d09ca3762af61e59520943dc264' };
      }
      return null;
    },
  };
  assert.equal(extractCsrfToken(doc), '7c4a8d09ca3762af61e59520943dc264');
});

test('extractCsrfToken extracts token from raw HTML strings', async () => {
  const { extractCsrfToken } = await importTypeScript('src/content/codeforces-adapter.ts');
  const htmlMeta = '<html><head><meta name="X-Csrf-Token" content="29a92b8221e77eed6b9ccc6291788d75"/></head></html>';
  assert.equal(extractCsrfToken(htmlMeta), '29a92b8221e77eed6b9ccc6291788d75');

  const htmlSpan = '<body><span style="display:none;" class="csrf-token" data-csrf="3fa85f64cfc24e3bc3136a6e2978082e">&nbsp;</span></body>';
  assert.equal(extractCsrfToken(htmlSpan), '3fa85f64cfc24e3bc3136a6e2978082e');

  const htmlInput = '<form><input type="hidden" name="csrf_token" value="7c4a8d09ca3762af61e59520943dc264"/></form>';
  assert.equal(extractCsrfToken(htmlInput), '7c4a8d09ca3762af61e59520943dc264');
});

test('extractCsrfToken returns null when token is missing or too short', async () => {
  const { extractCsrfToken } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(extractCsrfToken(null), null);
  assert.equal(extractCsrfToken(''), null);
  assert.equal(extractCsrfToken('<html><body>No token</body></html>'), null);
  const docShort = {
    querySelector() {
      return { getAttribute: () => 'short' };
    },
  };
  assert.equal(extractCsrfToken(docShort), null);
});

test('sourceCodeFromJson parses valid source from object or string payload', async () => {
  const { sourceCodeFromJson } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(sourceCodeFromJson({ source: '#include <iostream>\nint main() {}' }), '#include <iostream>\nint main() {}');
  assert.equal(sourceCodeFromJson(JSON.stringify({ source: 'print("hello world")\n' })), 'print("hello world")');
});

test('sourceCodeFromJson returns null for missing or invalid source payload', async () => {
  const { sourceCodeFromJson } = await importTypeScript('src/content/codeforces-adapter.ts');
  assert.equal(sourceCodeFromJson(null), null);
  assert.equal(sourceCodeFromJson({}), null);
  assert.equal(sourceCodeFromJson({ source: '   ' }), null);
  assert.equal(sourceCodeFromJson({ source: 12345 }), null);
  assert.equal(sourceCodeFromJson('not json'), null);
});

test('fetchSubmissionSource succeeds via /data/submitSource same-session POST', async () => {
  const { fetchSubmissionSource } = await importTypeScript('src/content/codeforces-adapter.ts');

  let calledUrl = null;
  let calledOptions = null;
  const mockFetch = async (url, opts) => {
    calledUrl = url;
    calledOptions = opts;
    return {
      ok: true,
      text: async () => JSON.stringify({ source: '#include <bits/stdc++.h>\nusing namespace std;\nint main() {}' }),
    };
  };

  const code = await fetchSubmissionSource('393260173', 'https://codeforces.com/contest/4/submission/393260173', {
    origin: 'https://codeforces.com',
    csrfToken: '29a92b8221e77eed6b9ccc6291788d75',
    fetchFn: mockFetch,
  });

  assert.equal(calledUrl, 'https://codeforces.com/data/submitSource');
  assert.equal(calledOptions.method, 'POST');
  assert.equal(calledOptions.credentials, 'same-origin');
  assert.equal(calledOptions.headers['X-Csrf-Token'], '29a92b8221e77eed6b9ccc6291788d75');
  assert.equal(calledOptions.headers['X-Requested-With'], 'XMLHttpRequest');
  assert.match(calledOptions.body, /submissionId=393260173/);
  assert.match(calledOptions.body, /csrf_token=29a92b8221e77eed6b9ccc6291788d75/);
  assert.equal(code, '#include <bits/stdc++.h>\nusing namespace std;\nint main() {}');
});

test('fetchSubmissionSource falls back to fallbackUrl when /data/submitSource fails', async () => {
  const { fetchSubmissionSource } = await importTypeScript('src/content/codeforces-adapter.ts');

  const requestedUrls = [];
  const mockFetch = async (url) => {
    requestedUrls.push(url);
    if (url.includes('/data/submitSource')) {
      return { ok: false, status: 403, text: async () => 'Forbidden' };
    }
    return {
      ok: true,
      text: async () => '<html><body><pre id="program-source-text">int solve() { return 42; }</pre></body></html>',
    };
  };

  const code = await fetchSubmissionSource('393260173', 'https://codeforces.com/contest/4/submission/393260173', {
    origin: 'https://codeforces.com',
    fetchFn: mockFetch,
  });

  assert.deepEqual(requestedUrls, [
    'https://codeforces.com/data/submitSource',
    'https://codeforces.com/contest/4/submission/393260173',
  ]);
  assert.equal(code, 'int solve() { return 42; }');
});

test('fetchSubmissionSource falls back to fallbackUrl when /data/submitSource returns empty/invalid JSON', async () => {
  const { fetchSubmissionSource } = await importTypeScript('src/content/codeforces-adapter.ts');

  const requestedUrls = [];
  const mockFetch = async (url) => {
    requestedUrls.push(url);
    if (url.includes('/data/submitSource')) {
      return { ok: true, text: async () => JSON.stringify({ success: false, message: 'Source not available' }) };
    }
    return {
      ok: true,
      text: async () => '<html><body><pre class="prettyprint">int solve() { return 100; }</pre></body></html>',
    };
  };

  const code = await fetchSubmissionSource('393260173', 'https://codeforces.com/contest/4/submission/393260173', {
    origin: 'https://codeforces.com',
    fetchFn: mockFetch,
  });

  assert.deepEqual(requestedUrls, [
    'https://codeforces.com/data/submitSource',
    'https://codeforces.com/contest/4/submission/393260173',
  ]);
  assert.equal(code, 'int solve() { return 100; }');
});

test('fetchSubmissionSource returns null when both endpoints fail or throw', async () => {
  const { fetchSubmissionSource } = await importTypeScript('src/content/codeforces-adapter.ts');

  const mockFetch = async (url) => {
    if (url.includes('/data/submitSource')) {
      throw new Error('Network error');
    }
    return { ok: false, status: 500, text: async () => 'Server error' };
  };

  const code = await fetchSubmissionSource('393260173', 'https://codeforces.com/contest/4/submission/393260173', {
    origin: 'https://codeforces.com',
    fetchFn: mockFetch,
  });

  assert.equal(code, null);
});

// ── Historical-capture guards regression tests ───────────────────────────────

test('isPendingVerdict identifies queue and in-flight judging states', async () => {
  const { isPendingVerdict } = await importTypeScript('src/content/codeforces-adapter.ts');

  assert.equal(isPendingVerdict('In queue'), true);
  assert.equal(isPendingVerdict('Running on test 1'), true);
  assert.equal(isPendingVerdict('Testing on test 14'), true);
  assert.equal(isPendingVerdict('Compilation error'), true); // contains compil
  assert.equal(isPendingVerdict('Judging'), true);
  assert.equal(isPendingVerdict('Waiting'), true);

  assert.equal(isPendingVerdict('Accepted'), false);
  assert.equal(isPendingVerdict('OK'), false);
  assert.equal(isPendingVerdict('Wrong answer on test 3'), false);
  assert.equal(isPendingVerdict(null), false);
  assert.equal(isPendingVerdict(''), false);
});

test('isPendingRow detects .verdict-waiting and status cells with in-progress verdicts', async () => {
  const { isPendingRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const pendingClassRow = new RowStub('<tr><td><span class="verdict-waiting">Running</span></td></tr>');
  assert.equal(isPendingRow(pendingClassRow), true);

  const pendingTextRow = new RowStub('<tr><td class="status-verdict-cell">Running on test 5</td></tr>');
  assert.equal(isPendingRow(pendingTextRow), true);

  const inQueueRow = new RowStub('<tr><td class="status-verdict-cell">In queue</td></tr>');
  assert.equal(isPendingRow(inQueueRow), true);

  const acceptedRow = new RowStub('<tr><td><span class="verdict-accepted">Accepted</span></td></tr>');
  assert.equal(isPendingRow(acceptedRow), false);

  const wrongAnswerRow = new RowStub('<tr><td class="status-verdict-cell">Wrong answer on test 1</td></tr>');
  assert.equal(isPendingRow(wrongAnswerRow), false);
});

test('extractExplicitTimestamp extracts valid timestamp and returns null when missing', async () => {
  const { extractExplicitTimestamp } = await importTypeScript('src/content/codeforces-adapter.ts');

  // Stub with querySelector that handles span[data-timestamp]
  const rowWithDataTs = {
    querySelector: (sel) => {
      if (sel.includes('data-timestamp')) {
        return { dataset: { timestamp: '1727717445' }, getAttribute: () => '1727717445' };
      }
      return null;
    },
  };
  const extracted = extractExplicitTimestamp(rowWithDataTs);
  assert.ok(extracted, 'Should extract explicit timestamp');
  assert.equal(new Date(extracted).getTime(), 1727717445 * 1000);

  const rowWithoutTs = {
    querySelector: () => null,
  };
  assert.equal(extractExplicitTimestamp(rowWithoutTs), null, 'Should return null when timestamp elements are absent');
});

test('submission intent helpers record, check, and clear session state', async () => {
  const {
    recordSubmissionIntent,
    hasRecentSubmissionIntent,
    clearSubmissionIntent,
  } = await importTypeScript('src/content/codeforces-adapter.ts');

  const mockStore = new Map();
  const storage = {
    getItem: (k) => mockStore.get(k) ?? null,
    setItem: (k, v) => mockStore.set(k, v),
    removeItem: (k) => mockStore.delete(k),
  };

  const now = 1728374400000;
  assert.equal(hasRecentSubmissionIntent(storage, 20 * 60 * 1000, now), false);

  recordSubmissionIntent(storage, now - 60000); // 1 minute ago
  assert.equal(hasRecentSubmissionIntent(storage, 20 * 60 * 1000, now), true);

  // Intent older than 20 minutes should expire
  assert.equal(hasRecentSubmissionIntent(storage, 20 * 60 * 1000, now + 25 * 60 * 1000), false);

  clearSubmissionIntent(storage);
  assert.equal(hasRecentSubmissionIntent(storage, 20 * 60 * 1000, now), false);
});

test('shouldQueueCodeforcesRow rejects historical submissions with old timestamps', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = 1728374400000;
  const oldDate = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(); // 2 days old

  const result = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '123456',
    explicitTimestamp: oldDate,
    wasObservedPending: false,
    hasRecentSubmitIntent: false,
    isInitialBaseline: true,
    isHistoryOrProfilePage: true,
    now,
  });

  assert.equal(result.shouldQueue, false);
  assert.match(result.reason, /Historical submission/i);
});

test('shouldQueueCodeforcesRow queues new submissions with recent timestamps (page refresh)', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = 1728374400000;
  const recentDate = new Date(now - 90 * 1000).toISOString(); // 90 seconds old

  const result = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '274503821',
    explicitTimestamp: recentDate,
    wasObservedPending: false,
    hasRecentSubmitIntent: false,
    isInitialBaseline: true,
    now,
  });

  assert.equal(result.shouldQueue, true);
  assert.match(result.reason, /recency window/i);
});

test('shouldQueueCodeforcesRow queues submissions transitioning from pending to Accepted (delayed verdicts)', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = 1728374400000;
  // Even if judging took 40 minutes (exceeding recency cutoff) or timestamp is missing
  const delayedDate = new Date(now - 40 * 60 * 1000).toISOString();

  const result = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '274503822',
    explicitTimestamp: delayedDate,
    wasObservedPending: true,
    hasRecentSubmitIntent: false,
    isInitialBaseline: false,
    now,
  });

  assert.equal(result.shouldQueue, true);
  assert.match(result.reason, /Observed transition from pending/i);
});

test('shouldQueueCodeforcesRow handles missing timestamps safely', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = 1728374400000;

  // Case A: Missing timestamp on old archive row -> rejected
  const oldArchiveResult = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '999999',
    explicitTimestamp: null,
    submittedAt: null,
    wasObservedPending: false,
    hasRecentSubmitIntent: false,
    isInitialBaseline: true,
    isHistoryOrProfilePage: true,
    now,
  });
  assert.equal(oldArchiveResult.shouldQueue, false);
  assert.match(oldArchiveResult.reason, /Historical submission/i);

  // Case B: Missing timestamp on new submission with active in-session submit intent -> queued
  const newIntentResult = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '1000001',
    explicitTimestamp: null,
    submittedAt: null,
    wasObservedPending: false,
    hasRecentSubmitIntent: true,
    isInitialBaseline: true,
    now,
  });
  assert.equal(newIntentResult.shouldQueue, true);
  assert.match(newIntentResult.reason, /Recent submission intent confirmed/i);

  // Case C: Missing timestamp on non-Accepted row -> rejected
  const nonAcceptedResult = shouldQueueCodeforcesRow({
    isAccepted: false,
    submissionId: '1000002',
    explicitTimestamp: null,
    wasObservedPending: true,
    hasRecentSubmitIntent: true,
    now,
  });
  assert.equal(nonAcceptedResult.shouldQueue, false);
});

test('shouldQueueCodeforcesRow ensures dynamic insertion alone cannot authorize syncing an old Accepted submission', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = 1728374400000;
  const oldDate = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days old

  // Case 1: AJAX loaded historical row with old timestamp and isInitialBaseline: false -> rejected
  const ajaxOldResult = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '270000100',
    explicitTimestamp: oldDate,
    wasObservedPending: false,
    hasRecentSubmitIntent: false,
    isInitialBaseline: false, // dynamically inserted via AJAX
    now,
  });
  assert.equal(ajaxOldResult.shouldQueue, false, 'Dynamic insertion must not bypass old timestamp');
  assert.match(ajaxOldResult.reason, /Historical submission/i);

  // Case 2: AJAX loaded row with missing timestamp and isInitialBaseline: false, but NO submit intent -> rejected
  const ajaxMissingDateResult = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '270000101',
    explicitTimestamp: null,
    submittedAt: null,
    wasObservedPending: false,
    hasRecentSubmitIntent: false,
    isInitialBaseline: false, // dynamically inserted via AJAX
    now,
  });
  assert.equal(ajaxMissingDateResult.shouldQueue, false, 'Dynamic insertion alone without intent must not authorize missing timestamp');
  assert.match(ajaxMissingDateResult.reason, /Historical submission/i);
});

// ── Historical 5 cases regression tests ─────────────────────────────────────

test('extractExplicitTimestamp supports span.format-date, title attributes, and plain-text cells', async () => {
  const { extractExplicitTimestamp, parseExplicitCodeforcesDate } = await importTypeScript('src/content/codeforces-adapter.ts');

  // Case 1: span.format-date as used on /submissions/<handle>
  const rowFormatDate = {
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel.includes('format-date')) {
        return [{ getAttribute: () => null, textContent: 'Oct/01/2026' }];
      }
      return [];
    },
  };
  const ts1 = extractExplicitTimestamp(rowFormatDate);
  assert.ok(ts1, 'Should extract from span.format-date');
  assert.ok(ts1.startsWith('2026-'), `Expected 2026 date, got ${ts1}`);

  // Case 2: span with title attribute containing full datetime
  const rowWithTitle = {
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel.includes('format-time') || sel.includes('format-date')) {
        return [{ getAttribute: (attr) => attr === 'title' ? '01.10.2026 14:30:00' : null, textContent: 'Oct/01/2026' }];
      }
      return [];
    },
  };
  const ts2 = extractExplicitTimestamp(rowWithTitle);
  assert.ok(ts2, 'Should extract from title attribute');
  assert.ok(ts2.startsWith('2026-10-01'), `Expected 2026-10-01, got ${ts2}`);

  // Case 3: Plain-text second cell (cells[1]) without span
  const rowPlainText = {
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === 'td') {
        return [
          { getAttribute: () => null, textContent: '389923455' },
          { getAttribute: () => null, textContent: 'Oct/01/2026' },
          { getAttribute: () => null, textContent: 'tourist' },
        ];
      }
      return [];
    },
  };
  const ts3 = extractExplicitTimestamp(rowPlainText);
  assert.ok(ts3, 'Should extract from plain-text cells[1]');
  assert.ok(ts3.startsWith('2026-'), `Expected 2026 date, got ${ts3}`);
});

test('shouldQueueCodeforcesRow rejects the 5 older Codeforces solutions and never uses Date.now() fallback to authorize syncing', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = new Date('2026-10-08T09:25:00.000Z').getTime();
  const historicalSubmissions = [
    { id: '389923455', title: 'Odd Grasshopper', contest: '1607B', date: '2026-10-01T12:00:00.000Z' },
    { id: '389929585', title: "New Year's Number", contest: '1475B', date: '2026-10-01T12:05:00.000Z' },
    { id: '389994192', title: 'Moo Language School', contest: '2259A', date: '2026-10-01T14:30:00.000Z' },
    { id: '390158641', title: 'Yet Another Tetris Problem', contest: '1324A', date: '2026-10-01T18:00:00.000Z' },
    { id: '391033378', title: 'Multiply by 2, divide by 6', contest: '1374B', date: '2026-10-02T10:00:00.000Z' },
  ];

  for (const item of historicalSubmissions) {
    // 1. With genuine historical DOM timestamp: must be rejected because age > 20 minutes
    const resWithDate = shouldQueueCodeforcesRow({
      isAccepted: true,
      submissionId: item.id,
      explicitTimestamp: item.date,
      submittedAt: item.date,
      wasObservedPending: false,
      hasRecentSubmitIntent: false,
      isInitialBaseline: false,
      now,
    });
    assert.equal(resWithDate.shouldQueue, false, `${item.title} (${item.id}) with historical date must not be queued`);
    assert.match(resWithDate.reason, /Historical submission.*exceeds recency window/i);

    // 2. Fallback vulnerability check: even if submittedAt contains a fresh synthetic Date.now() ISO string,
    // missing explicitTimestamp MUST NOT allow syncing without in-session intent or pending transition.
    const syntheticNowIso = new Date(now).toISOString();
    const resFallback = shouldQueueCodeforcesRow({
      isAccepted: true,
      submissionId: item.id,
      explicitTimestamp: null, // genuine DOM timestamp missing
      submittedAt: syntheticNowIso, // synthetic fallback generated by rowDataFromElement
      wasObservedPending: false,
      hasRecentSubmitIntent: false,
      isInitialBaseline: false,
      now,
    });
    assert.equal(
      resFallback.shouldQueue,
      false,
      `${item.title} (${item.id}) must NEVER be authorized by synthetic Date.now() submittedAt fallback`
    );
    assert.match(resFallback.reason, /Historical submission.*missing timestamp/i);
  }
});

test('shouldQueueCodeforcesRow correctly queues the genuine resubmission of Did Not Go to Print', async () => {
  const { shouldQueueCodeforcesRow } = await importTypeScript('src/content/codeforces-adapter.ts');

  const now = new Date('2026-10-08T09:20:25.000Z').getTime();

  // Case A: Fresh timestamp from live submission (e.g. 3 seconds old)
  const freshSub = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '393691327', // Did Not Go to Print
    explicitTimestamp: new Date(now - 3000).toISOString(),
    wasObservedPending: false,
    hasRecentSubmitIntent: false,
    now,
  });
  assert.equal(freshSub.shouldQueue, true);
  assert.match(freshSub.reason, /recency window/i);

  // Case B: Timestamp missing in DOM but verified in-session submit intent
  const intentSub = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '393691327',
    explicitTimestamp: null,
    submittedAt: new Date(now).toISOString(),
    wasObservedPending: false,
    hasRecentSubmitIntent: true,
    now,
  });
  assert.equal(intentSub.shouldQueue, true);
  assert.match(intentSub.reason, /Recent submission intent confirmed/i);

  // Case C: Transitioned from pending/judging to Accepted during the session
  const pendingSub = shouldQueueCodeforcesRow({
    isAccepted: true,
    submissionId: '393691327',
    explicitTimestamp: null,
    wasObservedPending: true,
    hasRecentSubmitIntent: false,
    now,
  });
  assert.equal(pendingSub.shouldQueue, true);
  assert.match(pendingSub.reason, /Observed transition from pending/i);
});


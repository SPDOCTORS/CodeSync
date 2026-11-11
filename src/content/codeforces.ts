// Codeforces accepted-submission detector — browser runtime only.
// Phase 3: detects Accepted rows, extracts source code, queues submissions for GitHub sync.
// Do not scrape credentials or submit code to any external endpoint here.

import {
  clearSubmissionIntent,
  extractCsrfToken,
  extractExplicitTimestamp,
  fetchSubmissionSource,
  hasRecentSubmissionIntent,
  isAcceptedRow,
  isHistoryOrProfilePage,
  isPendingRow,
  isSubmissionsPage,
  recordSubmissionIntent,
  rowDataFromElement,
  shouldQueueCodeforcesRow,
  sourceCodeFromHtml,
  submissionFromRowData,
  submissionIdFromRow,
} from './codeforces-adapter';
import { getProblemRating } from '../lib/codeforces-rating';

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** Submission IDs processed (or in-flight) in this page session. Prevents duplicate fetches. */
const observed = new Set<string>();

/** Submission IDs observed in a pending/judging state in this page session. */
const pendingIds = new Set<string>();

/** Baseline submission IDs present on the initial scan of the page. */
let initialScanDone = false;
const initialBaselineIds = new Set<string>();

/**
 * Fetches the source code for a submission.
 * Uses Codeforces' native same-session /data/submitSource mechanism with active CSRF token,
 * falling back to fetching the submission detail page if unavailable.
 */
async function fetchSource(submissionId: string, submissionUrl: string): Promise<string | null> {
  const csrfToken = extractCsrfToken(document);
  return fetchSubmissionSource(submissionId, submissionUrl, {
    origin: window.location.origin,
    csrfToken,
  });
}

/**
 * Full pipeline for a single accepted submission row:
 *   1. Parse row metadata (IDs, URLs, language, timestamp).
 *   2. Fetch source code from the submission detail page.
 *   3. Build a complete Submission object.
 *   4. Send CODESYNC_QUEUE_SUBMISSION to the background service worker.
 *
 * If source is unavailable the ID is removed from `observed` so the next
 * DOM-mutation scan can retry (e.g. after the source becomes public).
 */
async function processRow(row: Element): Promise<void> {
  const data = rowDataFromElement(row, window.location.origin);
  if (!data) return;

  if (observed.has(data.submissionId)) return;
  observed.add(data.submissionId);

  // Brief delay before fetch: avoids hitting Codeforces immediately after page load.
  await sleep(300);

  const sourceCode = await fetchSource(data.submissionId, data.submissionUrl);
  if (!sourceCode) {
    // Source unavailable — remove from observed so a later scan can retry.
    observed.delete(data.submissionId);
    return;
  }

  const rating = await getProblemRating(data.contestId, data.problemId);
  const submission = submissionFromRowData(data, sourceCode, rating);

  try {
    const response = await chrome.runtime.sendMessage({
      type: 'CODESYNC_QUEUE_SUBMISSION',
      submission,
    }) as { queued?: boolean; reason?: string } | undefined;

    // If the background says already committed/queued, keep it in observed (no retry needed).
    if (!response?.queued &&
        response?.reason !== 'Already committed to GitHub.' &&
        response?.reason !== 'Already queued for GitHub.') {
      // Queue rejected for an unexpected reason — allow retry on next scan.
      observed.delete(data.submissionId);
    }
  } catch {
    // Service worker restarting — remove so the next scan can re-attempt.
    observed.delete(data.submissionId);
  }
}

/** Scans all submission tables on the current page for new Accepted rows. */
function scanPage(): void {
  if (!isSubmissionsPage(window.location.pathname)) return;

  const tables = document.querySelectorAll(
    '.status-frame-datatable, table.submissions-table, #pageContent table'
  );

  const currentPath = window.location.pathname;
  const isHistoryOrProfile = isHistoryOrProfilePage(currentPath);

  // On first scan of the page session, record existing IDs into baseline
  if (!initialScanDone) {
    for (const table of Array.from(tables)) {
      const rows = Array.from(table.querySelectorAll('tr'));
      for (const r of rows) {
        const id = submissionIdFromRow(r);
        if (id) initialBaselineIds.add(id);
      }
    }
  }

  for (const table of Array.from(tables)) {
    // Collect rows from both modern (data-attribute) and older (tbody) layouts.
    const modern = Array.from(table.querySelectorAll<HTMLElement>('tr[data-submission-id], tr.highlighted'));
    const legacy = Array.from(table.querySelectorAll<HTMLTableRowElement>('tbody tr'));
    const rows: Element[] = [...modern, ...legacy];

    // Deduplicate: a row may appear in both selectors on some pages.
    const seen = new Set<Element>();
    for (const row of rows) {
      if (seen.has(row)) continue;
      seen.add(row);

      const subId = submissionIdFromRow(row);

      // Track live in-session pending rows (delayed verdicts or active judging)
      if (subId && isPendingRow(row)) {
        pendingIds.add(subId);
        continue;
      }

      if (!isAcceptedRow(row)) continue;

      const data = rowDataFromElement(row, window.location.origin);
      if (!data) continue;

      if (observed.has(data.submissionId)) continue;

      const wasObservedPending = pendingIds.has(data.submissionId);
      const hasRecentIntent = hasRecentSubmissionIntent();
      const isInitial = !initialScanDone || initialBaselineIds.has(data.submissionId);

      const decision = shouldQueueCodeforcesRow({
        isAccepted: true,
        submissionId: data.submissionId,
        submittedAt: data.submittedAt,
        explicitTimestamp: data.explicitTimestamp ?? extractExplicitTimestamp(row),
        wasObservedPending,
        hasRecentSubmitIntent: hasRecentIntent,
        isInitialBaseline: isInitial,
        isHistoryOrProfilePage: isHistoryOrProfile,
      });

      if (!decision.shouldQueue) {
        // Mark historical or non-matching rows as observed to prevent duplicate inspections
        observed.add(data.submissionId);
        continue;
      }

      // If queued via submit intent with missing timestamp, consume intent
      if (hasRecentIntent && !(data.explicitTimestamp ?? extractExplicitTimestamp(row))) {
        clearSubmissionIntent();
      }

      void processRow(row);
    }
  }

  if (!initialScanDone) {
    initialScanDone = true;
  }
}

/** Debounced scanner — avoids burst re-scans during live verdict updates. */
let scanScheduled = false;
function scheduleScan(): void {
  if (!scanScheduled) {
    scanScheduled = true;
    setTimeout(() => {
      scanScheduled = false;
      scanPage();
    }, 400);
  }
}

// Observe DOM mutations (Codeforces updates verdict cells in-place after judging).
new MutationObserver(scheduleScan).observe(document.documentElement, {
  childList: true,
  subtree: true,
});

// Capture submission intent when forms are submitted on Codeforces
document.addEventListener('submit', () => {
  recordSubmissionIntent();
}, true);

// Handle SPA-style navigation.
for (const method of ['pushState', 'replaceState'] as const) {
  const original = history[method];
  history[method] = function (...args) {
    const result = original.apply(this, args);
    observed.clear(); // new page — reset session deduplication
    pendingIds.clear();
    initialScanDone = false;
    initialBaselineIds.clear();
    scheduleScan();
    return result;
  };
}
window.addEventListener('popstate', () => {
  observed.clear();
  pendingIds.clear();
  initialScanDone = false;
  initialBaselineIds.clear();
  scheduleScan();
});

// Respond to background readiness probe (mirrors CODESYNC_LEETCODE_READY pattern).
chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    (message as { type: unknown }).type === 'CODESYNC_CODEFORCES_READY'
  ) {
    sendResponse({ ok: true, adapter: 'codeforces' });
    return false;
  }
  return false;
});

// Initial scan on script load.
scheduleScan();

// Pure helpers for approval request inspection, truncation disclosure, and copyable text.

export const PROMPT_PREVIEW_CHARS = 280;
export const PROMPT_PREVIEW_LINES = 4;
export const DETAILS_PREVIEW_CHARS = 320;
export const DETAILS_PREVIEW_LINES = 6;
export const COMBINED_PREVIEW_CHARS = 420;
export const COMBINED_PREVIEW_LINES = 8;

const asNonEmptyString = value => (typeof value === 'string' && value.trim() ? value : '');

const asNonNegativeInt = value =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;

export function formatApprovalDetails(details) {
  if (details == null) return '';
  if (typeof details === 'string') return details;
  try {
    return JSON.stringify(details, null, 2);
  } catch {
    return String(details);
  }
}

export function formatApprovalExtraFields(approval) {
  const sections = [];
  if (approval?.rawInput != null) {
    const formatted = formatApprovalDetails(approval.rawInput);
    if (formatted.trim()) sections.push(`Raw input:\n${formatted}`);
  }
  if (Array.isArray(approval?.locations) && approval.locations.length > 0) {
    const items = approval.locations
      .map(loc => {
        if (typeof loc === 'string') return loc.trim();
        if (loc && typeof loc === 'object') {
          const path = asNonEmptyString(loc.path || loc.uri || loc.file);
          if (path) {
            const line = asNonNegativeInt(loc.line);
            return line != null ? `${path}:${line}` : path;
          }
          return formatApprovalDetails(loc);
        }
        return '';
      })
      .filter(Boolean);
    if (items.length > 0) sections.push(`Locations:\n${items.join('\n')}`);
  }
  return sections.join('\n\n');
}

export function countLines(text) {
  if (!text) return 0;
  return String(text).split(/\r\n|\r|\n/).length;
}

export function truncatePreviewText(text, maxChars, maxLines) {
  if (typeof text !== 'string' || !text) return { text: '', truncated: false };
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  let clipped = false;
  let preview = normalized;
  if (lines.length > maxLines) {
    preview = lines.slice(0, maxLines).join('\n');
    clipped = true;
  }
  if (preview.length > maxChars) {
    let slice = preview.slice(0, maxChars);
    const lastSpace = slice.lastIndexOf(' ');
    const lastNewline = slice.lastIndexOf('\n');
    const breakAt = Math.max(lastSpace, lastNewline);
    if (breakAt > maxChars * 0.65) slice = slice.slice(0, breakAt);
    preview = slice.trimEnd();
    clipped = true;
  }
  return {
    text: clipped ? `${preview}\u2026` : text,
    truncated: clipped,
  };
}

export function normalizeApprovalTruncation(truncation) {
  if (!truncation || typeof truncation !== 'object' || truncation.truncated !== true) {
    return {
      truncated: false,
      source: null,
      fullTextAvailable: true,
      reason: '',
      previewLength: null,
      originalLength: null,
    };
  }
  const source =
    truncation.source === 'upstream' || truncation.source === 'host'
      ? truncation.source
      : null;
  const fullTextAvailable = truncation.fullTextAvailable !== false;
  const reason = asNonEmptyString(truncation.reason)?.trim() || '';
  const previewLength = asNonNegativeInt(truncation.previewLength);
  const originalLength = asNonNegativeInt(truncation.originalLength);
  return {
    truncated: true,
    source,
    fullTextAvailable,
    reason,
    previewLength,
    originalLength,
  };
}

export function buildCopyableApprovalRequest(approval, { promptText, detailsText, scopeLines } = {}) {
  if (asNonEmptyString(approval?.requestText)) {
    const requestText = approval.requestText;
    const extras = [];
    if (asNonEmptyString(approval?.policyDescription) && !requestText.includes(approval.policyDescription)) {
      extras.push(`Permission scope:\n${approval.policyDescription}`);
    }
    if (Array.isArray(scopeLines)) {
      for (const line of scopeLines) {
        if (asNonEmptyString(line) && !requestText.includes(line)) {
          extras.push(line);
        }
      }
    }
    return extras.length ? `${requestText}\n\n${extras.join('\n')}` : requestText;
  }

  const sections = [];
  const title = asNonEmptyString(approval?.title);
  if (title) sections.push(title);

  const prompt =
    typeof promptText === 'string'
      ? promptText
      : asNonEmptyString(approval?.prompt) ||
        asNonEmptyString(approval?.message) ||
        asNonEmptyString(approval?.description);
  if (prompt) sections.push(prompt);

  const details =
    typeof detailsText === 'string' ? detailsText : formatApprovalDetails(approval?.details);
  if (details) sections.push(details);

  const extraFields = formatApprovalExtraFields(approval);
  if (extraFields) {
    const combinedAlready = `${prompt}\n${details}`;
    if (!combinedAlready.includes(extraFields)) sections.push(extraFields);
  }

  const scopeParts = [];
  if (asNonEmptyString(approval?.policyDescription)) {
    scopeParts.push(approval.policyDescription.trim());
  }
  if (Array.isArray(scopeLines)) {
    for (const line of scopeLines) {
      if (asNonEmptyString(line)) scopeParts.push(line.trim());
    }
  }
  if (scopeParts.length > 0) {
    sections.push(`Permission scope:\n${scopeParts.join('\n')}`);
  }

  return sections.join('\n\n');
}

export function analyzeApprovalRequest(approval, { promptText, detailsText, scopeLines } = {}) {
  const prompt =
    typeof promptText === 'string'
      ? promptText
      : asNonEmptyString(approval?.prompt) ||
        asNonEmptyString(approval?.message) ||
        asNonEmptyString(approval?.description);
  const details =
    typeof detailsText === 'string' ? detailsText : formatApprovalDetails(approval?.details);
  const extraFields = formatApprovalExtraFields(approval);
  const requestText = asNonEmptyString(approval?.requestText);
  const truncation = normalizeApprovalTruncation(approval?.truncation);

  const promptLineCount = countLines(prompt);
  const detailsLineCount = countLines(details);
  const extraLineCount = countLines(extraFields);
  const combinedLength = prompt.length + details.length + extraFields.length;
  const combinedLines = promptLineCount + detailsLineCount + extraLineCount;

  const promptPreview = truncatePreviewText(prompt, PROMPT_PREVIEW_CHARS, PROMPT_PREVIEW_LINES);
  const detailsPreview = truncatePreviewText(details, DETAILS_PREVIEW_CHARS, DETAILS_PREVIEW_LINES);

  const isPromptLongOrMultiline =
    promptPreview.truncated ||
    promptLineCount >= 2 ||
    prompt.length > PROMPT_PREVIEW_CHARS;
  const isDetailsLongOrMultiline =
    detailsPreview.truncated ||
    detailsLineCount > DETAILS_PREVIEW_LINES ||
    details.length > DETAILS_PREVIEW_CHARS;
  const isCombinedLong =
    combinedLength > COMBINED_PREVIEW_CHARS || combinedLines > COMBINED_PREVIEW_LINES;
  const hasAdditionalRequestText =
    !!requestText &&
    requestText.trim() !== prompt.trim() &&
    requestText.trim() !== details.trim();
  const hasExtraFields = !!extraFields;

  const locallyCollapsed =
    promptPreview.truncated ||
    detailsPreview.truncated ||
    isPromptLongOrMultiline ||
    isDetailsLongOrMultiline ||
    isCombinedLong ||
    hasExtraFields ||
    hasAdditionalRequestText;

  const isTruncated = truncation.truncated || locallyCollapsed;
  const upstreamUnavailable = truncation.truncated && truncation.fullTextAvailable === false;
  const copyText = buildCopyableApprovalRequest(approval, {
    promptText: prompt,
    detailsText: details,
    scopeLines,
  });

  const needsFullRequestControls = isTruncated;

  return {
    prompt,
    details,
    extraFields,
    requestText,
    copyText,
    truncation,
    promptPreview: promptPreview.text,
    promptPreviewTruncated: promptPreview.truncated,
    detailsPreview: detailsPreview.text,
    detailsPreviewTruncated: detailsPreview.truncated,
    locallyCollapsed,
    isTruncated,
    upstreamUnavailable,
    needsFullRequestControls,
    promptLineCount,
    detailsLineCount,
    combinedLength,
  };
}

export function formatTruncationSummary(analysis) {
  const { truncation, upstreamUnavailable, locallyCollapsed } = analysis;
  const lengthDetail =
    truncation.originalLength != null && truncation.previewLength != null
      ? `Showing ${truncation.previewLength} of ${truncation.originalLength} characters.`
      : truncation.originalLength != null
        ? `Original request length: ${truncation.originalLength} characters.`
        : '';

  if (upstreamUnavailable) {
    const base =
      truncation.source === 'host'
        ? 'Truncated before reaching this view — the original full text is unavailable.'
        : 'Truncated by the upstream agent — the original full text is unavailable.';
    return [base, truncation.reason, lengthDetail].filter(Boolean).join(' ');
  }
  if (truncation.truncated) {
    const base =
      truncation.source === 'host'
        ? 'Preview shortened before display — full text is available below.'
        : 'Preview shortened — full text is available below.';
    return [base, truncation.reason, lengthDetail].filter(Boolean).join(' ');
  }
  if (locallyCollapsed) {
    return 'Long request — preview shown below. Show full request before deciding.';
  }
  return '';
}

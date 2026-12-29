// Pure helpers for approval request inspection, truncation disclosure, and copyable text.

export const PROMPT_PREVIEW_CHARS = 280;
export const PROMPT_PREVIEW_LINES = 4;
export const DETAILS_PREVIEW_CHARS = 320;
export const DETAILS_PREVIEW_LINES = 6;
export const COMBINED_PREVIEW_CHARS = 420;
export const COMBINED_PREVIEW_LINES = 8;
export const REASON_MAX_CHARS = 240;
export const FORMAT_MAX_CHARS = 1_000_000;
export const FORMAT_MAX_NODES = 50_000;
export const FORMAT_MAX_DEPTH = 64;

const OMITTED_MARK = '[Omitted: too large to display]';
const TRUNCATED_MARK = '\u2026 [truncated: too large to display]';
const UNREADABLE_MARK = '[Unreadable value]';
const UNFORMATTABLE_MARK = '[Unable to format this value]';

const asNonEmptyString = value => (typeof value === 'string' && value.trim() ? value : '');

const asNonNegativeInt = value =>
  Number.isSafeInteger(value) && value >= 0 ? value : null;

// Structured values are copied into a bounded plain tree before JSON.stringify,
// so cycles, throwing accessors and huge structures cannot break the card.
// Strings and object keys share one character budget.
// `incomplete` means some content is missing from `text`.
function formatValue(value) {
  if (value == null) return { text: '', incomplete: false };
  let nodes = 0;
  let chars = 0;
  let incomplete = false;
  const ancestors = new Set();
  const lose = marker => {
    incomplete = true;
    return marker;
  };
  const exhausted = () => nodes >= FORMAT_MAX_NODES || chars >= FORMAT_MAX_CHARS;
  const spend = text => {
    const room = Math.max(0, FORMAT_MAX_CHARS - chars);
    chars += text.length;
    return text.length <= room ? text : lose(`${text.slice(0, room)}${TRUNCATED_MARK}`);
  };
  if (typeof value === 'string') {
    const text = spend(value);
    return { text, incomplete };
  }
  const walk = (input, key, depth) => {
    if (exhausted()) return lose(OMITTED_MARK);
    nodes += 1;
    let current = input;
    try {
      if (current !== null && (typeof current === 'object' || typeof current === 'bigint') &&
          typeof current.toJSON === 'function') {
        current = current.toJSON(key);
      }
      if (typeof current === 'string') return spend(current);
      if (typeof current === 'bigint') return spend(String(current));
      if (typeof current === 'function' || typeof current === 'symbol') return undefined;
      if (current === null || typeof current !== 'object') return current;
      if (ancestors.has(current)) return '[Circular]';
      if (depth >= FORMAT_MAX_DEPTH) return lose(OMITTED_MARK);
    } catch {
      return lose(UNREADABLE_MARK);
    }
    ancestors.add(current);
    try {
      const isArray = Array.isArray(current);
      const keys = isArray ? null : Object.keys(current);
      const length = isArray ? current.length : keys.length;
      const entries = [];
      for (let index = 0; index < length; index += 1) {
        const childKey = isArray ? String(index) : keys[index];
        if (exhausted()) {
          entries.push([isArray ? childKey : '[omitted]', lose(OMITTED_MARK)]);
          break;
        }
        const entryKey = isArray ? childKey : spend(childKey);
        let child;
        try {
          child = walk(current[childKey], childKey, depth + 1);
        } catch {
          child = lose(UNREADABLE_MARK);
        }
        entries.push([entryKey, child]);
      }
      return isArray ? entries.map(entry => entry[1]) : Object.fromEntries(entries);
    } catch {
      return lose(UNREADABLE_MARK);
    } finally {
      ancestors.delete(current);
    }
  };
  try {
    const text = JSON.stringify(walk(value, '', 0), null, 2);
    if (typeof text === 'string') return { text, incomplete };
  } catch {
    // Fall through to the explicit marker.
  }
  return { text: UNFORMATTABLE_MARK, incomplete: true };
}

export function safeStringify(value) {
  return formatValue(value).text;
}

// One pass over the approval, shared by the card and the copy text.
function describeApproval(approval, { promptText, detailsText } = {}) {
  let incomplete = false;
  const format = value => {
    const result = formatValue(value);
    incomplete = incomplete || result.incomplete;
    return result.text;
  };
  const prompt =
    typeof promptText === 'string'
      ? promptText
      : asNonEmptyString(approval?.prompt) ||
        asNonEmptyString(approval?.message) ||
        asNonEmptyString(approval?.description);
  const details = typeof detailsText === 'string' ? detailsText : format(approval?.details);
  const rawValue = format(approval?.rawInput);
  const rawInput = rawValue.trim() ? rawValue : '';
  const locationList = Array.isArray(approval?.locations) ? approval.locations : [];
  const locationLines = locationList.slice(0, FORMAT_MAX_NODES).map(loc => {
    if (typeof loc === 'string') return loc.trim();
    if (!loc || typeof loc !== 'object') return '';
    const path = asNonEmptyString(loc.path || loc.uri || loc.file);
    if (!path) return format(loc);
    const line = asNonNegativeInt(loc.line);
    return line != null ? `${path}:${line}` : path;
  }).filter(Boolean);
  if (locationList.length > FORMAT_MAX_NODES) {
    locationLines.push(OMITTED_MARK);
    incomplete = true;
  }
  const locations = locationLines.join('\n');
  return {
    title: asNonEmptyString(approval?.title),
    prompt,
    requestText: asNonEmptyString(approval?.requestText),
    details,
    rawInput,
    locations,
    extraFields: [rawInput && `Raw input:\n${rawInput}`, locations && `Locations:\n${locations}`]
      .filter(Boolean)
      .join('\n\n'),
    incomplete,
  };
}

export function countLines(text) {
  if (!text) return 0;
  return String(text).split(/\r\n|\r|\n/).length;
}

const normalizeNewlines = text => text.replace(/\r\n?/g, '\n');

export function truncatePreviewText(text, maxChars, maxLines) {
  if (typeof text !== 'string' || !text) return { text: '', truncated: false };
  const normalized = normalizeNewlines(text);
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
  const data = truncation && typeof truncation === 'object' ? truncation : {};
  // Tri-state: only the literal booleans count; anything else is unknown (null).
  const fullTextAvailable =
    typeof data.fullTextAvailable === 'boolean' ? data.fullTextAvailable : null;
  if (data.truncated !== true) {
    return {
      truncated: false,
      source: null,
      fullTextAvailable,
      reason: '',
      previewLength: null,
      originalLength: null,
    };
  }
  const source = data.source === 'upstream' || data.source === 'host' ? data.source : null;
  let reason = asNonEmptyString(data.reason).trim();
  if (reason.length > REASON_MAX_CHARS) {
    reason = `${reason.slice(0, REASON_MAX_CHARS).trimEnd()}\u2026`;
  }
  let previewLength = asNonNegativeInt(data.previewLength);
  let originalLength = asNonNegativeInt(data.originalLength);
  if (previewLength != null && originalLength != null && previewLength > originalLength) {
    previewLength = null;
    originalLength = null;
  }
  return { truncated: true, source, fullTextAvailable, reason, previewLength, originalLength };
}

// Drops a part only when it already appears as whole lines, never as a substring.
function composeCopyText(approval, parts, scopeLines) {
  const sections = [];
  const contains = block =>
    `\n${normalizeNewlines(sections.join('\n\n'))}\n`.includes(`\n${block}\n`);
  const add = (body, section = body) => {
    if (!body.trim()) return;
    if (!contains(normalizeNewlines(body).replace(/^\n+|\n+$/g, ''))) sections.push(section);
  };
  add(parts.title);
  add(parts.prompt);
  add(parts.requestText);
  add(parts.details);
  add(parts.rawInput, `Raw input:\n${parts.rawInput}`);
  add(parts.locations, `Locations:\n${parts.locations}`);
  const scope = [approval?.policyDescription, ...(Array.isArray(scopeLines) ? scopeLines : [])]
    .map(line => asNonEmptyString(line).trim())
    .filter(Boolean);
  const missingScope = [...new Set(scope)].filter(line => !contains(normalizeNewlines(line)));
  if (missingScope.length > 0) sections.push(`Permission scope:\n${missingScope.join('\n')}`);
  return sections.join('\n\n');
}

export function buildCopyableApprovalRequest(approval, options = {}) {
  return composeCopyText(approval, describeApproval(approval, options), options.scopeLines);
}

export function analyzeApprovalRequest(approval, options = {}) {
  const parts = describeApproval(approval, options);
  const { prompt, details, extraFields, requestText } = parts;
  const truncation = normalizeApprovalTruncation(approval?.truncation);

  const promptLineCount = countLines(prompt);
  const detailsLineCount = countLines(details);
  const combinedLength = prompt.length + details.length + extraFields.length;
  const combinedLines = promptLineCount + detailsLineCount + countLines(extraFields);

  const promptPreview = truncatePreviewText(prompt, PROMPT_PREVIEW_CHARS, PROMPT_PREVIEW_LINES);
  const detailsPreview = truncatePreviewText(details, DETAILS_PREVIEW_CHARS, DETAILS_PREVIEW_LINES);
  const hasAdditionalRequestText =
    !!requestText &&
    requestText.trim() !== prompt.trim() &&
    requestText.trim() !== details.trim();

  const locallyCollapsed =
    promptPreview.truncated ||
    detailsPreview.truncated ||
    promptLineCount >= 2 ||
    detailsLineCount >= 2 ||
    combinedLength > COMBINED_PREVIEW_CHARS ||
    combinedLines > COMBINED_PREVIEW_LINES ||
    !!extraFields ||
    hasAdditionalRequestText;

  const isTruncated = truncation.truncated || locallyCollapsed || parts.incomplete;

  return {
    prompt,
    details,
    extraFields,
    requestText,
    hasAdditionalRequestText,
    copyText: composeCopyText(approval, parts, options.scopeLines),
    truncation,
    formatIncomplete: parts.incomplete,
    promptPreview: promptPreview.text,
    promptPreviewTruncated: promptPreview.truncated,
    detailsPreview: detailsPreview.text,
    detailsPreviewTruncated: detailsPreview.truncated,
    locallyCollapsed,
    isTruncated,
    upstreamUnavailable: truncation.truncated && truncation.fullTextAvailable === false,
    needsFullRequestControls: isTruncated,
    promptLineCount,
    detailsLineCount,
    combinedLength,
  };
}

const INCOMPLETE_NOTE = 'Some content was too large or unreadable to include in this view.';

export function formatTruncationSummary(analysis, { expanded = false } = {}) {
  const { truncation, formatIncomplete, locallyCollapsed } = analysis;
  // Once the full text is on screen, the host's preview count no longer applies.
  const revealed = expanded && truncation.fullTextAvailable === true;
  const lengthDetail =
    !revealed && truncation.originalLength != null && truncation.previewLength != null
      ? `Showing ${truncation.previewLength} of ${truncation.originalLength} characters.`
      : truncation.originalLength != null
        ? `Original request length: ${truncation.originalLength} characters.`
        : '';

  if (truncation.truncated) {
    const cutBy =
      truncation.source === 'upstream' ? 'by the upstream agent' : 'before reaching this view';
    let base;
    if (truncation.fullTextAvailable === false) {
      base = `Truncated ${cutBy} \u2014 the original full text is unavailable.`;
    } else if (truncation.fullTextAvailable === null) {
      base = `Truncated ${cutBy} \u2014 original completeness could not be confirmed.`;
    } else if (formatIncomplete) {
      base = 'Preview shortened.';
    } else {
      const shortened =
        truncation.source === 'upstream'
          ? 'Preview shortened by the upstream agent'
          : truncation.source === 'host'
            ? 'Preview shortened before display'
            : 'Preview shortened';
      base = revealed
        ? `Full request shown below. ${shortened}.`
        : `${shortened} \u2014 full text is available below.`;
    }
    return [base, formatIncomplete && INCOMPLETE_NOTE, truncation.reason, lengthDetail]
      .filter(Boolean)
      .join(' ');
  }
  if (formatIncomplete) return INCOMPLETE_NOTE;
  if (locallyCollapsed) {
    return expanded
      ? 'Long request \u2014 full request shown below. Review it before deciding.'
      : 'Long request \u2014 preview shown below. Show full request before deciding.';
  }
  return '';
}

// Never claim a full copy unless nothing is known or suspected to be missing.
export function formatCopySuccess(analysis) {
  const { truncation, formatIncomplete } = analysis;
  if (truncation.truncated && truncation.fullTextAvailable === false) {
    return 'Copied available request text. Original full text is unavailable.';
  }
  if (truncation.truncated && truncation.fullTextAvailable !== true) {
    return 'Copied available request text. Whether original full text is complete could not be confirmed.';
  }
  if (formatIncomplete) {
    return 'Copied available request text. Some content was too large or unreadable to include.';
  }
  return 'Copied full request.';
}

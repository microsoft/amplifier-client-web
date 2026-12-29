import React, { useEffect, useId, useRef, useState } from 'react';
import { request as apiRequest } from './api';
import { InteractionCard } from './interaction-card.jsx';
import './private-secrets.css';

const MAX_SECRET_BYTES = 65536;
const LINE_BREAK_RE = /[\r\n\x0b\x0c\x85\u2028\u2029]/;
const SINGLE_LINE_ERROR =
  'Saved keys.env secrets must be single-line values. Use session retention for multi-line values.';

export function hasLineBreak(text) {
  return typeof text === 'string' && LINE_BREAK_RE.test(text);
}

// Never render raw server error messages into the UI: map only HTTP status and
// allowlisted error codes to fixed client-owned strings.
export function safeSecretErrorMessage(err, action = 'submit') {
  const code = typeof err?.code === 'string' ? err.code : '';
  const status = Number.isInteger(err?.status) ? err.status : null;

  if (code === 'transport_unavailable') {
    return 'Could not reach Amplifier. Check your connection and try again.';
  }
  if (code === 'secret_single_line_required') {
    return SINGLE_LINE_ERROR;
  }
  if (code === 'secret_too_large' || status === 413) {
    return 'Secret value exceeds the 64 KB size limit.';
  }
  if (code === 'secret_invalid_characters') {
    return 'Secret value contains invalid binary characters.';
  }
  if (code === 'secret_empty') {
    return 'A non-empty secret value is required.';
  }
  if (status === 401) {
    return 'Your session has expired. Sign in again and retry.';
  }
  if (status === 403) {
    return action === 'decline'
      ? 'Only a signed-in browser session can decline this secret request.'
      : 'Only a signed-in browser session can submit this secret.';
  }
  if (status === 404) {
    return 'This secret request is no longer active for this conversation.';
  }
  if (status === 409) {
    return 'This secret request has already been settled.';
  }
  if (status === 429) {
    return 'Too many secret requests are pending. Resolve an existing request first.';
  }
  if (status === 400) {
    return action === 'decline'
      ? 'Could not decline the secret request.'
      : 'The secret value could not be accepted. Check the input and try again.';
  }
  return action === 'decline'
    ? 'Could not decline the secret request.'
    : 'Could not submit the secret securely.';
}

export function retentionDescription(item) {
  if (item?.retention === 'saved') {
    const scopeLabel = item.scope === 'workspace' ? 'workspace keys.env' : 'keys.env';
    return item.envVar
      ? `Saved — stored privately in ${scopeLabel} as ${item.envVar}`
      : `Saved — stored privately in ${scopeLabel}`;
  }
  return 'Session only — kept in memory, never saved to disk';
}

export function scopeLabel(scope) {
  if (scope === 'workspace') return 'Workspace';
  if (scope === 'global') return 'Global';
  return 'Session';
}

function statusBadge(status) {
  if (status === 'pending') return 'Input needed';
  if (status === 'submitted') return 'Submitted';
  if (status === 'declined') return 'Declined';
  if (status === 'revoked') return 'Revoked';
  return status || 'Pending';
}

export function PrivateSecretCard({ secretRequest, sessionId, sendRequest = apiRequest }) {
  const inputId = useId();
  const fileInputRef = useRef(null);
  const readGenRef = useRef(0);
  const mountedRef = useRef(true);
  const [value, setValue] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileNotice, setFileNotice] = useState('');
  const [settled, setSettled] = useState(null);

  const req = secretRequest || {};
  const requestId = req.requestId || req.id;
  const isSaved = req.retention === 'saved';
  const serverStatus = req.status || 'pending';
  // Server-reported settled states (including revoked) always override local optimistic settled state.
  const effectiveStatus = serverStatus !== 'pending' ? serverStatus : settled?.status || 'pending';
  const effectiveHandle = req.handle || settled?.handle || null;
  const effectiveEnvVar = req.envVar || settled?.envVar || null;
  const effectivePreview = req.maskedPreview || settled?.maskedPreview || null;
  const isPending = effectiveStatus === 'pending';
  const isMultilineSession = !isSaved && hasLineBreak(value);
  const lineCount = isMultilineSession ? value.split(/\r\n|\r|\n/).length : 0;

  // Discard any in-flight file read and reset local state if the request identity changes.
  useEffect(() => {
    readGenRef.current += 1;
    setValue('');
    setRevealed(false);
    setError('');
    setFileNotice('');
    setSettled(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [requestId]);

  // Ensure plaintext input is cleared and stale file reads are invalidated when settled.
  useEffect(() => {
    if (!isPending) {
      readGenRef.current += 1;
      setValue('');
      setRevealed(false);
      setFileNotice('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [isPending]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      readGenRef.current += 1;
      setValue('');
    };
  }, []);

  function handleInputChange(nextValue) {
    readGenRef.current += 1;
    setError('');
    setFileNotice('');
    if (isSaved && hasLineBreak(nextValue)) {
      setValue('');
      setError(SINGLE_LINE_ERROR);
      return;
    }
    setValue(nextValue);
  }

  function handlePaste(event) {
    const pasted = event?.clipboardData?.getData?.('text');
    if (typeof pasted !== 'string' || !hasLineBreak(pasted)) return;
    event.preventDefault();
    readGenRef.current += 1;
    setFileNotice('');
    const normalized = isSaved ? pasted.replace(/\r?\n$/, '') : pasted;
    if (isSaved && hasLineBreak(normalized)) {
      setValue('');
      setRevealed(false);
      setError(SINGLE_LINE_ERROR);
      return;
    }
    if (normalized.length > MAX_SECRET_BYTES) {
      setValue('');
      setRevealed(false);
      setError('Secret value exceeds the 64 KB size limit.');
      return;
    }
    if (normalized.includes('\u0000')) {
      setValue('');
      setRevealed(false);
      setError('Secret value contains invalid binary characters.');
      return;
    }
    setError('');
    setValue(normalized);
  }

  async function handleFileSelect(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    const gen = ++readGenRef.current;
    // Clear any prior secret & notice immediately so a failed replacement never leaves an old value submittable.
    setValue('');
    setRevealed(false);
    setError('');
    setFileNotice('');
    if (file.size > MAX_SECRET_BYTES) {
      setError('Selected file exceeds the 64 KB secret size limit.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      const raw = typeof file.text === 'function' ? await file.text() : '';
      if (!mountedRef.current || readGenRef.current !== gen) return;
      const trimmed = raw.replace(/\r?\n$/, '');
      if (!trimmed) {
        setError('Selected file is empty.');
        return;
      }
      if (trimmed.length > MAX_SECRET_BYTES) {
        setError('Selected file exceeds the 64 KB secret size limit.');
        return;
      }
      if (trimmed.includes('\u0000')) {
        setError('Selected file contains binary NUL bytes and cannot be used as a text secret.');
        return;
      }
      if (isSaved && hasLineBreak(trimmed)) {
        setError(SINGLE_LINE_ERROR);
        return;
      }
      setValue(trimmed);
      setFileNotice(`Loaded locally from ${file.name} (not uploaded to chat).`);
    } catch {
      if (!mountedRef.current || readGenRef.current !== gen) return;
      setError('Could not read the selected file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(event) {
    event?.preventDefault?.();
    if (busy || !isPending || !value) return;
    readGenRef.current += 1;
    if (isSaved && hasLineBreak(value)) {
      setValue('');
      setRevealed(false);
      setFileNotice('');
      setError(SINGLE_LINE_ERROR);
      return;
    }
    setBusy(true);
    setError('');
    const secretToSend = value;
    try {
      const response = await sendRequest('/api/secrets/submit', {
        method: 'POST',
        body: {
          requestId,
          sessionId: sessionId || req.sessionId,
          value: secretToSend,
        },
      });
      if (!mountedRef.current) return;
      setValue('');
      setRevealed(false);
      setFileNotice('');
      const result = response?.result || {};
      setSettled({
        status: result.status || 'submitted',
        handle: result.handle || null,
        envVar: result.envVar || req.envVar || null,
        maskedPreview: result.maskedPreview || null,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      setValue('');
      setRevealed(false);
      setFileNotice('');
      setError(safeSecretErrorMessage(err, 'submit'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function handleDecline() {
    if (busy || !isPending) return;
    readGenRef.current += 1;
    setBusy(true);
    setError('');
    setValue('');
    setRevealed(false);
    setFileNotice('');
    try {
      const response = await sendRequest('/api/secrets/cancel', {
        method: 'POST',
        body: {
          requestId,
          sessionId: sessionId || req.sessionId,
        },
      });
      if (!mountedRef.current) return;
      const result = response?.result || {};
      setSettled({ status: result.status || 'declined' });
    } catch (err) {
      if (!mountedRef.current) return;
      setError(safeSecretErrorMessage(err, 'decline'));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  return (
    <InteractionCard
      className="a-private-secret-card"
      attention={isPending ? 'pending' : undefined}
      kind="Private secret request"
      badge={statusBadge(effectiveStatus)}
      title={req.service || 'Private secret'}
      data-part="private-secret-card"
      data-private-secret-card="true"
      data-secret-request-id={requestId}
      data-status={effectiveStatus}
      aria-label={`Private secret request for ${req.service || 'service'}`}
    >
      <dl className="a-secret-meta">
        <dt>Service</dt>
        <dd>{req.service}</dd>
        <dt>Purpose</dt>
        <dd>{req.purpose}</dd>
        <dt>Authorized effect</dt>
        <dd>{req.authorizedEffect}</dd>
        <dt>Scope</dt>
        <dd>{scopeLabel(req.scope)}</dd>
        <dt>Retention</dt>
        <dd>
          {req.retention === 'saved' ? (
            <>
              Saved — stored privately in {req.scope === 'workspace' ? 'workspace keys.env' : 'keys.env'}
              {req.envVar && (
                <>
                  {' '}as <code>{req.envVar}</code>
                </>
              )}
            </>
          ) : (
            retentionDescription(req)
          )}
        </dd>
      </dl>

      {isPending ? (
        <form className="a-secret-form" onSubmit={handleSubmit} autoComplete="off">
          <label htmlFor={inputId} className="a-interaction-kind">
            Secret value
          </label>
          <div className="a-secret-input-row">
            {isMultilineSession && revealed ? (
              <textarea
                id={inputId}
                className="a-secret-input a-secret-textarea"
                rows={4}
                autoComplete="new-password"
                maxLength={MAX_SECRET_BYTES}
                spellCheck={false}
                data-private="true"
                aria-label={`Secret value for ${req.service || 'service'}`}
                value={value}
                disabled={busy}
                onChange={e => handleInputChange(e.target.value)}
              />
            ) : isMultilineSession ? (
              <input
                id={inputId}
                className="a-secret-input"
                type="password"
                readOnly
                autoComplete="new-password"
                maxLength={MAX_SECRET_BYTES}
                spellCheck={false}
                data-private="true"
                aria-label={`Secret value for ${req.service || 'service'}`}
                value={'•'.repeat(Math.min(24, value.length))}
                disabled={busy}
              />
            ) : (
              <input
                id={inputId}
                className="a-secret-input"
                type={revealed ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={MAX_SECRET_BYTES}
                spellCheck={false}
                data-private="true"
                aria-label={`Secret value for ${req.service || 'service'}`}
                placeholder="Paste or load secret…"
                value={value}
                disabled={busy}
                onChange={e => handleInputChange(e.target.value)}
                onPaste={handlePaste}
              />
            )}
            <button
              type="button"
              className="a-soft"
              data-secret-action="toggle-visibility"
              aria-pressed={revealed}
              aria-label={revealed ? 'Hide secret' : 'Show secret'}
              disabled={busy}
              onClick={() => setRevealed(current => !current)}
            >
              {revealed ? 'Hide' : 'Show'}
            </button>
            <button
              type="button"
              className="a-soft"
              data-secret-action="upload-file"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              Load from file
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className="a-secret-file-input"
              data-private="true"
              tabIndex={-1}
              aria-label={`Load secret file for ${req.service || 'service'}`}
              onChange={handleFileSelect}
            />
          </div>
          <p className="a-secret-privacy-note">
            Sent directly to the host over a private endpoint. Never written to chat, drafts, or Canvas.
          </p>
          {isMultilineSession && !revealed && (
            <p className="a-interaction-status" role="status">
              {`Multi-line secret loaded (${lineCount} lines, hidden). Click Show to view or edit.`}
            </p>
          )}
          {fileNotice && (
            <p className="a-interaction-status" role="status">
              {fileNotice}
            </p>
          )}
          {error && (
            <p className="a-interaction-error" role="alert">
              {error}
            </p>
          )}
          <div className="a-interaction-actions">
            <button
              type="submit"
              className="a-primary"
              data-secret-action="submit"
              disabled={busy || !value}
            >
              {busy ? 'Submitting…' : 'Submit securely'}
            </button>
            <button
              type="button"
              className="a-soft"
              data-secret-action="decline"
              disabled={busy}
              onClick={handleDecline}
            >
              Decline
            </button>
          </div>
        </form>
      ) : (
        <div className="a-secret-confirmation" role="status" data-part="private-secret-status">
          {effectiveStatus === 'submitted' && (
            <>
              <p>
                <strong>Secret submitted securely.</strong>{' '}
                {effectiveHandle && (
                  <>
                    Handle: <code>{effectiveHandle}</code>
                  </>
                )}
              </p>
              <p className="a-interaction-meta">
                {effectiveEnvVar && (
                  <>
                    Env var: <code>{effectiveEnvVar}</code> ·{' '}
                  </>
                )}
                {effectivePreview && (
                  <>
                    Preview: <code>{effectivePreview}</code> ·{' '}
                  </>
                )}
                {retentionDescription(req)}
              </p>
            </>
          )}
          {effectiveStatus === 'declined' && (
            <p>
              <strong>Secret request declined.</strong> No secret was shared.
            </p>
          )}
          {effectiveStatus === 'revoked' && (
            <p>
              <strong>Secret revoked.</strong> Removed from session memory.
            </p>
          )}
        </div>
      )}
    </InteractionCard>
  );
}

export function PrivateSecrets({ sessionId, requests = [], sendRequest = apiRequest }) {
  if (!requests.length) return null;
  return (
    <section
      className="a-secret-requests"
      data-part="private-secrets"
      data-pending={requests.some(row => row.status === 'pending') || undefined}
      aria-label="Private secret requests"
    >
      {requests.map(item => (
        <PrivateSecretCard
          key={item.requestId || item.id}
          secretRequest={item}
          sessionId={sessionId}
          sendRequest={sendRequest}
        />
      ))}
    </section>
  );
}

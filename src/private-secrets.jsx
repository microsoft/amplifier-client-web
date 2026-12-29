import React, { useEffect, useId, useRef, useState } from 'react';
import { request as apiRequest } from './api';
import { InteractionCard } from './interaction-card.jsx';
import './private-secrets.css';

const MAX_SECRET_BYTES = 65536;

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
  const [value, setValue] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileNotice, setFileNotice] = useState('');
  const [settled, setSettled] = useState(null);

  const req = secretRequest || {};
  const requestId = req.requestId || req.id;
  const effectiveStatus = settled?.status || req.status || 'pending';
  const effectiveHandle = settled?.handle || req.handle || null;
  const effectiveEnvVar = settled?.envVar || req.envVar || null;
  const effectivePreview = settled?.maskedPreview || req.maskedPreview || null;
  const isPending = effectiveStatus === 'pending';

  // Ensure plaintext input is cleared whenever the request settles or unmounts.
  useEffect(() => {
    if (!isPending) {
      setValue('');
      setRevealed(false);
      setFileNotice('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, [isPending]);

  useEffect(() => () => {
    setValue('');
  }, []);

  async function handleFileSelect(event) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    setError('');
    setFileNotice('');
    if (file.size > MAX_SECRET_BYTES) {
      setError('Selected file exceeds the 64 KB secret size limit.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      const raw = typeof file.text === 'function' ? await file.text() : '';
      const trimmed = raw.replace(/\r?\n$/, '');
      if (!trimmed) {
        setError('Selected file is empty.');
        return;
      }
      if (trimmed.includes('\u0000')) {
        setError('Selected file contains binary NUL bytes and cannot be used as a text secret.');
        return;
      }
      setValue(trimmed);
      setFileNotice(`Loaded locally from ${file.name} (not uploaded to chat).`);
    } catch {
      setError('Could not read the selected file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(event) {
    event?.preventDefault?.();
    if (busy || !isPending || !value) return;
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
      setValue('');
      setRevealed(false);
      setError(err?.message || 'Could not submit the secret securely.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDecline() {
    if (busy || !isPending) return;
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
      const result = response?.result || {};
      setSettled({ status: result.status || 'declined' });
    } catch (err) {
      setError(err?.message || 'Could not decline the secret request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <InteractionCard
      attention={isPending ? 'pending' : undefined}
      kind="Private secret request"
      badge={statusBadge(effectiveStatus)}
      title={req.service || 'Private secret'}
      data-part="private-secret-card"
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
            <input
              id={inputId}
              className="a-secret-input"
              type={revealed ? 'text' : 'password'}
              autoComplete="off"
              spellCheck={false}
              data-private="true"
              aria-label={`Secret value for ${req.service || 'service'}`}
              placeholder="Paste or load secret…"
              value={value}
              disabled={busy}
              onChange={e => setValue(e.target.value)}
            />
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

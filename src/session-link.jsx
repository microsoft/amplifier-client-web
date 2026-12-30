import React, { useContext, useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Link2 } from 'lucide-react';
import { writeClipboardText } from './clipboard-copy.js';
import {
 SessionLinkContext,
 SessionUriInline,
 buildSessionUri,
 sessionMachineName,
} from './session-link.js';
import './session-link.css';

export { SessionLinkContext, SessionUriInline };

function selectElementContents(element) {
 if (!element || typeof window === 'undefined' || typeof document === 'undefined') return;
 try {
  const selection = window.getSelection?.();
  if (!selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
 } catch {
  // Ignore environments without DOM selection support.
 }
}

export function SessionLink({
 session,
 sessionId,
 state,
 machine,
 label = 'Session link',
 compact = false,
 showOpen = false,
 onOpen,
 className = '',
}) {
 const ctx = useContext(SessionLinkContext);
 const effectiveState = state || ctx?.state || null;
 const resolvedMachine = machine || sessionMachineName(effectiveState);
 const uri = buildSessionUri(session || sessionId, resolvedMachine);
 const [status, setStatus] = useState('');
 const [copied, setCopied] = useState(false);
 const owner = useRef({ uri });
 const timer = useRef(null);

 if (owner.current?.uri !== uri) owner.current = { uri };

 useEffect(() => {
  setStatus('');
  setCopied(false);
  clearTimeout(timer.current);
 }, [uri]);

 useEffect(() => () => {
  owner.current = null;
  clearTimeout(timer.current);
 }, []);

 if (!uri) return null;

 async function copy() {
  const requested = { uri };
  owner.current = requested;
  clearTimeout(timer.current);
  setStatus('');
  try {
   await writeClipboardText(uri);
   if (owner.current === requested) {
    setCopied(true);
    setStatus('Session link copied.');
    timer.current = setTimeout(() => {
     if (owner.current === requested) setCopied(false);
    }, 1800);
   }
  } catch (error) {
   if (owner.current === requested) {
    setCopied(false);
    setStatus(
     error?.name === 'ClipboardUnavailable'
      ? 'Clipboard is unavailable. Select the session link to copy it.'
      : 'Could not copy the session link. Select it to copy manually.',
    );
   }
  }
 }

 const handleOpen = () => {
  if (onOpen) {
   onOpen(uri);
   return;
  }
  const targetId = session?.id || sessionId;
  if (targetId && ctx?.act) {
   ctx.act('session.select', { id: targetId });
  }
 };

 if (compact) {
  return (
   <div className={`a-session-link is-compact ${className}`.trim()} data-session-link={uri}>
    <div className="a-session-link-bar" title={`Selectable session link: ${uri}`}>
     <code
      className="a-session-link-code"
      tabIndex={0}
      aria-label={`${label}: ${uri}`}
      onClick={event => selectElementContents(event.currentTarget)}
      onFocus={event => selectElementContents(event.currentTarget)}
     >
      {uri}
     </code>
     <button
      type="button"
      className="a-icon a-session-link-copy"
      aria-label="Copy session link"
      title={`Copy session link (${uri})`}
      onClick={copy}
     >
      {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
     </button>
     {showOpen && (
      <button
       type="button"
       className="a-icon a-session-link-open"
       aria-label="Open session"
       title="Open session"
       onClick={handleOpen}
      >
       <ExternalLink aria-hidden="true" />
      </button>
     )}
    </div>
    {status && <small className="a-session-link-status" role="status" aria-live="polite">{status}</small>}
   </div>
  );
 }

 return (
  <div className={`a-session-link a-navigation-copy ${className}`.trim()} data-session-link={uri}>
   <div className="a-session-link-head">
    <span>{label}</span>
    <span className="a-session-link-actions">
     <button
      type="button"
      className="a-icon a-session-link-copy"
      aria-label={`Copy ${label.toLowerCase()}`}
      title={`Copy ${label.toLowerCase()}`}
      onClick={copy}
     >
      {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
     </button>
     {showOpen && (
      <button
       type="button"
       className="a-icon a-session-link-open"
       aria-label="Open session"
       title="Open session"
       onClick={handleOpen}
      >
       <ExternalLink aria-hidden="true" />
      </button>
     )}
    </span>
   </div>
   <code
    className="a-session-link-code"
    tabIndex={0}
    onClick={event => selectElementContents(event.currentTarget)}
    onFocus={event => selectElementContents(event.currentTarget)}
   >
    {uri}
   </code>
   {status && <small role="status" aria-live="polite">{status}</small>}
  </div>
 );
}

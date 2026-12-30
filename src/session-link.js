import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { instanceLabel } from './instance-branding.js';
import { sessionIdentity } from './navigation-presentation.js';
import { writeClipboardText } from './clipboard-copy.js';

export const SESSION_URI_PREFIX = 'amplifier://sessions/';

// App-level context so Markdown messages and nested panels automatically resolve
// the current machine name, known chat titles, and session.select without prop drilling.
export const SessionLinkContext = createContext(null);

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

function normalizePathSegment(value) {
 return String(value || '').trim();
}

function normalizeMachineSegment(value) {
 return String(value || '')
  .replace(/[\t\n\r]+/g, ' ')
  .replace(/[\x00-\x1f\x7f]+/g, '')
  .trim();
}

function encodePathSegment(value) {
 try {
  return encodeURIComponent(normalizePathSegment(value)).replace(
   /[!'()*]/g,
   c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
 } catch {
  return '';
 }
}

function decodePathSegment(value) {
 try {
  return decodeURIComponent(value);
 } catch {
  return value;
 }
}

export function sessionMachineName(stateOrMachine) {
 if (typeof stateOrMachine === 'string') {
  const normalized = normalizeMachineSegment(stateOrMachine);
  return normalized || 'local';
 }
 const state = stateOrMachine && typeof stateOrMachine === 'object' ? stateOrMachine : null;
 if (!state) return 'local';
 const branding = state.instanceBranding;
 if (branding && typeof branding === 'object') {
  const label = instanceLabel(branding);
  const normalized = typeof label === 'string' ? normalizeMachineSegment(label) : '';
  if (normalized && normalized.toLowerCase() !== 'amplifier') return normalized;
 }
 const hostLabel = typeof state.workspaceDefaults?.hostLabel === 'string'
  ? normalizeMachineSegment(state.workspaceDefaults.hostLabel)
  : '';
 if (hostLabel) return hostLabel;
 const rawName = typeof branding?.name === 'string' ? normalizeMachineSegment(branding.name) : '';
 if (rawName && rawName.toLowerCase() !== 'amplifier') return rawName;
 return 'local';
}

export function resolveSessionId(sessionOrId) {
 if (!sessionOrId) return '';
 if (typeof sessionOrId === 'string') return sessionOrId.trim();
 if (typeof sessionOrId === 'object') {
  return String(sessionIdentity(sessionOrId) || '').trim();
 }
 return '';
}

export function buildSessionUri(sessionOrId, stateOrMachine) {
 const id = normalizePathSegment(resolveSessionId(sessionOrId));
 if (!id || CONTROL_CHAR_RE.test(id)) return '';
 const machine = sessionMachineName(stateOrMachine);
 if (!machine || CONTROL_CHAR_RE.test(machine)) return '';
 const encodedMachine = encodePathSegment(machine);
 const encodedId = encodePathSegment(id);
 if (!encodedMachine || !encodedId) return '';
 const uri = `${SESSION_URI_PREFIX}${encodedMachine}/${encodedId}`;
 return parseSessionUri(uri) ? uri : '';
}

export function shortSessionId(sessionId) {
 const raw = String(sessionId || '').trim();
 if (!raw) return '';
 return raw.length > 12 ? raw.slice(0, 8) : raw;
}

export function parseSessionUri(value) {
 if (typeof value !== 'string' || value.length > 600) return null;
 const trimmed = value.trim();
 if (!trimmed.toLowerCase().startsWith(SESSION_URI_PREFIX)) return null;
 const rest = trimmed.slice(SESSION_URI_PREFIX.length);
 if (!rest || /[?#\s\x00-\x1f\x7f]/.test(rest)) return null;
 const parts = rest.split('/');
 if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
 const machine = decodePathSegment(parts[0]).trim();
 const sessionId = decodePathSegment(parts[1]).trim();
 if (!machine || !sessionId || /[\x00-\x1f\x7f]/.test(machine) || /[\x00-\x1f\x7f]/.test(sessionId)) return null;
 return {
  uri: `${SESSION_URI_PREFIX}${parts[0]}/${parts[1]}`,
  machine,
  sessionId,
  shortId: shortSessionId(sessionId),
 };
}

export function isLocalSessionMachine(machine, localMachine) {
 const a = normalizePathSegment(machine).toLowerCase();
 const b = normalizePathSegment(localMachine).toLowerCase();
 if (!a || !b) return false;
 return a === b;
}

const BARE_SESSION_URI_RE = /amplifier:\/\/sessions\/[^\s<>()"'`[\]]+\/[^\s<>()"'`[\]]+/gi;

export function remarkSessionLinks() {
 return tree => {
  let remaining = 100;
  function visit(node) {
   if (!node.children || ['link', 'image', 'code', 'html'].includes(node.type)) return;
   node.children = node.children.flatMap(child => {
    if (!remaining) return [child];
    if (child.type === 'inlineCode') {
     const parsed = parseSessionUri(child.value);
     if (parsed) {
      remaining--;
      return [{ type: 'link', url: parsed.uri, children: [{ type: 'text', value: parsed.uri }] }];
     }
    }
    if (child.type === 'text' && child.value.includes('amplifier://sessions/')) {
     const parts = [];
     let end = 0;
     for (const match of child.value.matchAll(BARE_SESSION_URI_RE)) {
      const raw = match[0].replace(/[.,;:!?]+$/, '');
      const parsed = parseSessionUri(raw);
      if (!remaining || !parsed) continue;
      if (match.index > end) parts.push({ type: 'text', value: child.value.slice(end, match.index) });
      parts.push({ type: 'link', url: parsed.uri, children: [{ type: 'text', value: parsed.uri }] });
      end = match.index + raw.length;
      remaining--;
     }
     if (end) {
      if (end < child.value.length) parts.push({ type: 'text', value: child.value.slice(end) });
      return parts;
     }
    }
    visit(child);
    return [child];
   });
  }
  visit(tree);
 };
}

function findMatchingSession(state, sessionId) {
 if (!state || !sessionId) return null;
 const candidates = [
  ...(state.sessions || []),
  ...(state.recentNavigation?.items || []),
  ...(state.sidebarNavigation?.recent?.items || []),
  ...(state.sidebarNavigation?.pinned?.items || []),
  ...(state.sidebarNavigation?.search?.items || []),
 ];
 return candidates.find(row => row && (row.id === sessionId || sessionIdentity(row) === sessionId)) || null;
}

export function SessionUriInline({ href, context, children }) {
 const ctx = useContext(SessionLinkContext);
 const parsed = parseSessionUri(href);
 const [copied, setCopied] = useState(false);
 const [notice, setNotice] = useState('');
 const timer = useRef(null);

 useEffect(() => () => clearTimeout(timer.current), []);

 if (!parsed) return children || href;

 const effectiveState = context?.state || ctx?.state || null;
 const act = context?.act || ctx?.act || null;
 const localMachine = context?.machine || ctx?.machine || sessionMachineName(effectiveState);
 const local = isLocalSessionMachine(parsed.machine, localMachine);
 const matched = local ? findMatchingSession(effectiveState, parsed.sessionId) : null;
 const title = matched?.title?.trim() || '';

 if (local) {
  const display = title || parsed.shortId;
  const openLocal = () => {
   if (!act) return;
   setNotice('');
   Promise.resolve(act('session.select', { id: matched?.id || parsed.sessionId })).catch(err => {
    setNotice(err?.message || 'Could not open this chat.');
   });
  };
  return React.createElement(
   'span',
   { className: 'a-session-uri-wrap' },
   React.createElement(
    'button',
    {
     type: 'button',
     className: 'a-session-uri-pill',
     'data-session-uri': parsed.uri,
     'data-session-local': 'true',
     'data-action': 'session.select',
     title: `Open chat: ${parsed.uri}`,
     onClick: openLocal,
    },
    React.createElement(Link2, { 'aria-hidden': 'true' }),
    React.createElement('span', null, display),
   ),
   notice && React.createElement('span', { role: 'status', className: 'a-caption' }, ' ' + notice),
  );
 }

 const copyRemote = async () => {
  clearTimeout(timer.current);
  setNotice('');
  try {
   await writeClipboardText(parsed.uri);
   setCopied(true);
   setNotice('Link copied');
   timer.current = setTimeout(() => {
    setCopied(false);
    setNotice('');
   }, 1800);
  } catch {
   setNotice('Copy unavailable');
  }
 };

 return React.createElement(
  'span',
  { className: 'a-session-uri-wrap' },
  React.createElement(
   'button',
   {
    type: 'button',
    className: 'a-session-uri-pill is-remote',
    'data-session-uri': parsed.uri,
    'data-session-remote': 'true',
    title: `${parsed.uri} \u2014 on ${parsed.machine} (click to copy link)`,
    onClick: copyRemote,
   },
   React.createElement(copied ? Check : Link2, { 'aria-hidden': 'true' }),
   React.createElement('span', null, `${parsed.machine} \u00b7 ${parsed.shortId}`),
  ),
  notice && React.createElement('span', { role: 'status', className: 'a-caption' }, ' ' + notice),
 );
}

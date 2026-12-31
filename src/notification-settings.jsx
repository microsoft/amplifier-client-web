import React, { useEffect, useRef, useState } from 'react';
import { request as apiRequest } from './api';
import { SettingsActions } from './settings-layout';
import { ResultNotice } from './settings-ui';
import { useSettingsDraft } from './settings-drafts';
import { settingsBaseNavigation } from './settings-mobile';
import './notification-settings.css';

const BOTFATHER_URL = 'https://t.me/BotFather?startapp';
const BOTFATHER_HANDLE = '@BotFather';
const PAIR_POLL_MS = 2000;
const MAX_QR_SVG_CHARS = 250_000;
const SECRET_TOKEN_RE = /\d{5,20}:[A-Za-z0-9_-]{20,}/g;
const BEARER_RE = /\bBearer\s+\S+/gi;

export const COMMON_TIMEZONES = [
  { value: 'local', label: "This computer's time" },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (America/Los_Angeles)' },
  { value: 'America/Denver', label: 'Mountain Time (America/Denver)' },
  { value: 'America/Chicago', label: 'Central Time (America/Chicago)' },
  { value: 'America/New_York', label: 'Eastern Time (America/New_York)' },
  { value: 'Europe/London', label: 'London (Europe/London)' },
  { value: 'Europe/Paris', label: 'Central Europe (Europe/Paris)' },
  { value: 'Europe/Berlin', label: 'Berlin (Europe/Berlin)' },
  { value: 'Asia/Tokyo', label: 'Tokyo (Asia/Tokyo)' },
  { value: 'Asia/Shanghai', label: 'Shanghai (Asia/Shanghai)' },
  { value: 'Asia/Singapore', label: 'Singapore (Asia/Singapore)' },
  { value: 'Asia/Kolkata', label: 'India (Asia/Kolkata)' },
  { value: 'Australia/Sydney', label: 'Sydney (Australia/Sydney)' },
  { value: 'Pacific/Auckland', label: 'Auckland (Pacific/Auckland)' },
];

const browserPermission = () =>
  typeof window === 'undefined' || !window.Notification
    ? 'unsupported'
    : window.Notification.permission;

function useNotificationPermission() {
  const [permission, setPermission] = useState(browserPermission);
  useEffect(() => {
    let active = true;
    let status;
    const refresh = () => {
      if (active) setPermission(browserPermission());
    };
    window.addEventListener('amplifier:notification-permission', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    navigator.permissions
      ?.query({ name: 'notifications' })
      .then(value => {
        if (!active) return;
        status = value;
        status.addEventListener('change', refresh);
        refresh();
      })
      .catch(() => {});
    return () => {
      active = false;
      status?.removeEventListener('change', refresh);
      window.removeEventListener('amplifier:notification-permission', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return permission;
}

export function sanitizeNotificationError(err, fallback = 'Something went wrong. Please try again.') {
  const code = typeof err?.code === 'string' ? err.code : '';
  const status = Number.isInteger(err?.status) ? err.status : null;
  if (code === 'transport_unavailable') {
    return 'Could not reach Amplifier. Check your connection and try again.';
  }
  if (status === 401) {
    return 'Your session has expired. Sign in again and retry.';
  }
  if (status === 403) {
    return 'Only a signed-in browser session can update private notification credentials.';
  }
  const raw = typeof err === 'string' ? err : typeof err?.message === 'string' ? err.message : '';
  if (!raw.trim()) return fallback;
  const cleaned = raw
    .replace(SECRET_TOKEN_RE, '[redacted]')
    .replace(BEARER_RE, 'Bearer [redacted]')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned ? cleaned.slice(0, 240) : fallback;
}

// Zero-echo error mapping for POST /api/notifications/credentials: never displays
// arbitrary response text; maps only known errorCode/code/HTTP status values.
export function formatCredentialError(
  err,
  fallback = 'Could not update private credentials. Check your entry and try again.'
) {
  const code =
    typeof err?.errorCode === 'string' && err.errorCode
      ? err.errorCode
      : typeof err?.code === 'string'
        ? err.code
        : '';
  const status = Number.isInteger(err?.status) ? err.status : null;
  if (code === 'transport_unavailable') {
    return 'Could not reach Amplifier. Check your connection and try again.';
  }
  if (code === 'invalid_response') {
    return 'Amplifier returned an unexpected response. Please try again.';
  }
  if (status === 401) {
    return 'Your session has expired. Sign in again and retry.';
  }
  if (status === 403 || code === 'forbidden' || code === 'browser_session_required') {
    return 'Only a signed-in browser session can update private notification credentials.';
  }
  if (status === 400 && code === 'unauthorized') {
    return 'That Telegram bot token was rejected by Telegram. Check the token and try again.';
  }
  if (code === 'network_error' || code === 'timeout') {
    return 'Could not reach Telegram right now. Check your connection and try again.';
  }
  if (
    code === 'invalid_bot_token' ||
    code === 'invalid_token' ||
    code === 'telegram_token_invalid'
  ) {
    return 'That Telegram bot token was rejected. Paste a valid token from @BotFather and try again.';
  }
  if (code === 'invalid_topic' || code === 'invalid_channel') {
    return 'Check the notification details you entered and try again.';
  }
  if (status === 429 || code === 'rate_limited') {
    return 'Too many attempts. Wait a moment and try again.';
  }
  if (
    status === 400 ||
    status === 422 ||
    code === 'validation_error' ||
    code === 'bad_request'
  ) {
    return 'The credential value was not accepted. Check your entry and try again.';
  }
  if (status != null && status >= 500) {
    return 'Amplifier could not save private credentials right now. Please try again.';
  }
  return fallback;
}

export function safeTelegramLink(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 't.me' ||
      parsed.username ||
      parsed.password ||
      parsed.port
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

// Security note: this data URI is ONLY safe as the `src` of an `<img>` element,
// where browsers disable script execution and external subresource loads inside SVG.
// Never inject the returned value into innerHTML, <object>, <embed>, or <iframe>.
export function sanitizeQrSvgToDataUri(qrSvg) {
  if (typeof qrSvg !== 'string') return null;
  const trimmed = qrSvg.trim();
  if (!trimmed || trimmed.length > MAX_QR_SVG_CHARS) return null;
  if (!/^<svg\b/i.test(trimmed) || !/<\/svg>$/i.test(trimmed)) return null;
  // Refuse active content or external references inside SVG payloads.
  if (
    /<\s*(script|foreignObject|iframe|object|embed|animate|set)\b/i.test(trimmed) ||
    /\bon[a-z]+\s*=/i.test(trimmed) ||
    /(?:javascript|vbscript|data\s*:\s*text\/html)/i.test(trimmed) ||
    /(?:xlink:)?href\s*=\s*["']\s*(?:https?:|\/\/)/i.test(trimmed)
  ) {
    return null;
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
}

function cleanBotUsername(name) {
  if (typeof name !== 'string') return '';
  return name.trim().replace(/^@+/, '');
}

function normalizeLastDelivery(rawChannel) {
  const ld =
    rawChannel?.lastDelivery && typeof rawChannel.lastDelivery === 'object'
      ? rawChannel.lastDelivery
      : null;
  if (!ld) return null;
  const status =
    ld.status === 'sent' || ld.status === 'error' || ld.status === 'skipped' ? ld.status : '';
  const detail = typeof ld.detail === 'string' ? ld.detail : '';
  return status || detail ? { status, detail } : null;
}

export function normalizeNotificationState(raw) {
  const notify = raw && typeof raw === 'object' ? raw : {};
  const channels = notify.channels && typeof notify.channels === 'object' ? notify.channels : {};
  const rawTg = channels.telegram || notify.telegram || {};
  const rawNtfy = channels.ntfy || notify.ntfy || {};
  const rawQuiet = notify.quietHours && typeof notify.quietHours === 'object' ? notify.quietHours : {};
  const rawTwoWay = rawTg.twoWay && typeof rawTg.twoWay === 'object' ? rawTg.twoWay : {};

  const previewMode =
    notify.previewMode === 'summary' || notify.previewMode === 'minimal'
      ? notify.previewMode
      : notify.preview === true
        ? 'summary'
        : 'minimal';

  const hasRawChatId =
    typeof rawTg.chatId === 'string'
      ? rawTg.chatId.trim() !== ''
      : Boolean(rawTg.chatId);
  const chatIdConfigured =
    typeof rawTg.chatIdConfigured === 'boolean'
      ? rawTg.chatIdConfigured || Boolean(rawTg.paired || hasRawChatId)
      : Boolean(rawTg.paired || hasRawChatId || notify.telegramChatIdConfigured);
  const allowFromCount =
    Number.isInteger(rawTwoWay.allowFromCount) && rawTwoWay.allowFromCount >= 0
      ? rawTwoWay.allowFromCount
      : Array.isArray(rawTwoWay.allowFrom)
        ? rawTwoWay.allowFrom.length
        : 0;

  return {
    desktop: notify.desktop !== false,
    needsInput: notify.needsInput === true,
    completionBadge: notify.completionBadge === true,
    previewMode,
    preview: previewMode === 'summary',
    quietHours: {
      enabled: rawQuiet.enabled === true,
      start: typeof rawQuiet.start === 'string' && rawQuiet.start ? rawQuiet.start : '22:00',
      end: typeof rawQuiet.end === 'string' && rawQuiet.end ? rawQuiet.end : '07:00',
      timezone:
        typeof rawQuiet.timezone === 'string' && rawQuiet.timezone ? rawQuiet.timezone : 'local',
      allowUrgent: rawQuiet.allowUrgent !== false,
    },
    telegram: {
      enabled: rawTg.enabled === true,
      botTokenConfigured: rawTg.botTokenConfigured === true,
      botUsername: cleanBotUsername(rawTg.botUsername || ''),
      chatIdConfigured,
      ownerLabel: typeof rawTg.ownerLabel === 'string' ? rawTg.ownerLabel : '',
      silent: rawTg.silent === true,
      lastDelivery: normalizeLastDelivery(rawTg),
      triggers: {
        completed: rawTg.triggers?.completed !== false,
        needsInput: rawTg.triggers?.needsInput !== false,
        failed: rawTg.triggers?.failed !== false,
      },
      twoWay: {
        enabled: rawTwoWay.enabled === true,
        dmPolicy: rawTwoWay.dmPolicy === 'pairing' ? 'pairing' : 'allowlist',
        allowFromCount,
        pendingPairings: Array.isArray(rawTwoWay.pendingPairings)
          ? rawTwoWay.pendingPairings
          : [],
      },
    },
    ntfy: {
      enabled: rawNtfy.enabled ?? notify.enabled ?? false,
      server: rawNtfy.server ?? notify.server ?? 'https://ntfy.sh',
      topicConfigured: rawNtfy.topicConfigured ?? notify.topicConfigured ?? false,
      tokenConfigured: rawNtfy.tokenConfigured ?? notify.tokenConfigured ?? false,
      lastDelivery: normalizeLastDelivery(rawNtfy),
      triggers: {
        completed: rawNtfy.triggers?.completed !== false,
        needsInput: rawNtfy.triggers?.needsInput !== false,
        failed: rawNtfy.triggers?.failed !== false,
      },
    },
  };
}

function telegramStatusPill(tg) {
  if (tg.lastDelivery?.status === 'error') {
    return { label: 'Delivery needs attention', tone: 'error' };
  }
  if (tg.botTokenConfigured && tg.chatIdConfigured) {
    return {
      label: tg.botUsername ? `Connected \u00b7 @${tg.botUsername}` : 'Connected',
      tone: 'ok',
    };
  }
  if (tg.botTokenConfigured || tg.enabled) {
    return { label: 'Finish connecting', tone: 'warn' };
  }
  return { label: 'Not connected', tone: 'muted' };
}

export function NotificationSettings({ state, act, sendRequest = apiRequest }) {
  const permission = useNotificationPermission();
  const normalized = normalizeNotificationState(state?.notificationSettings);
  const draft = state?.view?.maintenanceDraft || {};

  // Local optimistic patches and page-level status
  const [localPatch, setLocalPatch] = useState({});
  const [pending, setPending] = useState(null);
  const [dispatching, setDispatching] = useState(false);
  const [quietTimeDraft, setQuietTimeDraft] = useState({ start: null, end: null });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Private write-only ntfy credential drafts (never sent via act)
  const [topic, setTopic] = useState('');
  const [token, setToken] = useState('');
  const [ntfyCredBusy, setNtfyCredBusy] = useState(false);
  const [ntfyLocalCred, setNtfyLocalCred] = useState({});
  const [ntfyTestStatus, setNtfyTestStatus] = useState(null);
  const [ntfyTesting, setNtfyTesting] = useState(false);

  // Private write-only Telegram bot token draft (never sent via act)
  const [tgToken, setTgToken] = useState('');
  const [tgTokenBusy, setTgTokenBusy] = useState(false);
  const [replacingTgToken, setReplacingTgToken] = useState(false);
  const [tgTokenNotice, setTgTokenNotice] = useState('');
  const [tgTokenError, setTgTokenError] = useState('');
  const [tgCopiedBotFather, setTgCopiedBotFather] = useState(false);

  // Telegram setup / pairing / test / two-way state
  const [tgExpanded, setTgExpanded] = useState(false);
  const [tgLocal, setTgLocal] = useState({});
  const [pairSession, setPairSession] = useState(null);
  const [pairBusy, setPairBusy] = useState(false);
  const [pairNotice, setPairNotice] = useState('');
  const [pairError, setPairError] = useState('');
  const [manualChatId, setManualChatId] = useState('');
  const [tgTesting, setTgTesting] = useState(false);
  const [tgTestStatus, setTgTestStatus] = useState(null);
  const [pairingDecisionBusy, setPairingDecisionBusy] = useState('');
  const [settledPairCodes, setSettledPairCodes] = useState(() => new Set());
  const [twoWayNotice, setTwoWayNotice] = useState('');
  const [twoWayError, setTwoWayError] = useState('');

  const edits = useRef({ topic: 0, token: 0, tgToken: 0 });
  const saving = useRef(false);
  const ntfyCredSaving = useRef(false);
  const tgTokenSaving = useRef(false);
  const topicInput = useRef(null);
  const tgTokenInput = useRef(null);
  const unmountedRef = useRef(false);
  const pairGenRef = useRef(0);
  const pairSessionRef = useRef(null);
  const pairPollTimerRef = useRef(null);
  const actRef = useRef(act);
  actRef.current = act;
  const serverTgRef = useRef(normalized.telegram);
  serverTgRef.current = normalized.telegram;
  const prevServerTg = useRef(normalized.telegram);
  const prevServerNtfy = useRef(normalized.ntfy);

  const clearPairPollTimer = () => {
    if (pairPollTimerRef.current !== null) {
      clearTimeout(pairPollTimerRef.current);
      pairPollTimerRef.current = null;
    }
  };

  const cancelPairingBestEffort = () => {
    try {
      Promise.resolve(actRef.current('notifications.telegram.pairCancel', {})).catch(() => {});
    } catch {
      // Best-effort cleanup.
    }
  };

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearPairPollTimer();
      if (pairSessionRef.current) {
        pairSessionRef.current = null;
        cancelPairingBestEffort();
      }
    };
  }, []);

  // Reconcile local Telegram overrides whenever authoritative server state catches up or changes
  useEffect(() => {
    const prev = prevServerTg.current;
    const curr = normalized.telegram;
    prevServerTg.current = curr;
    setTgLocal(local => {
      if (!Object.keys(local).length) return local;
      let changed = false;
      const next = { ...local };
      for (const key of ['botTokenConfigured', 'botUsername', 'chatIdConfigured', 'ownerLabel', 'enabled']) {
        if (
          Object.prototype.hasOwnProperty.call(next, key) &&
          (curr[key] === next[key] || curr[key] !== prev[key])
        ) {
          delete next[key];
          changed = true;
        }
      }
      if (
        Object.prototype.hasOwnProperty.call(next, 'ownerLabel') &&
        curr.chatIdConfigured !== prev.chatIdConfigured
      ) {
        delete next.ownerLabel;
        changed = true;
      }
      if (
        Object.prototype.hasOwnProperty.call(next, 'lastDelivery') &&
        (curr.lastDelivery?.status === next.lastDelivery?.status ||
          curr.lastDelivery?.status !== prev.lastDelivery?.status ||
          curr.lastDelivery?.detail !== prev.lastDelivery?.detail)
      ) {
        delete next.lastDelivery;
        changed = true;
      }
      return changed ? next : local;
    });
  }, [
    normalized.telegram.botTokenConfigured,
    normalized.telegram.botUsername,
    normalized.telegram.chatIdConfigured,
    normalized.telegram.ownerLabel,
    normalized.telegram.enabled,
    normalized.telegram.lastDelivery?.status,
    normalized.telegram.lastDelivery?.detail,
  ]);

  // Reconcile local ntfy credential overrides when authoritative server state updates
  useEffect(() => {
    const prev = prevServerNtfy.current;
    const curr = normalized.ntfy;
    prevServerNtfy.current = curr;
    setNtfyLocalCred(local => {
      if (!Object.keys(local).length) return local;
      let changed = false;
      const next = { ...local };
      for (const key of ['topicConfigured', 'tokenConfigured']) {
        if (
          Object.prototype.hasOwnProperty.call(next, key) &&
          (curr[key] === next[key] || curr[key] !== prev[key])
        ) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : local;
    });
  }, [normalized.ntfy.topicConfigured, normalized.ntfy.tokenConfigured]);

  const setDraft = patch => {
    act('view.update', { patch: { maintenanceDraft: { ...draft, ...patch } } });
  };

  // Effective merged values
  const desktop = localPatch.desktop ?? normalized.desktop;
  const needsInput = localPatch.needsInput ?? normalized.needsInput;
  const completionBadge = localPatch.completionBadge ?? normalized.completionBadge;
  const previewMode = localPatch.previewMode ?? normalized.previewMode;
  const quietHours = {
    ...normalized.quietHours,
    ...(localPatch.quietHours || {}),
  };

  const tg = {
    ...normalized.telegram,
    ...tgLocal,
    ...(localPatch.telegram || {}),
    triggers: {
      ...normalized.telegram.triggers,
      ...(localPatch.telegram?.triggers || {}),
    },
    twoWay: {
      ...normalized.telegram.twoWay,
      ...(localPatch.telegram?.twoWay || {}),
      pendingPairings: (normalized.telegram.twoWay.pendingPairings || []).filter(
        row => !settledPairCodes.has(row.code)
      ),
    },
  };

  const ntfyTopicConfigured = ntfyLocalCred.topicConfigured ?? normalized.ntfy.topicConfigured;
  const ntfyTokenConfigured = ntfyLocalCred.tokenConfigured ?? normalized.ntfy.tokenConfigured;
  const ntfyEnabled =
    draft.notifyEnabled ?? localPatch.ntfy?.enabled ?? localPatch.enabled ?? normalized.ntfy.enabled;
  const ntfyServer = draft.notifyServer ?? normalized.ntfy.server ?? 'https://ntfy.sh';
  const ntfyTriggers = {
    ...normalized.ntfy.triggers,
    ...(localPatch.ntfy?.triggers || {}),
  };

  const tgShowBody =
    tgExpanded || tg.enabled || tg.botTokenConfigured || tg.chatIdConfigured || !!pairSession || !!tgToken;
  const tgPill = telegramStatusPill(tg);
  const tgShowTokenInput = !tg.botTokenConfigured || replacingTgToken;

  const connectionDirty =
    !!topic ||
    !!token ||
    !!tgToken ||
    ntfyServer !== (normalized.ntfy.server || 'https://ntfy.sh') ||
    ntfyEnabled !== normalized.ntfy.enabled;

  const changeTopic = value => {
    edits.current.topic += 1;
    setTopic(value);
  };
  const changeToken = value => {
    edits.current.token += 1;
    setToken(value);
  };
  const changeTgToken = value => {
    edits.current.tgToken += 1;
    setTgToken(value);
  };

  useSettingsDraft('notifications', {
    label: 'Phone notification connection',
    dirty:
      connectionDirty ||
      !!pending ||
      dispatching ||
      saving.current ||
      ntfyCredBusy ||
      ntfyCredSaving.current ||
      tgTokenBusy ||
      tgTokenSaving.current,
    review: () => act('view.update', { patch: settingsBaseNavigation('notifications') }),
    reviewTarget: () =>
      tgToken
        ? [tgTokenInput.current, topicInput.current]
        : [topicInput.current, tgTokenInput.current],
    discard: () => {
      if (
        saving.current ||
        dispatching ||
        pending ||
        ntfyCredBusy ||
        ntfyCredSaving.current ||
        tgTokenBusy ||
        tgTokenSaving.current
      ) {
        return false;
      }
      edits.current.topic += 1;
      edits.current.token += 1;
      edits.current.tgToken += 1;
      setTopic('');
      setToken('');
      setTgToken('');
      setReplacingTgToken(false);
      setError('');
      setNotice('');
      setTgTokenError('');
      setTgTokenNotice('');
      setDraft({ notifyServer: undefined, notifyEnabled: undefined });
    },
  });

  // Track async operation completion for notifications.save (and any async action)
  const saveOperation = pending ? state?.actionStatus?.[pending.action] : null;
  useEffect(() => {
    if (
      !pending ||
      saveOperation?.commandId !== pending.id ||
      ['queued', 'working'].includes(saveOperation.phase)
    ) {
      return;
    }
    saving.current = false;
    const completed = pending;
    setPending(null);
    setLocalPatch({});
    if (saveOperation.phase === 'error') {
      setError(
        sanitizeNotificationError(
          saveOperation.error,
          'Could not save. Your entries are kept.'
        )
      );
      return;
    }
    if (saveOperation.phase === 'ready') {
      setNotice(completed.successMessage || 'Notification preferences saved.');
    }
  }, [saveOperation?.commandId, saveOperation?.phase, pending]);

  const busy = !!pending || dispatching || saving.current;

  // Dispatch non-secret preference changes
  const dispatchPatch = async (actionName, patch, optimistic = patch, successMessage = 'Notification preferences saved.') => {
    if (saving.current) return { ok: false };
    saving.current = true;
    setDispatching(true);
    setLocalPatch(optimistic || {});
    setError('');
    setNotice('');
    try {
      const result = await act(actionName, { patch });
      if (unmountedRef.current) return { ok: false };
      if (!result?.accepted) {
        throw Error(result?.error || 'Could not save. Please retry.');
      }
      const hasSyncResult =
        Object.prototype.hasOwnProperty.call(result, 'result') && result.result !== undefined;
      if (result.operationId && !hasSyncResult) {
        setPending({ id: result.operationId, action: actionName, successMessage });
        setDispatching(false);
        return { ok: true, result: undefined };
      }
      saving.current = false;
      setDispatching(false);
      setLocalPatch({});
      setNotice(successMessage);
      return { ok: true, result: result.result };
    } catch (e) {
      if (!unmountedRef.current) {
        saving.current = false;
        setDispatching(false);
        setLocalPatch({});
        setError(sanitizeNotificationError(e, 'Could not save. Please retry.'));
      }
      return { ok: false };
    }
  };

  // Device toggles (keep notifications.save contract)
  const saveDeviceToggle = patch => dispatchPatch('notifications.save', patch, patch);

  // Privacy: Message detail
  const savePreviewMode = mode => {
    const isSummary = mode === 'summary';
    return dispatchPatch(
      'notifications.configure',
      { previewMode: isSummary ? 'summary' : 'minimal', preview: isSummary },
      { previewMode: isSummary ? 'summary' : 'minimal', preview: isSummary }
    );
  };

  // Privacy: Quiet hours
  const saveQuietHours = patch => {
    const next = { ...quietHours, ...patch };
    return dispatchPatch('notifications.configure', { quietHours: next }, { quietHours: next });
  };

  const commitQuietTime = (field, rawValue) => {
    const candidate =
      typeof rawValue === 'string'
        ? rawValue.trim()
        : String(quietTimeDraft[field] ?? '').trim();
    setQuietTimeDraft(prev => (prev[field] === null ? prev : { ...prev, [field]: null }));
    if (!candidate || candidate === quietHours[field]) return;
    saveQuietHours({ [field]: candidate });
  };

  // Telegram non-secret config patch
  const saveTelegramConfig = (patch, successMessage = 'Telegram settings saved.') => {
    setTgLocal(prev => {
      if (!Object.keys(prev).length) return prev;
      let changed = false;
      const next = { ...prev };
      for (const key of Object.keys(patch)) {
        if (Object.prototype.hasOwnProperty.call(next, key)) {
          delete next[key];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    const optimisticTelegram = {
      ...patch,
      ...(patch.triggers ? { triggers: { ...tg.triggers, ...patch.triggers } } : {}),
      ...(patch.twoWay ? { twoWay: { ...tg.twoWay, ...patch.twoWay } } : {}),
    };
    if (Object.prototype.hasOwnProperty.call(optimisticTelegram, 'chatId')) {
      optimisticTelegram.chatIdConfigured = Boolean(optimisticTelegram.chatId);
      delete optimisticTelegram.chatId;
    }
    return dispatchPatch(
      'notifications.configure',
      { channels: { telegram: patch } },
      { telegram: optimisticTelegram },
      successMessage
    );
  };

  // Reconcile local Telegram overrides strictly against authoritative server notificationSettings
  const reconcileTelegramFromSettings = (rawSettings, topBotUsername = '') => {
    const serverTg = normalizeNotificationState(rawSettings).telegram;
    const cleanedTop = cleanBotUsername(topBotUsername);
    const authoritative = {
      botTokenConfigured: serverTg.botTokenConfigured,
      botUsername: serverTg.botUsername || cleanedTop,
      chatIdConfigured: serverTg.chatIdConfigured,
      ownerLabel: serverTg.ownerLabel,
      enabled: serverTg.enabled,
      lastDelivery: serverTg.lastDelivery,
    };
    const current = serverTgRef.current;
    const next = {};
    for (const key of ['botTokenConfigured', 'botUsername', 'chatIdConfigured', 'ownerLabel', 'enabled']) {
      if (authoritative[key] !== current[key]) {
        next[key] = authoritative[key];
      }
    }
    if (
      (authoritative.lastDelivery?.status ?? '') !== (current.lastDelivery?.status ?? '') ||
      (authoritative.lastDelivery?.detail ?? '') !== (current.lastDelivery?.detail ?? '')
    ) {
      next.lastDelivery = authoritative.lastDelivery;
    }
    setTgLocal(next);
  };

  // Telegram Step 1: Write-only bot token submission via browser-only HTTP endpoint
  const saveTelegramToken = async () => {
    const trimmed = tgToken.trim();
    if (!trimmed || tgTokenBusy || tgTokenSaving.current) return;
    tgTokenSaving.current = true;
    setTgTokenBusy(true);
    setTgTokenError('');
    setTgTokenNotice('');
    const submittedVersion = edits.current.tgToken;
    try {
      const response = await sendRequest('/api/notifications/credentials', {
        method: 'POST',
        body: { channel: 'telegram', botToken: trimmed },
      });
      if (unmountedRef.current) return;
      if (!response || response.accepted === false) {
        throw Object.assign(new Error('Credential update failed.'), {
          code: response?.code,
          errorCode: response?.errorCode,
          status: response?.status,
        });
      }
      if (edits.current.tgToken === submittedVersion) {
        setTgToken('');
      }
      pairGenRef.current += 1;
      clearPairPollTimer();
      pairSessionRef.current = null;
      setPairSession(null);
      setPairBusy(false);
      setReplacingTgToken(false);
      const rawSettings =
        response.notificationSettings || response.result?.notificationSettings || null;
      const topBotUsername =
        response.botUsername ||
        response.result?.botUsername ||
        response.result?.telegram?.botUsername ||
        response.result?.channels?.telegram?.botUsername ||
        '';
      if (rawSettings && typeof rawSettings === 'object') {
        reconcileTelegramFromSettings(rawSettings, topBotUsername);
      } else {
        const botUsername = cleanBotUsername(topBotUsername);
        setTgLocal(prev => {
          const next = { ...prev, botTokenConfigured: true };
          delete next.enabled;
          if (botUsername) next.botUsername = botUsername;
          else delete next.botUsername;
          return next;
        });
      }
      setTgTokenNotice('Bot token saved privately.');
    } catch (e) {
      if (!unmountedRef.current) {
        setTgTokenError(
          formatCredentialError(e, 'Could not save bot token. Check the token and try again.')
        );
      }
    } finally {
      tgTokenSaving.current = false;
      if (!unmountedRef.current) setTgTokenBusy(false);
    }
  };

  const clearTelegramToken = async () => {
    if (tgTokenBusy || tgTokenSaving.current) return;
    tgTokenSaving.current = true;
    setTgTokenBusy(true);
    setTgTokenError('');
    setTgTokenNotice('');
    try {
      const response = await sendRequest('/api/notifications/credentials', {
        method: 'POST',
        body: { channel: 'telegram', botToken: '' },
      });
      if (unmountedRef.current) return;
      if (!response || response.accepted === false) {
        throw Object.assign(new Error('Credential update failed.'), {
          code: response?.code,
          errorCode: response?.errorCode,
          status: response?.status,
        });
      }
      pairGenRef.current += 1;
      clearPairPollTimer();
      pairSessionRef.current = null;
      setPairSession(null);
      setPairBusy(false);
      setTgExpanded(true);
      setTgToken('');
      setReplacingTgToken(false);
      const rawSettings =
        response.notificationSettings || response.result?.notificationSettings || null;
      if (rawSettings && typeof rawSettings === 'object') {
        reconcileTelegramFromSettings(rawSettings, response.botUsername || '');
      } else {
        setTgLocal(prev => ({
          ...prev,
          botTokenConfigured: false,
          botUsername: '',
          enabled: false,
        }));
      }
      setTgTokenNotice('Bot token cleared.');
    } catch (e) {
      if (!unmountedRef.current) {
        setTgTokenError(formatCredentialError(e, 'Could not clear bot token. Please try again.'));
      }
    } finally {
      tgTokenSaving.current = false;
      if (!unmountedRef.current) setTgTokenBusy(false);
    }
  };

  // Telegram Step 2: 2-stroke pairing (pairStart -> QR + deep link -> 2s pairPoll -> pairCancel)
  const startTelegramPairing = async () => {
    if (pairBusy || !tg.botTokenConfigured) return;
    setPairBusy(true);
    setPairError('');
    setPairNotice('');
    const gen = ++pairGenRef.current;
    try {
      const response = await act('notifications.telegram.pairStart', {});
      if (unmountedRef.current || gen !== pairGenRef.current) {
        if (
          unmountedRef.current &&
          gen === pairGenRef.current &&
          response?.accepted &&
          response.result?.active !== false
        ) {
          cancelPairingBestEffort();
        }
        return;
      }
      if (!response?.accepted) {
        throw Error(response?.error || 'Could not start Telegram pairing. Check your bot token.');
      }
      const payload = response.result || {};
      const deepLink = safeTelegramLink(payload.deepLink);
      const qrDataUri = sanitizeQrSvgToDataUri(payload.qrSvg);
      const botUsername = cleanBotUsername(payload.botUsername || tg.botUsername);
      if (!deepLink && !qrDataUri) {
        throw Error('Telegram pairing link was unavailable. Check your bot token and try again.');
      }
      if (botUsername && botUsername !== tg.botUsername) {
        setTgLocal(prev => ({ ...prev, botUsername }));
      }
      const nextSession = { deepLink, qrDataUri, botUsername };
      pairSessionRef.current = nextSession;
      setPairSession(nextSession);
    } catch (e) {
      if (!unmountedRef.current && gen === pairGenRef.current) {
        setPairError(
          sanitizeNotificationError(e, 'Could not start Telegram pairing. Try again.')
        );
      }
    } finally {
      if (!unmountedRef.current && gen === pairGenRef.current) setPairBusy(false);
    }
  };

  const cancelTelegramPairing = async () => {
    pairGenRef.current += 1;
    clearPairPollTimer();
    pairSessionRef.current = null;
    setPairSession(null);
    setPairBusy(false);
    setPairError('');
    setPairNotice('Pairing cancelled.');
    try {
      await act('notifications.telegram.pairCancel', {});
    } catch {
      // Best-effort cancellation; local pairing UI is already closed.
    }
  };

  useEffect(() => {
    if (!pairSession) return undefined;
    const gen = ++pairGenRef.current;
    let stopped = false;

    const schedulePoll = () => {
      clearPairPollTimer();
      pairPollTimerRef.current = setTimeout(() => {
        pairPollTimerRef.current = null;
        pollOnce();
      }, PAIR_POLL_MS);
    };

    const pollOnce = async () => {
      if (stopped || unmountedRef.current || gen !== pairGenRef.current) return;
      try {
        const response = await act('notifications.telegram.pairPoll', {});
        if (stopped || unmountedRef.current || gen !== pairGenRef.current) return;
        if (!response?.accepted) {
          stopped = true;
          pairSessionRef.current = null;
          setPairSession(null);
          setPairError(
            sanitizeNotificationError(
              response?.error,
              'Could not confirm Telegram pairing. Try again.'
            )
          );
          return;
        }
        const payload = response.result || {};
        if (payload.paired === true) {
          stopped = true;
          pairSessionRef.current = null;
          setPairSession(null);
          const ownerLabel =
            typeof payload.ownerLabel === 'string' ? payload.ownerLabel : '';
          const botUsername = cleanBotUsername(
            payload.botUsername || pairSession.botUsername || ''
          );
          setTgLocal(prev => ({
            ...prev,
            chatIdConfigured: true,
            ownerLabel,
            ...(botUsername ? { botUsername } : {}),
            enabled: true,
          }));
          setPairError('');
          setPairNotice(
            ownerLabel ? `Connected to ${ownerLabel} in Telegram.` : 'Connected in Telegram.'
          );
          return;
        }
        if (payload.expired === true) {
          stopped = true;
          pairSessionRef.current = null;
          setPairSession(null);
          setPairError('Pairing link expired. Click Connect in Telegram to try again.');
          return;
        }
        if (payload.active === false) {
          stopped = true;
          pairSessionRef.current = null;
          setPairSession(null);
          setPairError('Pairing session ended. Click Connect in Telegram to try again.');
          return;
        }
      } catch (e) {
        if (stopped || unmountedRef.current || gen !== pairGenRef.current) return;
        stopped = true;
        pairSessionRef.current = null;
        setPairSession(null);
        setPairError(
          sanitizeNotificationError(e, 'Could not confirm Telegram pairing. Try again.')
        );
        return;
      }
      if (!stopped && !unmountedRef.current && gen === pairGenRef.current) {
        schedulePoll();
      }
    };

    schedulePoll();
    return () => {
      stopped = true;
      clearPairPollTimer();
    };
  }, [pairSession]);

  // Manual Chat ID fallback
  const saveManualChatId = async () => {
    const trimmed = manualChatId.trim();
    if (!trimmed) return;
    const includeEnable =
      tgLocal.enabled === true && !normalized.telegram.enabled && tg.botTokenConfigured;
    const patch = {
      chatId: trimmed,
      ownerLabel: '',
      ...(includeEnable ? { enabled: true } : {}),
    };
    const { ok, result } = await saveTelegramConfig(patch, 'Telegram Chat ID saved.');
    if (unmountedRef.current) return;
    if (!ok) {
      if (includeEnable && !serverTgRef.current.enabled) {
        setTgLocal(prev => (prev.enabled === true ? prev : { ...prev, enabled: true }));
      }
      return;
    }
    const resultTg =
      result?.notificationSettings?.channels?.telegram ||
      result?.channels?.telegram ||
      null;
    setTgLocal(prev => {
      const next = { ...prev };
      if (!serverTgRef.current.chatIdConfigured) {
        next.chatIdConfigured = true;
      } else {
        delete next.chatIdConfigured;
      }
      if (serverTgRef.current.ownerLabel) {
        next.ownerLabel = '';
      } else {
        delete next.ownerLabel;
      }
      if (includeEnable) {
        if (
          typeof resultTg?.enabled === 'boolean' &&
          resultTg.enabled !== serverTgRef.current.enabled
        ) {
          next.enabled = resultTg.enabled;
        } else {
          delete next.enabled;
        }
      }
      return next;
    });
    setPairNotice('');
    setManualChatId('');
  };

  // Send test notification (Telegram or ntfy)
  const sendChannelTest = async channel => {
    const isTg = channel === 'telegram';
    if (isTg ? tgTesting : ntfyTesting) return;
    if (isTg) {
      setTgTesting(true);
      setTgTestStatus(null);
    } else {
      setNtfyTesting(true);
      setNtfyTestStatus(null);
    }
    try {
      const response = await act('notifications.test', { channel });
      if (unmountedRef.current) return;
      const result = response?.result;
      const channelName = isTg ? 'Telegram' : 'ntfy';
      if (!response?.accepted || result?.status !== 'sent') {
        const fallback =
          result?.status === 'skipped'
            ? `Test notification to ${channelName} was skipped.`
            : `Could not deliver test notification to ${channelName}.`;
        const msg = sanitizeNotificationError(
          result?.detail || response?.error,
          fallback
        );
        if (isTg) setTgTestStatus({ phase: 'error', message: msg });
        else setNtfyTestStatus({ phase: 'error', message: msg });
        return;
      }
      const successText = 'Delivered';
      if (isTg) setTgTestStatus({ phase: 'ready', message: successText });
      else setNtfyTestStatus({ phase: 'ready', message: successText });
    } catch (e) {
      if (unmountedRef.current) return;
      const msg = sanitizeNotificationError(
        e,
        `Could not deliver test notification to ${isTg ? 'Telegram' : 'ntfy'}.`
      );
      if (isTg) setTgTestStatus({ phase: 'error', message: msg });
      else setNtfyTestStatus({ phase: 'error', message: msg });
    } finally {
      if (!unmountedRef.current) {
        if (isTg) setTgTesting(false);
        else setNtfyTesting(false);
      }
    }
  };

  // Two-way pending pairing approve / decline
  const handlePairingDecision = async (code, approve) => {
    if (!code || pairingDecisionBusy) return;
    setPairingDecisionBusy(code);
    setTwoWayError('');
    setTwoWayNotice('');
    try {
      const response = await act('notifications.telegram.approvePairing', {
        code,
        approve,
      });
      if (unmountedRef.current) return;
      if (!response?.accepted) {
        throw Error(
          response?.error || `Could not ${approve ? 'approve' : 'decline'} pairing request.`
        );
      }
      setSettledPairCodes(prev => {
        const next = new Set(prev);
        next.add(code);
        return next;
      });
      setTwoWayNotice(
        approve
          ? `Approved Telegram sender (${code}).`
          : `Declined Telegram sender (${code}).`
      );
    } catch (e) {
      if (!unmountedRef.current) {
        setTwoWayError(
          sanitizeNotificationError(
            e,
            `Could not ${approve ? 'approve' : 'decline'} pairing request.`
          )
        );
      }
    } finally {
      if (!unmountedRef.current) setPairingDecisionBusy('');
    }
  };

  // ntfy save: credentials go strictly to POST /api/notifications/credentials;
  // non-secret server/enabled go through notifications.save.
  const saveNtfyConnection = async () => {
    if (saving.current || ntfyCredBusy || ntfyCredSaving.current) return;
    setError('');
    setNotice('');
    const hasSecrets = Boolean(topic || token);
    const nonSecretChanged =
      ntfyServer !== (normalized.ntfy.server || 'https://ntfy.sh') ||
      ntfyEnabled !== normalized.ntfy.enabled;

    if (hasSecrets) {
      ntfyCredSaving.current = true;
      setNtfyCredBusy(true);
      const submittedVersion = { topic: edits.current.topic, token: edits.current.token };
      try {
        const credBody = {
          channel: 'ntfy',
          ...(topic ? { topic } : {}),
          ...(token ? { token } : {}),
        };
        const credRes = await sendRequest('/api/notifications/credentials', {
          method: 'POST',
          body: credBody,
        });
        if (unmountedRef.current) return;
        if (!credRes || credRes.accepted === false) {
          throw Object.assign(new Error('Credential update failed.'), {
            code: credRes?.code,
            errorCode: credRes?.errorCode,
            status: credRes?.status,
          });
        }
        if (edits.current.topic === submittedVersion.topic) setTopic('');
        if (edits.current.token === submittedVersion.token) setToken('');
        setNtfyLocalCred(prev => ({
          ...prev,
          ...(topic ? { topicConfigured: true } : {}),
          ...(token ? { tokenConfigured: true } : {}),
        }));
      } catch (e) {
        if (!unmountedRef.current) {
          setError(
            formatCredentialError(
              e,
              'Could not save phone credentials. Your entries are kept.'
            )
          );
        }
        return;
      } finally {
        ntfyCredSaving.current = false;
        if (!unmountedRef.current) setNtfyCredBusy(false);
      }
      if (unmountedRef.current) return;
      if (!nonSecretChanged) {
        setNotice('Phone notification credentials saved privately.');
        return;
      }
    }

    if (nonSecretChanged) {
      const { ok } = await dispatchPatch(
        'notifications.save',
        { server: ntfyServer, enabled: ntfyEnabled },
        { enabled: ntfyEnabled },
        'Notification preferences saved.'
      );
      if (ok && !unmountedRef.current) {
        setDraft({ notifyServer: undefined, notifyEnabled: undefined });
      }
    }
  };

  const saveNtfyTrigger = (key, value) => {
    const nextTriggers = { ...ntfyTriggers, [key]: value };
    return dispatchPatch(
      'notifications.configure',
      { channels: { ntfy: { triggers: nextTriggers } } },
      { ntfy: { triggers: nextTriggers } }
    );
  };

  const timezoneOptions = COMMON_TIMEZONES.some(z => z.value === quietHours.timezone)
    ? COMMON_TIMEZONES
    : [...COMMON_TIMEZONES, { value: quietHours.timezone, label: quietHours.timezone }];

  return (
    <div className="a-notification-settings">
      <p className="a-everyday-intro">
        Know when your Amplifier response is ready or a decision needs you.
      </p>

      {/* 1. On this device (preserved intact) */}
      <section className="a-notification-card" aria-label="On this device">
        <label className="a-everyday-toggle">
          <span>
            <strong id="notify-desktop-label">On this device</strong>
            <small id="notify-desktop-help">
              Show a browser notification when a response is ready.
            </small>
          </span>
          <input
            id="notify-desktop"
            aria-labelledby="notify-desktop-label"
            aria-describedby="notify-desktop-help notify-permission notify-browser-help"
            type="checkbox"
            checked={desktop}
            disabled={busy}
            data-action="notifications.save"
            onChange={e => saveDeviceToggle({ desktop: e.target.checked })}
          />
        </label>
        <p id="notify-permission" className="a-caption" role="status">
          {permission === 'denied'
            ? 'Browser notifications are blocked. Allow notifications for this site in your browser\u2019s site settings, then return here. Your saved preference is unchanged.'
            : permission === 'unsupported'
              ? 'This browser does not support notifications. Responses remain available in Ready for you and their chats.'
              : permission === 'granted'
                ? 'This browser has permission to show notifications.'
                : 'Your browser also needs permission.'}
        </p>
        {permission === 'default' && (
          <button
            type="button"
            className="a-link"
            data-action="notification.request"
            onClick={() => act('notification.request')}
          >
            Allow browser notifications
          </button>
        )}
        <p id="notify-browser-help" className="a-caption">
          Browser notifications need an open, connected app. Mobile browsers may pause it in the
          background; this is not background push delivery.
        </p>

        <label className="a-everyday-toggle">
          <span>
            <strong id="notify-needs-input-label">Questions &amp; approvals</strong>
            <small id="notify-needs-input-help">
              Requires device notifications above. Opens the chat; never answers or approves.
            </small>
          </span>
          <input
            id="notify-needs-input"
            aria-labelledby="notify-needs-input-label"
            aria-describedby="notify-needs-input-help notify-permission"
            type="checkbox"
            checked={needsInput}
            disabled={busy}
            data-action="notifications.save"
            onChange={e => saveDeviceToggle({ needsInput: e.target.checked })}
          />
        </label>
      </section>

      <section className="a-notification-card" aria-label="Response badge">
        <label className="a-everyday-toggle">
          <span>
            <strong id="notify-completion-badge-label">Response badge</strong>
            <small id="notify-completion-badge-help">
              Count finished responses in the app badge. Responses stay in Ready for you and their
              chats.
            </small>
          </span>
          <input
            id="notify-completion-badge"
            aria-labelledby="notify-completion-badge-label"
            aria-describedby="notify-completion-badge-help"
            type="checkbox"
            checked={completionBadge}
            disabled={busy}
            data-action="notifications.save"
            onChange={e => saveDeviceToggle({ completionBadge: e.target.checked })}
          />
        </label>
      </section>

      {/* 2. Privacy & quiet hours */}
      <section className="a-notification-card" aria-label="Privacy and quiet hours">
        <div className="a-notify-section-head">
          <div>
            <h4>Privacy &amp; quiet hours</h4>
            <p>Control how much detail leaves Amplifier and when alerts stay quiet.</p>
          </div>
        </div>

        <fieldset className="a-notify-fieldset">
          <legend>Message detail</legend>
          <div className="a-notify-radio-list" role="radiogroup" aria-label="Message detail">
            <label
              className="a-notify-radio-option"
              data-selected={previewMode === 'minimal' ? 'true' : 'false'}
            >
              <span>
                <strong id="notify-preview-minimal-label">Minimal (recommended)</strong>
                <small id="notify-preview-minimal-help">
                  Chat title and status only.
                </small>
              </span>
              <input
                id="notify-preview-minimal"
                type="radio"
                name="notify-preview-mode"
                value="minimal"
                aria-labelledby="notify-preview-minimal-label"
                aria-describedby="notify-preview-minimal-help"
                checked={previewMode === 'minimal'}
                disabled={busy}
                data-action="notifications.configure"
                onChange={() => savePreviewMode('minimal')}
              />
            </label>

            <label
              className="a-notify-radio-option"
              data-selected={previewMode === 'summary' ? 'true' : 'false'}
            >
              <span>
                <strong id="notify-preview-label">Include a response preview</strong>
                <small id="notify-preview-help">
                  Include a short summary of finished responses. Approvals and questions always stay
                  redacted.
                </small>
              </span>
              <input
                id="notify-preview"
                type="radio"
                name="notify-preview-mode"
                value="summary"
                aria-labelledby="notify-preview-label"
                aria-describedby="notify-preview-help"
                checked={previewMode === 'summary'}
                disabled={busy}
                data-action="notifications.configure"
                onChange={() => savePreviewMode('summary')}
              />
            </label>
          </div>
        </fieldset>

        <hr className="a-notify-divider" />

        <label className="a-everyday-toggle">
          <span>
            <strong id="notify-quiet-hours-label">Quiet hours</strong>
            <small id="notify-quiet-hours-help">
              Pause non-urgent notifications during your chosen hours.
            </small>
          </span>
          <input
            id="notify-quiet-hours"
            type="checkbox"
            aria-labelledby="notify-quiet-hours-label"
            aria-describedby="notify-quiet-hours-help"
            checked={quietHours.enabled}
            disabled={busy}
            data-action="notifications.configure"
            onChange={e => saveQuietHours({ enabled: e.target.checked })}
          />
        </label>

        {quietHours.enabled && (
          <div className="a-notify-subpanel" data-part="quiet-hours-options">
            <div className="a-notify-time-grid">
              <div className="a-notify-field">
                <label htmlFor="notify-quiet-start">From</label>
                <input
                  id="notify-quiet-start"
                  type="time"
                  value={quietTimeDraft.start ?? quietHours.start}
                  disabled={busy}
                  data-action="notifications.configure"
                  onChange={e => setQuietTimeDraft(prev => ({ ...prev, start: e.target.value }))}
                  onBlur={e => commitQuietTime('start', e?.target?.value)}
                />
              </div>
              <div className="a-notify-field">
                <label htmlFor="notify-quiet-end">To</label>
                <input
                  id="notify-quiet-end"
                  type="time"
                  value={quietTimeDraft.end ?? quietHours.end}
                  disabled={busy}
                  data-action="notifications.configure"
                  onChange={e => setQuietTimeDraft(prev => ({ ...prev, end: e.target.value }))}
                  onBlur={e => commitQuietTime('end', e?.target?.value)}
                />
              </div>
              <div className="a-notify-field">
                <label htmlFor="notify-quiet-timezone">Timezone</label>
                <select
                  id="notify-quiet-timezone"
                  value={quietHours.timezone}
                  disabled={busy}
                  data-action="notifications.configure"
                  onChange={e => saveQuietHours({ timezone: e.target.value })}
                >
                  {timezoneOptions.map(zone => (
                    <option key={zone.value} value={zone.value}>
                      {zone.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="a-notify-check-row">
              <span>
                <span className="a-notify-row-title">
                  Still alert when a question or approval needs me
                </span>
                <small>
                  Urgent questions and approval prompts still break through quiet hours.
                </small>
              </span>
              <input
                id="notify-quiet-allow-urgent"
                type="checkbox"
                checked={quietHours.allowUrgent}
                disabled={busy}
                data-action="notifications.configure"
                onChange={e => saveQuietHours({ allowUrgent: e.target.checked })}
              />
            </label>
          </div>
        )}
      </section>

      {/* 3. Telegram (2-Stroke Golf-Score Setup) */}
      <section className="a-notification-card" aria-label="Telegram notifications">
        <label className="a-everyday-toggle">
          <span>
            <span className="a-notify-title-line">
              <strong id="notify-telegram-label">Telegram</strong>
              <span
                className="a-notify-pill"
                data-part="telegram-status-pill"
                data-tone={tgPill.tone}
              >
                {tgPill.label}
              </span>
            </span>
            <small id="notify-telegram-help">
              Get Amplifier alerts in Telegram and optionally reply from your paired chat.
            </small>
          </span>
          <input
            id="notify-telegram-enabled"
            type="checkbox"
            aria-labelledby="notify-telegram-label"
            aria-describedby="notify-telegram-help"
            checked={tg.enabled}
            disabled={busy}
            data-action="notifications.configure"
            onChange={e => {
              const nextEnabled = e.target.checked;
              if (nextEnabled) setTgExpanded(true);
              if (tg.botTokenConfigured && tg.chatIdConfigured) {
                saveTelegramConfig({ enabled: nextEnabled });
              } else {
                setTgLocal(prev => ({ ...prev, enabled: nextEnabled }));
                if (!nextEnabled && tg.enabled) {
                  saveTelegramConfig({ enabled: false });
                }
              }
            }}
          />
        </label>

        {!tgShowBody && (
          <div className="a-notify-inline-actions a-notify-setup-cta">
            <button
              type="button"
              className="a-soft"
              onClick={() => setTgExpanded(true)}
            >
              Set up Telegram
            </button>
          </div>
        )}

        {tg.lastDelivery?.status === 'error' && (
          <ResultNotice
            phase="error"
            message={sanitizeNotificationError(
              tg.lastDelivery.detail,
              'Telegram delivery needs attention.'
            )}
          />
        )}

        {tgShowBody && (
          <div className="a-notify-body" data-part="telegram-setup">
            {/* Step 1: Bot token (write-only) */}
            <div className="a-notify-step">
              <div className="a-notify-step-head">
                <h4>1. Bot token</h4>
                <div className="a-notify-inline-actions">
                  <a
                    className="a-soft"
                    href={BOTFATHER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open @BotFather
                  </a>
                  <button
                    type="button"
                    className="a-link"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(BOTFATHER_HANDLE);
                        setTgCopiedBotFather(true);
                        setTimeout(() => {
                          if (!unmountedRef.current) setTgCopiedBotFather(false);
                        }, 2500);
                      } catch {
                        setTgTokenNotice('Search for @BotFather in Telegram to create a bot.');
                      }
                    }}
                  >
                    {tgCopiedBotFather ? 'Copied @BotFather' : 'Copy @BotFather'}
                  </button>
                </div>
              </div>
              <p className="a-caption">
                Create a bot in @BotFather and paste its token here. Tokens are write-only and stay
                private on this computer.
              </p>

              {!tgShowTokenInput ? (
                <div className="a-notify-saved-row" data-part="telegram-token-saved">
                  <span className="a-notify-pill" data-tone="ok">
                    Saved privately
                  </span>
                  <div className="a-notify-inline-actions">
                    <button
                      type="button"
                      className="a-soft"
                      disabled={tgTokenBusy}
                      onClick={() => {
                        setReplacingTgToken(true);
                        setTgTokenError('');
                        setTgTokenNotice('');
                      }}
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      className="a-link"
                      disabled={tgTokenBusy}
                      onClick={clearTelegramToken}
                    >
                      Clear
                    </button>
                  </div>
                </div>
              ) : (
                <div className="a-topic-entry">
                  <input
                    ref={tgTokenInput}
                    id="notify-telegram-token"
                    type="password"
                    autoComplete="off"
                    data-private="true"
                    aria-label="Telegram bot token"
                    placeholder="Paste token from @BotFather"
                    value={tgToken}
                    disabled={tgTokenBusy}
                    onChange={e => changeTgToken(e.target.value)}
                  />
                  <button
                    type="button"
                    className="a-primary"
                    data-notify-action="telegram-save-token"
                    disabled={tgTokenBusy || !tgToken.trim()}
                    onClick={saveTelegramToken}
                  >
                    {tgTokenBusy ? 'Saving\u2026' : 'Save token'}
                  </button>
                  {replacingTgToken && (
                    <button
                      type="button"
                      className="a-soft"
                      disabled={tgTokenBusy}
                      onClick={() => {
                        setReplacingTgToken(false);
                        setTgToken('');
                        setTgTokenError('');
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
              )}

              {tgTokenError && <ResultNotice phase="error" message={tgTokenError} />}
              {tgTokenNotice && <ResultNotice phase="ready" message={tgTokenNotice} />}
            </div>

            {/* Step 2: Connect your Telegram (2-stroke pairing + QR) */}
            <div className="a-notify-step">
              <div className="a-notify-step-head">
                <h4>2. Connect your Telegram</h4>
                {tg.chatIdConfigured && !pairSession && (
                  <span className="a-notify-pill" data-tone="ok">
                    {tg.ownerLabel ? `Paired \u00b7 ${tg.ownerLabel}` : 'Paired \u00b7 Saved privately'}
                  </span>
                )}
              </div>

              {!pairSession ? (
                <div className="a-notify-inline-actions">
                  <button
                    type="button"
                    className="a-primary"
                    data-action="notifications.telegram.pairStart"
                    disabled={!tg.botTokenConfigured || pairBusy}
                    onClick={startTelegramPairing}
                  >
                    {pairBusy
                      ? 'Preparing link\u2026'
                      : tg.chatIdConfigured
                        ? 'Reconnect in Telegram'
                        : 'Connect in Telegram'}
                  </button>
                  {!tg.botTokenConfigured && (
                    <span className="a-caption">Save your bot token first to connect in one tap.</span>
                  )}
                </div>
              ) : (
                <div className="a-notify-pair-box" data-part="telegram-pairing-active">
                  {pairSession.qrDataUri && (
                    <div className="a-notify-qr-wrap">
                      <img
                        src={pairSession.qrDataUri}
                        alt="Scan QR code to connect Telegram"
                        className="a-notify-qr-img"
                      />
                    </div>
                  )}
                  <div className="a-notify-pair-copy">
                    <p>
                      Open the link on this device or scan the QR code with your phone, then tap{' '}
                      <strong>Start</strong> in Telegram. Amplifier connects automatically.
                    </p>
                    <div className="a-notify-inline-actions">
                      {pairSession.deepLink && (
                        <a
                          className="a-primary"
                          href={pairSession.deepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-part="telegram-deep-link"
                        >
                          Open in Telegram
                        </a>
                      )}
                      <button
                        type="button"
                        className="a-soft"
                        data-action="notifications.telegram.pairCancel"
                        onClick={cancelTelegramPairing}
                      >
                        Cancel
                      </button>
                    </div>
                    <p className="a-caption" role="status">
                      Waiting for Telegram confirmation\u2026
                    </p>
                  </div>
                </div>
              )}

              {pairError && <ResultNotice phase="error" message={pairError} />}
              {pairNotice && <ResultNotice phase="ready" message={pairNotice} />}

              <details className="a-everyday-disclosure">
                <summary>Enter Chat ID manually</summary>
                <div>
                  <label htmlFor="notify-telegram-chat-id">Telegram Chat ID</label>
                  <div className="a-topic-entry">
                    <input
                      id="notify-telegram-chat-id"
                      type="text"
                      autoComplete="off"
                      data-private="true"
                      placeholder={
                        tg.chatIdConfigured
                          ? 'Saved privately \u2014 enter a new Chat ID to replace'
                          : 'e.g. 123456789 or -1001234567890'
                      }
                      value={manualChatId}
                      disabled={busy}
                      onChange={e => setManualChatId(e.target.value)}
                    />
                    <button
                      type="button"
                      className="a-soft"
                      data-action="notifications.configure"
                      disabled={busy || !manualChatId.trim()}
                      onClick={saveManualChatId}
                    >
                      Save Chat ID
                    </button>
                  </div>
                  <p className="a-caption">
                    Optional fallback if you already know a numeric user or channel ID.
                  </p>
                </div>
              </details>
            </div>

            <hr className="a-notify-divider" />

            {/* Triggers & Test */}
            <div className="a-notify-step">
              <h4>When to notify</h4>
              <div className="a-notify-trigger-list">
                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Finished responses</span>
                  </span>
                  <input
                    id="notify-telegram-trigger-completed"
                    type="checkbox"
                    checked={tg.triggers.completed}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e =>
                      saveTelegramConfig({
                        triggers: { ...tg.triggers, completed: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Questions &amp; approvals</span>
                  </span>
                  <input
                    id="notify-telegram-trigger-needs-input"
                    type="checkbox"
                    checked={tg.triggers.needsInput}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e =>
                      saveTelegramConfig({
                        triggers: { ...tg.triggers, needsInput: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Errors</span>
                  </span>
                  <input
                    id="notify-telegram-trigger-failed"
                    type="checkbox"
                    checked={tg.triggers.failed}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e =>
                      saveTelegramConfig({
                        triggers: { ...tg.triggers, failed: e.target.checked },
                      })
                    }
                  />
                </label>

                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Send silently</span>
                    <small>Deliver Telegram alerts without notification sound.</small>
                  </span>
                  <input
                    id="notify-telegram-silent"
                    type="checkbox"
                    checked={tg.silent}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e => saveTelegramConfig({ silent: e.target.checked })}
                  />
                </label>
              </div>

              <div className="a-notify-test-bar">
                <button
                  type="button"
                  id="notify-telegram-test"
                  className="a-soft"
                  data-action="notifications.test"
                  data-channel="telegram"
                  disabled={tgTesting || !tg.botTokenConfigured || !tg.chatIdConfigured}
                  onClick={() => sendChannelTest('telegram')}
                >
                  {tgTesting ? 'Sending test\u2026' : 'Send test'}
                </button>
              </div>
              {tgTestStatus && (
                <ResultNotice phase={tgTestStatus.phase} message={tgTestStatus.message} />
              )}
            </div>

            <hr className="a-notify-divider" />

            {/* Opt-In Two-Way Replies */}
            <div className="a-notify-step" data-part="telegram-twoway">
              <label className="a-notify-check-row">
                <span>
                  <span className="a-notify-row-title">
                    Allow replies from my paired Telegram chat
                  </span>
                  <small>
                    Swipe-reply to any alert in Telegram to answer questions or send a follow-up
                    right into that chat. Tool approvals always stay inside Amplifier.
                  </small>
                </span>
                <input
                  id="notify-telegram-twoway"
                  type="checkbox"
                  checked={tg.twoWay.enabled}
                  disabled={busy}
                  data-action="notifications.configure"
                  onChange={e =>
                    saveTelegramConfig({
                      twoWay: { enabled: e.target.checked },
                    })
                  }
                />
              </label>

              {tg.twoWay.enabled && (
                <div className="a-notify-subpanel" data-part="telegram-twoway-options">
                  <div className="a-notify-field">
                    <label htmlFor="notify-telegram-dm-policy">Who can message this bot</label>
                    <select
                      id="notify-telegram-dm-policy"
                      value={tg.twoWay.dmPolicy}
                      disabled={busy}
                      data-action="notifications.configure"
                      onChange={e =>
                        saveTelegramConfig({
                          twoWay: { dmPolicy: e.target.value },
                        })
                      }
                    >
                      <option value="allowlist">Approved senders only</option>
                      <option value="pairing">Pairing code for new senders</option>
                    </select>
                  </div>
                  <p className="a-caption" data-part="telegram-allowlist-count">
                    {tg.twoWay.allowFromCount > 0
                      ? `${tg.twoWay.allowFromCount} approved ${tg.twoWay.allowFromCount === 1 ? 'sender' : 'senders'} saved privately.`
                      : 'No approved senders yet.'}
                  </p>

                  {tg.twoWay.pendingPairings.length > 0 && (
                    <div data-part="telegram-pending-pairings">
                      <h4>Pending pairing requests</h4>
                      <div className="a-notify-pending-list">
                        {tg.twoWay.pendingPairings.map(req => {
                          const code = String(req.code || '');
                          const sender =
                            (typeof req.senderLabel === 'string' && req.senderLabel.trim()) ||
                            (req.senderId != null && String(req.senderId).trim()) ||
                            'Telegram user';
                          const rowBusy = pairingDecisionBusy === code;
                          return (
                            <div className="a-notify-pending-item" key={code}>
                              <div className="a-notify-pending-meta">
                                <code className="a-notify-pairing-code">{code}</code>
                                <span>{sender}</span>
                              </div>
                              <div className="a-notify-inline-actions">
                                <button
                                  type="button"
                                  className="a-primary"
                                  data-action="notifications.telegram.approvePairing"
                                  data-pairing-code={code}
                                  data-pairing-decision="approve"
                                  disabled={!!pairingDecisionBusy}
                                  onClick={() => handlePairingDecision(code, true)}
                                >
                                  {rowBusy ? 'Working\u2026' : 'Approve'}
                                </button>
                                <button
                                  type="button"
                                  className="a-soft"
                                  data-action="notifications.telegram.approvePairing"
                                  data-pairing-code={code}
                                  data-pairing-decision="decline"
                                  disabled={!!pairingDecisionBusy}
                                  onClick={() => handlePairingDecision(code, false)}
                                >
                                  Decline
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {twoWayError && <ResultNotice phase="error" message={twoWayError} />}
                  {twoWayNotice && <ResultNotice phase="ready" message={twoWayNotice} />}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 4. ntfy (upgraded & consistent, write-only credentials) */}
      <section className="a-notification-card" aria-label="ntfy notifications">
        <label className="a-everyday-toggle">
          <span>
            <strong>On another device</strong>
            <small>
              {ntfyEnabled && ntfyTopicConfigured
                ? 'Connected through ntfy.'
                : 'Get notifications on your phone with ntfy.'}
            </small>
          </span>
          <input
            type="checkbox"
            data-action="view.update"
            checked={ntfyEnabled}
            disabled={busy || ntfyCredBusy}
            onChange={e => {
              if (ntfyTopicConfigured) {
                setDraft({ notifyEnabled: undefined });
                dispatchPatch('notifications.save', { enabled: e.target.checked }, { enabled: e.target.checked });
              } else {
                setDraft({ notifyEnabled: e.target.checked });
              }
            }}
          />
        </label>

        {normalized.ntfy.lastDelivery?.status === 'error' && (
          <ResultNotice
            phase="error"
            message={sanitizeNotificationError(
              normalized.ntfy.lastDelivery.detail,
              'Phone notification delivery needs attention.'
            )}
          />
        )}

        <details className="a-everyday-disclosure" open={ntfyEnabled || undefined}>
          <summary>
            {ntfyTopicConfigured ? 'Manage phone notifications' : 'Set up phone notifications'}
          </summary>
          <div className="a-notification-steps">
            <div>
              <h4>1. Choose a topic</h4>
              <p>
                A topic is the name of your notification channel. Create a name here, or enter a
                topic you already use in ntfy.
              </p>
              <label htmlFor="notify-topic">
                Topic name {ntfyTopicConfigured && '(saved)'}
              </label>
              <div className="a-topic-entry">
                <input
                  ref={topicInput}
                  id="notify-topic"
                  type="password"
                  autoComplete="off"
                  aria-describedby="notify-topic-help"
                  placeholder={
                    ntfyTopicConfigured ? 'Leave blank to keep your saved topic' : 'Your topic name'
                  }
                  value={topic}
                  data-private="true"
                  disabled={ntfyCredBusy}
                  onChange={e => changeTopic(e.target.value)}
                />
                <button
                  type="button"
                  className="a-soft"
                  disabled={ntfyCredBusy}
                  onClick={() =>
                    changeTopic('amplifier-' + crypto.randomUUID().replaceAll('-', '').slice(0, 20))
                  }
                >
                  Create a name
                </button>
              </div>
              {topic && (
                <button
                  type="button"
                  className="a-link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(topic);
                      setNotice('Topic copied. Subscribe to it in ntfy.');
                    } catch {
                      topicInput.current?.select();
                      setNotice('Select and copy the topic, then subscribe to it in ntfy.');
                    }
                  }}
                >
                  Copy topic name
                </button>
              )}
              <p id="notify-topic-help" className="a-caption">
                Use an unguessable name or a protected topic. Anyone with access to the topic can
                read its notifications.
              </p>
            </div>

            <div>
              <h4>2. Subscribe on your phone</h4>
              <p>
                <a href="https://ntfy.sh" target="_blank" rel="noopener noreferrer">
                  Get the ntfy app
                </a>
                , then subscribe using the same topic name and notification server. Return here to
                save the phone connection.
              </p>
            </div>

            <details className="a-everyday-disclosure">
              <summary>Server &amp; account</summary>
              <div>
                <label htmlFor="notify-server">Notification server</label>
                <input
                  id="notify-server"
                  type="url"
                  data-action="view.update"
                  value={ntfyServer}
                  onChange={e => setDraft({ notifyServer: e.target.value })}
                />
                <p className="a-caption">
                  Use the same server in the ntfy app. The default is ntfy.sh.
                </p>
                <label htmlFor="notify-token">
                  Access token (optional){ntfyTokenConfigured ? ' \u00b7 saved' : ''}
                </label>
                <input
                  id="notify-token"
                  type="password"
                  autoComplete="off"
                  data-private="true"
                  value={token}
                  disabled={ntfyCredBusy}
                  placeholder={ntfyTokenConfigured ? 'Leave blank to keep saved token' : ''}
                  onChange={e => changeToken(e.target.value)}
                />
                <p className="a-caption">
                  For protected topics, create a token in your ntfy account. It stays private on
                  this computer.
                </p>
              </div>
            </details>

            <hr className="a-notify-divider" />

            <div>
              <h4>When to notify</h4>
              <div className="a-notify-trigger-list">
                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Finished responses</span>
                  </span>
                  <input
                    id="notify-ntfy-trigger-completed"
                    type="checkbox"
                    checked={ntfyTriggers.completed}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e => saveNtfyTrigger('completed', e.target.checked)}
                  />
                </label>

                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Questions &amp; approvals</span>
                  </span>
                  <input
                    id="notify-ntfy-trigger-needs-input"
                    type="checkbox"
                    checked={ntfyTriggers.needsInput}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e => saveNtfyTrigger('needsInput', e.target.checked)}
                  />
                </label>

                <label className="a-notify-check-row">
                  <span>
                    <span className="a-notify-row-title">Errors</span>
                  </span>
                  <input
                    id="notify-ntfy-trigger-failed"
                    type="checkbox"
                    checked={ntfyTriggers.failed}
                    disabled={busy}
                    data-action="notifications.configure"
                    onChange={e => saveNtfyTrigger('failed', e.target.checked)}
                  />
                </label>
              </div>

              <div className="a-notify-test-bar">
                <button
                  type="button"
                  id="notify-ntfy-test"
                  className="a-soft"
                  data-action="notifications.test"
                  data-channel="ntfy"
                  disabled={ntfyTesting || !ntfyTopicConfigured}
                  onClick={() => sendChannelTest('ntfy')}
                >
                  {ntfyTesting ? 'Sending test\u2026' : 'Send test'}
                </button>
              </div>
              {ntfyTestStatus && (
                <ResultNotice phase={ntfyTestStatus.phase} message={ntfyTestStatus.message} />
              )}
            </div>
          </div>
        </details>
      </section>

      {(!!topic ||
        !!token ||
        ntfyServer !== (normalized.ntfy.server || 'https://ntfy.sh') ||
        ntfyEnabled !== normalized.ntfy.enabled) && (
        <SettingsActions>
          <button
            type="button"
            className="a-primary"
            disabled={busy || ntfyCredBusy || (ntfyEnabled && !topic && !ntfyTopicConfigured)}
            data-notify-action="ntfy-save"
            onClick={saveNtfyConnection}
          >
            {busy || ntfyCredBusy ? 'Saving\u2026' : 'Save phone connection'}
          </button>
        </SettingsActions>
      )}
      {error && <ResultNotice phase="error" message={error} />}
      <ResultNotice phase="ready" message={notice} />
    </div>
  );
}

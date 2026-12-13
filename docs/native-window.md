# Native workspace header

The shared web header fills the native window's title area. Native applications
own window controls, movement, resizing and the saved-computer menu; this client
owns header layout. Browser/PWA behavior continues through the existing Window
Controls Overlay owner. This is a presentation capability, not a general bridge.

## Shared native Settings

The native app's local controls render inside the same six-group
`SettingsExperience` as host settings, without a parallel native preference pane.
Wide windows use the ordinary modal dialog; compact windows fill the available
space below the native controls. The header and connected computer stay visible
for orientation, with background controls inactive while the modal is open.
Browser-only pages omit native controls. Existing host editors and
draft/navigation owners remain unchanged.

The same Vite build emits `native-settings.html` and a classic script/CSS bundle
under `assets/native-settings/`. The native app bundles that entry and assets for
service-independent Settings. This local entry uses relative resources without
ES-module fetches, which WebKit's file loader does not support; the normal browser
entry keeps its module build. This entry renders the exact same
Settings component with host editors unavailable: it makes no host/API request,
starts no service on mount and keeps no editable copy of host settings. The local
entry accepts `?settings=<group>` and the native-only DOM event
`amplifier-settings-navigate`, with `detail: {group}`, using the exact six group
IDs below. Online Settings retains the selected workspace's appearance; the
offline page uses the same shared Reference styling and system color scheme.

The following separate adapter is supplied only to the exact bound top-level
workspace document or the native app's own bundled Settings document:

```js
window.amplifierSettings = {
  version: 1,
  read() { /* Promise<snapshot> */ },
  perform(action, args) { /* Promise<snapshot> */ }
};
```

Native changes dispatch `Event('amplifier-settings-changed')`. Reading is
idempotent. A snapshot contains `version:1`, a monotonic integer `revision`,
`platform` (`macos`, `windows`, `linux`), `deviceName`, `appVersion`,
`currentConnectionId`, `pairingConnectionId` or null, and these explicit values:

- `connectedHost`: null, or `{id,name,isLocal,available}`. The native owner
  establishes this binding; the browser cannot claim local installation identity.
- `preferences`: existing local preference values, omitting unsupported entries.
  Boolean keys are `openAtLogin`, `tempoEnabled`, `notificationsEnabled`,
  `includeAllChats`, `tempoOngoingWork`, `tempoGroupByComputer`,
  `tempoComputerHeadings`. String keys are `tempoNoticeVisibility`
  (`visible|hidden|hover`), `tempoShape` (`relay|accord|d20|crest|meter|clippy`),
  `tempoPalette` (`blue|cyan|amber|crimson|green|purple|cyan-amber|purple-blue`),
  `tempoFinish` (`clear|dark`), and `tempoNoticeSize` (`compact|comfortable|large`).
- `connections`: saved `{id,name,isDefault,status,tempoStatus?}` rows, where status is
  `ready|saved|disconnected|connecting`. Ready identifies the current open workspace;
  a saved registration alone claims no health. The UI labels these Current workspace
  and Saved connection. Tempo attachment status is labeled
  separately. They describe workspace connections, not Reach
  control grants. Addresses, access tokens and pairing contents are not exposed.
  Row flags `canTempo` and `canDisconnect` and the top-level `canManageDevices`
  default to true only on macOS. With `tempoPaired`, disconnect toggles
  Tempo pause (`tempoPaused`) independently of opening that workspace.
- `localService`: `{state,summary,canStart,canStop,canRestart,canRepair,canReset,
  canRemoveHost}`. State is `running|stopped|unknown|busy`; all action flags default
  to false. A remote workspace does not grant local maintenance authority.
  The optional `setupLabel` selects Check setup, Install Amplifier or Use this
  computer. `canSetupCertificate` opens the native secure connection dialog.
- `updates`: `{summary,canCheck,canUpdate,automatic}`. On Mac, `automatic` means
  Sparkle's automatic desktop-app **checks**, not host auto-install policy; null
  means this desktop updater is unavailable and hides that control. Its
  distinctly labeled control stays under Desktop update details; the host's
  existing automatic-update policy stays with its existing owner.
  When `canFinish` or `canRefresh` is true, the same install or check action
  respectively finishes a pending update or refreshes its status.
  Optional `canCheckSilently:true` opts into `update-check-silent`: the in-app
  Check for updates button also requests a desktop check without an up-to-date
  dialog. Missing or false never falls back to the potentially interactive
  `update-check` action. Explicit desktop checks remain available in Advanced details.
- Optional `login:{detail,needsApproval}`, `notice`, and `canRemoveApp`.

Actions are a closed list, not a schema-driven preference or command API.
Every request includes the displayed `revision`; native rejects a stale document,
installation binding or revision before effects. Native supplies a fresh snapshot
after request admission and again through changed events as existing operations
finish. A returned snapshot is current state, not a claim of completion. The web
does not retry a mutation after an unconfirmed result.

| Action | Additional arguments |
| --- | --- |
| `preference` | `key` from the list above, and its typed `value` |
| `update-automatic` | Boolean `value` |
| `connection-edit`, `connection-default`, `connection-open`, `connection-disconnect`, `connection-forget`, `connection-tempo` | Saved connection `id` |
| `connection-add`, `connection-local`, `certificate-setup`, `login-settings`, `manage-devices` | None |
| `service-start`, `service-stop`, `service-restart`, `update-check`, `update-check-silent`, `update-install`, `repair`, `reset`, `remove-host`, `remove-app` | None |

Native uses its current preference, connection, service and maintenance owners.
`manage-devices` opens the existing connected-app approval page; it is not Reach
computer control. Address/token entry, pending Tempo approval cancellation, OS consent, destructive
confirmation and installation checks remain there. No credential or arbitrary
URL, file path, script or target host can be supplied by this adapter. Connection
edit opens a native sheet rather than another permanent form. An active
`pairingConnectionId` changes its Tempo action to Cancel approval using that same
operation owner. A page-reported origin or user-gesture flag is not authority:
native authenticates the actual frame, document and retained registration, resets
on navigation and exposes no handler to subframes/external documents.

The native app must pair and qualify this adapter with the exact bundled client
before enabling it. Earlier independently released native apps retain the
presentation-only wire below; this does not expand that wire's authority.

## Version 1

For the current, bound top-level workspace origin, the native app supplies:

```js
window.amplifierWindow = {
  version: 1,
  getState() { /* current state below, or null until the document is bound */ },
  postMessage(message) { /* native presentation receiver */ }
};
```

When state changes, dispatch `Event('amplifier-window-changed')` on `window`.
The web client also reads state when it mounts. State is:

```js
{
  version: 1,
  revision: 1, // nonnegative safe integer; changes with native geometry/binding
  origin: "https://computer.example:8765", // exact current document origin
  visible: true, // native controls overlay the web viewport
  rect: {x: 80, y: 0, width: 1000, height: 48}, // usable title area
  scale: 1, // native logical units per CSS pixel, including page zoom
  computerName: "This Mac" // current registration label only, 1–160 characters
}
```

All rectangles use CSS pixels from the web viewport's top-left. Native apps
convert from actual window geometry and zoom; device-pixel ratio is not page
zoom. Scale must be finite and positive. An overlaid title rectangle is positive,
inside the viewport, and at most 160 CSS pixels tall/below its top edge. A 36-point
native strip at 200% page zoom is 18 CSS pixels, not an invalid rectangle.
Stacked layout reserves that actual strip before the header. In fullscreen,
`visible` is false and `rect` is null: the computer button remains,
but the ordinary header needs no window-button clearance.

The web client sends only these two messages:

```js
{
  version: 1, type: "layout", revision: 1,
  viewport: {width: 1200, height: 800},
  dragRegions: [{x: 300, y: 0, width: 200, height: 48}],
  background: "#E8EEFF" // resolved opaque RGB, or null
}
{
  version: 1, type: "computers", revision: 1,
  anchor: {x: 90, y: 8, width: 100, height: 32}
}
```

`layout` is the readiness handshake. Its finite positive viewport and zero to
64 positive, viewport-bounded drag rectangles describe only the current title
area. Interactive controls, text editing, menus and modal contents are excluded.
No safe area means no drag region. Background is exactly `#RRGGBB` or null;
native controls retain an accessible default when it is null. Native apps must
not change the revision merely because an unchanged layout arrives.

The computer button sends `computers` on a trusted pointer/keyboard activation;
the anchor is its current finite positive viewport-bounded rectangle. Native
opens its own menu for this window. The page never receives other registrations,
addresses, account information, credentials or local-service authority.

## Version 2: Settings presentation

A paired native adapter may supply `amplifierWindow.version: 2` and a state with
`version: 2`. Every other state field and its validation above stays the same.
The adapter version and state version must match. Versions other than 1, 2 and 3
are unavailable; the client does not guess a schema from fields. Before sending,
it rechecks version, origin and revision against the current binding.

Version 2 adds one required field to the existing layout message:

```js
{
  version: 2, type: "layout", revision: 1,
  viewport: {width: 1200, height: 800},
  dragRegions: [{x: 300, y: 0, width: 200, height: 48}],
  background: "#E8EEFF",
  settings: {group: "privacy"}
}
```

The exact allowed `settings` forms are:

- `null`: no single visible, interactive Settings experience is mounted.
- `{group: null}`: the mounted compact Settings index is visible.
- `{group: "general" | "ai" | "computers" | "appearance" | "updates" | "privacy"}`:
  the mounted Settings experience shows that ordinary group.

The object has only `group`; no page identifier, editor value, action, credential,
host address or transcript content is included. Hidden/inert Settings, an unknown
group or multiple visible Settings roots produce `null`. Native readers validate
the closed version-2 layout key set (the version-1 set plus `settings`), the closed
one-key Settings object, and the exact six-group allowlist. Invalid input resets
the native presentation fallback; it never selects a different setting.

This reports the actual mounted, guarded Settings view, including retained dirty
editors. It does not read the host's requested view or infer a group from a chat.
The existing layout scheduler observes only Settings mount/unmount, its group
attribute and its visibility ancestors. It does not observe transcript mutations
or editor text, and unrelated layout updates reuse the mounted nodes.

Native apps use this state to place their appropriate local controls alongside
the same Settings group, with clear local-computer/connected-host scope labels.
It grants no authority to change a preference or operate a service. Local controls
keep their native action owners and explicit user gestures. Offline native
Settings and Start, Reconnect or Repair remain available without a web layout.

The `computers` message uses version 2 with the same exact `type`, `revision` and
`anchor` fields described above; it does not gain a Settings field. Version 1
continues to receive exactly its original layout and computers messages and
needs no version-2 support to use this client. Independently released native
receivers must enable version 2 only after their parser and same-window controls
are paired and qualified. The web source alone does not enable the native feature.

## Version 3: One local maintenance entry

Version 3 retains the exact version-2 layout and computers messages, with
`version: 3`. Its state adds one required boolean:

```js
{ /* the state fields above */ version: 3, localMaintenance: true }
```

The native app sets `localMaintenance` only when this retained workspace matches
its managed local installation's registration, address and host identity, and
its native maintenance controls are available in the same Settings group. A
remote workspace has `false`. An origin match alone does not identify the local
installation. Reset the binding on navigation or registration changes as above.

With `true`, the native pane owns the installation's combined current status and
primary Check/Update controls. The web page keeps its existing channel, automatic
policy, release notes, current failure actions and Details. Its service-only
summary moves into Details. The existing restart chooser remains a secondary
“Choose when to restart…” action when current work requires a decision, retaining
wait, suspend, cancel and unknown-result semantics. An idle prepared update has
no second web Update button. Merely changing presentation sends no action and
does not settle an uncertain result.

This is still presentation only: no new web-to-native command, file, credential
or lifecycle authority crosses the adapter. Native controls use their existing
installation/update owners; the web retains the existing service action owners.
The native implementation must coordinate both update paths before advertising
`true`; hiding web buttons alone does not satisfy that promise. Offline native
Settings retains Start/Repair independently. Version 1/2, missing, invalid and
remote adapters leave ordinary browser controls unchanged. The exact version-3
native source and this client must be paired and qualified before delivery.

## Native receiver boundary

Validate version, exact current bound document/frame/origin, current revision,
finite geometry and size/count limits before acting. A page-reported origin or
trusted-event flag is not receiver authentication. The native adapter must bind
the transport to the main frame itself; where the engine omits frame metadata,
use its isolated top-frame content world to own the native handler. Reset on
navigation, registration changes, renderer loss or invalid input. Subframes and
external pages receive no presentation receiver. Retain normal system buttons,
accessibility, dragging, resizing, fullscreen and Windows Snap.

Until a valid layout arrives, use the normal native titlebar. Unsupported older
web clients, sign-in pages and failed pages stay usable through native menus;
they do not need a second navigation toolbar. Invalid geometry restores that
fallback, never overlapping controls. Narrow/enlarged layouts retain the shared
header's existing safe stacked layout rather than clipping controls.

No message may execute code, choose arbitrary navigation, read files or cookies,
control the service, or grant Amplifier Reach access. The shared connection owner
still resolves computer identity and preserves each window's private drafts.

## Settings in the current workspace

Native Settings commands use the existing URL-only LaunchQueue delivery, separate
from the presentation interface above. Deliver `/?settings` for Settings or
`/?settings=<page>` for an existing built-in page, such as `updates`, to the
currently bound workspace document. Do not reload that document, open another
Settings web view, or change its computer. The native URL adapter must admit
these exact Settings destinations alongside its existing chat links; this client
change alone does not update a native adapter that still admits only chat links.

The shared client has one launch consumer and one latest intent for chat and
Settings. It waits for the connected host and history scope, then uses the same
`view.update`, Settings page definitions, retained editors and navigation guards
as the header button. A newer link or ordinary navigation supersedes an older
pending link. Acceptance removes the consumed query while preserving unrelated
URL and browser-history state. Failure keeps an explicit retry; reconnecting does
not replay it. Cross-origin, credential-bearing, mixed chat/Settings and unknown
Settings destinations cannot choose a computer or run a command.

Local native preferences and offline Start, Reconnect or Repair remain owned by
the native window. Completing the common Settings presentation requires those
controls in the same window and appropriate groups; a second native preferences
window or a native-menu-only entrance does not fulfill that promise. No local
setting values, credentials or service commands cross the URL-entry path.

## Retained native views and app-only restart

The browser owns private view recovery. Before scripts run in a bound top-level
document, a paired native app supplies this immutable identity separately from
the presentation adapter:

```js
window.amplifierView = Object.freeze({
  version: 1,
  id: "0123456789abcdef0123456789abcdef", // 32 lowercase hex, opaque
  origin: "https://computer.example:8765" // exact document origin
});
```

Each retained computer view gets its own ID, including two views of the same
computer in different windows. Native Preferences keep only these IDs, their
existing registration/profile binding and window layout. An app-only restart
reuses them; a new unrelated view never reuses another view's identity. A changed
registration, origin or durable host identity retains the existing separate
browser-profile boundary. Native does not save chat URLs, editor content,
cookies, authentication or browser storage values.

The client's single `viewStorage` owner leaves ordinary browser sessionStorage
unchanged. Native recoverable entries use same-origin persistent storage with
the opaque view ID and the authenticated `historyScope` as their namespace.
Existing domain records retain their own validation and outcome rules; an
uncertain submission keeps its original ID and is never automatically resent.
No DOM Storage API is replaced and no native checkpoint copy is made.

The retained predecessor is sent to the existing authenticated client attach as
`resumeClientId` together with `resumeHistoryScope`. A first view sends neither.
The paired host checks that scope **before** copying a predecessor and reports
the actual `resumedClientId` and authenticated scope. A mismatch creates a fresh
view. Native private readers mount only after this response and its
authenticated response header agree. A new sign-in has a new history scope,
even for the same person; the old records remain inert. Authentication expiry
retires mounted native readers, and sign-in re-entry creates a fresh document
and client ID. Pre-authentication appearance caching and the narrow post-sign-out
Reset observation token retain their existing session-only owners.

The web client exposes only this fixed restart interface:

```js
window.amplifierViewLifecycle = {
  version: 1,
  prepareRestart(requestId) { /* Promise of the receipt below */ },
  cancelRestart(requestId) { /* synchronous cancellation */ }
};
// requestId: one native-owned 32-lowercase-hex ID for this attempt
{version: 1, viewId: "0123456789abcdef0123456789abcdef",
 requestId: "fedcba9876543210fedcba9876543210", ready: true}
// Or ready:false and one fixed reason:
// not-ready, unsaved-editor, local-effect, storage-unavailable,
// preparation-failed, cancelled
```

The native adapter holds input in each exact participating view while preparing
and closing. It correlates the receipt with its own current document token,
origin, registration, view and request; a page-supplied origin is not authority.
Any refusal, cancellation, navigation or invalid/uncertain response keeps the
app open and restores input in **all** participants. Cancellation synchronously
invalidates a pending preparation; late completion cannot authorize exit.
No exception text or private content crosses this interface. It cannot operate
the service, navigate, execute arbitrary commands or grant tool access.

Preparation lets already-admitted local queues settle, flushes the existing
composer journal locally, then flushes existing reading-position writers. It
creates no new network request and requires no successful service health check.
Existing Settings and Canvas owners
refuse closing a current unsaved in-memory editor. Unsaved schedule editor drafts
are also still memory-only and require saving before app restart. A persisted
uncertain message or matching saved Settings request does not authorize replay
and does not itself prevent restart. Current voice/upload/send work, unavailable
recovery storage must finish or remain open. Historical chats, past failures,
retained Reset observations and service-side running work are not restart
blockers. The existing best-effort surface checkpoint alone is not
proof that every live editor can close.

The outer native entry owns this same lifecycle before private readers mount and
after authentication expires. An idle connection/sign-in screen can close without
contacting the service. The authored `/login` pages share
`/native-view-lifecycle.js` through `/native-sign-in.js`; no native route-only or
DOM inference grants readiness. A current entered password, a submitted form and
an exact one-use Windows entry ticket keep that document open. Remembered usernames
and unrelated or invalid URL fragments do not block restart. No password,
ticket or exception text leaves the page. A current failed private write remains
protected even after authentication retires its readers. Old session-only Reset
observations grant neither a restart veto nor permission to repeat the operation.

App-only restart exits the native UI without calling the normal service-stop
Quit path. Actual two-process restoration and unchanged service operation remain
paired native qualification; persistent WebView profile data alone does not
prove this behavior.

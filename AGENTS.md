# Working on the web client

This codebase is yours: what it's for and how it's built are your call, and you'll keep building on it.

Read [README](README.md) for the current HTTP/SSE boundary, pinned upstream
vision/contracts and build/test scopes. This repository owns the canonical
web-client source. Unified selects a client revision and qualifies its packaged
pairing; source work here does not publish or adopt a new default automatically.

Author browser behavior in `src/`, standalone pages in `public/`, client checks in
`tests/`, and build/preparation tools in `scripts/`. `dist/`, `.build-inputs/`,
generated public branding/licenses and dependencies are disposable output. Do not
edit them or load them into routine source review. Change canonical catalogs,
SDK and branding with their Unified owner, then select a fresh exported lock here.

`npm test` owns client unit checks; `test:artifact-assets` checks built output.
Named browser journeys and the client registry exercise synthetic client peers;
`test:artifact` exercises an installed artifact. Unified owns actual host/browser,
producer, release and example checks in `tests/web` and assembly in `scripts/`.
Keep each assertion with its owner. Shared generic helper APIs retain one
implementation with injected test-framework facades, not copied implementations.
A fixture pass is not actual-server, provider, release or cross-version acceptance.

For interaction work, follow upstream
[CX8](https://github.com/microsoft/amplifier-unified/blob/main/contracts/client-experience.v1.md#the-promises),
the [client vision](https://github.com/microsoft/amplifier-unified/blob/main/docs/clients/VISION.md),
and the [design language](https://github.com/microsoft/amplifier-unified/blob/main/docs/shell/design-language.md):
design for ordinary information workers and consumers, with familiar labels,
accessible controls and low cognitive load. **Always call the product Amplifier,
never Unified** in user-facing copy, labels, settings, and dialogs (CX8). UX is
like golf: fewer strokes win, without losing authority, feedback or recovery.

### Design language rules

- **Flat hairlines vs. bordered cards:** Use flat hairline-divided vertical
  sections (no outer card borders, no separate footer strips) for sidebars and
  Canvas Overview; reserve bordered cards for distinct content surfaces.
- **Single-row flat icon-only chrome:** Keep headers (such as the 42px Canvas
  header) to one flat row with identical right-side icon-only action order in
  both Sidebar and Focus modes.
- **Rich left-aligned portalled dropdowns:** Prefer anchored, portalled
  dropdowns (`useComposerPopover` + `DestinationHistory` styling) over centered
  modal dialogs for document and context pickers.
- **Uniform Settings rows:** All Settings rows share one flush right edge;
  dependent sub-options omit the divider above them and indent behind a subtle
  left vertical guide line while keeping their toggle flush on the right edge.
- **Universal session links:** Present session references as selectable
  `amplifier://sessions/<machine>/<id>` links (`<SessionLink />`) with a flat
  copy button (and an open icon wherever a URL or link can be opened directly).

Start with the outcome the person needs and trace the existing owner before
adding a control or another path. Make the next useful action clear where the
problem appears, and simplify that same path instead of adding parallel state
or orchestration. Proactively strip down over-engineered state, whole-snapshot
hashing/serialization, redundant read round-trips, and duplicated lists/paths as
you touch nearby code—guest-editing agents should actively leave touched paths
simpler and faster rather than bolting workarounds onto PoC-era complexity. Accepted input, running work and completed effects are distinct.
The response control is Cancel; do not add user-facing Pause/Resume controls.
The host retains its safe-update/shutdown pause/resume lifecycle behind the
[Agent Instance contract](https://github.com/microsoft/amplifier-constellation/blob/main/contracts/agent-instance.md).
Keep Cancel available for already-paused responses without silently resuming them.
Stopped assignments and held queued messages retain their distinct explicit-send
controls; they are not native response suspension.
Keep current failure feedback concise with a useful next action. Once a retry
replaces it or succeeds, remove the old problem from the ordinary view; retained
diagnostics belong behind deliberate inspection, not persistent warning piles.

For keyboard navigation that removes its trigger, check the destination and
the next Tab in the real scroll container. Exercise delayed results after
moving focus again; the newer focus must win. Check the focus outline as
well as the control's hit area: its center may be clickable while an
ancestor clips the outline. See the
[web appearance contract](https://github.com/microsoft/amplifier-unified/blob/main/docs/shell/appearance-contract.md).

## Unified delivery

This repository is the sole client authoring owner. Unified selects an exact
accepted public commit and production-input digest through its
[selection workflow](https://github.com/microsoft/amplifier-unified/blob/main/components/README.md#select-public-client-source).
A source merge or client release does not update Unified automatically. Carry
changes intended for Unified through selection, paired qualification and its
release, or make a named integration handoff with exact revisions and pending work.
Do not import unreviewed moving-main changes or restore a committed delivery copy.
The web client also runs inside the native desktop shells
(`microsoft/amplifier-client-macos`, `bkrabach/amplifier-client-windows`, and
`bkrabach/amplifier-client-linux`), so keyboard shortcut, focus, and window-chrome
changes should account for those hosts as well.

Unified's prepared source (`.build/web-client`) is disposable; preserve unknown
local experiments and move desired changes into this repository.
Keep one explicit paired server revision in artifact evidence. Do not add a
compatibility registry, runtime asset override or automatic fallback. Follow the
workspace's owned-DTU rules for builds/browser work and remove obsolete owned
copies when their review purpose ends; preserve useful finite evidence.

## Ecosystem maps

Keep this repository's README and product-page maps aligned with the
[Constellation map guide](https://github.com/microsoft/amplifier-constellation/blob/main/docs/ecosystem-maps.md)
and its canonical registry; start with this repository's
`docs/ecosystem-map.json`. When creating, renaming, splitting, retiring, or
changing a role, interface, parent, or dependency, inspect incoming and outgoing
relationships and update every affected parent/consumer map and link, including
the centralized product pages. Regenerate from source data and synchronize local
records/images rather than hand-editing generated images. Describe actual
boundaries and optional choices; a role highlight is not a compatibility claim.
Documentation work does not authorize deployment or resume paused product work.

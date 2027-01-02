# Amplifier Web Client

The browser interface for [Amplifier](https://github.com/microsoft/amplifier-unified):
conversations, workspaces, tool activity, and interactive work surfaces. The client
connects to a Unified host over HTTP, server-sent events, and WebSockets; the host
runs agents and stores conversation history.

**To use Amplifier, [install Amplifier](https://github.com/microsoft/amplifier-unified#readme).**
This repository is for developers working on its web client. Source changes here
do not automatically update a Unified installation.

## Get started

Use Node.js 22. Clone this repository, then install dependencies and prepare the
shared catalogs, SDK, and branding selected by `build-inputs.lock.json`:

```sh
git clone https://github.com/microsoft/amplifier-client-web.git
cd amplifier-client-web
npm ci
npm run prepare:inputs
```

Input preparation fetches the pinned public files and verifies their hashes.
For offline work, use `npm run prepare:inputs -- /path/to/canonical-export` with
the exact locked export.

Run a compatible [Unified development host](https://github.com/microsoft/amplifier-unified/blob/main/CONTRIBUTING.md)
on port 8765, then start the client:

```sh
npm run dev
```

Open the local address printed by Vite. API and WebSocket requests are proxied to
the development host. This client does not install or start the agent backend.

## Computers and screen sharing

Choose **Computer** beside the message box to select a computer connected through
[Amplifier Reach](https://github.com/bkrabach/amplifier-smart-tool-reach). Selecting
a particular window or browser tab is optional. Computer work shows a compact
activity row with **Interrupt** and an optional **View** snapshot. Opening the
picker or listing computers does not capture a screen or run a model.

**Settings → Computers** reuses existing connections. **Open Amplifier Reach**
hands unfinished setup and connection management to Reach's own interface;
Unified does not maintain a second browser-profile, permissions or model setup
screen. Hosts must expose the session-bound `computers.*` actions and projection.
A loopback-only setup address on another computer must not be offered as the
viewing browser's localhost.

**Share screen — view only** remains available without installing a helper.
The browser asks the user to choose a source. Sharing permits explicit snapshots,
not keyboard or mouse control, and has no application renewal timer. It ends on
Stop sharing, a source ending, switching chats or disconnecting. Voice and text
can use the same live source; saved snapshots remain in the conversation.

Run `node tests/computers-browser.mjs` for real browser interactions against the
synthetic Computers host fixture. It covers setup handoff, exact optional targets,
preview, interruption during a pending preview, draft preservation and browser
user activation for sharing. This is separate from installed Unified/Reach and
physical-device qualification. For the paired boundary, run
`node tests/computers-host-browser.mjs /path/to/amplifier-unified` using that host's
locked Python environment (`AMPLIFIER_TEST_PYTHON` can select it). This starts an
owned production App/Unified HTTP/action path and actual stdio MCP connection with
synthetic device/runtime/media; it makes no provider call or personal-device action.
The fixture also supports `--serve` and `--attach http://127.0.0.1:PORT` for an
isolated host with a separately running test browser. Keep such a proxy loopback-only
and remove it after the test.
For an authorized real-device qualification, set
`AMPLIFIER_TEST_COMPUTER_CONFIG` to a private mode-0600 JSON file containing the
released caller's absolute `command`, string `args`, optional `id`/`name`, and
optional `expectedDeviceId`, then use `--serve`. This replaces the synthetic MCP
server with the actual public caller; no pairing or credentials are fabricated.
Synthetic work/media/aging scenarios are disabled in that mode. Use a separate
explicit owned-target driver for real actions, and preserve existing device state.


## Connected tools, Apps and private input

Connection settings retain existing sign-in credentials unless you explicitly
change the registration. New registration uses a **Sign-in setup URL** or an
existing **Registered client**; an optional secret field names an environment
variable, never its value.

An interactive MCP App requires the paired host's isolated sandbox listener.
The client loads `/api/canvas/{id}/sandbox` using the saved view binding, then
delivers the saved HTML after the separate-origin proxy's bound ready message.
`public/sandbox.html` and `public/assets/sandbox-proxy.js` are canonical static
proxy sources, included by the normal build. They are not authenticated host
endpoints. Unified owns TLS, separate-hostname routing, response CSP, effective
permissions and resource validation. Missing configuration has no direct-iframe
fallback. Hiding an App retains its draft; deliberate document replacement uses
a bounded teardown exchange.

Tool information requests appear beside their operation, including in the
conversation. Answers and URL details stay in component memory and use dedicated
authenticated input endpoints, not messages, shared editor state or browser
storage. **Open website** requires an explicit click and a matching host consent
receipt. Opening is not completion. Ambiguous responses stay locked until their
status can be checked; they are never sent again automatically.

Tool tasks, input continuations and event subscriptions are separate from the
agent response and the saved conversation task. Cancellation acceptance is not
terminal cancellation. Status/result reads observe existing work. Events are
bounded display data, never instructions to run tools. Polling, push and core
change notifications use host-owned subscriptions; webhook-only events are
shown as unsupported. Skill sources modify the selected shared skills loader's
scoped configuration. Discovery reads metadata, while lazy loading and
content-bound execution grants remain separate.

Focused source checks are `tests/mcp-input*.test.mjs`, `mcp-authority.test.mjs`,
`mcp-events.test.mjs`, `mcp-skills.test.mjs`, `mcp-app-proxy.test.mjs` and the
existing App lifecycle/read/teardown suites. `node tests/mcp-input-browser.mjs`
uses actual components with a synthetic input/task/skills/events peer.
`node tests/mcp-modern-browser.mjs` uses the official App SDK and two distinct
loopback hostnames with the canonical static proxy. These fixtures are not
installed Unified, trusted production TLS, real-account or native-runtime proof;
the Unified integration owner qualifies that paired boundary separately.

## Switching between chats

The browser can keep one previously displayed message page in memory on its live
connection. On returning to that chat, the host can confirm the saved page is
still current and send only the changed surroundings. A changed page arrives
normally. A fresh connection starts with a complete snapshot. This optimization
stores no chat text in browser storage and does not change loading older messages.

## Side Chat

On a host whose action catalog offers `sideChat.ask`, **Ask on the side** asks
about the current chat without changing it. It is offered in the Send menu while
Amplifier is working (plain text only), under Canvas **+**, and on selected
message text. The **Side chat** Canvas tab is private to the browser view: it
shows what was copied, has no tools, and never sends to the main chat. **Add to
main draft** appends a completed answer for the person to review and send. An
unconfirmed question keeps its text and command ID until **Check delivery** sees
it accepted or refused, or the side chat is discarded; nothing is resent
automatically. Older hosts show none of these controls.

`node tests/side-chat-browser.mjs --build` runs the built client against a
synthetic `sideChat.*` host whose payload shapes live in
`tests/side-chat-wire.mjs`; keep them in step with the Unified host. It is not
installed-host, model or tool-policy qualification, which the paired Unified
owner performs.

## Cancel a response

**Cancel response** ends current work, including a response retained in a paused
state by an earlier client. **Retry** remains a separate, explicit action for a
failed message. There are no response Pause or Resume controls.

The host keeps its pause/resume lifecycle for safe updates and shutdown. Opening
or reconnecting the browser never resumes an earlier user pause. Explicitly
sending to a stopped assignment or releasing held queued messages remains a
separate choice; those actions do not resume a suspended native response.
Run `node tests/conversation-execution-browser.mjs` for the rendered synthetic
HTTP/SSE journey, separate from actual host and provider qualification. Unified's
integration owner selects, qualifies and releases this client.

## Finding settings

The persistent header **Settings** button, App options and **⌘,** / **Ctrl+,**
open the same Settings surface. Settings groups the existing editors under
AI connections, General, Connected apps, Computers & connections,
Appearance & notifications, Updates & repair, and Privacy & data. Search finds
those destinations by familiar terms without searching saved values or sending
anything to a provider. Existing page IDs, deep links, scopes and unsaved editor
state remain authoritative. Native links use `?settings` for the root or
`?settings=<page>` for an existing editor; they select no host and perform no
setting change. Cold and warm links share the existing chat LaunchQueue receiver;
warm Settings navigation keeps the current document, computer and unfinished
editors. Accepted entry navigation removes the query; a failed entry waits for an
explicit retry. Native adapters must deliver the allowed Settings URLs to that
same workspace. Native windows
omit browser-install instructions. `tests/settings-search-browser.mjs` checks desktop
and narrow navigation, focus, search and a real dirty editor using a synthetic
read-only host; it does not qualify an installed host or configuration changes.

Paired native apps place local preferences inside these same groups, using the
explicit [native Settings adapter](docs/native-window.md#shared-native-settings).
Settings uses the same floating dialog on wide windows and fills narrow windows,
without a parallel native form. The header and connected computer remain visible
while background controls are inactive. The
normal build also emits `native-settings.html` for the app's local bundle; it uses
the same Settings renderer and local controls when a workspace is unavailable,
without reading or caching host settings. Workspace connections and computer-use
access keep their different meanings. Connection address/token entry stays in
the native app's existing dialogs. `tests/native-settings-browser.mjs` checks
this paired presentation against synthetic owners; installed app qualification
also checks the actual local WebView and its native action boundaries.

## Applying a prepared update

**Settings → Updates & repair → Updates** presents the host-selected update target.
With no affected work, one click requests installation. Otherwise the dialog
offers **Update when idle**, **Cancel**, and **Suspend and update** only when the
host has qualified continuation for the affected work. Waiting blocks new work
while existing work finishes; closing the dialog does not cancel that intent.
**Cancel update** cancels only the exact unstarted wait, keeping drafts and held
input unchanged. An uncertain response is observed rather than resubmitted.

This bundled interface requires the paired host's `updates.updateAction`,
`updates.waitForIdle`, and `updates.cancelWait` contract. A paired native app may
own the combined local installation's primary maintenance controls through the
[version-3 presentation adapter](docs/native-window.md#version-3-one-local-maintenance-entry).
The web keeps channel/preferences, current failures, Details and the existing
restart choices. Remote and browser-only hosts retain their ordinary controls.
The presentation interface itself performs no desktop replacement and does not
establish native relaunch parity.
`node tests/update-action-browser.mjs` checks mounted Chromium interaction,
focus, keyboard repeat, narrow layout, and draft preservation with synthetic host
projections. Actual admission, continuation and installed updates belong to the
paired Unified qualification.

Update status describes the current installation and operation. The paired host’s
`updates.currentStatus` owns that outcome; the client does not infer a competing
headline from intermediate markers. A confirmed app receipt stays in **Advanced
details** while any remaining update stages continue. Earlier attempts
remain available through **View update log** and the diagnostic export; they do
not require a review or dismissal. A current problem keeps its explanation and
supported next action. Opening the log does not retry an update or change its
outcome. Updates move forward to the selected release. The previous-components
and previous-tool-version restore controls are no longer offered; installation
repair remains separate. Files still needed by active or resumable work stay kept.

## Suggested messages

On a host that supports Chat helpers, Settings → Chat & input provides a synced
**Suggested next messages** toggle (on by default), helper model selection
(**Auto** or a custom enabled connection/model), and an **Advanced** disclosure
for optional reasoning effort and custom suggestion instructions.

The composer displays a persistent lightbulb button beside dictation whenever
Chat helpers are configured. When automatic suggestions are enabled, an idle
chat with a completed assistant reply automatically requests one follow-up
suggestion shown as inline ghost text (`Tab` on desktop, `Space` on touch, or
tap the pill to accept; `Esc`/Backspace/Delete or `×` to dismiss). When
automatic suggestions are off, no background requests run, while the lightbulb
remains available for explicit on-demand clicks:

- **Blank composer:** Restores a previously dismissed suggestion for the current
  turn immediately from local cache, or generates one on demand if none exists.
- **Ghost suggestion visible:** Requests a different suggestion for this turn,
  passing previously declined suggestions from this turn as context.
- **Composer has user text:** Sends the draft (plus compact recent conversation
  context when in an existing chat) to the helper model on explicit click and
  shows the result in a non-destructive preview bar above the composer (`Tab` on
  desktop when not indenting a list, `Space` on touch, or **Use** to apply in
  one undoable edit with a one-tap **Undo** bar; `Esc` or `×` to dismiss; click
  the lightbulb again to try another variation from the original draft).
- **While generating:** The lightbulb pulses and clicking it cancels the
  in-flight request.

Private ghost suggestions, preview bars, and notices carry `data-private="true"`
and stay outside `visibleView()` and conversation state. Sending is always a
separate explicit user action.

Writing offers Automatic with its actual platform outcome, explicit **Send
message**, or **Start a new line**. Existing Automatic/newline preferences and
the conservative touch default are preserved. Explicit Send uses the same
guarded Enter handler; Shift+Enter continues writing and IME confirmation does
not send. The keyboard preference remains browser-local, separate from the
synced suggestion setting and from appearance profiles.

On desktop (fine-pointer) environments, loading or returning to an eligible chat
surface focuses the editable composer automatically when no other control owns
focus and no text is selected. Touch-only/coarse-pointer environments do not
automatically focus it. The mounted browser check
`node tests/transcript-suggestion-mounted-browser.mjs` uses synthetic action
responses and does not qualify a live provider, installed host, or LAN
deployment.

## Check and build

Native app windows reuse the same header through the small
[native presentation interface](docs/native-window.md). The native app keeps its
computer list and window controls; the web client supplies layout and a compact
computer-menu button. Ordinary browsers and PWAs keep their existing behavior.
`node tests/native-window-browser.mjs` checks the real header with a synthetic
native receiver; actual OS controls and installed apps are qualified by their
native owners.

```sh
npm test
npm run build
npm run test:artifact-assets
```

The build writes `dist/`. See [package.json](package.json) for focused checks and
[AGENTS.md](AGENTS.md) for source, test, and packaging guidance.

The registered browser checks (`tests/browser-checks.json`) run one at a time
under the supervisor that Unified uses for them in its nightly verification.
On Linux, after `npm run build` and with a Unified checkout at hand:

```sh
python3 tests/run-browser-checks.py \
  --supervisor /path/to/amplifier-unified/scripts/browser_check_runner.py \
  --leave-out "appearance-lifecycle=starts Unified's host" \
  --leave-out "settings-action-spacing=reads Unified's exported appearance rows"
```

`--only name,name` runs a few of them. The report is
`output/browser-checks/results.json`; a second run refuses to replace it.

## Unified delivery

This repository owns the browser source. Unified selects an exact accepted public
revision and production-input digest through its
[documented selection workflow](https://github.com/microsoft/amplifier-unified/blob/main/components/README.md#select-public-client-source).
It prepares that source, qualifies the client/server pairing and ships complete
built assets. Installing a released Unified wheel or source distribution does not
require Node or this checkout.

Author changes here first. A client source merge or release does not automatically
update Unified: carry intended changes through selection and release or make a
named integration handoff with exact revisions and pending work.

For interface and design work, use the pinned
[client vision](https://github.com/microsoft/amplifier-unified/blob/816c7a67dbafc20bfb28723dd317c71d3bd2bb28/docs/clients/VISION.md) and
[client development contract](https://github.com/microsoft/amplifier-unified/blob/816c7a67dbafc20bfb28723dd317c71d3bd2bb28/contracts/client-development.v1.md).

See [support](SUPPORT.md), [security reporting](SECURITY.md), and the [MIT license](LICENSE).


<!-- ecosystem-map:start -->
## Where this fits

The selected browser frontend for the current Amplifier Unified application.

Roles: Experience. Supports: Conversation.

![Ecosystem roles and component relationships](docs/ecosystem-map.svg)

[Product page](https://microsoft.github.io/amplifier-constellation/projects/amplifier-client-web/) · [Open the map](docs/ecosystem-map.svg) · [Map guide](https://github.com/microsoft/amplifier-constellation/blob/main/docs/ecosystem-maps.md)

<details>
<summary>The five shared building blocks</summary>

[![Experience, Conversation, Agent Instance, Connection and Tool](https://raw.githubusercontent.com/microsoft/amplifier-constellation/main/site/assets/art/building-blocks.png)](https://microsoft.github.io/amplifier-constellation/)

</details>

<!-- ecosystem-map:end -->

## Contributing

Most contributions require you to agree to a
Contributor License Agreement (CLA) declaring that you have the right to, and actually do, grant us
the rights to use your contribution. For details, visit [Contributor License Agreements](https://cla.opensource.microsoft.com).

When you submit a pull request, a CLA bot will automatically determine whether you need to provide
a CLA and decorate the PR appropriately (e.g., status check, comment). Simply follow the instructions
provided by the bot. You will only need to do this once across all repos using our CLA.

This project has adopted the [Microsoft Open Source Code of Conduct](https://opensource.microsoft.com/codeofconduct/).
For more information see the [Code of Conduct FAQ](https://opensource.microsoft.com/codeofconduct/faq/) or
contact [opencode@microsoft.com](mailto:opencode@microsoft.com) with any additional questions or comments.

## Trademarks

This project may contain trademarks or logos for projects, products, or services. Authorized use of Microsoft
trademarks or logos is subject to and must follow
[Microsoft's Trademark & Brand Guidelines](https://www.microsoft.com/legal/intellectualproperty/trademarks/usage/general).
Use of Microsoft trademarks or logos in modified versions of this project must not cause confusion or imply Microsoft sponsorship.
Any use of third-party trademarks or logos are subject to those third-party's policies.

## Shared models and queued messages

Chat pickers and Settings observe the same service-owned `modelCatalogs` map,
referenced by each connection's `sharedCatalogKey`. Opening a picker never probes
a provider. Only Settings offers an explicit model refresh; the last valid list
stays usable during refresh or a transient refresh failure. Selection, exact
model IDs, connection isolation and provider support remain explicit.

While work is active, **Send now** delivers to the existing work with its current
settings. **Send after this turn** submits a durable service-owned message for a
later turn, with that item's captured configuration. One collapsed queue line
sits at the end of the scrolling history. Each preview exposes Cancel, Edit and,
when available, Send now; expanded messages use the normal rich rendering.
Multiple items can be dragged or reordered with the same keyboard control used
elsewhere. Stop holds the queue until Resume; an idle-looking delegate wait does
not release it. Sending one held item leaves the others held.

Editing withdraws an item only when the service can atomically put its text,
quotes and attachments into this client's empty saved draft. A nonempty draft
keeps both drafts intact. Queue mutations carry the displayed revision; stale or
uncertain receipts do not cause automatic replays. Browser storage is not the
queue's persistence owner.

`tests/queued-messages-browser.mjs` mounts the production queue, composer, picker
and reorder controls with synthetic service receipts. Unified owns installed-host
queue/turn admission and paired browser qualification.

# Browser view adapter

The current browser uses [durable native access sessions](browser-session-persistence.md).
Its opaque HttpOnly cookie survives refresh and access-adapter/backend restarts
at the same origins within the eight-hour expiry, without replaying execution.
The earlier `51724ab` backend-only restart contract is retained as
[historical evidence](evidence/browser-native-restart-contract.log); that older
adapter still used an in-memory login map. Current live two-child browser
acceptance has its own [source and scope](native-responses-reasoning.md).
Current acceptance and exact source/package scope are tracked in
[validation status](VALIDATION_STATUS.md). Earlier 326-test and 264/63-test
checkpoints and rendered-view evidence are historical; they do not accept
current browser paint, layout, input or installed editor activation.

xMind has a local HTML view using the same conversation renderer and native API client as the VS Code extension. The webpage places workspaces and their sessions on the left, the conversation in the middle, and optional Files, Changes and Activity views on the right. The global toolbar identifies the current workspace and session and toggles either sidebar. Both dividers support dragging and keyboard resizing; their widths are remembered as non-secret appearance preferences. Provider, model and permission controls sit beside the composer. The terminal opens at the bottom of the right sidebar.

Open **Activity → Finished** to check a workspace search. The row shows
matches and files scanned. Ignored entries matched repository ignore
rules. Skipped entries could not be searched. On macOS and Linux, a
partial result also gives the recorded limit when available. Narrow the
directory or use a more specific search before relying on a reference
count. The activity row omits the search string and matching source.

If an open tab retains a session from a replaced web owner, it reconnects
through the existing local session flow and restores its workspace and
conversation. The draft stays in the composer. No failed command or message
is resent automatically; review the draft and press Send after reconnection.
[Recovery validation](evidence/browser-owner-session-recovery-20261029.json).

### Start another conversation

Type `/ne` in the browser or VS Code and select `/new` with Tab, Enter
or a click. Selection only fills the composer. Press Enter again or choose
**Create →** to start a conversation in the current workspace. No model
request is made. A running turn in the old conversation can continue.
Remove attachments first. To give the new conversation a title, rename it
after creation. If the creation response is lost, check the conversation
list before trying again.

### Stopping a run with queued prompts

**Stop** requests cancellation of the selected run. A queued prompt may
start as soon as that run stops. To prevent a follow-up from running,
use **Cancel** beside that prompt first and wait for confirmation.
If the prompt already started, use **Inspect run** to check its progress
and stop that run separately. Stopping cannot undo completed changes.

If you see **Stop was not confirmed**, open **Activity** and check the
selected run. A lost reply can mean the runtime already stopped it.
xMind checks for updated status without sending another Stop. If the same
run is still active, you can try Stop again. If a queued prompt took its
place, the Stop button now applies to that new run.

After a failed turn, xMind holds the prompts that were waiting for it.
Review the earlier results, cancel any obsolete prompt and edit the
cancelled text if needed. Reattach files before sending it again.

### When a prompt cannot start

**Queue full** means xMind rejected the follow-up before saving it.
Wait for space or cancel an unwanted queued prompt. **Workspace busy**
means the runtime could not start a new run. Both leave the text in the
composer. When capacity returns, use Send or Queue to try again.

If the button says **Check run** or **Check queue**, xMind could not
confirm whether the request was saved. Use the button to look up the
original request before editing the draft. This lookup cannot start work.

If another client already started a queued prompt, **Check queue** opens
the run that claimed it. The recent inbox holds up to 128 entries.
For an older claim, a compatible backend can look up that specific entry.
If xMind cannot match the saved prompt, files and workspace to the run,
it keeps the draft and leaves the check available.

### Unsent text during a browser reload

The active composer can transfer a plain text draft across a full reload.
On page exit, the browser may put one draft of up to 262,144 characters
in this tab's session storage with the workspace, session and time.
The next xMind page removes the entry before connecting. It restores the
text only on a reload within 60 seconds, in the same workspace and
conversation, with an empty composer. It never presses Send or Queue.
The time limit controls restoration. If the next page cannot load, the
entry can remain in tab storage until xMind loads again or the tab's
session ends. Keep credentials in Settings.

Drafts in other conversations stay in memory. Finish changing conversations
before refreshing. Attached files and drafts with attachments do not transfer.

If you refresh while Send or Queue is waiting for a reply, xMind can restore
the unchanged text with **Check run** or **Check queue** once the browser
has saved the request ID and started sending. The same limits apply when
refreshing during a check. Pending submissions without a saved ID and
drafts edited during submission do not transfer.
The ID travels with the draft in a separate tab storage entry. Check uses
the saved receipt to look up the original submission. If the receipt is
unavailable, inspect history before editing the prompt or submitting again.
An invalid lookup ID discards the handoff.
If storage is unavailable, copy unsent work before reloading.

On Windows, the embedded web server adds an xMind icon to the notification
area (possibly inside the tray overflow). Clicking or right-clicking the icon
opens its menu: **Open web UI**, **Open workspace**, and **Quit this xMind
server...**. Opening the browser requires choosing **Open web UI**. Quitting asks for confirmation
and stops that server through its existing shutdown path. Each web owner has
one icon; CLI clients and workers do not add more icons. The icon is removed
when its owner exits and is restored after Explorer restarts. Startup output
reports `windows_tray: true` when Windows accepts the notification icon.
Tray support is compiled only on Windows; other OS build paths are unchanged.
[Validation scope](evidence/windows-tray-20261029.json).

Response tables scroll horizontally inside their message rather than squeezing
headers or breaking inline code identifiers. Focus a table and use the arrow
keys, or scroll it with the pointer/touch controls. This shared-renderer change
has live webpage validation at desktop and mobile widths and is included in
installed VS Code package 0.1.41. Actual editor pane activation remains separate.
[Current scope and captures](evidence/table-readability-20261019.json),
[installed package evidence](evidence/coding-package-0.1.39-20261019.json).

The current development page also replaces the previous run's status as soon
as the newly selected run is presented. This prevents a completed label from
lingering while a new run starts. The shared renderer fix passes 429 extension
and 147 browser tests locally and on hosted CI. The test webpage and installed
0.1.41 extension now share the fix. Actual browser-agent diagnostics and conversation
reload are verified separately from renderer fixtures.
[Current browser and installed runtime evidence](evidence/coding-package-0.1.40-20261019.json).
[Installed shared renderer and preservation](evidence/coding-package-0.1.41-20261019.json).

The local page connects automatically through the owning xMind process; it has no Connect, Disconnect, Refresh or server-token controls. FastAPI runs inside that process's embedded xlang3 runtime and calls the bound native request router directly. Other workspace owners use standard xlang3 SDK IPC. Native admission enrolls and renews the durable HttpOnly browser session without exposing a launch credential to JavaScript. A failed reconnect retains the conversation. Team and remote authentication belong to private Nexus.

When the local view is launched with the trusted `.config/providers.yaml`, it
imports configured provider entries into the selected or added workspace
profile, merging new entries while preserving existing saved settings and
encrypted credentials. Import performs no provider request, and key values
never pass through the browser.

A profile with a blank `model` is key-only: the backend can discover models
with its encrypted saved key, but a model must be selected before the agent
can run. The sidebar receives the public profile/model list and uses the
selected profile on subsequent requests; it never needs or receives the raw
provider key.

The C++ server owns execution, tools, graphs, permissions, providers and history. SQLite I/O remains in embedded xlang3. FastAPI runs in the main xMind process, serves validated view-asset snapshots and calls bound C++ handlers. Other local xMind owners are reached through standard xlang3 IPC. The SDK adapter submits each request once and observes its captured native job; long verification does not block an SDK call. Closing an event response releases its backend admission slot. Managed retirement drains outstanding replies before shutting down. A page reload loads a complete new snapshot from its configured asset directory without restarting the adapter or losing its authenticated sessions. Boundary, route, size and CSP restrictions still apply; a rejected bundle does not revoke backend access. Closing the view does not cancel execution. This is a local HTTP transport. Team deployment, WebRTC and the standalone Electron IDE belong to private Nexus.

The top bar identifies the current workspace. Its name or gear opens Workspace
Settings, where the user switches workspace, creates one from an existing first
folder, or adds another folder to the current workspace. The left side shows
the selected workspace's files and previews. Runs start in that
selected profile and execute in the xMind backend process. The file list and preview are
read-only native workspace-handle reads; directory links and Git metadata are
omitted, and backend-private `.config` and `.agentflow` paths remain denied.
Git status plus working-tree, branch and committed diffs use native Git data
scoped to that selected profile; patch text is displayed as text in the
workspace review area. Conversation history and approvals stay with the
middle chat, while live tool and file activity appears in the right sidebar;
provider and discovered-model selection stay below the composer. Agent edits still appear as approval
proposals, and full editor, multi-file diff and recovery workflows remain open
xMind implementation work.

## Workspace selection

### Multi-folder workspace target

A workspace is a native-owned group of folders, not one folder profile. The
user creates a workspace by choosing its first existing folder; **Add folder**
then attaches another folder to that same workspace. The workspace selector
switches between these groups, while the workspace canvas shows and lets the
user manage their member folders. It must not create a new workspace whenever
an additional folder is attached.

Every member folder is canonicalized and opened by the native host. The user
explicitly grants each folder by adding it. Tool paths identify a member folder
and a relative path, so equal relative paths in different folders stay
unambiguous. A run captures the workspace membership revision at admission;
adding or removing a folder cannot retarget work that is already running.
Process working directories and language-server roots are selected from that
same captured membership. File reads, edits, Git operations, skills,
instructions, and process execution must enforce the corresponding opened
folder handle and approval boundary.

The local browser now implements membership creation and read-only browsing:
**New workspace** chooses the primary folder, **Add folder** attaches another
folder to the same workspace, and each member is shown in its own file tree.
Folder reads use the member folder ID and native handle identity. Native agent
reads, edits, patches and processes use the admitted member-folder snapshot;
Git and language-server requests can select a member by folder ID. An omitted
folder ID defaults to the primary folder. See the [multi-folder contract](native-multi-folder-workspaces.md)
for supported forms, authority checks and remaining rendered acceptance. VS Code can add
another folder from its opened workspace through **xMind: Add Opened Folder to
Workspace**; this does not create a `.code-workspace` file or change the primary
root. The CLI uses one primary `--workspace` root and can initialize its
workspace, inspect its members and attach additional folders through the shared
native membership registry.

### Current multi-folder integration and remaining gaps

The browser shows its active local profile, offers a selector for other local
profiles and provides **New workspace** for an existing folder. The selected
folder becomes that workspace's primary folder; **Add folder** adds more
folders while keeping the selected workspace and session. The browser canvas
can preview files from each attached folder. In the profile-aware local backend,
single-agent file reads, listings, searches and globs can select an attached
folder by ID; ordinary root runs capture the membership revision and child
agents reuse that snapshot. Direct graph read nodes and graph-agent children
use the membership captured when the graph run is admitted. Editing, creation,
patches, processes, Git and language-server requests can target an admitted
member folder; omitting its ID defaults to the primary folder. Actual browser
coding has edited an attached Vue project and completed its production build.
See the [membership contract](native-multi-folder-workspaces.md) and
[installed attached-folder coding evidence](evidence/rendered-coding-0.1.35-20261019.json)
for the distinct native and rendered scopes. The CLI can initialize a workspace
from one folder and attach more folders to it. Unlike VS Code,
a browser tab has no opened-folder context. On the profile-aware `xmind view`
host, the selector is populated from the native protected profile
catalogue and displays the workspace name and root; **New workspace** is
enabled when that host supports creation. When VS Code opens the browser
for its single-folder `serve` backend, the adapter reads the authenticated
workspace and exposes it as a fixed one-item selector. That keeps the opened
folder attached to the browser without pretending that this backend can add or
switch local profiles.

Workspace selection must be owned by the native host. The browser sends an
opaque workspace selection for switching and a user-entered folder path for
workspace creation. The host resolves and canonicalizes both on the native side,
checks them against its protected profile-storage boundary, and binds the view
to a workspace-specific backend and profile before exposing sessions or
admitting work. A workspace change must refresh the view's session,
run, model and workflow observations against the new authority; it must not
retarget an already admitted run. A browser directory picker cannot grant the
server access to the browser user's local files. For a Nexus connection, choices
must come from server-authorized workspaces, not the client machine. `xmind
workspaces` and the local view API enumerate valid profiles under the protected
profile root. The native host validates each DPAPI record, workspace identity
and storage boundary; missing or damaged profiles are omitted. **New workspace**
accepts one absolute local or UNC folder path over the same-origin browser
session. The native host opens and canonicalizes the existing directory,
rejects inaccessible roots and overlap with private profile storage, creates or
reuses its protected local profile, then rotates the browser's HttpOnly
credential onto that workspace. Workspace creation and profile switching are only
available through the view adapter, which keeps the rotated credential out of
page JavaScript. The local web UI cannot browse the client's filesystem; the
submitted path refers to the machine running the native host. Selecting a
profile attaches its own backend and reloads that profile's sessions, runs,
models and graphs.
The VS Code view remains bound to its original workspace, and runs already
admitted on either backend stay there. Native two-profile switching and stale
credential rejection pass the local-view contract; browser selection,
workspace creation routing and cookie rotation pass the webpage contract.

## Start

The main `xmind.exe` backend hosts FastAPI through embedded xlang3. Python
calls the bound native request handlers directly. Requests for another local
workspace use standard xlang3 IPC and captured native SDK objects. The browser
uses one loopback origin. Node.js is used for frontend builds, the required
VS Code extension adapter and independent test peers.

The VS Code command **xMind: Open Browser View** launches `xmind web` for the
selected managed profile and opens its credential-free URL. The runtime must
bundle the web libraries; prepublish and browser startup verify their manifest.
Installing this updated extension and invoking the command in a rendered IDE
still requires separate package acceptance.

For a development build, keep libraries inside xMind and install them with its
embedded installer. The SDK supplies the compatible native Pydantic wheel:

```powershell
$xmindRuntime='D:\CantorAI2026\xMind\.agentflow\xmind-web-runtime'
$xmindPackages='D:\CantorAI2026\xMind\.agentflow\web-python\site-packages'
& "$xmindRuntime\xmind.exe" pip --isolated install --only-binary=:all: --no-compile --no-input --find-links "$xmindRuntime\wheels" --target $xmindPackages -r views/browser/requirements-web.txt
node views/browser/build.mjs .agentflow/xmind-web-assets
& "$xmindRuntime\xmind.exe" web --workspace D:\path\to\project --assets D:\CantorAI2026\xMind\.agentflow\xmind-web-assets --packages $xmindPackages
```

Release staging copies those verified source libraries into the native runtime's
`modules` directory with `--web-library-source DIR`; a bundled runtime needs no
`--packages` argument. The FastAPI adapter source is `views/browser/xmind_web.py`.
No separate Python interpreter or Node HTTP host is started.

`Tools/start-browser.ps1` provides the same native launch with `-Workspace`,
`-RuntimeDirectory`, `-Assets`, optional `-Packages`, `-ProfileRoot`,
`-ProviderConfig` and `-McpConfig` parameters. Configuration is explicit and
native-owned. Omitted configuration keeps the recorded profile settings.
Use `--upgrade-backend` (or `-UpgradeBackend`) to apply a changed runtime or web
configuration through native quiescence, retirement and replacement. Busy or
uncertain work is preserved. The public port remains stable across a completed
managed handoff. Closing the launch command or page leaves native work alive.

The page automatically enrolls or restores its HttpOnly, SameSite=Strict native
session. A stale cookie after an owned restart is renewed without requesting a
server token or provider key. Workspace changes rotate that cookie. Native
C++ remains responsible for identity, permissions, execution and persistence.
The ASGI layer handles bounded HTTP requests, route/query admission, static
assets, security headers and incremental event delivery. Disconnecting a reader
closes its observation without replaying or cancelling the admitted work.

The previous launcher and acceptance narrative is retained in the
[2026-10-28 checkpoint archive](development-checkpoints-20261028.md).

## Historical browser checkpoint

The real browser completed the trusted `read.repository.file` graph with human input `{"path":"README.md"}`. Reload and reconnect restored completed run `8a164a082bb81d5ecd39853c5f979b0d`, its history and selected workflow. No model response or token usage was fabricated.

- Browser controller and connection/resize tests: 10 passed, zero failures/skips, including network abort/immediate retry and restoring the view independently of slow provider discovery.
- Shared extension tests: 63 passed, zero failures/skips.
- Native browser contract: real native graph/file execution, human pause/input, authentication/origin/route boundaries, disconnect without cancellation, reconnect without replay and two view adapters observing the same history/model catalogue passed. Clipboard/navigation in this contract are explicit host fixtures.
- VSIX packaging and verification: required access/renderer/license assets and shared-backend command present, private launch state excluded. An initial package attempt failed because repository metadata was missing; the metadata was corrected before successful packaging.
- Native runtime used the previously validated build from checkpoint `67de5b16a8732477606957cb52736df06f078f16`; no native source changed in this browser checkpoint.

Desktop and Settings screenshots: [desktop](evidence/browser-native-desktop.png), [Settings](evidence/browser-native-settings.png). Test output is preserved in `doc/evidence/browser-*.log`. The Windows CI workflow runs browser validation after building the native server.

Actual browser acceptance covered Cancel with and without an existing connection, the SVG controls and pointer dragging from 420 to 572 pixels at a desktop viewport. Temporary viewport testing was reset afterward. Live response output and metrics were observed after the user's own provider enrollment. Private browser screenshots remain in the ignored preview directory rather than the public evidence set.

At that historical checkpoint, repeated development reconnect prompts came from restarting the access adapter to load UI changes. Validated asset reload then removed that cause for UI refreshes. The later durable-session checkpoint also preserves login across same-origin adapter/backend restarts. Expiry, authority rotation and explicit Disconnect still revoke access. Reconnect cancellation aborts in-flight requests and permits an immediate new attempt; stale cleanup cannot unlock or overwrite a newer attempt. Provider model discovery is asynchronous after native state restoration.

2026-10-16 live webpage coding acceptance: the browser UI reviewed and approved
a one-file `HomeView.vue` change in TestProj, then ran the Vite production build
through xMind's native process tool (37 modules, exit 0). The browser reused
the configured OpenAI profile without asking for a key or server token. During
the separate rendered-page check, the frontend served successfully but the
TestProj API on port 8000 was unavailable, so catalog stats and results did not
load. See the [sanitized record](evidence/xmind-webpage-live-coding-20261016.json).

The current workspace pane supports operation comparison, not a complete file
explorer/editor. Actual IDE invocation of the shared browser command and broad
frontier-provider coverage remain outstanding. Remote/team view policy belongs
to private Nexus.

## Development commands and browser checks

On macOS and Linux, add `--web-commands approved` to the embedded web launch for a trusted project. Use `--workspace-edits approved` to enable separate edit proposals. The default web provider for either option is CantorServe at `https://serve.cantorai.com/v1`. Select a saved provider and model in the composer. HTTP 429 with `insufficient_quota` requires a provider quota change. A successful local command does not establish provider availability.

The agent can inspect files, propose literal command arguments, review output and request a development server. Review the executable, arguments and working directory before approval. Scripts execute as the local user and can access files outside the project. Bind servers to 127.0.0.1 and avoid serving directories with secrets. The server address is a loopback probe target. It does not restrict a program's own network bindings.

When the command capability is enabled, a configured chat also accepts these local controls without a model request. Use double quotes for arguments containing spaces. Shell operators have no special meaning.

```text
/server start 5173 / npm run dev -- --host 127.0.0.1 --port 5173
/server status 5173 /about
/server restart 5173
/server stop 5173
```

The example assumes a project with a compatible dev script. Start and restart require approval. Status checks a plain path without a query or fragment and remembers that path for subsequent checks. A successful HTTP 2xx response produces a link. Redirects are not followed. A job belongs to one conversation and has an eight-hour limit. Stop jobs before replacing the backend. The runtime does not resume old processes on startup.

For the optional browser check, install Microsoft Edge and place a trusted copy of `Tools/browser-check.mjs` with `playwright-core` (tested with 1.66.0) in the runtime installation outside the project. Set `XMIND_BROWSER_NODE` and `XMIND_BROWSER_PEER` to absolute paths for Node and the peer before launching xMind. Each check needs its own MCP approval and uses a fresh headless Edge context with no personal browser session. It restricts page requests to same-origin GETs, blocks WebSockets and service workers, and reports visible text and page errors. Never enter passwords or sensitive data. Arguments and outcomes are recorded in the local history and can be sent to the configured model.

```text
/server check 5173 "Expected text" "Button label"
/server input 5173 "Field placeholder" "Sample item" "Sample item"
```

Check optionally clicks the second text argument before looking for the first. Input fills the field, presses Enter and looks for the expected text. Both use the current verified page for the session's server.

Windows uses registered process profiles. For a local HTTP service, include `background`, `persistent`, `server_port` and optionally `server_path` with `run_process`. Review the HTTP target during approval. Use `wait_process` with a short timeout for a status check, then `stop_process` to retire the job. Restart by submitting the original command again. The POSIX chat shortcuts do not apply to this execution owner.

## Using a browser from a coding session

Open a conversation and choose **Settings → Browser use**. Up to eight conversations can connect to distinct browser instances. Each conversation controls one selected tab at a time. Commands are serialized.

* **Managed browser** starts Edge or Chrome with a separate xMind profile. Leave **Remember logins** unchecked for a temporary profile. Select **Run without a window** for headless use. Use **Close managed browser** before stopping xMind so the runtime can clean up the temporary profile.
* **Existing browser** requires an Edge or Chrome instance already offering a local DevTools port. Enter the port, choose **Find tabs**, select the test page and click **Use selected tab**. Discovery alone leaves the agent disconnected. Disconnecting leaves the browser running. To try this with a dedicated window, start a visible managed browser and choose **Leave open and detach**, then select **Existing browser** and use the displayed port.

Use a dedicated test profile. Local debugging grants broad access to other software on the same computer. Keep the endpoint on loopback. Close the separate browser when finished. xMind does not enable debugging on a personal profile.

Try asking “Open https://example.org/ in the connected tab and tell me the heading.” The native MCP tool supports navigation, web searches (Google by default, with Bing selectable before connection), visible page text and numbered controls, clicks, text entry and Enter. Review the action before approving. Page text may be sent to the configured model and stored in conversation history. Never use sensitive test data. **Preview tab** displays a screenshot locally in Settings. Switching tabs invalidates pending actions for the prior selection.

The browser tool requires an execution-enabled coding session with web commands enabled on macOS and Linux. It uses native C++ and the Chrome DevTools Protocol. The optional development-server check described above is independent.

### Browser actions and limits

- **Check a page against code.** On macOS and Linux, ask xMind to inspect the relevant source before opening the page. For example, “Read src/progress.js, check the counter in the shared tab and verify the calculation.” Once the model uses the browser in that turn, xMind limits direct file reads and edits to files already observed in the turn or a recognized source target from your request. For the rest of that turn, xMind can continue using browser tools, update its plan and work with those files. Review proposed edits carefully. To run tests, start a server, create a file, use desktop controls or inspect other files, send a follow-up with your own instructions. For example, “Run the counter tests now.”
- **Continue in a new turn.** The macOS and Linux direct agent keeps the original conversation and tool results in the local journal. In later model requests it withholds prior browser results and replaces replies and actions that followed the observation in that turn with a notice. This also applies to direct page reads and supported page comparisons. Your prompts and earlier actions can still appear in model history. Ask for a fresh snapshot when a follow-up depends on a page fact.
- **Inspect a page.** Request a snapshot for visible text, headings, code blocks and stable control indices. The same element keeps its number when siblings move. Read a fresh snapshot after navigation or a stale-control error. The snapshot includes accessible same-origin frames and open shadow roots. Wait for visible text when needed. Waits retry reads only.

  Snapshot excerpts skip unrendered heading and code roots. Open shadow trees use a bounded scan of rendered text, skipping scripts, styles and editable text. When an editor changes after inspection, refresh the snapshot before typing. Excerpts can omit text, especially in long pages or custom controls. Visible content, labels, screenshots and site-provided names can include personal information. Use a dedicated test page and profile.
- **Compare source and a live page.** On the POSIX direct agent, share a tab and try “Compare the heading in public/index.html with the heading at http://127.0.0.1:5173/ in the attached browser. No commands or edits.” This read-only form accepts a single explicit workspace source and a plain HTTP(S) URL. Check the destination before approving navigation and the subsequent snapshot. The file read covers up to 200 lines and 4,608 bytes. If the relevant source falls outside that excerpt, inspect the missing lines separately. The comparison answer has no access to further tools.
- **Inspect accessibility.** Ask for accessible names or screen reader roles. The accessibility action returns up to 100 named nodes and unnamed controls combined in tree order. An empty name on a control means the browser reported no name. For inputs, textareas and dropdowns, the ordinary snapshot separates label text from placeholders, fallback hints, choices and the selected option. An empty label means no label was observed by the snapshot. Use accessibility to verify the computed name. A truncated result cannot establish that other controls are absent. Editable fields omit descendant text, but visible page content and names can still be sensitive.

  On the POSIX agent, a direct browser-only read such as “Use the browser only. Open https://example.org/ and report the accessible names of the form controls.” requests navigation and accessibility separately through the usual approvals. A model retry reuses the observation.
- **Interact.** Click, hover, scroll, drag between two visible controls, type text and send navigation keys. Ask for the resulting page state to verify an effect. A dispatched event by itself does not prove the application accepted a change. Dialogs can be inspected, accepted or dismissed. Mobile mode changes viewport and touch settings. Desktop restores them.

  Before typing, xMind compares the field value or rendered editor text with the last snapshot. It also checks focus and the replacement selection where the browser exposes it. If a draft or selection changed, inspect the page again and confirm the intended edit. Draft comparisons stay in the browser's isolated world. Fields longer than 65,536 UTF-16 code units require manual input. These checks cannot prevent a change between the last observation and input dispatch.
- **Select an option.** Read a snapshot and use `select(index,text)` with the exact label of an enabled option in a single-selection dropdown. The snapshot lists up to 50 choices. Refresh it after a change. Duplicate labels and stale options are rejected.
- **Navigate.** Back and forward are limited to HTTP(S) history entries. Reload refreshes the current page. Managed mode also permits listing, creating, switching and closing tabs. Keep the last tab open until you close the browser through Settings.
- **Read the selected page.** Try “Use only the attached tab. Read the current page and tell me its heading and the build status.” For a simple browser-only read on the POSIX agent, Default access requests a single snapshot. xMind removes all tools while the model answers from that observation. Disconnect cancels pending approval and leaves an existing browser open. Mixed requests still use normal planning.
- **Review a changed result.** If a link changes before the click, xMind discards its old index. During an explicit search it may request one more snapshot of the listing and propose a fresh click for review. It stops if the result changes again or if the first click might already have run.
- **Read in a new tab.** In managed mode, try “Use the browser only. Open http://127.0.0.1:5173/ in a new tab and report the page heading.” Review tab creation, navigation and the page snapshot separately. Each approved tab change replaces the previous selection. Selecting a different tab in Settings during a pending browser-only request stops that request. In existing-browser mode, select the desired tab yourself before asking for a read.
- **Search and read a result.** Select the search engine in Browser use. For example, ask “Use the browser only. Search for MDN Array map, open the first MDN result and read the page. Give its heading and one fact. Cite only a URL you actually observed.” The POSIX agent recognizes a limited set of literal English requests. In Default mode, review the search, listing snapshot, selected click and destination snapshot separately. The model can select one visible result. Hidden links and snippets cannot verify a destination. If a search returns no visible results, review the page in a window. If human verification is required, complete it yourself and reselect the tab before making a new request.
- **Share search result links.** On a supported search listing, approving a snapshot with `"cite":true` can share eligible direct HTTPS result URLs with your model provider and save them in history. Ordinary snapshots omit the link targets. Display text can be shortened. Missing targets should be reported as unavailable. A result link does not verify the destination page.
- **Follow a result redirect.** Approving `read_result` with a listed index and `"cite":true` opens that one HTTPS result in the shared tab, reads its eligible destination URL and a short excerpt, then attempts to return to the same listing. Review the refreshed indices before opening another result. The observed destination is separate from a verified canonical citation.
- **Review a citation.** The destination snapshot can carry `"cite":true` when the request asks for a source. Approving this can share a URL path with the model and save it in history. Decline if the path is private. The URL must match the clicked HTTPS link, the destination and its canonical link. Queries, fragments, credential-bearing links and common local or sensitive paths are excluded. Redirects or missing canonical links can leave the source URL unavailable.
- **Review a redirect.** After navigate or search, xMind checks the top-level page against the requested scheme, host and port. If the destination changes origin, xMind releases the tab and discards the action result. Inspect the destination, then use Settings → Browser use → Use selected tab and send a new request if you trust it. The browser can still load a redirect. This check covers action boundaries and ends on click, Enter, history traversal or tab selection.
- **Diagnose.** Console and network show up to 40 recent events on the attached tab. Network entries show resource type and response status or failure. Console entries show severity and argument count or exception location. Raw URLs, exception descriptions and console arguments are excluded from these diagnostics. Page snapshots can still contain sensitive content. Use a test account.
- **Transfer files.** Stage one file of up to 512 KiB in Settings. Approve upload to a specific file input. The agent cannot choose arbitrary local paths through this tool. Managed downloads use the folder shown under Browser use. Ask for downloads to check their progress. Do not open untrusted downloads.
- **Read a PDF.** Open a text PDF in the selected tab. On macOS the reader uses PDFKit for same-origin PDFs up to 8 MiB, with a 50-page and 12,000-byte excerpt limit. Other platforms depend on text exposed by the PDF viewer's accessibility tree. Image-only pages need separate OCR.
- **Analyze a screenshot.** Local Preview stays in Settings. To share an image, enable screenshot sharing before connecting and approve a screenshot action. The macOS/Linux chat agent attaches the JPEG to the next Chat Completions request. The image is not saved in the MCP receipt. Use a model that accepts image input.

For the optional real Edge regression test, build the CMake target `xmind_browser_edge_contract` and run its executable on a host with Edge installed. It serves a local in-memory test page and starts temporary headless browsers. The default `native_browser_session_contract` uses a mock endpoint and checks connection and session boundaries.

## Share a failed provider request

Open **Selected run failed**, expand **Recorded provider diagnostics**
and review the preview. **Copy diagnostics** copies that preview. It
includes the HTTP status and, when verified, the finish time in UTC,
duration in milliseconds, known error fields and the provider request
ID. It excludes prompt text, paths, tool output and credentials. The
button does not send anything or retry the request. If a clipboard
permission is denied, select the preview and copy it manually.

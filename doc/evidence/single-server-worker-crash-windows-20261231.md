# Worker exit during a command on Windows

## Scope

The x64 Release package at `09d3cb08` ran as a portable, isolated server
using process-code workers. Its executable SHA-256 was
`465c2ed40c9f434e70d44bb58b585279e06be9e20e817685e0f12b9840b93366`.
The packaged chat renderer matched the source at
`448aa89be77242081c8fb30580c45b7842c35aa8d6f4d1ae268bb43b31349d77`.
Both manifests verified all 1,730 files.

The opt-in test binaries are separate from the product. The scripted
loopback provider returns one command call, then a text response for an
independent session. The isolated command profile permits a marker writer
that records its PID once and waits. No live model, billing, user project
or external command target was involved. These checks exercised the native
interactive client, IPC, the packaged worker and a connected Edge tab.

## What failed first

* The original execution and the first instantaneous handle check both
  reported `dispatch_error` when the test terminated the worker. Windows
  can disconnect IPC before signalling the process handle. The executor now
  allows up to 250 ms within the existing deadline for an exit signal on a
  missing reply, before requesting shutdown. It preserves cancellation,
  deadline and recorded model failure reasons.
* Reopening the fixture with a different random provider port failed the
  saved route check. The test provider now accepts its prior loopback port.
  The product's route check remains intact.
* The next fresh run, `73b8c5ad905127a7a33955e7f941c6ca`, recorded
  `worker_exit`. Edge displayed the failure and review controls. After review,
  the detail card said the hold was released while the heading still requested
  review. The heading and card now use the same validated interruption receipt.
  The saved operation matched byte for byte after upgrade. On reopening, Edge
  displayed the prior review and the cancelled command together.

## Fresh verification

1. Server PID 26700, generation `1798773014612263100`, accepted the first
   session. After the fourth marker across four distinct crash runs appeared,
   the harness verified the image, parent, process identity and worker role
   before terminating only worker PID 40300. Command PID 41260 stopped within
   five seconds. The receipt recorded cancellation, 407 ms elapsed, retirement
   of the process tree and complete, empty stdout and stderr.
2. Run `8e9e91f2dbcefeb0ba664b740fb7d4a0` failed with `worker_exit`.
   Its worker lease was retired with zero uncertain model dispatches. Command
   `525c3a59b668fcef8bb3e8e12664b715` stayed uncertain pending inspection.
3. While that hold was active, a second session completed run
   `edae835b3faee6f3a34b94044bb78faf` using worker PID 43344. The provider
   recorded exactly two calls and exited successfully. The server status was
   byte-identical before and after. The command created only one new marker.
4. Edge showed the worker exit, the uncertain command and the review warning.
   After inspection and owner acknowledgement, the heading immediately changed
   from “review needed” to “reviewed” without a refresh. The card still showed
   cancellation. The CLI confirmed a recorded review, a failed operation and
   a failed run. No action was repeated. The isolated owner was retired and
   discovery returned offline.

The worker crash and [separate owner crash](single-server-interrupted-command-windows-20261231.md)
checks cover distinct failure modes. Installed service recovery, queued work
and pending approvals after a restart require separate validation.

## Regression checks

The incremental x64 Release build succeeded. All 96 native registrations
matched the generated CTest inventory and passed serially in 159.57 seconds.
The before and after inventories of 7,707 inputs and binaries matched, with
SHA-256 `8bff72ece9911c49ad79c5f9a47230e5104c8bcfe93183afc202484147509518`.
The remaining 101 registrations require Node and were excluded by request.
The additional renderer test assertions were not executed. The live Edge
checks above cover the review transition and the retained history.

The executable contained ten matching icon frames from 16 to 256 pixels.
At 16, 20, 24, 32, 40 and 48 pixels every opaque pixel matched the
light and dark previews. The 16-pixel top left corner had alpha 6/255.
All other sampled top left corners were transparent. The existing tray
and desktop server stayed running throughout.

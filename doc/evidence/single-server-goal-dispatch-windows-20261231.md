# Preventing dispatch after a goal revision

An earlier revision already prevented a late result from satisfying the
current goal. That check did not prevent the old branch from claiming an
approved operation between the goal change and delivery of cancellation.
The native regression test holds the branches in that interval. There is
no sleep or live provider involved.

The first fixture hit the workspace resource lock because a second branch
still had an executing operation. The test now records that operation's
result after the goal changes and before trying to claim the earlier
approval. This both checks that the receipt survives and frees the resource.
On the old implementation the claim succeeded. The assertion expecting
`GoalSuperseded` failed with `Expected rejection was missing`.

The repository now reads the saved goal revision inside the transaction
granting work. This includes operation proposal, approval and claim,
activation of queued children, worker dispatch and model starts. The
invocation mapping resolves nested graphs to their top-level owner.
Cancellation, denial and result recording stay available after revision.
This ordering prevents new authorizations after the revision commits.
It cannot undo an effect dispatched before the commit.

The final goal contract verified three cases.

* One running branch recorded a successful receipt after the goal changed.
  The sibling could neither propose an operation, approve pending work nor
  claim its earlier approval. Failed requests left no new proposal or state
  change. Denial and cancellation succeeded.
* A graph agent reserved a model call before the change. The repository
  refused to start that call or its queued sibling. The reservation remained
  counted, with a closing event that reported `was_started=false`. No
  model-start event appeared. Both branches and the owner drained.
* A nested graph used a catalogue loaded after database reopen.
  Its running leaf could not claim an approval from the previous top-level
  goal revision. The leaf, nested graph and outer graph could retire.

This exercises real repository transactions and synthetic task states. It
does not demonstrate a provider stopping an already transmitted request
or a live model proposing tasks and reviewing evidence.

## Windows x64 Release

At `747a3081` the operation and goal contracts passed in 2.24 s.
All 96 native Windows tests passed serially in 159.47 s. The 101
Node-dependent registrations remained excluded by request. All 7,734
paths and hashes matched before and after the run. Inventory SHA-256
was `21ddcff0d68ccbc635400347bcaeeacf45f9a5b28e104c0febfb39c4c3f40b1f`.
MSVC reported C4456, C4458 and C4819 warnings. The package matched
all 1,730 manifest entries and ten icon frames. The executable SHA-256
was `c4731d7c9de88dc8893bc46280ede8aa6d2bbcb9d46941710ce1f51215e8c418`.
The packaged application stayed closed.

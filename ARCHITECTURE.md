# Branchloom architecture

Branchloom helps people connect a need to existing work, add one contribution and hand it on. **GitHub holds the shared project history.** A browser draft belongs to its author until shared. The [experiment](EXPERIMENT.md) asks whether the next person can continue without the chat.

## Where people go

| Entry | Responsibility | Access and data |
| --- | --- | --- |
| [Welcome](https://www.branchloom.org/), About and How it works | GitHub Pages offers a local reading preference, an editable recipe download, practice cards, volunteer shifts and an illustrated walkthrough. | Static content with a deferred session check. No GitHub API, sign-in redirect or model call on arrival. |
| [Request a feature](https://www.branchloom.org/#welcome/request) | GitHub AI guides a short feedback contribution pinned to public Branchloom. | Sign-in checks AI access. Asking calls the guide. Explicit approval saves a commit on a new contribution branch in the visitor’s public fork or the owner’s repository. |
| [Simple issue](https://www.branchloom.org/#welcome/issue) | Optional public discussion without a guide or fork. | Review sends the typed title and fixed page context to GitHub in a URL. The visitor submits on GitHub. |
| [Living Loom](https://pilot.branchloom.org/#living) | Follow a public project, pick up a request or explore connections, needs and reusable work on the same tapestry. | Anonymous GitHub reads. Optional signed-in discovery requires an explicit choice to generate suggestions. |
| [Personal agent](https://pilot.branchloom.org/#make/new) and [My work](https://pilot.branchloom.org/#returns) | A reviewed goal and check become a GitHub branch. An external coding tool builds the result. The owner can try the resulting HTML. | Draft before sign-in. GitHub sign-in and installation for repository operations. No model request. |
| [Guide](https://pilot.branchloom.org/#idea) | Start with any contribution, compare sources, choose a path or hand off. | GitHub sign-in and Copilot eligibility. Drafts stay in this browser. Asking sends current context to the guide. |
| [Explorer](https://pilot.branchloom.org/#home) and [Compare handoffs](https://pilot.branchloom.org/#loom) | Open files, inspect evidence, compare checkpoints and combine handoffs. | Signed-in pilot. Public records and local drafts have separate origins. Combining records leaves code integration to the contributor. |
| [Offline brief](https://www.branchloom.org/#offline) | Prepare text to review and paste into an external AI. | Secondary local tool. Copying and sending are deliberate user actions. Download the site to work disconnected. |

[Routing](app/workspace.js) and [pilot access](app/pilot.js) separate these views. The [local companion](local.py) and [self-hosted Worker](hosted/README.md) are alternative runtimes. They do not need to be deployed for the public pilot. The [Copilot service](hosted/COPILOT.md) and Pages publish from reviewed changes to `main`. The old Render origin supports draft recovery.

### Public address and sharing

[Welcome](https://www.branchloom.org/) is the canonical page. GitHub Pages serves [the HTML](index.html), [crawler rules](robots.txt), [sitemap](sitemap.xml) and [preview image](branchloom-sprout.jpg) directly from the repository root. The introduction, examples, Open Graph and large card tags work before any script runs. The sitemap lists only the public root. The hash routes are views of the same document. **Copy welcome link** reads the canonical URL, so a query, draft or session never goes into that link.

[Live previews](app/try-here.js) and the full examples share local state. **Keep previews** saves only a layout. **Keep on this device** opts one example into browser storage, including saved edits and later interactions. Data is local to the site and browser profile, visible to other users of that profile and separate from any GitHub account. **Stop saving and remove copy** removes the persisted example while keeping the current page usable. **Copy preview link** uses just the public root and a fixed `#welcome/gallery` fragment. The recipient chooses whether to keep that layout.

Once Welcome is visible and idle, [welcome-status.js](app/welcome-status.js) loads a small [pilot document](hosted/preview.py). This starts the service even for a new visitor. Only this document permits embedding by the official Welcome origin. It validates an existing same-tab session with the pilot and posts a boolean to the fixed public origin. The public page checks the sending origin and frame before highlighting **Resume**. The pilot checks access again when opened. With blocked storage, no live session, an unavailable pilot, or a timeout, the public page keeps **My work**. No background retry, GitHub API request or model call is required. File copies, unofficial hosts and offline routes skip this check.

**Copy Loom link** shares a changing project view. **Copy starting point** includes a specific Git commit. **Download handoff** includes the contribution history, even superseded text. A general link preview cannot identify the current fragment or stand in for a reviewed handoff.

## From a need to a handoff

The two invitations share [local examples and request forms](app/journey.js). Public links transfer an example key. Edits stay on the originating site unless a person copies them. A tab draft survives GitHub sign-in. The pilot uses the existing project constructors and checks a narrow three-event request with the [same Node validator](hosted/verify.mjs) in the browser and publisher. A one-use approval binds the publication mode, account session, installation and exact plan. No guide reply or test evidence is inferred.

The optional guided route works as follows.

1. **Describe one contribution.** [Setup](app/projects.js) creates an idea with no repository. Any of the [six stages](.branchloom/process.js) can be the first one. Moving between stages never supplies missing evidence. Direct `#seed` and `#fork` links still serve people who know their destination.
2. **Find useful work.** [Find public work](app/paths.js) sends only deliberately entered search terms plus public, non-archived filters to GitHub repository search. It shows up to six candidates. Adding one resolves its current HEAD and records the exact link and provisional credit. In Looming, bring other references and describe the part you need. Check the license, notices and contributors at the version you plan to use. Public visibility alone says nothing about permission to reuse.
3. **Compare and decide.** The [guide](app/guide-contract.js) can reason over the notes and sources you send. It does not crawl code, query a private Copilot index, run projects or verify license claims. A human decides whether to recommend what exists, improve a compatible repository or start independently. A repository without a compatible manifest is still a useful reference and can be changed externally.
4. **Keep the original.** A recommendation records a next step on the idea. Preparing a Seed or Fork creates a new ID and copies the event history and sources. A Fork verifies the public project and process at its pinned commit and records the operation. A Seed defaults to private. The destination change reopens checks. Existing project records keep their target. See [record rules](PROTOCOL.md).
5. **Confirm or stop.** The [guide](app/guide.js) checks quotes, flags wording differences and asks for human confirmation. Build and Test require an observation. Confirmation saves the stage and opens the next local question without another model call. The contributor can review publication before answering. An unfinished file can travel at any time. A chosen destination and fresh evidence are needed before guided publication.

## How work comes back

[My work](app/returns.js) saves a [receipt](app/continuation.js) in browser storage scoped to the GitHub account. A visit to My work checks the last opened project for the signed-in account, or the only saved project if no selection was recorded. Other projects stay selectable. An explicit missing link opens recovery without guessing a different project. A fresh account gets starting points. The overview also lists local ideas and signed-in requests still in the current tab. The publisher returns the commit from its actual write. Checking a result uses the owner's authenticated GitHub access and the saved project, contribution, visibility and commit. It rechecks on entry, on returning to an idle tab and on request. It offers up to 100 branches and accepts an explicit same-repository branch or commit. A new head requires its own observation.

The [return service](hosted/returns.py) checks lineage and the record before offering a [preview](PROTOCOL.md#trying-a-returned-version). The server never builds repository code. A separate, explicit open rechecks the expected head and issues a one-use ticket for an opaque browser frame. The guest never receives a Branchloom session or GitHub token. Review source before running it. A sandbox cannot guarantee correct behavior or prevent deceptive content or resource exhaustion.

The public Living Loom uses different evidence.

| GitHub activity | How Branchloom finds it | What a reader can infer |
| --- | --- | --- |
| Ordinary public commit, branch, pull request or fork | [Activity reader](app/activity.js) and [Living Loom](app/living.js) read current GitHub metadata for a repository and a bounded part of its fork network. | Which revision is available and where to inspect it. No stage or test is inferred. |
| Default-branch history | Match the exact SHA in recent commits or the head of a pull request merged into the default branch. Read immutable GitHub commit, tree and file links and cherry-pick trailers from those commits and merged PR descriptions. | A merge may squash or rebase the source. A citation is a lead to inspect, even when the original code never landed. Reusing a branch name cannot transfer that status to a new revision. |
| Feedback commit | A matching public branch or open PR identifies a candidate. **Loom it in** requests the history of just the selected contribution file from the observed tip, reads its latest matching commit and checks the ID, project, process, public destination and confirmed wording. | The new draft retains the exact commit and reported credits. Verify authorship manually. |
| Open issue | One bounded GitHub issues page when enabled. Pull requests are excluded. | The observed author, title and canonical issue link can become a draft. The issue can change. It supplies neither implementation evidence nor consent to publish. |
| Independent public repository | Open its direct Loom link. The Branchloom view also requests up to 12 recently updated public README matches. | A search match is a lead. It does not establish ancestry. |
| Structured contribution | Explorer scans committed `.branchloom/contributions/<id>.json` records on the default branch and `branchloom/` branches. Explicit scans also check reachable forks. | The recorded intent, evidence, parent checkpoints and credits. Assertions still need review. |
| Private or unpushed change | Only its owner or an authorized collaborator can supply it through an appropriate channel. | No public update. A local file or AI chat is never a public feed. |

The [tapestry](app/tapestry.js) projects that same response in the browser. The [thread finder](app/threads.js) folds a merged PR at its exact merge SHA and folds a linear side history only if the common ancestor is visible. It reserves room for 65 default-branch records, 20 open issues, 20 open PRs, 12 parallel tips and 12 other PRs. Repeated thread trailers, scopes, labels and title phrases suggest up to four topics with remaining records together. They are interpretations. Only explicit references connect an idea or source to a record. No model or extra scan is needed.

[Discovery](app/braids.js) attaches to that tapestry and shares its project, observed head and selected thread. Legacy `#focus/owner/repository` links resolve to `#living/owner/repository`. A [server review](hosted/focus.py) checks public GitHub evidence independently, including discussions when accessible. It rejects a moved head or a selection with no overlap. The signed-in user can inspect this sample before asking the Guide. Each suggestion must cite a commit and, when scoped, a matching record. Exact public URLs locate the visible sources, including folded commits. An overlay never updates event membership or merge status. Changing project, thread or question clears the overlay and ignores late responses. [Device storage and refresh](hosted/COPILOT.md#device-storage-and-refresh) covers reuse and usage receipts.

File and commit inspection runs on demand. A changed PR base or head invalidates the comparison. A selected PR file refers to its head revision and an inspected commit to its own SHA. The view forgets its selections on navigation. Downloading an idea records the selected references and credits as parents for review.

The reader checks on opening, reconnecting, returning after a minute away and periodically while visible. The interval varies with request volume. [Polling limits and coverage](README.md#the-living-loom) apply. A saved pin stays at its exact SHA. New pushes update the live view. There is no background crawler, universal index or guaranteed delivery. Share the direct project link for unrelated copies.

## Storage and trust boundaries

- [Core](app/core.js) replays ordered events. [Studio](app/studio.js) holds composition notes. [Designs](app/designs.js) keeps image bytes in browser storage. The reviewed file includes history, selected notes and credits. Transfer images separately. Sites, accounts and local copies do not share a common draft database.
- Public searches and checks are anonymous. A model request sends the current prompt context through the selected provider. Treat model output, project files and handoffs as untrusted data. Remote definitions are parsed as data. The browser and hosted guide compare the prompt digest. No model can approve a write.
- A signed-in contributor grants repository access separately. Review sends the full handoff, including removed text, to the publisher. [publish.py](publish.py) checks the destination, visibility and history before a non-forced update. Approval, push, PR and merge are separate. External tools use their own GitHub permissions and review flow.
- The publisher writes Branchloom records and Seed scaffolding. Use an editor or coding assistant to implement, test and push source files. Keep evidence and credits tied to the runnable revision. The project is still usable through GitHub if Branchloom is unavailable.

## Verification

[Repository checks](CONTRIBUTING.md#repository-checks) cover local compatibility, the guide, simulated publication and browser flows. [Production smoke](.github/workflows/production.yml) checks deployed versions after release. It also checks the public homepage for indexing restrictions and verifies the deployed crawler files and preview image. The [participant test](EXPERIMENT.md#the-five-minute-test) separately checks comprehension, continuity and credit.

# Branchloom protocol 2.0.0

The [manifest](.branchloom/manifest.js) pins the project ID, origin, intent, protocol, process and extensions. Both definitions use one constant assigned a JSON object followed by a semicolon for offline loading. Remote readers parse JSON only.

## Repository compatibility

Check the default branch for `.branchloom/manifest.js`. A directory alone is insufficient. On selection, resolve a commit and read both the manifest and `.branchloom/process.js` at that SHA. Verify the protocol, process ID and definition, project identity, intent and extensions. Project IDs can differ from Branchloom's own ID. The selected repository determines the GitHub destination. Remote definitions never supply executable code or redirect writes.

For a personal agent, a public source with **neither** Branchloom definition may also be used as a pinned Fork. [The publisher](publish.py) asks GitHub for the license at that exact revision. It checks a limited set of recognized identifiers in `OPEN_LICENSES`. The user must inspect reuse rights. A recognized file alone cannot establish rights to every asset. The project ID is `github-<numeric repository ID>`. The optional `flow.external` holds the detected SPDX identifier and license blob SHA. The publisher rechecks these on plan and execute. The source remains independent. It gets no Branchloom manifest. An invalid or incomplete existing definition never falls through to this path.

| Record field | Meaning |
| --- | --- |
| `id` | Stable contribution ID. Published project handoffs use `branchloom/<id>`. |
| `protocol`, `project`, `process` | Record format, project ID and versioned process ID. |
| `flow` | Optional immutable setup metadata. Older handoffs without it retain their existing Branchloom destination. |
| `extensions` | Entries with `id`, `version` and boolean `required`. |
| `parents` | Pinned checkpoints with relationship, intent, credit and optional location. A repository parent carries `repository` and its Git commit as `revision`. |
| `events` | Ordered checkpoints. Each has an ID, time, kind, stage and changed fields. |

**Idea** uses the explicit flow `{"kind":"idea"}`. It is a portable, local-only use of the v2 event structure. New ideas start with `project` equal to their ID. Any stage can carry the first notes. The publisher rejects this flow. Older readers may reject it too. Use the current client to reopen the file, or share a text summary. Never strip the flow to emulate an older handoff.

**Guided feedback** uses the public Branchloom Fork flow. Its ID is `feedback-<32 lowercase hex digits>`. The publisher commits the handoff on `branchloom/<id>` after review. The branch name is a discovery hint. On **Loom it in**, the Living Loom requests up to 100 commits for `.branchloom/contributions/<id>.json` from the observed branch or PR head and flags partial history in the task. It reads the handoff at the latest matching commit, validates the record and requires matching identity, compatible process, confirmed Imagine wording and recorded credit. **Loom it in** starts a fresh idea with that repository and commit as a parent. No stage approval or write authorization carries over. The coding task lists only matching commits. The agent checks each diff, isolates relevant parts of mixed commits and explains any extra changes it selects.

**Simple issues** become non-repository parents. The ID is `github-issue-<numeric GitHub ID>` and the revision is `updated-<updated_at in epoch milliseconds>`. The observation includes the title, canonical issue link and GitHub author’s credit. The issue body and comments stay on GitHub. A separate link can pin the project’s default branch commit. Only a later project choice establishes a destination.

Preparing a destination gives the copy a new ID and flow, copies events, parents and optional extensions, and appends a `reopen` from Imagine. Source URLs remain pinned. A Fork also adds its repository parent. The original is unchanged. Combining an idea with another record keeps the result undecided. This adds a client draft kind without changing published Seed or Fork shapes, process checks or version numbers.

**Seed** sets `project` to the new contribution ID and starts without a destination parent. Its flow carries `kind: seed`, `name` and `visibility`. Initialization writes a README, the manifest with the actual GitHub origin, and the process file on the default branch. The full record travels on its own contribution branch.

**Fork** (formerly Branch) keeps the existing `#branch` links alongside `#fork`. The record carries `kind: branch`, `repo`, `revision`, `visibility` and `change` (`add`, `change` or `remove`). The repository becomes a parent with its baseline intent. Add uses the existing `extends` relationship. Change and remove use `refines` with the precise operation in `flow.change`. A local variation of a compatible record inherits its target. Combining project records with different project IDs or setup metadata prepares a private Seed with all parents.

## Exchange

Replay events in array order. An edit checkpoints on field change or page exit. Revisiting a stage moves the cursor. Completion is an explicit human decision. Changed evidence reopens affected work. Reviews need exact excerpts from the current stage and a next action. Matching text establishes provenance only.

Stage explanations, example quotes, open help panels and the five local editor views are presentation only. They create no events and supply no evidence. The Share stage records handoff notes. The Share button can export an unfinished draft without marking that stage complete.

### Guided checkpoints

The mobile guide opens at the latest question. Scroll up for earlier answers, select a phrase to see its source and use **Latest question** to return. A reply in progress and the latest unconfirmed guide response stay on this device. The response is reused only for the same account, draft, checkpoint, provider and preferences. Replying records the guide’s question, an optional suggestion and short phrases separately from the contributor’s own notes. A confirmed review may also contain phrases. The guide never uses a suggestion as evidence.

A variation keeps parent instructions in project background. Its author supplies the new goal and next task. Early variations that copied a source and next task in the initial branch event keep those fields in history. Later explicit edits take precedence. A working title can be edited or derived from the contributor’s initial goal. Explorer and Loom search current notes, results and confirmed proposals.

Phrases link to exact excerpts of the current answers. The browser also checks the proposed wording against the current step, explicit intent and, at Define, the original Imagine notes. It highlights possible gaps in wording, numbers and exclusions for correction or explicit review. Word overlap can miss changes of meaning or flag valid paraphrases. The contributor decides whether the proposal preserves the intended outcome.

Guided work uses the same events. An edit can include `guideQuestion` alongside the contributor's own notes. A review can carry a separate `proposal` string. A guided completion records `guide.style`, `guide.lens` and `guide.observed`. Older handoffs need none of these fields. Build and Test require the contributor to attest to observations. The guide cannot create checkpoints, run code or authorize GitHub access.

A current guided proposal needs both exact quotes from this step's notes, an empty gap, a next action and human confirmation. Previous suggestions, other steps and imported results supply context only. Changing the contribution invalidates affected confirmations. The app uses confirmed Define wording when no explicit intent is present. It can use confirmed Build and Test notes when there is no separate result for the step. The review link includes the starting point, outcome, steps, evidence, next action and credits. The full record retains the original words. These records document decisions. They do not authenticate the author or prove a claim.

The [guide contract](app/guide-contract.js) generates system instructions from the installed workflow and named preferences. Project data stays in a separate user message. The hosted endpoint reconstructs the prompt and checks its digest against the browser preview. This detects version drift. Only the current contribution and conversation context enter the guide, while exported handoffs retain historical edits.

### Import and compatibility

Identical histories collapse. A longer history can advance its prefix. Divergent imports create a separate local branch. Legacy v1 records retain the original alongside their migration. Unknown optional extensions travel with the record. Different processes and unknown required extensions are inspectable. Unsupported structures are rejected.

## Discovery and publication

**Living Loom** reads GitHub metadata independently of the handoff protocol. A public change needs no Branchloom file, prescribed branch or approved stage to appear. See [how work comes back](ARCHITECTURE.md#how-work-comes-back) for scope and limits.

- **Fork** pages through an account's public repositories or accepts a direct URL. **My GitHub repositories** uses a fixed, paginated GraphQL query through the local user's GitHub CLI or the [Copilot pilot](hosted/COPILOT.md) with the tester’s GitHub App user token. It checks default-branch manifests, including permitted private repositories. Only the chosen project's data enters a draft.
- **Explorer** starts with two [pinned public records](app/snapshots.js) that also supply the learning examples. The signed-in pilot Explorer checks both the default branch and public contribution branches. A merged handoff stays visible after its source branch is deleted while it remains on the default branch. Matching checkpoints share a row with links to both commits. New repositories can omit the default-branch handoff. Manual refresh and project selection also scan reachable forks. File and local copies wait for an explicit scan. Failed lookups keep the previous source label and results. Explorer filters stay in the browser. The separate Find public work form sends its explicit query to GitHub.
- **The Loom** shares the Explorer results. **Scan GitHub** scans public `branchloom/` branches under the entered repository and reachable forks. The built-in project also scans repositories registered in its local manifest. Each contribution writes only `.branchloom/contributions/<id>.json` on `branchloom/<id>`. Default branches retain all merged records. Reads use commit IDs. A new variation starts at the selected public repository and Git commit. Its parent reference separately identifies the exact checkpoint. Identical records share a row across forks. Divergent copies remain separate.
- **Older branches** can still supply `.branchloom/contribution.json`. A matching ID-specific record takes precedence. Continuing an old line checks its history and writes the new path. Before merging an old branch that changed the shared file, carry its record to the ID-specific path and restore the shared file from the target branch. Keep the original Git history and credits. Missing, deleted, private or rate-limited sources can leave gaps.
- **Publish** verifies the reviewed account, destination, visibility and record again. Updates compare the entire history prefix and use non-forced ref updates. The review link opens a comparison with proposed pull request text. The credits section links to the handoff at the saved commit. If the credits are too long for the preview, copy them from **Share → Creative credits** before submitting. Submission and merging remain human decisions.

[Records](app/core.js) · [Discovery](app/discovery.js) · [Project setup](app/projects.js) · [Publisher](publish.py)

## Trying a returned version

1. Publish the approved request on `branchloom/<id>`. Keep the returned repository, contribution ID, visibility and full commit SHA. The recovery link is the GitHub file permalink for `.branchloom/contributions/<id>.json` at that commit.
2. Start your tool from this commit. Preserve the contribution, implement the requested behavior, run the checks and include a working HTML file at `.branchloom/previews/<id>.html`. Use UTF-8, at most 800,000 bytes, inline scripts and styles, embedded assets and sample data. Test the preview inside an iframe with `sandbox="allow-scripts"`. Browsers can block form submission before a submit handler runs. Handle button clicks and the Enter key directly. A Seed may alternatively provide a self-contained `index.html`. For a larger app, label any sample interactions and include full run steps with the implementation.
3. Review before pushing to this branch or another branch based on that commit in the same repository. Keep upstream and the default branch untouched.
4. [My work](https://pilot.branchloom.org/#returns) checks that GitHub reports a descendant of the saved commit and that the original record and event prefix remain intact. A changed file is eligible to try only if it meets the size and document checks and differs from the starting version. This cannot establish whether the requested behavior works.
5. Try the result against your original check. An observation stays on this device, scoped to the account, repository handoff and result commit. Use the follow-up action if code or a working preview is missing. Record any evidence you wish to share separately.

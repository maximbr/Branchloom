# Branchloom protocol 2.0.0

The [manifest](.branchloom/manifest.js) pins the project ID, origin, intent, protocol, process and extensions. Both definitions use one constant assigned a JSON object followed by a semicolon for offline loading. Remote readers parse JSON only.

## Repository compatibility

Check the default branch for `.branchloom/manifest.js`. A directory alone is insufficient. On selection, resolve a commit and read both the manifest and `.branchloom/process.js` at that SHA. Verify the protocol, process ID and definition, project identity, intent and extensions. Project IDs can differ from Branchloom's own ID. The selected repository determines the GitHub destination. Remote definitions never supply executable code or redirect writes.

| Record field | Meaning |
| --- | --- |
| `id` | Stable contribution ID. Git branch `branchloom/<id>`. |
| `protocol`, `project`, `process` | Record format, project ID and versioned process ID. |
| `flow` | Optional immutable setup metadata. Older handoffs without it retain their existing Branchloom destination. |
| `extensions` | Entries with `id`, `version` and boolean `required`. |
| `parents` | Pinned checkpoints with relationship, intent, credit and optional location. A repository parent carries `repository` and its Git commit as `revision`. |
| `events` | Ordered checkpoints. Each has an ID, time, kind, stage and changed fields. |

**Seed** sets `project` to the new contribution ID and starts without parents. Its flow carries `kind: seed`, `name` and `visibility`. Initialization writes a README, the manifest with the actual GitHub origin, and the process file on the default branch. The full record travels on its own contribution branch.

**Branch** carries `kind: branch`, `repo`, `revision`, `visibility` and `change` (`add`, `change` or `remove`). The repository becomes a parent with its baseline intent. Add uses the existing `extends` relationship. Change and remove use `refines` with the precise operation in `flow.change`. A local variation inherits its target. Combining different destinations prepares a private seed with all parents.

## Exchange

Replay events in array order. An edit checkpoints on field change or page exit. Revisiting a stage moves the cursor. Completion is an explicit human decision. Changed evidence reopens affected work. Reviews need exact excerpts from the current stage and a next action. Matching text establishes provenance only.

Identical histories collapse. A longer history can advance its prefix. Divergent imports create a separate local branch. Legacy v1 records retain the original alongside their migration. Unknown optional extensions travel with the record. Different processes and unknown required extensions are inspectable. Unsupported structures are rejected.

## Discovery and publication

- **Branch** pages through an account's public repositories or accepts a direct URL. **My GitHub repositories** uses a fixed, paginated GraphQL query through the local user's GitHub CLI. It checks default-branch manifests, including permitted private repositories. Only the chosen project's data enters a draft.
- **The Loom** scans public `branchloom/` branches under the entered repository and reachable forks. The built-in project also scans locally registered repositories. Each branch carries `.branchloom/contribution.json`. Reads use commit IDs. Missing, deleted, private or rate-limited sources can leave gaps.
- **Publish** verifies the reviewed account, destination, visibility and record again. Updates compare the entire history prefix and use non-forced ref updates. The review link prepares a pull request. Submission and merging remain human decisions.

[Records](app/core.js) · [Discovery](app/discovery.js) · [Project setup](app/projects.js) · [Publisher](publish.py)

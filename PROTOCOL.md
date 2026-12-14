# Branchloom protocol 2.0.0

The [manifest](.branchloom/manifest.js) pins the project, origin, intent, process and extensions. Both definitions use a single constant assigned a JSON object followed by a semicolon, allowing offline browser loading. Remote readers parse the JSON only.

| Field | Meaning |
| --- | --- |
| `id` | Stable contribution ID. Git branch `branchloom/<id>`. |
| `protocol`, `project`, `process` | Record format, project ID and versioned process ID. |
| `extensions` | Entries with `id`, `version` and boolean `required`. |
| `parents` | Prior contributions pinned by ID and checkpoint, with relationship, intent, credit and optional location. |
| `events` | Ordered checkpoints. Each has an ID, time, kind, stage and changed fields. |

Replay events in array order. An edit checkpoints on field change or page exit. Revisiting a stage moves the cursor. Completion is an explicit human decision. Changed evidence reopens affected work. Reviews need exact excerpts from the current stage and a next action. Matching text establishes provenance only.

## Exchange

Identical histories collapse. A longer history can advance its prefix. Divergent imports create a separate branch. Legacy v1 records retain the original alongside their migration. Unknown optional extensions travel with the record. Different processes and unknown required extensions are inspectable. Unsupported structures are rejected.

## Discovery

**Scan GitHub** reads public branches under the origin, its reachable forks and the manifest's registered repositories. Each contribution branch carries `.branchloom/contribution.json`. Discovery pins reads to commit IDs and reports errors and scan time. Deleted, private or rate-limited sources can be missing. Relationships come from contributors. Keyword overlap is a comparison aid.

[Record implementation](app/core.js) · [Discovery](app/discovery.js)

# Branchloom online workspace

[About the Experiment](https://www.branchloom.org/) and [How it works](https://www.branchloom.org/#learn) are public. **Open workspace** leads to [Render](https://branchloom-pilot.onrender.com/#home), where GitHub OAuth and the Copilot connection run on the same origin. Guests can try the learning story. Explorer, The Loom, project tools and draft loading wait for a verified session.

GitHub Copilot is the only fully integrated online AI provider. To work with a personal ChatGPT or Gemini account, a local model or no AI, [run a local copy](../AGENTS-SETUP.md#offline).

## How it works

One GitHub sign-in connects the contributor to their own [Copilot subscription](https://docs.github.com/en/copilot/how-tos/copilot-sdk/setup/github-oauth). The same GitHub identity owns the new repository or fork. The contributor needs Copilot access that allows the SDK and permission to install the GitHub App. An organization may limit either. Installing the app grants repository access. The author still confirms each proposed write in Branchloom.

- **Seed** saves a draft locally. After confirming a guided step, review the full history and approve creation of a private or public personal repository, its starter files and a contribution branch.
- **Fork** lists accessible projects with a matching manifest. Selecting one verifies the process and pins a commit. Choose Add, Change or Remove, then confirm the outcome. Review the destination before creating or reusing a personal fork and writing the contribution branch. Owners branch directly.
- Both paths write the handoff. The guide can suggest code and tests. It has no execution tools. The contributor follows the comparison link to review and submit a pull request on GitHub.

## Shared release branch

GitHub Pages and the Render pilot use `main`. Merge reviewed changes there once. Pages serves the public introduction with both Copilot settings empty. Render builds the same files and injects its own origin and public client ID at runtime. The secret stays in Render.

For an existing Render service, first merge the Dockerfile, app and [Blueprint](../render.yaml) into `main`. Then point the existing Blueprint at `main` and sync it. If the service is managed directly, set its linked branch to `main` and Auto-Deploy to On Commit. Keep the same service, callback, environment and secret file. Confirm the Render deploy revision matches the head of `main`, check `/live` and `/health`, and verify that only Render handles the sign-in callback. A failure on one host can leave it on an older release. Check both hosts after a rollback or retry.

## Render Free pilot

Use the existing service or [deploy main to Render](https://render.com/deploy?repo=https://github.com/maximbr/Branchloom/tree/main). The [Blueprint](../render.yaml) uses a single free Docker web service. A new installation needs its own public workspace destination in the page and routing code.

1. Check the [GitHub App registration](https://github.com/settings/apps). To support contributors outside the owner account, set [installation availability](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/making-a-github-app-public-or-private) to **Any account**. Keep the exact Render callback with its trailing slash, no wildcard, and keep installation separate from sign-in. Request only the repository creation and contents permissions required for publishing. Install the app on the repositories you choose to share.
2. Keep the public client ID in `GITHUB_CLIENT_ID` and mount `GITHUB_CLIENT_SECRET` as a Render secret file. Do not put secrets in Git, chat, logs or build arguments. Keep `PILOT_RENDER_PREVIEW=1`.
3. After the reviewed code deploys, sync the Blueprint or set `PILOT_GITHUB_IDS` to the literal `*` on a manually managed service. This lets any GitHub account with verified Copilot access sign in. A comma-separated list restricts sign-in to the listed numeric IDs. An empty value disables access. The default for deployments without that variable is the original owner's ID.
4. Verify `/live` and the deployed revision, then check that `/health` reports `ready: true` and `access: copilot`. If it says `invited`, the running service still has an allowlist. Verify sign-in and an actual guided step with a second account before announcing availability.
5. To restrict access again, set a numeric allowlist and restart. This ends existing sessions. To disable sign-in, set the list to empty and restart.

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes. Waking can take about a minute. A restart clears server sessions and pending reviews. Sign in again and review any destination afresh. Drafts stay in the same browser and origin. Use a handoff to transfer work between the pilot and the public site. Free hours, bandwidth and build minutes are shared across the workspace. Check limits before adding services. Copilot use counts against the signed-in account.

To retire a preview, remove its callback from GitHub **before** releasing the Render address. Delete its client secret from GitHub, revoke the test grant, and remove the service. Keep the public site settings empty unless separately releasing a Pages integration.

## Sign-in and eligibility

The server verifies GitHub identity and checks Copilot SDK authentication and model availability with that user's token before issuing a session. This does not generate a completion. Policy, remaining quota or service availability can still affect a later guide request. Validation failures leave the public pages and local download available. No personal provider keys are collected.

Sign-in to this service does not grant repository access. Installing the GitHub App gives it the selected permissions. The author reviews the destination before each write. Consult [GitHub App permissions](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app) before changing the registration.

## Data and limits

The browser uses OAuth state and [PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). The API exchanges the code, identifies the account by numeric ID and checks Copilot. GitHub credentials stay in server memory. The tab stores an opaque Branchloom session handle for up to an hour. Sign out when done. A restart ends all sessions. Drafts, source information and earlier edits remain on the device after sign-out. Storage keys are scoped by GitHub user ID. This prevents mixing accounts in the app but does not encrypt local storage. Use a personal browser profile. Before migrating, export older unscoped drafts from the previous site. They are never assigned to a new sign-in automatically.

Each guide turn uses the signed-in user’s Copilot allowance. The server rebuilds the app prompt from the shared workflow, checks its digest, then starts a fresh tool-free Copilot runtime in a temporary directory. **Peek & Tweak** shows Branchloom’s instructions and project input. The SDK can supply its own system defaults. Stopping the browser request discards its reply. A request that has reached Copilot can still count toward usage. This pilot handles one guide turn at a time, with a limit of 12 attempts per account per minute.

Review sends the full handoff to the service, including removed wording. The publisher rechecks the account, project, visibility, source and handoff digest before writing. Only the most recent review in a session is valid, for five minutes and one submission. If GitHub reports an error partway through, inspect the repository before retrying. Configuration changes or lost sessions require a new review.

## Mobile acceptance test

Run the [automated checks](../CONTRIBUTING.md#repository-checks) first. They simulate GitHub and Copilot. The following checks require an authorized live deployment.

1. On a phone, open Seed and sign in. Check that GitHub returns to Seed. Enter a short idea. Open Peek & Tweak and change the style. Check a quote, correct the guide and confirm one step. Inspect the proposed private repository through **Share** → **Review GitHub setup** → **Check GitHub destination**. Back out once and verify no repository was created.
2. Approve an unused test name. Open the repository and check the README, manifest, process and contribution branch. Repeat an identical save and verify no duplicate commit.
3. Open Fork and choose **My GitHub repositories**. Select the new Seed. Try a change and check that the approved branch starts at the chosen commit. For a real fork, repeat against a compatible public test project owned by someone else who permits test contributions. Check the comparison link and leave submission to the author.
4. Stop a request, reopen a downloaded handoff and sign out. Verify that restarting the guide or publishing requires sign-in. Check an account without Copilot access stays on the sign-in screen. Also verify a user outside the original invitation list can sign in when public access is configured.

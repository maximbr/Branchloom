# GitHub Copilot mobile pilot

The integration on GitHub Pages ships **disabled**. The [standalone Render pilot](#render-free-pilot) uses its own address and can run independently. The public site continues to use its browser guide until the two settings in [index.html](../index.html) are filled in and the site is released. This pilot does not require Cloudflare. GitHub Pages can keep serving the static app at [www.branchloom.org](https://www.branchloom.org/).

## How it works

One GitHub sign-in connects the contributor to their own [Copilot subscription](https://docs.github.com/en/copilot/how-tos/copilot-sdk/setup/github-oauth). The same GitHub identity owns the new repository or fork. The tester needs Copilot access that allows the SDK and permission to install the GitHub App. An organization may limit either. Installing the app grants repository access. The author still confirms each proposed write in Branchloom.

- **Seed** saves a draft locally. After confirming a guided step, review the full history and approve creation of a private or public personal repository, its starter files and a contribution branch.
- **Fork** lists accessible projects with a matching manifest. Selecting one verifies the process and pins a commit. Choose Add, Change or Remove, then confirm the outcome. Review the destination before creating or reusing a personal fork and writing the contribution branch. Owners branch directly.
- Both paths write the handoff. The guide can suggest code and tests. It has no execution tools. The contributor follows the comparison link to review and submit a pull request on GitHub.

## Shared release branch

GitHub Pages and the Render pilot use `main`. Merge reviewed changes there once. Pages serves the browser version with both Copilot settings empty. Render builds the same files and injects its own origin and public client ID at runtime. The secret stays in Render.

For an existing Render service, first merge the Dockerfile, app and [Blueprint](../render.yaml) into `main`. Then point the existing Blueprint at `main` and sync it. If the service is managed directly, set its linked branch to `main` and Auto-Deploy to On Commit. Keep the same service, callback, environment and secret file. Confirm the Render deploy revision matches the head of `main`, check `/live` and `/health`, and verify that only the pilot offers Copilot sign-in. A failure on one host can leave it on an older release. Check both hosts after a rollback or retry.

## Render Free pilot

[Deploy main to Render](https://render.com/deploy?repo=https://github.com/maximbr/Branchloom/tree/main) using the [Blueprint](../render.yaml). This creates one Docker web service on the Free plan in Frankfurt. Check the selected branch, plan and workspace first. Use `main` for the Blueprint and service. Keep preview environments off. No database, disk, Cloudflare account or change to the production site is needed.

1. When the service starts, open the assigned HTTPS address. The setup page shows the exact callback. `/live` reports that the service is running. `/health` returns 503 until the GitHub settings are in place.
2. In the private GitHub App, register the **exact Render URL with a trailing slash** as a redirect URI. Disable wildcard matching. The app needs Repository creation and Contents with read and write access for the publishing test. Keep installation separate from sign-in and restrict access to test repositories.
3. In Render → Environment, set `GITHUB_CLIENT_ID` to the public client ID. Under **Secret Files** create `GITHUB_CLIENT_SECRET` containing only a newly generated GitHub App client secret. The service reads it from `/etc/secrets/GITHUB_CLIENT_SECRET`. Do not put the secret in the Blueprint, a Docker build argument, Git, or chat.
4. Save the changes and deploy. Check that `/health` returns 200, then open the Render URL on a phone. Sign in as the invited tester. Only GitHub account ID `8150602` is invited initially. The browser connects only to the same Render origin for the pilot API. The original site, local app and Worker are unchanged.
5. Test sign-in and sign-out first. Install the app on selected test repositories before testing writes. Use the [mobile checks](#mobile-acceptance-test) only for destinations you want to change.

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes. Waking can take about a minute. A restart clears server sessions and pending reviews. Sign in again and review any destination afresh. Drafts stay in the same browser and origin. Use a handoff to transfer work between the pilot and the public site. Free hours, bandwidth and build minutes are shared across the workspace. Check limits before adding services. Copilot use counts against the signed-in account.

To retire a preview, remove its callback from GitHub **before** releasing the Render address. Delete its client secret from GitHub, revoke the test grant, and remove the service. Keep the public site settings empty unless separately releasing a Pages integration.

## Separate API for GitHub Pages

1. As **maximbr**, [open the prefilled GitHub App registration](https://github.com/settings/apps/new?name=Branchloom%20Pilot&url=https%3A%2F%2Fwww.branchloom.org%2F&callback_urls%5B%5D=https%3A%2F%2Fwww.branchloom.org%2F&public=false&webhook_active=false&request_oauth_on_install=false&repository_creation=write&contents=write). Choose an available name. Verify the homepage and callback are both `https://www.branchloom.org/` including the final slash. Keep the app private to the owner. Leave webhooks and automatic authorization on installation off.
2. Check [repository permissions](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app). Select **Repository creation** and **Contents** with read and write access. Metadata is read-only. No administration, workflow, organization Copilot billing, or pull request write access is needed. Install on the test account and select only test repositories. Include any existing project you own that you want to branch from. Newly created repositories receive app access.
3. Copy the **client ID**. Generate a client secret directly into the chosen host’s secret manager. Keep the secret out of the repository, browser, build arguments, logs and chat. No GitHub App private key, personal access token or separate AI provider key is needed.
4. Build the API from the root of this checkout with Docker for Linux. Its build downloads the pinned Copilot SDK and runtime. The service needs outbound HTTPS to GitHub and Copilot. Run one instance with one process and a public HTTPS endpoint. Use a host that supports child processes and requests lasting at least 90 seconds. Choose a hosting budget before deployment.

```sh
docker build -f hosted/Dockerfile -t branchloom-pilot .
```

| Runtime setting | Value |
| --- | --- |
| `GITHUB_CLIENT_ID` | The GitHub App client ID |
| `GITHUB_CLIENT_SECRET` | Secret supplied to the running service only |
| `PILOT_GITHUB_IDS` | Defaults to `8150602` for maximbr alone. An empty list disables access. |
| `PORT` | HTTP port behind the host’s TLS endpoint, default `8080` |

5. Verify that `GET /health` returns 200. It checks configuration only. Before releasing, set `data-copilot-api` in [index.html](../index.html) to the service’s HTTPS origin with no path or trailing slash, and `data-github-client` to the matching public client ID. Keep `data-guide="browser"` for the static build. Release both settings together. No DNS change is needed. Clearing both settings restores the existing browser guide. Stop the API and revoke the app grant to end the pilot.

The pilot restricts the hosted guide and GitHub actions. The Pages files remain public. To invite another personal account later, make the app installable by that account, add its verified numeric ID to the comma-separated allowlist and restart the service. Give the tester the app installation link. Installing the app alone does not add anyone to the allowlist.

## Data and limits

The browser uses OAuth state and [PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). The API exchanges the code and checks the numeric account ID. GitHub credentials stay in server memory. The tab stores an opaque Branchloom session handle for up to an hour. Sign out when done. A restart ends all sessions. Local drafts, source information and earlier edits remain on the device after sign-out. Use a personal device during the pilot.

Each guide turn uses the signed-in user’s Copilot allowance. The server rebuilds the app prompt from the shared workflow, checks its digest, then starts a fresh tool-free Copilot runtime in a temporary directory. **Peek & Tweak** shows Branchloom’s instructions and project input. The SDK can supply its own system defaults. Stopping the browser request discards its reply. A request that has reached Copilot can still count toward usage. This pilot handles one guide turn at a time, with a limit of 12 attempts per account per minute.

Review sends the full handoff to the service, including removed wording. The publisher rechecks the account, project, visibility, source and handoff digest before writing. Only the most recent review in a session is valid, for five minutes and one submission. If GitHub reports an error partway through, inspect the repository before retrying. Configuration changes or lost sessions require a new review.

## Mobile acceptance test

Run the [automated checks](../CONTRIBUTING.md#repository-checks) first. They simulate GitHub and Copilot. The following checks require an authorized live deployment.

1. On a phone, open Seed and sign in. Check that GitHub returns to Seed. Enter a short idea. Open Peek & Tweak and change the style. Check a quote, correct the guide and confirm one step. Inspect the proposed private repository through **Share** → **Review GitHub setup** → **Check GitHub destination**. Back out once and verify no repository was created.
2. Approve an unused test name. Open the repository and check the README, manifest, process and contribution branch. Repeat an identical save and verify no duplicate commit.
3. Open Fork and choose **My GitHub repositories**. Select the new Seed. Try a change and check that the approved branch starts at the chosen commit. For a real fork, repeat against a compatible public test project owned by someone else who permits test contributions. Check the comparison link and leave submission to the author.
4. Stop a request, reopen a downloaded handoff and sign out. Verify that restarting the guide or publishing requires sign-in. Confirm an uninvited identity cannot use either endpoint.

# Branchloom online workspace

[Welcome](https://www.branchloom.org/), [About](https://www.branchloom.org/#about) and [How it works](https://www.branchloom.org/#learn) run on the static site. The optional **Ask the guide** link goes to the [first question](https://pilot.branchloom.org/#idea). The secondary [offline editor](https://www.branchloom.org/#offline) uses local examples and can prepare an editable text brief or a handoff. The user copies the brief into their chosen AI. It makes no GitHub API requests and cannot start GitHub OAuth.

On the official Welcome page, a deferred request to `/welcome-status` can wake the pilot. The [session check](../ARCHITECTURE.md#public-address-and-sharing) is a navigation hint. It never initiates OAuth, sends an AI prompt or changes repository access. All workspace pages retain their frame restrictions.

The [Living Loom](https://pilot.branchloom.org/#living) is the public view on the pilot. It reads public project metadata directly from GitHub without account credentials. **Sign in to contribute** preserves the selected project through sign-in. From either hands-on example, **Use my coding agent** opens a request on the pilot. A personal-agent session requires GitHub identity and follows the deployment allowlist. It can save a reviewed starting point, inspect returned code and open the [preview](../PROTOCOL.md#trying-a-returned-version) without checking Copilot. GitHub OAuth and the Copilot connection run on the same origin. The **Welcome** link returns to the static site.

Pages and the pilot use separate browser storage. To continue, download the reviewed handoff from Share and use **Open handoff** in the pilot. Only approved example settings, text and credits travel in the file. A handoff can include earlier revisions and user-authored questions. Uploaded image bytes stay in the browser and must be transferred separately. The Living Loom sends repository names to GitHub and searches for public READMEs mentioning Branchloom. Living Loom filters stay on the device. **Find public work** sends the search words entered by the contributor to GitHub. Adding a result pins a revision. The next guide request includes the saved reference. The [coverage notes](../README.md#the-living-loom) describe the polling interval and limits.

The pilot calls its guide provider **GitHub AI**. It uses the signed-in person’s GitHub Copilot access through the SDK. The [GitHub agent overview](https://docs.github.com/en/copilot/concepts/agent-capabilities/about-agents/about-github-copilot-agents) describes other capabilities available on GitHub. Branchloom gives the guide no execution tools. To work with a personal ChatGPT or Gemini account, a local model or no AI, [run a local copy](../AGENTS-SETUP.md#offline).

## How it works

Signing in through the guide connects the contributor to their own [Copilot subscription](https://docs.github.com/en/copilot/how-tos/copilot-sdk/setup/github-oauth). The same GitHub identity owns the new repository or fork. The guide requires Copilot access that allows the SDK. Installation is separate and can wait until the contributor needs repository access.

- **Idea** starts at any stage. **Confirm and hand off** stops after one contribution. You can recommend a solution without a repository. Preparing a Seed or Fork keeps a separate original and requires new confirmation.
- **Seed** saves a draft locally. After confirming a guided step, review the full history and approve creation of a private or public personal repository, its starter files and a contribution branch.
- **Fork** lists accessible projects with a matching manifest. Selecting one verifies the process and pins a commit. Choose Add, Change or Remove, then confirm the outcome. Review the destination before creating or reusing a personal fork and writing the contribution branch. Owners branch directly.
- Both paths write the handoff. The guide can suggest code and tests. It has no execution tools. The contributor follows the comparison link to review and submit a pull request on GitHub.

## Shared release branch

GitHub Pages and the Render pilot use `main`. Merge reviewed changes there once. Pages serves the public introduction with both Copilot settings empty. Render builds the same files and injects the trusted workspace origin and public client ID at runtime. The secret stays in Render.

For an existing Render service, first merge the Dockerfile, app and [Blueprint](../render.yaml) into `main`. Then point the existing Blueprint at `main` and sync it. If the service is managed directly, set its linked branch to `main` and Auto-Deploy to On Commit. Keep the same service, callback, environment and secret file. Confirm the Render deploy revision matches the head of `main`, check `/live` and `/health`, and verify that only Render handles the sign-in callback. A failure on one host can leave it on an older release. Check both hosts after a rollback or retry.

### Automatic deployment

Under **Account settings → Git Deployment Credentials**, [connect GitHub to Render](https://render.com/docs/git-provider). Limit the Render GitHub App to this repository. This deployment connection is separate from the Branchloom Pilot app that signs in contributors. Confirm **On Commit** on the service. **After CI Checks Pass** can leave the deployment waiting for its own production smoke test. Blueprint auto-sync handles Blueprint changes and cannot demonstrate that an ordinary code push triggered a service build.

For a missed push, check the service’s **Events** and **Deploys** tabs for the exact merge SHA. Check the connected Git provider and repository access first. If the push predates the connection, **Deploy latest commit** catches up without pinning a specific commit. Re-run Production against that SHA. Verify that the next merge starts a deployment automatically.

### Moving the workspace to pilot.branchloom.org

Keep **www.branchloom.org** on GitHub Pages. Only the existing production service maps its [Render URL](https://render.com/docs/environment-variables#render_external_url) to the custom workspace origin. Independent Render previews keep their own callback. The application never derives a callback from a request header.

1. **Before merge**, point the DNS CNAME `pilot` at `branchloom-pilot.onrender.com`. Confirm [domain verification and an issued certificate](https://render.com/docs/custom-domains) in Render. Check `https://pilot.branchloom.org/live` over HTTPS. Keep the Render hostname enabled.
2. In the **Branchloom Pilot** GitHub App, add `https://pilot.branchloom.org/` as an [additional callback](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-user-authorization-callback-url). Keep `https://branchloom-pilot.onrender.com/` registered for draft recovery. Keep the homepage on www.
3. Merge during a quiet period. As soon as Render serves the new revision, set the single **Setup URL** to `https://pilot.branchloom.org/` and keep **Redirect on update** enabled. An in-flight installation can return to the old address during this switch. Reopen Fork or the saved draft and check access again. Never retry a write automatically.
4. Confirm Production passes on both domains and the recovery address. Check the workspace login, a repository selection and a recovery download in the same browser. A green public smoke test cannot prove live GitHub or Copilot authorization.
5. To roll back, restore the old Setup URL and revert the migration through a PR. Keep both hostnames and callback registrations under your control while either holds user drafts. Before relinquishing a hostname, remove its GitHub callback, custom domain and DNS record.

**Recovering earlier drafts.** Open [the old address](https://branchloom-pilot.onrender.com/) in the original browser profile. Choose **Find drafts with GitHub** with the original account. Download each handoff and copy unfinished text separately. Use **Open handoff** in [the new workspace](https://pilot.branchloom.org/#home). A handoff includes earlier and removed text. Keep it private. No drafts, tokens or session handles are transferred between sites.

The old address uses the same state, PKCE and invitation checks to confirm a GitHub identity. The recovery endpoint returns only the login and account ID. It never issues a workspace session, checks Copilot or sends drafts to the server. Clearing browser data before exporting can permanently lose unpublished edits.

## Render Free pilot

Use the existing service or [deploy main to Render](https://render.com/deploy?repo=https://github.com/maximbr/Branchloom/tree/main). The [Blueprint](../render.yaml) uses a single free Docker web service. A new installation needs its own public workspace destination in the page and routing code.

1. Check the [GitHub App registration](https://github.com/settings/apps). To support contributors outside the owner account, set [installation availability](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/making-a-github-app-public-or-private) to **Any account**. For the public pilot, use `https://pilot.branchloom.org/` for **Callback URL** and **Setup URL**, with the trailing slash. Keep the old callback during recovery as described above. Enable **Redirect on update** and leave **Request user authorization during installation** off. For another deployment use its own HTTPS origin. Request **Contents** and **Repository creation** with write access and the required read-only metadata. Leave webhooks off. The public app page should link to the project and explain Copilot use and repository selection.
2. Set `GITHUB_APP_SLUG` to the name in the installation URL (defaults to `branchloom-pilot`). Keep the public client ID in `GITHUB_CLIENT_ID` and mount `GITHUB_CLIENT_SECRET` as a Render secret file. Do not put secrets in Git, chat, logs or build arguments. Keep `PILOT_RENDER_PREVIEW=1`.
3. After the reviewed code deploys, sync the Blueprint or set `PILOT_GITHUB_IDS` to the literal `*` on a manually managed service. This allows any GitHub account to use personal-agent sign-in. Guide access still requires Copilot. A comma-separated list restricts sign-in to the listed numeric IDs. An empty value disables access. The default for deployments without that variable is the original owner's ID.
4. Verify `/live` and the deployed revision, then check that `/health` reports `ready: true` and `access: github`. If it says `invited`, the running service still has an allowlist. Verify sign-in and an actual guided step with a second account before announcing availability.
5. To restrict access again, set a numeric allowlist and restart. This ends existing sessions. To disable sign-in, set the list to empty and restart.

[Render Free](https://render.com/docs/free) sleeps after 15 idle minutes. Waking can take about a minute. A restart clears server sessions and pending reviews. Sign in again and review any destination afresh. Drafts stay in the same browser and origin. Use a handoff to transfer work between the pilot and a local copy. Free hours, bandwidth and build minutes are shared across the workspace. Check limits before adding services. Copilot use counts against the signed-in account.

To retire a preview, remove its callback from GitHub **before** releasing the Render address. Delete its client secret from GitHub, revoke the test grant, and remove the service. Keep the public site settings empty unless separately releasing a Pages integration.

## Check repository access

Sign-in and installation are separate. If repository selection already covers all repositories, check that the installation belongs to the signed-in personal account. Compare the App registration used by Render with the installation URL. The pilot checks the server client ID when GitHub returns it and otherwise checks the configured slug. A mismatch stops the review before a write.

The write badge reports the installation scope and relevant grants when GitHub supplies them. These describe the installation. Branch protection and the signed-in user's rights can still limit a write. Check the [create repository permissions](https://docs.github.com/en/rest/repos/repos#create-a-repository-for-the-authenticated-user) and [branch permissions](https://docs.github.com/en/rest/git/refs#create-a-reference). Request the narrower Repository creation grant and Contents write access. A change to reported grants or scope invalidates the reviewed plan.

## Sign-in and eligibility

The server always verifies GitHub identity. For guide sign-in it checks Copilot SDK authentication and model availability before issuing a session. For personal-agent sign-in this check waits until the first guide request. This does not generate a completion. Policy, remaining quota or service availability can still affect a later guide request. Validation failures leave the public pages and local download available. No personal provider keys are collected.

GitHub offers [automatic model selection](https://docs.github.com/en/copilot/how-tos/copilot-on-github/set-up-copilot/configure-access-to-ai-models) on Copilot Free and Student. The guide requests `auto`. If Copilot lists no chat models, Branchloom checks the [Auto settings in the same SDK response](https://github.com/microsoft/copilot-sdk/blob/main/docs/features/session-persistence.md#auto-tier-persistence). When the provider’s enabled default is the only evidence of access, the account note explains that GitHub chooses the model automatically. Missing or disabled defaults cannot be replaced by a different tier. An explicit policy blocking Auto still prevents sign-in.

**Connecting repositories**

1. Start in Branchloom. Sign in on GitHub and authorize the app if prompted. Explore, paste a public project link or start an idea.
2. Choose **My GitHub repositories** in Fork or **Check GitHub destination** during review. If asked, select **Choose repositories on GitHub**. Pick your personal account and only the repositories you need. To change the selection later, use **How does GitHub access work?** in Fork.
3. Return in the same tab. Branchloom repeats the lookup or reopens your draft review. Check the account, files, history and visibility before confirming a write. Returning alone never publishes or asks the guide.

**If something goes wrong**

- If the Copilot check fails, retry with the account that has Copilot. A policy or plan may restrict SDK access. Granting repository access cannot fix a Copilot denial. If the service is busy, wait before retrying. [Run locally](../AGENTS-SETUP.md#offline) to use other providers.
- If you cancel or the return expires, reopen Fork or the saved draft and check again. Organization installations cannot stand in for a personal destination. If GitHub reports a failure after publication started, inspect the destination for partial changes before retrying.
- For help, [report the step and the short error message](https://github.com/maximbr/Branchloom/issues). Never post credentials, callback URLs, private projects or logs. Issues are public.

The server treats the [setup redirect](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url) as a notification. It checks a single-use, ten-minute request against the same session and [GitHub’s installation list](https://docs.github.com/en/rest/apps/installations#list-app-installations-accessible-to-the-user-access-token). New installs must return matching state. Updates can omit state only for the previously verified installation and require the saved tab nonce. The app, personal account and active installation must match. A changed installation invalidates publication approval.

## Data and limits

The personal request is stored in session storage while drafting. Saved records and return pointers use account-scoped browser storage. Sign-out hides them. Use a personal device. Agent launch links can appear in browser history. They contain a standard task, repository, branch and commit. No OAuth token or visitor prose travels in them.

Authenticated `POST /github/check` inspects only a repository owned by the signed-in person. Opening a result rechecks the head. Up to 32 pending previews are held in process memory, one per session. A same-origin form posts a one-use 60-second ticket to `/preview` in a script-only sandbox. Expiry, sign-out and restart invalidate access. Headers disable caching and restrict the frame. No arbitrary build, URL fetch or credential is available to preview code. Keep the single-worker deployment while sessions and tickets are in memory.


The browser uses OAuth state and [PKCE](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). The API exchanges the code, identifies the account by numeric ID and checks Copilot. GitHub credentials stay in server memory. The tab stores an opaque Branchloom session handle for up to an hour. Sign out when done. A restart ends all sessions. Drafts, source information and earlier edits remain on the device after sign-out. Storage keys are scoped by GitHub user ID. This prevents mixing accounts in the app but does not encrypt local storage. Use a personal browser profile. Before migrating, export older unscoped drafts from the previous site. They are never assigned to a new sign-in automatically.

Each guide turn uses the signed-in user’s Copilot allowance. The server rebuilds the app prompt from the shared workflow, checks its digest, then starts a fresh tool-free Copilot runtime in a temporary directory. **Peek & Tweak** shows Branchloom’s instructions and project input. The SDK can supply its own system defaults. Stopping the browser request discards its reply. A request that has reached Copilot can still count toward usage. This pilot handles one guide turn at a time, with a limit of 12 attempts per account per minute.

Review sends the full handoff to the service, including removed wording. The publisher rechecks the account, project, visibility, source and handoff digest before writing. Only the most recent review in a session is valid, for five minutes and one submission. If GitHub reports an error partway through, inspect the repository before retrying. Configuration changes or lost sessions require a new review.

## Mobile acceptance test

Run the [automated checks](../CONTRIBUTING.md#repository-checks) first. They simulate GitHub and Copilot. The following checks require an authorized live deployment.

1. Use a personal test account without an existing installation. On a phone, start with the guide and sign in. Check the return to `#idea`. Enter a short idea. Search for a public source and pin it. Try a recommendation, reopen the idea and prepare a Seed. Open Peek & Tweak and change the style. Check a quote, correct the guide and confirm one step. Inspect the proposed private repository through **Share** → **Review GitHub setup** → **Check GitHub destination**. Connect on GitHub. Verify the draft reopens without sending a guide prompt or creating a repository. Check the destination again, back out once and verify no repository was created.
2. Approve an unused test name. Open the repository and check the README, manifest, process and contribution branch. Repeat an identical save and verify no duplicate commit.
3. Open Fork and choose **My GitHub repositories**. Change the repository selection and check that the list refreshes on return. Select the new Seed. Try a change and check that the approved branch starts at the chosen commit. For a real fork, repeat against a compatible public test project owned by someone else who permits test contributions. Check the comparison link and leave submission to the author.
4. Stop a request, reopen a downloaded handoff and sign out. Verify that restarting the guide or publishing requires sign-in. Check an account without Copilot access stays on the sign-in screen. Also verify a user outside the original invitation list can sign in when public access is configured.

## Living Loom discovery and GitHub AI usage

Open **Public work** or `#living/owner/repository`. Search by project name or enter an exact repository or GitHub URL. The Loom reads public activity, groups recurring terms and displays references and contributor notes without sign-in or model use. No Branchloom manifest is required. Older `#focus/owner/repository` links open this same view.

**Explore with AI** offers three questions about connections, unmet needs and reusable work. Select a thread to narrow the question. After sign-in, **Review sources** checks public evidence against GitHub. If the head changed, refresh the Loom. If a thread falls outside the sample, try **All threads**. Start a private idea from any reviewed source without using AI. Every draft retains the source links, credit and observed default-branch revision. Publishing requires its own confirmation.

The sample covers up to 30 recent commits, 12 pull requests, 12 issues from a 24-item mixed timeline, eight recently updated discussions and the ten most recently pushed among 30 newest forks. When pull requests fill the timeline, a public issue search provides a fallback. For the two most recently pushed forks the reader also tries to pin a default-branch commit. The public REST reads share the host's anonymous rate limit. Discussions use the signed-in GitHub GraphQL connection and require public visibility and read access. Disabled and unavailable sources are marked separately. A readable public commit is required. Neither a missing commit in the sample nor a fork push proves divergence, attribution or adoption.

**What the Guide will see** shows the planned evidence. The server extracts the first short `Thread`, `Intent`, `Outcome`, `Check`, `Remaining` and immutable GitHub commit `Source` trailers as unverified claims. It never follows a trailer link. For a selected thread, the first request includes matching records, up to three neighbors per source type and relevant source commits in the sample.

**Ask the Guide** and **Update suggestions** are single-use actions bound to the signed-in session and a ten-minute review. The server constructs the request, keeps tools off and rejects citations outside the reviewed payload or retained references. Each suggestion must cite a commit and, for a selected thread, at least one record on that thread. **Show on Loom** zooms to exact matches. Sources outside the visible sample remain linked under **Why this idea?**. A violet overlay shows a proposed relationship. Only the Git history determines which stitches glow.

The sprout marks a Guide action. The GitHub badge opens the model settings, usage and status link. In a reply, choose **Usage** for the full history. The account avatar opens the same history directly. The header rounds large counts and the history shows exact reported values. This covers Guide and discovery actions in this pilot, including failed attempts and cache hits. Counts aggregate reported input and output tokens per action. If a usage event is missing or incomplete, the pilot asks GitHub for the totals of that action’s SDK session before closing it. An incomplete reply never triggers a second generation. A dash indicates missing data and an asterisk marks incomplete totals. Other apps, personal agents and GitHub billing are outside this view. The history stores the numeric GitHub account ID, time, action, repository for discovery, state, reported model names, call count and token counts. It excludes prompts, user drafts, provider errors, raw responses and credentials.

### Device storage and refresh

**Review sources** and returning to a saved suggestion check GitHub again without generating a new response. The pilot keeps a temporary receipt buffer in the signed-in session. The browser polls for usage after Guide and discovery actions and while a call is pending. IndexedDB retains completed receipts, including failures, under the numeric GitHub ID on this origin. A receipt ID prevents double counting after reloading. If the browser closes before receiving the final receipt and the session expires, its counts can be missing. This history covers Branchloom activity recorded in this browser. It is separate from a GitHub billing statement.

For each repository, question and thread the device keeps the latest validated themes, source IDs, hashes and an integrity tag. The stored result travels back to the pilot on the next read for that repository. Only a matching account, repository, question, selection and generation contract can reuse it. The server checks the tag and freshly sampled GitHub activity before allowing a zero-token match. A changed sample requires another explicit choice. Prior suggestions enter the update only if all their cited items still match. When some survive, the update includes changed evidence, remaining members of invalidated groups, selected records, related source commits and at most three other records for context. When none survive, the Guide gets a fresh sample. Changing the GitHub App secret or bumping `focus.VERSION` invalidates previous results. No server database or mounted disk is required.

Use a personal browser profile. Sign-out hides these records in the UI. Site data is accessible to other users of the same profile. Clearing site data removes this history, cached results and drafts. Browser eviction and private windows can also limit retention. With storage disabled the UI warns that new records are temporary. Different devices keep independent histories.

### Check a real preview

Use a preview with its own approved GitHub callback. Run on both a phone and desktop. Each run uses the signed-in tester's allowance. Read a public project, inspect the sample and open a source as an idea. Confirm no new AI receipt. Return to the Living Loom and explicitly ask the Guide for suggestions. Check the input and output counts in history. Select a braid, expand **Why this idea?** to inspect its sources, then choose **Start an idea** and ask the Guide once. Sign out and back in on the same device. Check for both receipts and read the unchanged repository again. Expect a cached entry with zero tokens and unchanged totals. With updated evidence, confirm an update is offered before any new AI call. Do not publish a test draft.

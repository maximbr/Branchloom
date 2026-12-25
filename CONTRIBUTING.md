# Contributing to Branchloom

Bring one useful piece of work. A question, a sketch, a translation or a failed test can move a project forward. You can stop after one stage and leave someone else a clear next step.

To [test the experiment](EXPERIMENT.md), give your file or link to someone who missed the conversation. Check what survives. To improve Branchloom itself, [choose Fork](https://pilot.branchloom.org/#fork/maximbr/Branchloom) and select **Find**, or [leave an observation](https://github.com/maximbr/Branchloom/issues/new?template=thought.md).

## Continue from any editor

[Welcome](https://www.branchloom.org/) is the static introduction. [Start with the guide](https://pilot.branchloom.org/#idea) to talk through an idea using your GitHub account’s AI allowance. Go to the [Living Loom](https://pilot.branchloom.org/#living) for live projects. Browse without signing in, copy a starting commit and push your changes to any public branch or fork using the coding tool of your choice. The shared project view checks GitHub automatically.

Sign in to pin a version or contribute through Branchloom. To use another AI, [prepare a brief offline](https://www.branchloom.org/#offline), review it and copy the text into your chat. To bring a reviewed handoff from the offline editor into the pilot, download the file, sign in to [Explorer](https://pilot.branchloom.org/#home) and choose **Open handoff**. GitHub activity and Branchloom stage confirmations are separate. The process below applies to creating or continuing a Branchloom handoff.

## Choose where the work belongs

Start at **What are you bringing?** in the guide. Choose any step, including a test or handoff. Use **Find public work** to search GitHub with your own words. Add a version, inspect its license, then ask the guide to compare what you selected. The guide works from the supplied context. Open **Choose a path** when you are ready.

- **Use what exists** records what fits and one thing to try. You can hand it off without creating a repository.
- **Improve a project** prepares a **Fork**. Check the intent and selected commit. Pick an operation such as **Add** a filter, **Change** the sort order or **Remove** mandatory registration. On publication the publisher creates or reuses a GitHub fork under your account. Owners work directly in their own repository.
- **Start a new project** prepares an independent **Seed**. Choose a repository name and **Public** for open collaboration. The default is **Private**. On first publication the publisher creates the repository under your GitHub account.

Already in **Looming**? **Check public project** checks that the selected version supports Branchloom handoffs. Check the license and run the code yourself before relying on it. From an undecided idea, choose **Review sources before choosing a path → Review file and credits → Save and choose a path**. For a Fork, select **Improve a project**, verify the revision again and choose **Prepare Fork**. If the project lacks the required files, you can keep a reference or contribute from another editor.

Preparing either project copies the original idea and reopens its checks. Review the destination and confirm again. A published project handoff gets a Git branch named `branchloom/<id>`. Keep updating it for the same contribution. To try another approach, use **Make a variation** in **The Loom** or select a checkpoint in **History**. A variation gets its own ID and keeps a reference to the original.

## Check your stage

Choose any step. Open **What to include and why** beside the question or follow a step link below to see the garden example. The [project process](.branchloom/process.js) supplies both checks. Use your own words and observations to meet them.

| Stage | First check | Second check |
| --- | --- | --- |
| [Imagine](https://www.branchloom.org/#learn/imagine) | Describe a real situation. “I have to open every shift to see its day.” | Say who it affects and why. “I can only volunteer on Saturdays.” |
| [Define](https://www.branchloom.org/#learn/define) | Specify a visible change. “Show open Saturdays.” | Give a success and an edge case. Show the next opening, or say when none are available. |
| [Design](https://www.branchloom.org/#learn/design) | Connect a small experiment to the goal. Sketch a Saturday filter. | Explain a trade-off and test it. Can people still find weekday shifts? |
| [Build](https://www.branchloom.org/#learn/build) | Link the exact source or runnable example. | Give launch steps and what you saw when you ran it. |
| [Test](https://www.branchloom.org/#learn/test) | Record the version, steps, expected and actual results. | Try a full Saturday and state what remains untested. A failure is useful evidence. |
| [Share](https://www.branchloom.org/#learn/share) | Identify the starting point and credit everyone who helped. | Summarize evidence or gaps and give one next action. |

The **Share** step helps you write a handoff. The **Share** button opens a review at any step, even for an unfinished file. Confirm the named step to save it and open the next local question. Before replying, use **Review & publish** for a public project or **Review private save** for a restricted one. An idea without a project offers **Choose where to publish**. Check the stage again in the new copy. With the guide, expand each check to see your quoted words. Correct any misunderstanding before confirming. Build and Test also require you to verify what happened. In [manual mode](README.md#choose-how-to-work), check both criteria yourself before choosing **Mark complete**.

## Set up GitHub

**For a public project using a Branchloom handoff, push each passing stage to your contribution branch as soon as you confirm it.** A draft or downloaded handoff alone leaves no public record.

1. Under **Intent, credits and handoff**, add your GitHub handle or preferred credit, what you did and the next step. Record relevant decisions and evidence from outside Branchloom. Add source links before confirming, since changing the source reopens earlier checks.
2. Choose **Share → Review GitHub setup**. Inspect the full history, including earlier edits and removed text. If it contains secrets or private information, prepare a clean handoff before publishing.
3. Verify the signed-in account, repository, visibility, branch, files and any pinned source commit. Authorize the write separately from stage confirmation.

   - In the [local app](README.md#choose-how-to-work) or the [online workspace](hosted/COPILOT.md), select **Check GitHub destination** to see the plan. If prompted online, choose your personal GitHub account and share only the repositories you need. After returning, check the destination again.
   - To publish from a downloaded copy, use **Copy GitHub task** with a connected coding agent, or **Download handoff** and run these commands from a trusted Branchloom checkout.

     ```sh
     gh auth login
     python publish.py /path/to/handoff.json
     ```

4. Verify the new commit on GitHub. The publisher writes `.branchloom/contributions/<id>.json` with the checkpoint history and parent references. Commit and push code, sketches and tests separately on **the same branch**. Share the commit link.
5. Repeat for each passing stage. Identical saves are skipped. If histories conflict, open the latest handoff or create a variation. Inspect the destination before retrying a partial setup.

Private and internal projects keep their access restrictions. A private push is visible only to authorized people.

## Pick up a request

### Leave feedback

1. On Welcome, open **Why GitHub? → Request a feature**. In an example, open **Branchloom Guide → Suggest a change**. Then choose **Continue with GitHub AI**. Sign in with a GitHub account that has AI access. Only the example name travels to the guide. Your draft starts on the pilot.
2. Pick what to add, improve or remove. Say who needs it and when. **Ask the guide** sends your words and project context to GitHub AI. Check the wording and choose **Confirm and review commit** when ready. This saves a local draft.
3. Inspect the history, including removed text, and your credit. **Check GitHub destination** previews the account, repository, visibility and files. GitHub may ask you to grant repository access. You can still stop.
4. Approve the public commit only if you want to publish that history. Contributors create or reuse their own public fork. The project owner uses a separate branch in the original repository. Copy the commit link for an exact reference. Opening a pull request is optional.

For a quick discussion, choose **Open a simple issue without AI**. Keep private details out of the sentence. **Review on GitHub** puts it in a URL that may remain in browser history. Choose **Create** on GitHub to publish a public issue. The issue can change over time.

### Bring a request into a change

1. In [Branchloom’s Living Loom](https://pilot.branchloom.org/#living/maximbr/Branchloom), select **Feedback commits**. Choose **Check now** for a recent push. The automatic scan covers the six most recently pushed forks among the listed forks. If a contribution is outside that window, use its commit link or inspect the fork directly on GitHub.
2. Choose **Loom it in**. Read the original commit and verify the recorded names and roles. GitHub accounts, commit authors and contributors can differ. For a simple issue, select **Open issues**, read the discussion and check that the reporter is the right person to credit.
3. Use **Copy coding task** or **Copy credit** in your editor. To keep the source in Branchloom, choose **Start credited draft** when signed in or download the handoff as a guest. Use **Choose a path → Improve a project** to prepare a separate project copy.
4. Test the change. Check **Share → Creative credits** and the PR’s **Credits** for the requester, source link and everyone who helped build and test it. Starting a draft never publishes, merges or closes anything.

## Loom in a prototype

When you bring work together into a prototype or release, **credit every contributor**, however small their contribution.

1. In the **Contribution map**, use **Scan GitHub** for public handoffs and check **Repository coverage** for gaps. Select **Compare** on the records you used, then **Combine**. The new draft keeps source checkpoints and credits. Combining with an undecided idea leaves the destination open. Combining distinct project destinations produces a private Seed. Check the destination before publishing.
2. In the Living Loom, choose **Loom it in** on the contribution. **Copy coding task** starts from commits that changed the selected `.branchloom/contributions/<id>.json`. A later push to the same branch can be unrelated. Inspect each diff and skip work already present.
3. On a separate integration branch, cherry-pick only the necessary isolated commits with `git cherry-pick -x`. For a mixed commit, take only the relevant changes, preserve the handoff history and record the source SHA. The agent can decide which additional implementation or test commits are useful. Explain each extra SHA in the PR. Never import the whole branch by default.
4. Run the combined result. Record the runnable commit, launch steps, observed results and outstanding questions.
5. Open **Share → Creative credits**. Check each entry against the source branches, issues, reviews and offline work. Add missing names, roles and links in Share or under **Intent, credits and handoff**. Respect how people want to be credited.
6. Choose **Copy credits**. Include the reviewed list with the build and in the pull request. Verify the base branch and diff before submitting. Publishing a stage, opening a pull request and merging are separate actions.

Each credit should answer **who, what and where**. For example, “Lee tested the filter and found a full Saturday listed as available.” Link that entry to the Test checkpoint on `lee/garden`’s `branchloom/full-shift` branch. Include ideas, design, documentation, code and integration on the same terms.

Keep the project’s license and notices with the work. Branchloom itself uses the [MIT license](LICENSE).

## Change Branchloom

Check the [architecture](ARCHITECTURE.md) against the actual screens. Include an observed outcome and an open question. If you propose changing the founding intent, preserve the original wording and show one situation where the two promises lead to different decisions.

Edit stage questions, prompts and criteria in [.branchloom/process.js](.branchloom/process.js). Keep stable stage IDs. Update the process version and [manifest](.branchloom/manifest.js) together when changing the process. See [protocol compatibility](PROTOCOL.md).

## Repository checks

Use Node 22+ and Python 3.10+ at the repository root with the local app stopped. The bridge test needs port 8765.

```sh
node --test tests/*.test.cjs
python -m unittest
node hosted/build.mjs
```

The [tests](tests/) simulate model calls and GitHub writes. They check links, the [public assets](app/assets.json), [Worker build](hosted/README.md) and browser-to-publisher handoff. Keep `hosted/dist/` out of Git.

To run the browser smoke test after building, use a Python virtual environment.

```sh
python -m pip install playwright==1.62.0
python -m playwright install --only-shell chromium
python -m automation.pr_smoke
```

The test uses the current checkout. It checks Welcome without JavaScript, the header artwork on both sides of the navigation breakpoint, the preview image, the link copied from a tagged URL and the help for each step. It starts a static server and the hosted
Python app on temporary loopback ports. Chromium exercises the path from Welcome to a guided idea, search, recommendation, compatible Fork and independent Seed, offline briefs and clipboard fallback,
denied and successful sign-in, installation and access updates, a repeated
callback, draft review, Fork, Explorer, The Loom, Seed, sign-out, recovery on the old host and
an offline handoff at phone and desktop widths. The browser routes each site
to its local server. GitHub responses and Copilot access are simulated.
[Personal-agent checks](automation/roundtrip.py) exercise the real local publisher, sign-in return, branch selection, preview response, sandbox and local confirmation. The external agent push is a fixture. No production accounts, credentials or deployment are needed.

Before release, exercise Seed and Fork, change a prompt preference, cancel a request and reopen [an older handoff](contributions/first-handoff.json). Verify that human confirmation and GitHub authorization remain separate. Try the [five-minute test](INTENT.md#the-five-minute-test). Updating `main` publishes the static site through GitHub Pages. The [Render pilot](hosted/COPILOT.md#shared-release-branch) builds the same branch with its own runtime settings. The Worker has a separate release process.

## Reviewing a pull request

Use the [PR template](.github/pull_request_template.md). Complete every section.
Under **Credits**, name each contributor and their role, and link a GitHub
branch, commit, PR, issue or handoff. For example, “Branchloom contributors
built the [Explorer](https://github.com/maximbr/Branchloom/pull/2).”
When changing a handoff include its parent credits verbatim. Check the names
and sources yourself. The check verifies structure and recorded parent credits,
not authorship, link availability or unrecorded work.

Read **Contribution review** in the Actions summary. Only small prose edits
to existing README.md, DESIGN.md or docs Markdown files qualify for low risk
(up to three files and 60 added plus removed lines). App CSS and WebP edits
raise risk to medium. Everything else, including new files, deletions and CI
changes, defaults to high. Review the actual diff even for low risk.
[AI review guidance](.github/copilot-instructions.md) supplements human review.

Maintainers should require **Repository checks** and **Contribution review**
on up-to-date PRs to main. Enable GitHub auto-merge individually only after a
maintainer reviews a low-risk diff. Recheck after every push. Medium and high
risk changes need a manual merge decision. Classification does not grant write
access or enforce who clicks Merge. Never run PR code with release credentials.

**Repository checks** requires **Build and tests** to pass. On pull requests
it also requires **PR smoke** to pass. That job builds and runs GitHub's
temporary merge of the PR with main on the Actions runner. A production
outage cannot fail this test.

**Production smoke** runs in the separate **Production** workflow after
pushes to main, daily at 04:17 UTC and on manual runs against main. It waits
for the deployment, requires Render to report the expected commit, checks
liveness, readiness and Copilot access policy, then compares each site's
HTML and key assets with that commit. Keep it separate from merge requirements.
On failure, inspect both deployment histories for the expected SHA, retry
the deployment or revert via PR, then rerun **Production** against main.
The Worker remains separate.

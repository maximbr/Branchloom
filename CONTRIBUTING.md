# Contribute

Choose **Seed** to start independently. Choose **Branch** to work from an existing GitHub project. To contribute to Branchloom itself, choose **Use Branchloom itself** or [leave an observation](https://github.com/maximbr/Branchloom/issues/new?template=thought.md).

## Make the outcome clear

| Choice | Example | What to check |
| --- | --- | --- |
| Seed | Find a garden where I can volunteer. | A neighbor finds one open shift. |
| Add | Filter gardens by weekend availability. | The filter excludes weekdays and handles an empty result. |
| Change | Show the same garden list in under one second. | Compare the same query and device before and after. |
| Remove | Stop requiring registration to browse. | Guests can browse. Existing members keep their saved gardens. |

In a supported browser, select **Start with the guide**. If you see **Save draft for later**, use **Share** → **Download handoff** and transfer it to a supported browser or the [local app](README.md#choose-how-to-work). Answer one question at a time. Open **Peek & Tweak** to adjust how the guide explains things. Expand a check to inspect the words the guide quoted. If it misunderstood, reply with a correction or use **Edit your words**. You decide whether to confirm each step.

In the downloaded or local app, choose **AI settings** → **Off** or **Optional** to work manually at any stage. In either mode, record what you actually tried and what remains uncertain. If you stop early, leave a next step. To explore another checkpoint, use **History**. Local variations and comparisons leave their sources intact.

## Set up GitHub

1. Check the project intent, repository name and visibility. For Seed, open **Project settings** before starting to choose a name and visibility. New projects default to private. Choose public if anyone should be able to discover the project.
2. In guided mode, confirm a step, then choose **Share** → **Review GitHub setup**. In manual mode, select **Review seed** or **Review branch** when starting. For a saved draft, use **Share** → **Review GitHub setup**. Read the full history, including earlier edits.
3. In the [local app](README.md#choose-how-to-work) or the configured [Copilot mobile pilot](hosted/COPILOT.md), choose **Check GitHub destination**. Confirm the account, destination and files. On the public site without the pilot, use **Copy GitHub task** with a capable agent or download the JSON and run the command below from the trusted Branchloom checkout.

```sh
python publish.py /path/to/handoff.json
```

The publisher writes the handoff on the contribution branch. Seed also initializes the new repository's default branch. Branch uses the owner's repository directly or creates or reuses a personal fork. Each contribution has its own `branchloom/<id>` branch. A repeat save skips identical work and rejects conflicts. Add implementation files separately on that branch. The guide can propose code and test steps. It cannot run the code or publish it. Review the proposed pull request on GitHub, check the base and diff, and submit it when ready.

GitHub organization policy and your account permissions determine whether a private fork can be created. If a GitHub operation stops halfway through, inspect the destination before retrying. An existing repository with a different project ID is never adopted.

## Change Branchloom

Include an observed outcome and an open question. Preserve the founding wording when proposing a change to it. Show one situation in which the old and new promises lead to different decisions.

Change stage questions, prompts and criteria in [.branchloom/process.js](.branchloom/process.js). Keep stable stage IDs. Update the process version and [manifest](.branchloom/manifest.js) together when changing the process. See [compatibility](PROTOCOL.md).

## Repository checks

From the repository root, use Node 22+ and Python 3.10+ with the local app stopped. The bridge test needs port 8765.

```sh
node --test tests/*.test.cjs
python -m unittest
node hosted/build.mjs
```

The [tests](tests/) use simulated model calls and GitHub writes. They check document links, the shared [public asset list](app/assets.json), the [Worker build](hosted/README.md) and the browser-to-publisher handoff. Keep generated files in `hosted/dist/` out of Git.

Before release, exercise both paths, change a prompt preference, cancel a request and reopen [an older handoff](contributions/first-handoff.json). Verify that human confirmation and GitHub authorization remain separate. Use the [five-minute test](INTENT.md#the-five-minute-test) for usability feedback. Updating `main` publishes the static site through GitHub Pages. The Worker and Copilot API each have a separate release process.

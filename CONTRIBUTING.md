# Contribute

Choose **Seed** to start independently. Choose **Branch** to work from an existing GitHub project. To contribute to Branchloom itself, choose **Use Branchloom itself** or [leave an observation](https://github.com/maximbr/Branchloom/issues/new?template=thought.md).

## Make the outcome clear

| Choice | Example | What to check |
| --- | --- | --- |
| Seed | Find a garden where I can volunteer. | A neighbor finds one open shift. |
| Add | Filter gardens by weekend availability. | The filter excludes weekdays and handles an empty result. |
| Change | Show the same garden list in under one second. | Compare the same query and device before and after. |
| Remove | Stop requiring registration to browse. | Guests can browse. Existing members keep their saved gardens. |

In the online workspace, select **Start with the guide**. Answer one question at a time. Open **Peek & Tweak** to adjust how the guide explains things. Expand a check to inspect the words the guide quoted. If it misunderstood, reply with a correction or use **Edit your words**. You decide whether to confirm each step.

In a local manual workspace, you can work at any stage. In either mode, record what you actually tried and what remains uncertain. If you stop early, leave a next step. To explore another checkpoint, use **History**. Local variations and comparisons leave their sources intact.

## Set up GitHub

1. Check the project intent, repository name and visibility. New seeds default to private. Choose public if anyone should be able to discover the project.
2. In guided mode, confirm a step, then choose **Share** → **Review GitHub setup**. In manual mode, select **Review seed** or **Review branch**. Read the full history.
3. In the [local app](README.md#choose-how-to-work), choose **Check GitHub destination**. Confirm the account, destination and files. On the website, use **Copy GitHub task** with a capable agent or download the JSON and run the command below from the trusted Branchloom checkout.

```sh
python publish.py /path/to/handoff.json
```

Seed initializes the new repository's default branch. Branch uses the owner's repository directly or creates or reuses a personal fork. Each contribution has its own `branchloom/<id>` branch. A repeat save skips identical work and rejects conflicts. Add implementation files on that branch. Review the proposed pull request on GitHub, check the base and diff, and submit it when ready.

GitHub organization policy and your account permissions determine whether a private fork can be created. If a GitHub operation stops halfway through, inspect the destination before retrying. An existing repository with a different project ID is never adopted.

## Change Branchloom

Include an observed outcome and an open question. Preserve the founding wording when proposing a change to it. Show one situation in which the old and new promises lead to different decisions.

Change stage questions, prompts and criteria in [.branchloom/process.js](.branchloom/process.js). Keep stable stage IDs. Update the process version and [manifest](.branchloom/manifest.js) together when changing the process. See [compatibility](PROTOCOL.md).

Run `node --test tests/*.test.cjs` and `python -m unittest` with Node 22+, Python 3.10+ and the bridge stopped. Tests simulate GitHub writes and model replies. Run `node hosted/build.mjs` for the [hosted build](hosted/README.md). Try the [phone test](INTENT.md), interrupt a request and reopen an older handoff. Changes to the guide must keep each stage's checks, the contributor's decision and GitHub authorization independent of model output.

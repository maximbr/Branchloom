<p align="center"><img src="app/woven-tree.webp" alt="Living branches interwoven with Git commits" width="220"></p>

# Branchloom

Describe what someone should be able to do. Branchloom helps you turn that idea into a change someone can try, check and build on. You can stop after one useful observation and pass it on.

[Open Branchloom](https://www.branchloom.org/) · [Download for offline use](https://github.com/maximbr/Branchloom/archive/refs/heads/main.zip)

## Choose a starting point

| Path | Start here when you want to… | After you approve GitHub setup |
| --- | --- | --- |
| [Seed](https://www.branchloom.org/#seed) | Start independently, even if a similar solution exists | Create a repository with a README, project intent, process and first contribution branch. The default visibility is private. |
| [Branch](https://www.branchloom.org/#branch) | Add, change or remove a capability in a compatible project | Create a contribution branch from the selected commit, using a fork when needed. Review the changes before submitting a pull request. |

Both paths begin with a draft on your device. Starting a draft makes no changes on GitHub.

## From intent to outcome

“I only have Saturday mornings free and I want to find a garden shift.” The guide might ask what should happen when all the shifts are taken. “Show the next available Saturday” gives someone a concrete test.

1. **Imagine and Define** who needs the change and what success looks like.
2. **Design and Build** a small experiment. Record how to try it and what ran.
3. **Test and Share** the result, including failures, open questions and a next step.

Online, the AI guide asks one question at a time. **Peek & Tweak** lets you inspect the prompts and change the explanation or focus. Each step keeps its two checks. Open each check to see which of your words the guide used. Correct the proposal or confirm it yourself. Build and Test also ask you to verify what actually happened.

## Choose how to work

| Where | AI guidance | GitHub access |
| --- | --- | --- |
| [www.branchloom.org](https://www.branchloom.org/) on GitHub Pages | Required to progress. Uses the browser’s on-device model. If unavailable, save a draft and transfer it to another device. | Look up public projects. Use a GitHub-connected coding agent or the local app for writes. |
| [Downloaded copy](https://github.com/maximbr/Branchloom/archive/refs/heads/main.zip) | Unzip and open `index.html`. In **AI settings**, choose Off, Optional (default) or guided browser AI. | File exchange works offline. GitHub needs a connection. |
| [Local app](http://127.0.0.1:8765/) | Run `python local.py` with Python 3.10+. Also supports guided Ollama and optional connected agents. | Sign in with `gh auth login` to find accessible private projects and approve GitHub actions. |
| [Copilot mobile pilot](hosted/COPILOT.md) · disabled until configured | Invited testers sign in with GitHub and use their own Copilot allowance. | Select accessible projects, review a destination and approve writes on a phone. |
| [Separate Worker deployment](hosted/README.md) | Required to progress. Sends the current contribution to Cloudflare Workers AI. Works without a browser model or personal AI account. | Same public lookup and handoff options as GitHub Pages. |

## Pass it on

Use **Share** → **Download handoff** at any point. Read the history first. It includes previous edits and removed text. Unsent replies stay in the editor. Use **Open handoff** on another device or in another workspace.

**The Loom** shows local drafts and can scan a public project and its forks. Compare drafts, make a variation or combine contributions while keeping the original authors’ credit.

To publish from guided mode, confirm a step and choose **Share** → **Review GitHub setup**. Follow the [GitHub instructions](CONTRIBUTING.md#set-up-github) to review the account, files and destination.

[Founding intent](INTENT.md) · [Contribute](CONTRIBUTING.md) · [AI settings](AGENTS-SETUP.md) · [Protocol](PROTOCOL.md) · [MIT license](LICENSE)

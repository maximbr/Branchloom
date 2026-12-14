<p align="center"><img src="app/woven-tree.webp" alt="Living branches interwoven with Git commits" width="220"></p>

# Branchloom

**Have a thought? Let’s build on it.**

Describe what someone should be able to do. The online AI guide asks one question at a time, helps you try a small change and checks what actually happened. You can leave a useful handoff at any point.

[Open Branchloom](https://www.branchloom.org/) · [Download for offline use](https://github.com/maximbr/Branchloom/archive/refs/heads/main.zip)

## Choose a starting point

| | What you bring | What Branchloom prepares |
| --- | --- | --- |
| [Seed](https://www.branchloom.org/#seed) | A new idea or an independent take on an existing solution | A new GitHub repository with a README, project intent, process and first contribution branch |
| [Branch](https://www.branchloom.org/#branch) | A compatible repository and a capability to add, change or remove | A fork when needed, a dedicated branch based on the selected commit and a link to review a pull request |

## From intent to outcome

Start with one sentence, such as “I only have Saturday mornings free and I want to find a garden shift.” The guide can ask what should happen when every shift is taken. Your answer gives the next contributor something they can test.

1. **Imagine and Define** who needs the change and what success would look like.
2. **Design and Build** the smallest useful experiment. Ask the guide to help sketch it. Record how someone can try it and what ran.
3. **Test and Share** the result, including failures, unanswered questions and a next step.

Open **Peek & Tweak** to see the actual messages, request an example or change the focus. The guide must still use the same checks. Expand a check to see the words behind it. Correct the proposal or confirm it yourself. For Build and Test, confirm that the observations match what happened.

Drafts stay in this browser. An unsent reply stays in the editor. **Share** can export the full history, including text you removed. Read it before sharing.

## Choose how to work

- **On the web**, AI guidance is required for both paths. No separate AI account or API key is needed. The [hosted build](hosted/README.md) sends the current contribution to Workers AI. The static build requires a compatible browser with on-device AI. If the guide is unavailable, retry or download your draft.
- **For GitHub from the web**, find a public project by account or repository. After confirming a step, choose **Share** → **Review GitHub setup**. The guide has no GitHub permissions. Use **Copy GitHub task** with a GitHub-connected coding agent or transfer the handoff to the local app.
- **For direct GitHub actions**, run the local app with Python 3.10+ and GitHub CLI. Sign in with `gh auth login` if needed. Run `python local.py`, then open [Branchloom locally](http://127.0.0.1:8765/). Review the account and destination before confirming. No AI account is needed.
- **Offline**, unzip the download and open `index.html`. Use **AI settings** to turn AI off, keep the optional tools (default) or choose guided mode with a browser model or local Ollama through the companion. GitHub discovery and writes require a connection.

**The Loom** shows drafts and can scan a public project's forks. Compare contributions or combine them while retaining each parent's credit. Transfer drafts between the website and local app with **Download handoff** and **Open handoff**.

[Founding intent](INTENT.md) · [Contribute](CONTRIBUTING.md) · [Agent setup](AGENTS-SETUP.md) · [Protocol](PROTOCOL.md) · [MIT](LICENSE)

# The guide and local AI settings

## Online

Use [About](https://www.branchloom.org/#about) and [How it works](https://www.branchloom.org/#learn) without an account. [Tune anything](https://pilot.branchloom.org/#idea) opens the guide with an empty idea or your earlier note. [Tune the Loom](https://pilot.branchloom.org/#idea/branchloom) keeps a separate note and links to Branchloom as a source. No repository choice is required. GitHub Copilot is currently the only fully integrated AI provider online. The [workspace](hosted/COPILOT.md) checks Copilot access when you sign in for the guide. If you signed in to use a personal agent, the check happens when you ask the guide. A sign-in check sends no project text. Guide requests use your own allowance. When you need repository access, Branchloom takes you to GitHub to confirm your personal account and select repositories. You approve GitHub writes separately back in Branchloom.

Select a step under **What are you bringing?** and open **What to include and why**. Its example and checks are built in. Changing the selection preserves your words. Reading the help sends no prompt and supplies no evidence.

**Peek & Tweak** shows the next prompt and the last request for the current step. Choose plain language, an example or more detail, then choose what the guide should focus on. Only these preferences change the instructions. Leave the panel open when you confirm a step to preview the next request before sending. Confirming a stage shows the next question locally. You can publish the confirmed stage or pass on a file before choosing **Ask the guide** again.

The guide sees the current contribution, including notes, context, source links and credits when present. Inspect the preview before sending private information. Simply opening a handoff does not contact a model. Find public work sends the search words you type to GitHub. The guide can compare selected references when asked. It has no automatic code index.

## Offline

For the [Run on your own guide](https://www.branchloom.org/#welcome/local), use a coding agent that can run terminal commands on your computer. Or use Git and Python 3.10+ directly.

```sh
git clone https://github.com/maximbr/Branchloom.git
cd Branchloom
python local.py
```

If you have a checkout, start in its root and run only the last command. Visit [the local workspace](http://127.0.0.1:8765/). For private repositories and publishing through the local companion, sign in using `gh auth login` in a terminal. Check the account with `gh auth status`. Verify the destination and review the diff before a push.

For a quick prompt to paste elsewhere, use the [offline brief](https://www.branchloom.org/#offline). The settings below are for a downloaded copy or the local companion.

Open the downloaded `index.html` or run `python local.py` with Python 3.10+ and open [the local workspace](http://127.0.0.1:8765). Choose **AI settings** in the footer. The choice is saved in that browser and applies after reload.

| Setting | What it does |
| --- | --- |
| Off | Edit and complete steps yourself. No AI requests or agent controls. |
| Optional (default) | Use **Draft** or **Review** when you choose. Copy the prompt to a chat or use a local connection. |
| Guided with browser AI | Use the same guided steps on supported devices. A model download may be needed first. |
| Guided with Ollama | Use the Python companion to choose an installed local model. |

**Use your personal AI account.** Choose **Optional** and open a contribution. Select **Draft** or **Review**, inspect the prompt and copy it into your own ChatGPT, Gemini or other AI chat. Paste the reply back into Branchloom. Only share material you intend to send. This manual exchange needs no provider key in Branchloom.

Transfer drafts between browser origins using a handoff. Download any older drafts before switching hosts or moving from a shared browser profile to a signed-in workspace.

## GitHub access

Once the idea has a project destination and AI is enabled, **Copy GitHub task** includes the full handoff and instructions to set up a Seed or Fork. Use a coding agent that can perform the requested GitHub operations. A read-only connector can help review a draft. A provider's GitHub connection belongs to that provider. The local Branchloom publisher uses your GitHub CLI session separately.

Never paste tokens into handoffs or prompts. Check the repository, visibility, history and proposed files before approving publication.

## Ollama

Install a local model with structured output support. For offline use, set `OLLAMA_NO_CLOUD=1` on the Ollama service and restart it. For continuous guidance, choose **Guided · local Ollama model** in **AI settings**. For optional help, choose **Draft** or **Review** → **Use a connected agent** → **Find models**. The companion listens on 127.0.0.1 at port 8765. It contacts Ollama locally on port 11434.

## Signed-in agents in optional mode

Choose one client. Replace the path with the absolute script path. Run the client and bridge on the same machine.

**Codex**

```sh
codex mcp add branchloom -- python "/path/to/relay_mcp.py"
```

**Claude Code**

```sh
claude mcp add --transport stdio branchloom -- python "/path/to/relay_mcp.py"
```

**Google Antigravity** · merge into `mcp_config.json`

```json
{"mcpServers":{"branchloom":{"command":"python","args":["/path/to/relay_mcp.py"]}}}
```

Reload the client. Select it in **Use a connected agent**. Send the displayed instruction to the client, then choose **Get reply**. The code grants access to this task for 15 minutes. Cancel it to close access early. The provider may process the task online under your account.

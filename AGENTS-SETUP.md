# The guide and local AI settings

## Online

The guide is part of both Seed and Branch. The browser and Worker guides require no personal AI provider login. The [public site](https://www.branchloom.org/) uses the browser’s built-in [Prompt API](https://developer.chrome.com/docs/ai/prompt-api). The availability check does not download a model. If **Save draft for later** appears, use **Share** → **Download handoff** and open the draft in a supported browser or the local app. A [separate Worker deployment](hosted/README.md) can supply AI to browsers without a model.

The [Copilot mobile pilot](hosted/COPILOT.md) is disabled by default. When configured, invited contributors sign in with GitHub and use their own Copilot allowance. GitHub App installation sets which repositories the app can access. A separate review authorizes each write.

**Peek & Tweak** shows the next prompt and the last request for the current step. Choose plain language, an example or more detail, then choose what the guide should focus on. Only these preferences change the instructions. Leave the panel open when you confirm a step to preview the next request before sending. With the panel closed, continuing asks the next question automatically.

The guide sees the current contribution, including notes, context, source links and credits when present. Inspect the preview before sending private information. Simply opening a handoff does not contact a model.

## Offline

Open the downloaded `index.html` or run `python local.py` with Python 3.10+ and open [the local workspace](http://127.0.0.1:8765). Choose **AI settings** in the footer. The choice is saved in that browser and applies after reload.

| Setting | What it does |
| --- | --- |
| Off | Edit and complete steps yourself. No AI requests or agent controls. |
| Optional (default) | Use **Draft** or **Review** when you choose. Copy the prompt to a chat or use a local connection. |
| Guided with browser AI | Use the same guided steps on supported devices. A model download may be needed first. |
| Guided with Ollama | Use the Python companion to choose an installed local model. |

Transfer drafts between browser origins using a handoff.

## GitHub access

With AI enabled, **Copy GitHub task** includes the full handoff and instructions to set up a Seed or Branch. Use a coding agent that can perform the requested GitHub operations. A read-only connector can help review a draft. A provider's GitHub connection belongs to that provider. The local Branchloom publisher uses your GitHub CLI session separately.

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

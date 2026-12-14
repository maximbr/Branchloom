# Optional agent bridge

For any chat app, use **Draft** or **Review** and copy the prompt. No setup is needed. Check private project names, source links and notes before sharing.

**Copy GitHub task** includes the full handoff and instructions to set up a Seed or Branch. Use a coding agent that can perform the requested GitHub operations. A read-only connector can help review a draft. A provider's GitHub connection belongs to that provider. The local Branchloom publisher uses your GitHub CLI session separately.

Never paste tokens into handoffs or prompts. Check the repository, visibility, history and proposed files before approving publication.

For local tools, run `python local.py` with Python 3.10+ and open [the workspace](http://127.0.0.1:8765). Transfer drafts between browser origins using a handoff.

## Ollama

Install a local model with structured output support. For offline use, set `OLLAMA_NO_CLOUD=1` on the Ollama service and restart it. In a stage, choose **Draft** or **Review** → **Use a connected agent** → **Find models**. The bridge uses port 11434 and sends text only.

## Signed-in agents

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

<p align="center"><img src="branchloom.svg" alt="Branchloom woven tree" width="160"></p>

# Branchloom

**Have a thought? Let’s build on it.**

Branchloom is a free software project for people building software together with the AI agent of their choice. Bring an observation, a sketch, a test, or working code. Leave something another person can use.

## Our founding intent

Anyone should be able to take an idea for free software as far as they want, then leave it so someone else can understand the aim, try what exists, and carry it further.

[Read the intent and its test](INTENT.md) · [Inspect the founding handoff](contributions/founding.json)

On the home page, choose **Propose a change** to question any part of Branchloom. Your copy carries the original purpose into each prompt and handoff.

## Start here

[Download Branchloom](https://github.com/maximbr/Branchloom/archive/refs/heads/main.zip), unzip it and open `index.html` in your browser. No installation, account or API key is required. A static web server can serve the same directory.

- **Start with an idea** and write one sentence. Pick any stage.
- **Copy prompt** into your AI agent. Review what it will receive, including earlier notes. Give it access to source files separately when needed.
- **Bring the result back** by pasting useful parts into the workspace. Correct mistakes and record decisions or tests in your own words.
- **Save handoff** at any point. Pass the JSON file along with the source or preview it references. Someone else can choose **Open a handoff** to continue.

Try [our first open question](contributions/first-handoff.json) using **Open a handoff**. Help us find out how well this process works.

## The process

| Stage | Question | Useful outcome |
| --- | --- | --- |
| Imagine | What if? | A specific example |
| Define | What should change? | A rule and a way to check it |
| Design | How could it work? | A choice someone can try |
| Build | Can we experience it? | Runnable code and instructions |
| Test | Did it help? | Expected and observed results |
| Share | Who can build on it? | A handoff with a next step |

Start anywhere. Revisit any stage when the evidence changes. If a fix restores agreed behavior, reference that agreement. For a feature, describe the new behavior people are being asked to accept.

## What we value

Start with intent. Make it tangible. Explore freely. Show the outcome. Leave a way in. Keep it open.

## Working on Branchloom

This repository hosts the method and the application. Projects using it keep their own code and decisions. See [how to contribute](CONTRIBUTING.md), the [prompt guide](PROMPTS.md), and [agent instructions](AGENTS.md).

The browser keeps one local draft when storage is available. Export before changing devices, browsers or file locations. Handoffs are plain text and include notes from all stages. Remove sensitive material before sharing. Code, attachments and external agent conversations travel separately.

[MIT license](LICENSE)

## Run with a model

From the extracted folder, run `python local.py` with Python 3.10 or newer. Open http://127.0.0.1:8765 and expand **Draft or review with an agent** below the stage result. The Python service uses only the standard library. The file and server versions have separate browser storage. Use a handoff to transfer your work.

### Fully offline

Install Ollama and download a local text model that supports structured output before disconnecting. Set `OLLAMA_NO_CLOUD=1` in the Ollama service environment and restart Ollama. Check its logs for cloud disabled. Choose **Find local models**, select a model, and choose **Draft** or **Review stage**. The adapter uses the local runtime at 127.0.0.1:11434. It sends text only. Code must be run separately. [Ollama local configuration](https://docs.ollama.com/faq)

### Use an existing agent account

Sign in through your provider's own app. Plan eligibility, limits, model selection and processing follow that app. Branchloom exposes tools to the agent through MCP. The agent can receive the full contribution record, so review the notes before sharing a task code. Branchloom never requests a provider password, session cookie or API key.

Register the tools once with your preferred client. Substitute the absolute path to relay_mcp.py. Use python3 or an absolute Python executable if appropriate. Keep the agent and local.py in the same network environment.

**Codex CLI**

```sh
codex mcp add branchloom -- python "/absolute/path/to/relay_mcp.py"
```

**Claude Code**

```sh
claude mcp add --transport stdio branchloom -- python "/absolute/path/to/relay_mcp.py"
```

**Google Antigravity**

Merge this entry into the client's mcp_config.json, preserving other servers. Use forward slashes for Windows paths.

```json
{
  "mcpServers": {
    "branchloom": {
      "command": "python",
      "args": ["/absolute/path/to/relay_mcp.py"]
    }
  }
}
```

Reload the agent and check that read_stage, return_draft and return_review are available. See [Codex](https://developers.openai.com/codex/mcp/), [Claude Code](https://code.claude.com/docs/en/mcp) and [Antigravity](https://antigravity.google/docs/cli/mcp/).

1. Choose the client and click **Draft** or **Review stage**. This creates a temporary task in memory. The selector personalizes the instructions. Any connected client with the code can read the task.
2. Paste the displayed instruction into the signed-in agent. Allow it to use the tools. The code expires in 15 minutes. Cancel closes it early. Restarting the service clears all tasks.
3. Choose **Get reply**. Append a useful draft or edit the result yourself. Review again after revising. The provider can process the record online. A web chat without local MCP can use **Copy prompt** instead.

### Deciding when to move on

Each stage has two checks in local.py. The reviewer must supply a matching excerpt for each and identify unresolved gaps. The service checks that each excerpt occurs in the submitted stage. This checks attribution only. People verify actual behavior and decide when to advance. The reviewer sees text and cannot execute tests. A failed experiment with adequate evidence can complete Test and point back to Build.

The latest review travels with that stage in the JSON handoff. An edit clears reviews for that stage and later ones. Global edits clear all reviews. Record any lasting decisions in notes. The app has no automatic publishing or approval step.

Run `python -m unittest -v` while local.py is stopped to test the local bridge and simulated model responses.

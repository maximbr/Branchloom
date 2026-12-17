<p align="center"><img src="app/woven-tree.webp" alt="Branches woven together with Git commits" width="180"></p>

# Branchloom

**Branchloom is an experiment in social free software.** Can someone who spots a problem shape the result as directly as the person who writes the fix? You can describe a problem, sketch a screen, write code or try a prototype on your phone. Leave enough for the next person to pick up your work and give you credit.

[Welcome](https://www.branchloom.org/) · [Living Loom](https://pilot.branchloom.org/#living) · [About the Experiment](https://www.branchloom.org/#about) · [Open workspace](https://pilot.branchloom.org/#home) · [How it works](https://www.branchloom.org/#learn) · [How to contribute](CONTRIBUTING.md) · [Download for offline use](https://github.com/maximbr/Branchloom/archive/refs/heads/main.zip)

## Try the Loom

Start with a sentence about something you want to make easier. Or try an example without signing in.

| Where you are | What you can do |
| --- | --- |
| [Welcome · www.branchloom.org](https://www.branchloom.org/) | Try static examples, keep a local idea and download a handoff. No GitHub API calls or sign-in here. |
| [Living Loom · pilot.branchloom.org](https://pilot.branchloom.org/#living) | Read public GitHub activity and copy a starting point without an account. |
| [Signed-in workspace · pilot.branchloom.org](https://pilot.branchloom.org/#join) | Pin a version to an idea, open a handoff in Explorer, use Copilot and review publication. The workspace checks GitHub identity and Copilot access. |

| Example | Try this | What you can keep |
| --- | --- | --- |
| [Cook for more people](https://www.branchloom.org/#studio/recipe) | Change 2 servings to 5, choose **See how it’s made** and add the shopping list. | The working recipe and an optional checklist |
| [Learn something new](https://www.branchloom.org/#studio/cards) | Add a question and repeat only the ones you missed. | A practice set with your own words |
| [Organize volunteers](https://www.branchloom.org/#studio/garden) | Try Noor’s fix, fill all the shifts and leave a test note. | An observation that helps the next contributor |

**Looming** means taking useful parts of existing work and adding what’s missing. Tap a part to see what changes. **Suggest a mix** uses a local preset. **Find public work** searches bundled examples on Welcome. Sign in to the workspace to scan GitHub for contribution records and check compatibility. **Bring in a project** records a whole project or a part for review. Check the source, version, license and credit before copying code. Only the built-in examples run here.

**Local ideas** on Welcome and **My ideas** in the signed-in workspace keep separate local copies on this browser. **Designs** holds the example illustrations and images you add, including sketches or responses from an image tool. Choose a version, keep notes and save its original separately. Clearing site data removes local copies. Use a personal device.

**Share** previews the full handoff, including selected parts, active practice questions, design notes, credits and any test observations. Image files and private design history stay on the device. To move from Welcome to the online workspace, download the handoff, sign in, choose **Open handoff** in Explorer and select **Looming** in the project. Reattach an image if needed. Each host has separate storage.

A new project defaults to a private Seed. To improve a public Branchloom project in the workspace, check the reference in Looming and explicitly select its Fork and operation at Share. An existing project keeps its destination. Changing steps or downloading a file leaves all confirmations and GitHub writes in your hands.

## The Living Loom

Open the [Living Loom](https://pilot.branchloom.org/#living) and enter any public GitHub repository. **Copy Loom link** gives everyone a view of the same project. No account, Copilot subscription, special branch name or Branchloom files are needed to see public changes.

1. **Find a starting point.** Look at the default branch, compare a parallel branch, or open a pull request. **Copy starting point** gives you a GitHub link at the exact commit, the branch name and the shared Loom link. Take them to any editor or coding assistant.
2. **Keep working anywhere.** Commit and push to a public branch or GitHub fork. Other visitors see the work when the Loom checks GitHub, even before a pull request. Project history includes recent commits, merges and closed requests. Matching branches inherited by a fork are folded away.
3. **Keep a version.** Choose **Sign in to contribute** to return to this project after sign-in. Choose **Pin to idea** to save a source, revision and available attribution with a local idea. On the website, Looming follows the most recently pinned project while that step is open. Later pushes leave the pin intact. Review the license and contributors before reuse. A pin never confirms a stage or authorizes a write.

For a separate project, share its own Loom link. The [Branchloom view](https://pilot.branchloom.org/#living/maximbr/Branchloom) also looks for recently updated public projects mentioning Branchloom in their README. New public Seeds include a link automatically. Search depends on GitHub indexing. A detached copy with no public connection cannot be associated reliably with its origin.

**What updates automatically?** The page checks GitHub at open, on return after a minute away and on reconnect. While visible it checks roughly every 10–27 minutes depending on request volume. **Check now** requests an earlier check. Closing the page stops polling. GitHub holds the history. Local edits, private repositories and unpushed changes stay outside this view.

Large projects show a window of the activity. Each check reads up to 300 branches per inspected repository, 200 open and 100 recent closed requests, six recent default-branch commits and up to 200 listed forks. It inspects branches in the six most recently pushed of those forks, with a total budget of 20 requests. Other listed forks have their own links. When GitHub limits access or only part of the network could be read, check the coverage message and use the direct GitHub links.

## Make this app your own

Open `index.html` in a local checkout. In the footer, choose **Customize this view with AI**, select a feature and describe your change. Copy the request to a coding assistant with the checkout open. Reload to see the result. You can also change the [content and layout](app/design.js) or [theme](app/theme.css) directly. The [design guide](DESIGN.md) maps each feature to its files.

## Explore and join

**Welcome**, **Try the Loom**, **About** and **How it works** use the static site. The public Living Loom reads live GitHub data on the pilot. **Join on GitHub** opens the [Branchloom repository](https://github.com/maximbr/Branchloom).

Choose **Sign in to workspace** to sign in with GitHub. Branchloom checks that your account has Copilot access before opening Explorer, the full contribution map, project setup and the guided editor. **GitHub Copilot is the only fully integrated AI provider in the online workspace.** The access check sends no prompt. Guide replies use your Copilot allowance.

Explore and draft before installing anything. When you need repository access, choose **Choose repositories on GitHub**. Select your personal account and only the repositories you need. Return to Branchloom to review and approve any write. [How sign-in and data sharing work](hosted/COPILOT.md#sign-in-and-eligibility).

Used the old pilot? Open [draft recovery](https://branchloom-pilot.onrender.com/) in the same browser, sign in with the original GitHub account and download your handoff. Choose **Open handoff** in the new workspace. Unsent replies and unfinished Seed text can be copied separately.

Prefer ChatGPT, Gemini, a local model or no AI? [Run a local copy](AGENTS-SETUP.md#offline). You can exchange prompts and replies with the account you already use.

**Suggested tasks** offers suggested ways to participate. Filter by project or choose Ideas, Design, Code or Testing. Garden Shifts is an interactive example. Its five illustrated contributors teach the workflow. Select **Map** on a public or local record to see its actual sources and checkpoints in The Loom. Use **Compare contributions** to combine records.

Search public contributions by branch, person or goal. Filter by current stage and open a record to see the evidence and next step. Choose the repository name to explore another public project. **On this device** shows local drafts.

Explorer starts with two pinned handoffs, then checks public project branches on GitHub when online. Refresh to include public forks. The downloaded copy starts offline.

In **How it works**, follow five people improving a garden calendar. The slider moves from **Overview** to **Workflow** (branches and checks) to **Protocol** (flow diagrams, events and full example handoffs). The setting stays on this device.

## Seed or Fork

**Your GitHub account is your identity for publishing. Git history is the project record.** Branchloom helps you prepare a contribution. You review the account, destination, files and visibility before you publish.

| Start | What happens when you approve publication |
| --- | --- |
| [Seed](https://pilot.branchloom.org/#seed) an independent project | Create a repository under your account. Its default branch gets a README, the founding intent and the process. Your first contribution gets its own branch. |
| [Fork](https://pilot.branchloom.org/#fork) an existing project | Choose a compatible repository and what to add, change or remove. Start from that exact commit in your personal GitHub fork. If you own the project, use a new branch in it directly. |

A **fork** is your copy of the repository on GitHub. A **branch** is one line of work inside it. Each contribution has its own `branchloom/<id>` branch. Keep its notes, decisions, tests and implementation together there.

## Publish each stage that passes

**Imagine → Define → Design → Build → Test → Share.** You can contribute at any stage. A clear observation can be ready before anyone writes code.

Check both [criteria for the stage](CONTRIBUTING.md#check-your-stage) and confirm the evidence yourself. For public work, **push every passing stage to your contribution branch**. Each commit is a public record others can cite, even before a pull request or merge. Use **Share → Review GitHub setup** to [publish the handoff](CONTRIBUTING.md#set-up-github). Commit source files separately on the same branch.

Confirming a stage saves it locally. Each GitHub write needs your approval. Seeds default to private, so choose **Public** in **Project settings** for an open project. Private work stays within its existing permissions.

## Loom in a prototype

A volunteer asks, “I can only help on Saturdays. Which shifts have room?” A designer sketches a filter. A developer builds it. A first-time tester spots a full Saturday listed as available. The maintainer fixes it and verifies the result.

In [The Loom](https://pilot.branchloom.org/#loom), compare the contributions and combine the ones you used. When you bring them together into working software, **publish the prototype with its creative credits**. Name everyone who shaped the result, describe what they contributed and link their work. The person who asked the question belongs alongside the person who wrote the code.

**Share → Creative credits** lists recorded credits and source checkpoints. The person sharing the build [checks for omissions](CONTRIBUTING.md#loom-in-a-prototype) and links the runnable version. Credits tell the story of who made it. The [MIT license](LICENSE) covers reuse of Branchloom itself.

## Choose how to work

| Where | Guidance and GitHub access |
| --- | --- |
| [Public site](https://www.branchloom.org/) | Read the introduction and try the three local examples without signing in. |
| [Online workspace](hosted/COPILOT.md) | Sign in with GitHub and use your own Copilot allowance. Repository access depends on the app installation. |
| [Downloaded copy](https://github.com/maximbr/Branchloom/archive/refs/heads/main.zip) | Unzip and open `index.html`. Choose Off, Optional or guided browser AI in **AI settings**. Draft and exchange files offline. |
| [Local app](http://127.0.0.1:8765/) | Run `python local.py` with Python 3.10+. Sign in with `gh auth login` for private project lookup and reviewed GitHub writes. Also supports Ollama and connected agents. |
| [Separate Worker deployment](hosted/README.md) | A self-hosted alternative using Cloudflare Workers AI. Use the local publisher or a connected agent for GitHub writes. |

**Share → Download handoff** saves the full history, including earlier edits and removed text. Inspect it before sharing. Use **Open handoff** to resume on another device.

[Founding intent](INTENT.md) · [AI settings](AGENTS-SETUP.md) · [Protocol](PROTOCOL.md) · [Develop Branchloom](CONTRIBUTING.md#change-branchloom)

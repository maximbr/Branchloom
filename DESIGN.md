# Customize Branchloom in a checkout

Open [index.html](index.html) in a browser. Save an edit and reload. There is no package install, build, API key or sign-in for local UI changes. For the local companion run `python local.py` and visit [localhost](http://127.0.0.1:8765/). Drafts and preferences belong to each browser origin.

## Ask a coding assistant

In a local copy, choose **Customize this view with AI** in the footer. Pick any feature, write your request, check the preview and copy it into a coding assistant with this repository open. The button prepares text locally. It includes your request, a feature label, source paths and testing instructions. It never sends a message or adds data from drafts. Review the resulting diff before committing.

Try asking for one visible outcome at a time.

- “Show my device drafts before the task board. Keep public branches searchable. Check the layout at 390 pixels.”
- “Add a Documentation task that opens the Branchloom Fork flow. Reuse the pencil icon and give it a one-sentence hint.”
- “In The Loom, show the selected checkpoint’s timestamp at Workflow depth. Keep raw JSON at Protocol depth.”

## Welcome and the Loom

**Tune anything** opens the signed-in Loom Guide at `#idea`. Start with a public open-source project or a new app. **Tune the Loom** uses `#idea/branchloom` and attaches the project source to a separate idea. Leave the author's words untouched. Verify the revision and destination before creating a Fork. Keep both links visible, explain GitHub AI access beside them and offer local setup without a sign-in.

On Welcome, **Tune the Loom** asks what the visitor understood and whether the page helped them decide to stay or leave. Offer a way back before sign-in. Elsewhere, show the three [watercolor symbols](app/guide-modes.webp) and titles. Default to **Vibe** for exploration, use **Riff** for reuse and **Masterwork** for added value. The sprite follows this order and was generated with OpenAI image generation from Max Braitmaiere’s design direction. Put the selected question from [design.js](app/design.js) in the writing bubble. Display the matching system instruction from [the shared contract](app/guide-contract.js) below it. Every model action has a provider badge. Opening settings must preserve the draft without contacting the provider. Use the example, page or chosen operation as context. Keep the selected question in project background, separate from evidence. Refresh Peek & Tweak without sending a request or replacing any text. A question cannot change the chosen destination, grant permission or trigger publication.

Keep one repository picker and one tapestry. Load public evidence before offering [AI discovery](app/braids.js). The selected thread scopes the question. Violet rings and a dashed path indicate sources for the selected suggestion. Keep positions and the luminous default branch intact. Each braid is a single labeled choice. The teal and gold threads follow that choice into the proposed change and its check. Opening a detail adds strands beside its label. Use the same [weaving code](app/projects.js) for the writing bubble and proposed change. The sprout marks an action that asks the Guide. The adjacent provider badge opens settings, usage and status without submitting anything. Starting a private draft keeps source credit and requires no model call.

Loop the welcome film silently with HTML captions. **Sound** starts one audible play from the beginning. After **Close** or the audible ending, leave only **Play video** and **Credits** beside the Tune choices. Use the [watercolor illustration](app/loom-end.webp) as the poster. Keep feedback in **Why GitHub?** and the example guide. Keep the simple issue form under its own disclosure. Preserve example context by short ID only. In the Living Loom, show feedback commits first. Always let people inspect the original source and credit.

Welcome and How it works move one Garden shifts control between views. The rows in [the demonstration](app/learn.js) come from [the local example](app/examples.js). Open Saturdays only should show June 15 and exclude the full June 8 shift. In the story, replay Lee’s test to see the first build fail. Return to the corrected version after replay. An example is distinct from evidence that someone used a custom build.

The guide starts with a contribution at `#idea` on pilot.branchloom.org after one GitHub sign-in and an AI access check. A person must choose **Ask the guide** to send an idea. Live GitHub reads belong on the pilot. Guests can browse public work. Account actions require sign-in. Welcome, How it works, About and the offline brief link back to www.

Keep the latest exchange together. Show who answers, a cancellable status during the request and one follow-up question when it finishes. Respect reduced motion. Use the provider names, disclosure text and optional local SVG marks in [design.js](app/design.js). Keep older replies provider-neutral because handoffs do not record which provider wrote them. Changing presentation must never select a service or change account access.

The offline editor starts at `#offline`. It prepares editable text for someone to paste into their own AI. Include selected notes and sources. Exclude image bytes and draft history. Keep **Use it as it is**, **Make it yours** and **Help improve it** as distinct examples there.

| Area | Files and behavior |
| --- | --- |
| Welcome invitations, local examples, request and return | [Journey](app/journey.js), [live previews](app/try-here.js), [session hint](app/welcome-status.js), [styles](app/journey.css), [recipe](app/kitchen.js), [agent prompt](app/continuation.js), [My work](app/returns.js) |
| Entry, navigation, approved artwork | [index.html](index.html), [app/studio.css](app/studio.css), [app/theme.css](app/theme.css), [shore](app/shore.webp) and [three example illustrations](app/examples.webp). These watercolors were generated for the Branchloom concept. |
| Working examples | [app/examples.js](app/examples.js) contains the built-in parts and local presets. [app/learn.js](app/learn.js) shares the volunteer fixture. Keep the three cards distinct and their examples usable without a network request. |
| First contribution and choices | [projects.js](app/projects.js) starts a draft at any stage. [paths.js](app/paths.js) handles search, recommendations and project choices. [core.js](app/core.js) creates separate project copies. Keep the original idea available. |
| Living Loom tapestry | [app/threads.js](app/threads.js) groups recent activity. [app/tapestry.js](app/tapestry.js) and [app/tapestry.css](app/tapestry.css) keep the same coordinates from overview to file. Leave the fabric neutral. Only observed default-branch work glows. A longer stitch reflects the log of a complete file count. Keep the source picker and the underlying list usable without canvas gestures. [Tests](tests/threads.test.cjs) cover inference and inspection. |
| Living Loom | [app/activity.js](app/activity.js) reads public GitHub activity. [app/living.js](app/living.js) renders the shared view and the preview in Looming. [Tests](tests/activity.test.cjs) exercise visibility, revisions, credit and request limits. Keep remote text inert, the activity separate from validated handoffs and each pin tied to its original commit. |
| Personal copies, sources, handoff bridge | [app/studio.js](app/studio.js) owns the five views. [app/discovery.js](app/discovery.js) reads public records and verifies pinned targets. The existing Compare and Combine flow handles combining actual record histories. |
| Design versions | [app/designs.js](app/designs.js) holds the selected version, local notes and image previews. The cover in the guide opens this same collection. File bytes live in IndexedDB under a scoped key. No image-generation service is called. |
| Checks | [Studio tests](tests/studio.test.cjs) and [browser smoke](automation/pr_smoke.py) cover the examples, images, source selection, handoff transfer and older paths. |

### Review public feedback

[Feedback review](app/feedback.js) opens with the confirmed wording and a read-only destination check. The Guide discloses that review sends all revisions to the publisher. Publish is the only write action. Keep Go back and Download available when account checks fail.

Show up to two threads from the pinned public version. [Activity](app/activity.js) samples up to eight compatible project records, ranking credited parents, title overlap and recent edits locally. The leaf marks show the Git change age for each file, with four for under a day, three for under a week, two for under a month and one for older work. Display the date as text and mark missing dates as unknown. The stage describes the record. A stage tag alone does not establish a passing test.

[The publisher](publish.py) compares the saved handoff with the proposed history and binds the existing branch tip to the review. Show only the new checkpoints, with a dashed symbol for opening a stage. Keep full history and credit available before approval.

### Carry the thread through publication

Preview the Guide’s working title alongside each reply. Store it with the confirmed stage, leave a person's manual title intact and keep the original notes. Use the same reply’s action to explain the next deliverable. Choosing a path after publishing should never trigger another model request or GitHub write.

[The publication dialog](app/projects.js) uses the watercolor tree and [woven controls](app/watercolor.css) to show a branch joining the public project. Only animate a newly published public branch. Show the settled illustration for reduced motion and on return from the agent screen. Keep the two illustrated paths usable by touch and keyboard. Preview agent instructions on demand and disclose URL history before opening a desktop shortcut.

Use the [GitHub action badges](app/github-actions.js) alongside sign-in, repository access, reads, reviews, writes and save receipts. The badge opens its own dialog and preserves the current form and approval. It must work without sending a request. Keep the AI provider mark on model actions with the request preview and usage. Ordinary links to existing GitHub pages can remain links.

A Seed name and visibility describe a local draft. Show a repository link after a successful save or a matching project check. Only a confirmed save maps the next Guide request to that repository. A write badge and its confirmation must use the same reviewed handoff, destination and GitHub plan.

### Explain one step at a time

Use the expandable **What to include and why** on setup, in the guide and in the manual editor. It should work by touch, click or keyboard. Keep the question visible while help is closed. [design.js](app/design.js) supplies the reason for each step. [learn.js](app/learn.js) reuses the Garden Shifts examples and reads both checks from the [installed process](.branchloom/process.js). Keep explanations and examples out of the contributor's notes, guide requests and exported history.

In the **Loom Guide**, keep the answered question immediately above the contributor's right-aligned apricot bubble. A short recap connects the last decision to the next question. Give that question the largest type and label the reply box with it. Always show the entire proposal and required checks before confirmation. A recap is for display only and stays out of the handoff.

Keep one conversation column at every width. The small knots beside the current step open the six steps. The provider name opens the disclosure. The three buttons on the woven strand open one panel at a time.

- **Hints** holds the current step's example, checks, prompt settings and retry.
- **Explore** opens public search and project choices when available, Looming and Designs. Preserve the draft and provide a way back to the same question. A change to sources or project context requires fresh review.
- **My draft** holds the goal, linked phrases, suggested wording, evidence, edits and history.

Opening a panel, closing it with Escape or returning from an unchanged project must never submit an answer or start a model request. Keep the thread artwork decorative. The labeled buttons must work without motion and with a keyboard.

**How it works** makes each reason visible at Overview depth. Its two checks can be opened there and expand automatically at Workflow depth. Link to a particular example with `#learn/test` or any installed stage ID. Purpose and checks should still make sense if someone starts with Test.

The optional project tools and offline editor organize the supporting material. **Idea** informs Imagine and Define. **Looming** is available from any project step. **Design**, **Try it** and **Share** prepare material for Design, Build, Test and Share. The six actual checks still come from the installed process. The local composition can add notes to a project after review. It cannot confirm a step.

Use a fresh handoff to transfer chosen settings. The readable context includes a version of the settings as plain JSON on one line. The editor restores only allowlisted example inputs. Device IDs, executable code and remote attachments are never loaded from it. The full project history remains available for review, including superseded settings and removed text.

### Welcome and link previews

Keep the three illustrated Welcome examples in [index.html](index.html) so a reader can see them without JavaScript. Keep each short name linked to its working example. Use one reversible change on Welcome. Live previews let someone try a single action, then open the same state in the full app. Keep the layout choice separate from saving an app. For repeat visits, prioritize saved copies on Welcome and the last checked project in My work. Keep recovery behind a disclosure unless someone opens a missing link. Respect reduced motion and keep the list usable without a pilot response. The [share image](branchloom-sprout.jpg) sits on Pages, outside the runtime asset list. Messaging apps can crop a 1280 × 640 card to its middle 640 × 640 square. Keep the whole sprout inside that square with room to spare. Check the crop at 40, 64 and 136 pixels. Let the card title carry the name. Reserve the [banner with lettering](branchloom-social.jpg) for full-width displays such as the GitHub repository preview.

Use the same absolute HTTPS image URL and alt text in the Open Graph and Twitter tags. Check the [public address](ARCHITECTURE.md#public-address-and-sharing) against CNAME.

### About

Lead with the question in [our intent](INTENT.md). Keep free software and open source visible before visitors expand the licensing details. Invite disagreement through the public [observation template](.github/ISSUE_TEMPLATE/thought.md). Reading About and expanding a section should never start a model call or publish work. Keep the Guide available separately for people who want to change the page.

### Interaction cues

Use the [shared palette](app/theme.css) and [controls](app/controls.css) on Pages, the pilot and offline. Check every view at rest on a phone. A visitor should be able to spot the next action without hovering.

- Use solid teal for the primary action and raised, pale buttons for secondary commands. Use a segmented bar for navigation and fill the current segment.
- Underline destinations in ocean blue. In a linked braid, underline the title alone. Keep the stage, age and checkpoint count in their own colors.
- Use a turning chevron for disclosures and a clear edge around editable fields. Keep keyboard focus visible and honor reduced motion.
- Give selectable thread counts a hollow marker that fills on selection. Leave read-only markers flat.

### Illustration palette

The [shore](app/shore-loom.webp) and [branching thread](app/weave.webp) come from the same ten-second watercolor video supplied by Max Braitmaiere. The [paper](app/paper.webp) comes from the earlier footage. The projects pictured illustrate open work and imply no endorsement. Carry the teal thread from changing an existing app to Fork and the ochre thread from making an app to Seed. Label both paths in words. Keep headlines in serif type and controls in the system font. See [watercolor.css](app/watercolor.css) and the [example cards](app/examples.webp). The [portraits](app/field-guide.webp) use the same watercolor palette. Keep the darker ink and link colors in [theme.css](app/theme.css) for legible text.

Welcome, the pilot and the offline brief share one header. Keep the name as live text beside a decorative `<picture>` so the home link reads “Branchloom” once.

Max Braitmaiere supplied the [original tree watercolor](app/woven-tree.webp). Keep the hands and roots visible in the [full scene](app/tree-of-work.webp) on About and after publication. The closing card uses the same tree over the original Welcome film. Align the moving thread with the knot above the right hand.

- Above 820 pixels, show the [square crop](app/woven-tree-header.webp) at 60 × 60 pixels. The 180-pixel file comes from the 940-pixel square starting at (256, 8) in the original.
- At 820 pixels and below, use the [watercolor sprout](app/sprout.webp) at 36 pixels. Keep the media query in [index.html](index.html) and [studio.css](app/studio.css) in sync. The Guide and smaller controls reuse this 108-pixel asset.
- The sprout adapts one of the recurring two-leaf shoots with OpenAI image generation. Keep the ribbons thick in the [16-pixel vector](branchloom.svg) and leave enough space around the sprout in [shared links](branchloom-sprout.jpg) for a center square crop. [Compare the sizes](docs/guide-review/marks.jpg).

## Quick edits

Change [design.js](app/design.js) for the order and content of Explorer. The following are alternative properties inside the existing `design` object.

```js
headline: ['What would ', 'you', ' change?'],
defaultRole: 'Ideas',
home: ['records', 'opportunities'],
columns: ['tasks'],
```

The middle phrase is emphasized. The last line hides the map preview. Use `['preview', 'tasks']` to put the map first. Reordering moves the actual elements, including keyboard navigation. Keep at least one role. Each task needs a project, title, hint, installed stage ID and either an internal hash link or the existing `experiment` action. The task list is curated in the checkout. The records below it use real GitHub data and local drafts.

In [theme.css](app/theme.css), try changing `--clay`, `--display`, `--page-width` or `--task-width`. The [artwork](app/field-guide.webp) contains only the illustration and portraits. Its upper 1536 × 600 area supplies the recovery illustration and the garden task thumbnail. The five 288-pixel portraits use the centers in `people`. Adjust their map coordinates there and change the paths in `threads`. The screens, words, buttons and map connections are HTML, CSS and SVG.

## Find a feature

| Change | Starting point |
| --- | --- |
| Public introduction, workspace access and deep links | [index.html](index.html), [field-guide.css](app/field-guide.css), [workspace.js](app/workspace.js) and [pilot.js](app/pilot.js) |
| App shell, static wording, chapter order and icons | [index.html](index.html) including the templates at the top |
| Home sections, tasks and local edit prompt | [field-guide.js](app/field-guide.js) and [design.js](app/design.js) |
| Layout and mobile breakpoints | [field-guide.css](app/field-guide.css), [explorer.css](app/explorer.css), [style.css](app/style.css) |
| Search, filters, cards and GitHub scanning | [explorer.js](app/explorer.js), [discovery.js](app/discovery.js) |
| Story, filter demo and shared slider | [learn.js](app/learn.js) and [design.js](app/design.js) |
| Example diagram, actual record timeline and inspector | [maps.js](app/maps.js) |
| Routing, editor, compare, history, credit and share | [workspace.js](app/workspace.js), [core.js](app/core.js) |
| Seed, Fork and repository review | [projects.js](app/projects.js), [publish.py](publish.py) |
| Mobile conversation, intent phrases and wording review | [intent.js](app/intent.js), [guide.js](app/guide.js), [style.css](app/style.css) |
| AI preferences, prompts and agent exchange | [guide.js](app/guide.js), [guide-contract.js](app/guide-contract.js), [agent.js](app/agent.js) |
| Online workspace access and Copilot runtime | [pilot.js](app/pilot.js) and [deployment guide](hosted/COPILOT.md) |
| Stage questions, evidence and checks | [process.js](.branchloom/process.js) and [compatibility rules](PROTOCOL.md) |

For cumulative learning chapters use `data-min="1"` for Workflow or `data-min="2"` for Protocol. For dynamic content use `workflow-info` and `protocol-info`. The shared slider changes detail in place. Garden Shifts is illustrative. For a real record preserve parent references, event order and credit. Treat all remote and imported values as text. Keep UI preferences out of the handoff schema.

## Verify a change

Keep [assets.json](app/assets.json) in sync with the scripts, styles and preloads in the entry page. Use relative URLs and deferred scripts so opening a downloaded copy works offline. Keep presentation data local to the checkout. Never load executable customization from scanned projects.

Check the [participant task](EXPERIMENT.md#the-five-minute-test) against the [architecture](ARCHITECTURE.md). Run the [repository checks](CONTRIBUTING.md#repository-checks). Try the same task at phone and desktop widths, switch detail levels, follow a contributor into The Loom, then open a real record and verify its sources. Reopen [the legacy handoff](contributions/first-handoff.json). Follow the main Welcome action through sign-in and the first reply. Check the three offline examples signed out, edit and copy a brief, then test manual selection with clipboard access blocked. Check a handoff from a guest in the signed-in workspace. Check the local checkout still offers customization and AI settings. Deployments use [the shared release branch](hosted/COPILOT.md#shared-release-branch).

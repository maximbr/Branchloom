# The Branchloom experiment

**Can someone who was absent from the original conversation take a piece of work further and still give the right people credit?** The [founding intent](INTENT.md) applies to Branchloom itself. Our unit of progress is a useful contribution that someone else can pick up. A recommendation that saves a team from rebuilding something counts.

## Does a newcomer understand?

Ask a first-time visitor to request a Branchloom feature. Can they find **Continue with GitHub AI**, explain what signing in does and review the proposed wording? Record elapsed time, points of confusion and whether they can identify the exact action that publishes a public commit. Stop before publication unless they intend to share that history.

Give another person only the project link. Can they find the contribution in **Feedback commits**, choose **Loom it in** and trace the author and original commit into a tested change? Push an unrelated change after the handoff. Does the task still point to the feedback commit and omit the unrelated change? Check that both the requester and the implementer appear in the PR. Repeat with **Open a simple issue without AI** and compare how each person finds and checks the source.

## Take part

Bring one real need, a link you have permission to share or something you tried. You can leave at any step. You don't need to write code or use AI.

| If you have… | Leave something another person can use |
| --- | --- |
| A problem | Who is affected, one example and what would improve |
| A possible solution | A link to the exact version, which part fits, what's missing and whose work it is |
| A design | A sketch or description, a trade-off and a question to test |
| A change | The commit, how to run it and what happened |
| A few minutes to try it | Device, version, steps, expected and actual result, including failures |
| Time to bring pieces together | An integrated version, what you verified, unresolved gaps and the credits for each part |

Try a [reading change](https://www.branchloom.org/#try/improve) or [your own shopping list](https://www.branchloom.org/#try/create) first. For custom work, give a personal coding agent the saved branch. Count a useful outcome when someone can perform the intended task. Record a saved request, a pushed change and an independently tried result separately. Public history can be valuable even without a reply.

[Start with the guide](https://pilot.branchloom.org/#idea) if your GitHub account has AI access. You can also [browse public work](https://pilot.branchloom.org/#living) without an account, [leave a public observation](https://github.com/maximbr/Branchloom/issues/new?template=thought.md) on GitHub, or share a reviewed file privately. An [offline brief](https://www.branchloom.org/#offline) is optional for your own AI.

**Before passing it on**, name the outcome, the version or draft, what you actually tried, one uncertainty, one next step and who contributed what. Keep sources and permissions with reused material. Ask how people want to be credited. Omit private details. A downloaded handoff includes old edits. Review the history and send any image separately with permission.

For example, a volunteer wants to see only Saturday shifts with space. A second person finds an existing calendar and records its version. A third tries a full Saturday on a phone and finds that it still appears. That failed check gives a fourth person something specific to fix. This is an example, not a participant result.

## First visit and return

Give someone a phone on a fresh Welcome page. Let them look for five seconds, then ask what they think they can do. Record their words before giving them a task. Ask what helped them decide whether this is for them right now. A quick, informed decision to leave is useful. Record confusion separately and let them stop without signing in. For those who continue, check whether the question they pick fits what they wanted to do and whether the guide preserves their words.

1. Can they change the servings on Welcome and find the same quantities when they open the shopping list?
2. Can they explain the difference between keeping previews, keeping their list on the device and publishing a change?
3. Have them check one item and leave. On return, can they find their saved list and the checked item without signing in?
4. Separately, with a consenting participant’s test project, can they locate a returned change, run it and identify the specific version they tried? Include a case where the agent left no runnable result.

Record each first click, blocked step, time to a useful result, and whether any help was needed. Distinguish the built-in improvements from reuse of another participant’s independent work. A working built-in preview tests comprehension and continuity. It cannot demonstrate independent reuse.

## The five-minute test

Give a newcomer a phone and a project link or reviewed file, without the original chat. Record the starting state, including any sign-in requirement. Start timing when they open it. Include setup time and record it separately. Avoid coaching. Stop at five minutes and record where they got to.

1. Can they describe who benefits and what should happen?
2. Can they try the cited version or explain exactly what prevents a trial?
3. Can they add one useful observation, decision or alternative and identify its source?
4. Can they hand it to a third person with a next step and accurate credit? Can that person locate the starting point and explain how to continue without asking the author?

Count an independent pass only if all four hold within five minutes without help. Mark a blocked trial separately even when the blocker itself was a useful contribution. Keep assisted attempts, abandoned attempts and access failures in the denominator. Record elapsed time, where help was needed and which information was lost. Time to pass on a small contribution is separate from time to complete a build or a pull request.

## What we want to learn

| Test | Evidence to record | What would challenge the idea |
| --- | --- | --- |
| Participation | Repeat the five-minute test with people who describe needs, design, code or test. Compare guided and AI-off attempts with similar tasks. | Only developers succeed, or the next person needs the original chat. |
| Reuse | Start with a need before choosing a repository. Try a recommendation, a compatible improvement and an independent idea on separate attempts. | People feel forced to create a repository, cannot explain their choice or lose a source. |
| Parallel work | With permission, push a public change from a different editor, then another on a parallel branch or fork. Give a separate reader the project Loom link. | The reader cannot locate the matching commit in the covered set or confuses an older pin with the current version. |
| Continuity and credit | Take a second person's contribution into a prototype. Ask each participant to check their contribution against the integrated result. | A source, failure, design decision or contributor disappears in the next handoff. |

For the public trial record the two commit IDs, push and first-seen times, refresh method, coverage warnings, and whether opening a direct fork link was necessary. Leave the reader visible for an automatic refresh before trying **Check now**. Test a later change to the same branch too. Never publish private work for a trial. See [coverage limits](README.md#the-living-loom).

## What to count

Record one row per attempt, including blocked attempts. Use participant codes and omit private content.

| Question | Count | Keep separate |
| --- | --- | --- |
| Did someone discover useful work? | Attempts that found a relevant source divided by all attempts that began with a need | Already known sources, newly discovered sources and searches with no useful result |
| Did they use it? | Attempts that tried an existing solution or integrated a part, divided by all need-first attempts | Recommendation only, pin only, tried as-is, adapted and tested. Record the source revision and what ran. |
| Did the next person find the change? | Expected public commits seen on automatic refresh divided by all public commits in the trial | Manual refresh, direct link, delayed visibility, missing coverage and failed requests |
| Could they continue? | Independent five-minute passes divided by all handoff attempts | Which step needed help, whether opening in-place help was enough and whether a source credit was lost |

Let the newcomer use built-in explanations without coaching. Ask them what confirming, handing off and publishing would do before approving any write. A test can end with a reviewed file.

## How we review an experiment

Participants decide what to share. Use the [optional public issue](https://github.com/maximbr/Branchloom/issues/new?template=thought.md) for a sanitized account or keep a private tally. Never attach an unreviewed history, token or personal information. No automatic study reporting is required.

Maintainers should report attempts and independent passes as counts by task and access mode, assisted and blocked attempts, time to handoff, public updates observed out of those expected, and credits retained out of those checked. Link evidence where permission allows. Look at one failure before adding a feature. If people cannot find a starting point, correct that before expanding the guide. Separate a small pilot observation from a claim about a wider population.

The [automated checks](CONTRIBUTING.md#repository-checks) exercise mechanics with simulated services. The human trial, real public propagation times, reuse decisions and participant credit review remain to be measured.

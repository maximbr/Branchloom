# Take part

A single observation is welcome. Open an issue in this repository or send a handoff to another contributor. Include as much as you have.

- What did you notice, and who would benefit?
- What would they experience if the change worked?
- What did you try? Include a link, a sketch or steps if available.
- What could someone else do next?

## Explore a variation

Save a copy of the handoff. Give the variation a distinct title and credit the original in the context field. Work in a fork or branch if changing code. Include a link to the exact version you tried. Two competing designs can share the same intent and checks.

## Offer a change

For changes to Branchloom, include the intended difference, a way to try it, and the observed results in your pull request. For changes to instructions, show an example of how an agent's expected output changes. Mark uncertain results as untested. A maintainer reviews the outcome, explains the decision, and verifies the example after release.

## Check the app locally

1. Open index.html and start an idea. Enter a distinctive sentence in Imagine.
2. Switch to Build. Check the prompt includes the sentence and asks for a runnable change.
3. Add a result, save the handoff and open it in another browser. Verify Build, the notes and result are restored.
4. Try opening an invalid JSON file. The current work should remain available.
5. Revisit Define. Check that later evidence appears in the prompt. Confirm the copy control works or offers manual selection.
6. On a narrow screen, check all six stages and export controls are reachable.

Be specific and kind when reviewing another person's work. Ask about their intended outcome before proposing a different direction.

## Changing Branchloom itself

Choose **Propose a change**. Write as much as you want and save at any point. Anyone continuing the proposal can fill in the expected difference. Include the record or its relevant text in the review. Try the same example with both versions. Record who could continue, what they could verify and where they got stuck.

If you are changing the purpose, ask for a separate decision on that wording. Keep past proposals tied to their original baseline. For an accepted revision, preserve the old version in Git, increment the founding record's title version, align the wording in INTENT.md, README.md and contributions/founding.json, then run `python3 sync.py` to update the offline page. Check that older handoffs still open.

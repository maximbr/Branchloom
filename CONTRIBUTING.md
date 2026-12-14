# Contribute

One sentence is enough. [Start a thought](https://github.com/maximbr/Branchloom/issues/new?template=thought.md), open a handoff or branch from a checkpoint in **History**.

## Publish a contribution

**Share** sends a private file through a channel you choose. Review the entire history first. For a public branch, download the handoff and run the following from the repository with Python 3.10+ and GitHub CLI signed in.

```sh
python publish.py /path/to/handoff.json
```

The publisher creates or reuses your GitHub fork. Each contribution has one branch. Repeat publishing skips identical records and stops on conflicting edits. Add source files on that branch as needed. Open a pull request when ready for integration.

## Change Branchloom

Start with a use case. Include the observed outcome and one open question in your pull request. A maintainer reviews it and checks the original example after deployment. Changes to the founding promise need an explicit decision.

Edit [.branchloom/process.js](.branchloom/process.js) for stage questions, prompts and criteria. Keep stable stage IDs. Update the process version and the [manifest](.branchloom/manifest.js) together. See [compatibility](PROTOCOL.md).

## Verify

Run `node --test tests/*.test.cjs` with Node 22+ and `python -m unittest` with the bridge stopped. No package installation is required. Try the [phone test](INTENT.md) and open an older handoff before changing the format.

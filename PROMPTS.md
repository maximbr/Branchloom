# How the prompts work

The six entries in the `stages` array in index.html are the editable prompt source. Each entry defines a question for the contributor, an instruction for the agent, and the expected result. The `updatePrompt` function combines that instruction with shared guidance and the current handoff. There is no provider-specific API.

| Stage | The agent should | A person decides |
| --- | --- | --- |
| Imagine | Preserve the thought and ground it in an example | Does the interpretation fit? |
| Define | Explain the before and after, including an edge case | Is this the desired behavior? |
| Design | Compare alternatives when a real choice exists | Which trade-off is acceptable? |
| Build | Make the smallest runnable change within scope | Is it worth pursuing? |
| Test | Compare observations with expectations | Does the experience work for people? |
| Share | Consolidate evidence, gaps, credits and next steps | What can be shared or released? |

## Editing a prompt

Try it on the same handoff before and after editing. Record one improvement you expect, one behavior to preserve and what the agent actually returned. Keep stage names stable because version 1 handoffs use them to match entries. Include migration support before renaming a stage.

Moving between stages records your position. It never certifies success. Review assumptions when returning to an earlier stage because the prompt includes later work as context.

When a person chooses **Propose a change**, every stage also receives the founding version, prior intent, proposed edit and expected difference. The agent should explain whether the method or the purpose changes and offer a distinguishing example. Ordinary project prompts use only that project's record.

## Review loop

The stage prompt drafts an answer. A separate review request receives the record, two criteria from RULES in local.py, and instructions to quote current evidence and name one next action. The next draft includes that review. Each iteration is requested by the contributor. For a provider agent, send the review task to a fresh session if you want an independent reading.

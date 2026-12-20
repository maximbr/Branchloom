'use strict';

// Presentation only. Use an existing inline SVG path for a provider mark.
// The trusted runtime selects the provider. Drafts and model output cannot supply artwork or links.
const guideProviders = {
  copilot: {
    name: 'GitHub AI', mark: 'github-mark', help: 'access-links',
    disclosure: 'Asking or continuing sends your draft and project context to GitHub AI and uses your account’s AI allowance. Leave out secrets. Publishing needs separate approval.',
  },
  browser: {
    name: 'Browser AI · on this device',
    disclosure: 'Your browser’s AI reads this contribution on your device. A compatible browser and a model download may be needed.',
  },
  hosted: {
    name: 'Cloudflare Workers AI',
    disclosure: 'Your replies and current contribution go to Cloudflare Workers AI when you ask or continue. Leave out private details.',
  },
  ollama: {
    name: 'Ollama · on this computer',
    disclosure: 'Your contribution goes to the selected Ollama model on this computer.',
  },
};

// Edit this file and reload index.html. Local presentation only. See DESIGN.md.
// Order arrays to reorder the view. Stage IDs refer to .branchloom/process.js.
const design = {
  tagline: 'An experiment in social free software',
  headline: ['What can ', 'you', ' bring?'], // middle phrase is emphasized
  invitation: 'Share an idea, sketch a solution or spend five minutes testing someone’s work.',
  home: ['opportunities', 'records'],
  columns: ['tasks', 'preview'],
  defaultRole: 'Testing',
  defaultStage: 'test',
  threads: {
    violet: ['imagine', 'design', 'share'],
    mint: ['imagine', 'test', 'share'],
    apricot: ['imagine', 'build', 'share'],
  },
  roles: [
    { label: 'Ideas', icon: 'idea', tasks: [
      { project: 'Garden Shifts', title: 'What would help you volunteer?', hint: 'Start with Maya’s question.', stage: 'imagine', href: '#learn/imagine' },
      { project: 'Branchloom', title: 'Describe a problem', hint: 'Explore an idea before choosing a project.', stage: 'imagine', href: '#idea' },
    ] },
    { label: 'Design', icon: 'pencil', tasks: [
      { project: 'Garden Shifts', title: 'Review the Saturday filter', hint: 'Can you still find a weekday?', stage: 'design', href: '#learn/design' },
      { project: 'Branchloom', title: 'Rethink the Explorer', hint: 'Propose a change to this screen.', stage: 'design', href: '#fork/maximbr/Branchloom' },
    ] },
    { label: 'Code', icon: 'code', tasks: [
      { project: 'Garden Shifts', title: 'Trace the first build', hint: 'See why a full shift slips through.', stage: 'build', href: '#loom/build' },
      { project: 'Branchloom', title: 'Change a feature', hint: 'Choose a starting revision and a goal.', stage: 'build', href: '#fork/maximbr/Branchloom' },
    ] },
    { label: 'Testing', icon: 'check', tasks: [
      { project: 'Garden Shifts', title: 'Find an open Saturday', hint: 'Check that full shifts stay hidden.', stage: 'test', href: '#learn/test' },
      { project: 'Branchloom', title: 'Try a handoff on your phone', hint: 'Is the next step clear?', stage: 'test', action: 'experiment' },
    ] },
  ],
};

// The same five people appear in the story and both maps. Centers are percentages.
// x/y position the nodes. face selects the portrait on the artwork, in pixels.
const people = [
  { stage: 'imagine', action: 'Asks a question', label: 'Question', face: 164, x: 9, y: 52 },
  { stage: 'design', action: 'Sketches a filter', label: 'Design', face: 466, x: 34, y: 22 },
  { stage: 'build', action: 'Builds it', label: 'Build', face: 767, x: 34, y: 80 },
  { stage: 'test', action: 'Tests it', label: 'Test', face: 1069, x: 56, y: 52 },
  { stage: 'share', action: 'Fixes it', label: 'Fix', face: 1371, x: 90, y: 52 },
];

const storyNotes = {
  imagine: 'Maya asks for a way to plan her weekend without opening every shift.',
  define: 'Maya defines what should happen when every Saturday is full.',
  design: 'Jo sketches a filter that can be switched off to show weekdays again.',
  build: 'Sam tries the first build. The day is right, but what about capacity?',
  test: 'Lee shares what happened so Noor can reproduce it.',
  share: 'Noor checks the fix and credits everyone who shaped it.',
};

// Plain-language context for the story and editors. The two checks belong to process.js.
const stagePurpose = {
  imagine: 'Describe a moment that was harder than it needed to be. Knowing who struggled and why helps others look for something that already works.',
  define: 'Say what someone should see when it works and when there’s no result. That gives everyone the same way to judge a solution.',
  design: 'Suggest one small change and a way to try it. Naming what might get harder helps people compare alternatives before building.',
  build: 'Point to the version you ran, how to open it and what you saw. Someone else needs the same starting point to reproduce it.',
  test: 'Compare what you expected with what happened. Try an unusual case too. A failure can show the next person exactly where to look.',
  share: 'Leave the source, who helped, what you tried and one open question. The next person should be able to continue without your chat.',
};

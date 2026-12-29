'use strict';

// Presentation only. Use an existing inline SVG path for a provider mark.
// The trusted runtime selects the provider. Drafts and model output cannot supply artwork or links.
const guideProviders = {
  copilot: {
    name: 'GitHub AI', mark: 'github-mark', help: 'access-links', status: 'https://www.githubstatus.com/', model: 'Auto',
    disclosure: 'GitHub AI reads your draft and project context and uses your AI allowance. Leave out secrets.',
    focus: 'The Guide uses public activity and matching ideas. Asking uses your AI allowance.',
    usage: 'Asking the Guide for help or ideas uses your AI allowance. Reading activity is free.',
  },
  browser: {
    name: 'Browser AI · on this device', badge: 'Browser AI', model: 'Browser default',
    disclosure: 'Your browser’s AI reads this contribution on your device. A compatible browser and a model download may be needed.',
  },
  hosted: {
    name: 'Cloudflare Workers AI', badge: 'Workers AI', status: 'https://www.cloudflarestatus.com/', model: 'Set by the host',
    disclosure: 'Your replies and current contribution go to Cloudflare Workers AI when you ask or continue. Leave out private details.',
  },
  ollama: {
    name: 'Ollama · on this computer', badge: 'Ollama',
    disclosure: 'Your contribution goes to the selected Ollama model on this computer.',
  },
};

// Edit this file and reload index.html. Local presentation only. See DESIGN.md.
// Order arrays to reorder the view. Stage IDs refer to .branchloom/process.js.
const design = {
  tagline: 'An experiment in social free software',
  headline: ['What would ', 'you', ' change?'], // middle phrase is emphasized
  invitation: 'Describe a need, sketch a change or test someone’s work. Pass on what you learn with credit.',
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

// Only these short IDs travel between the public examples and the signed-in guide.
// Keep the questions in the interface, separate from the visitor's own words.
const guideModes = ['Vibe', 'Riff', 'Masterwork'];
const guideStarts = new Map([
  ['anything', ['Your idea',
    'What would you like to create?',
    'Which app would you change, and how?',
    'What could you bring to an existing project?']],
  ['seed', ['New project',
    'What should someone be able to do on day one?',
    'What part of an app you know would you adapt for this project?',
    'Which published tool could your new app work with?']],
  ['add', ['Add a feature',
    'What new task should this project support?',
    'What would you add to a feature people already use?',
    'Which published component could provide that capability?']],
  ['change', ['Change a feature',
    'What new behavior should replace the current one?',
    'Which part needs adjusting, and what must stay the same?',
    'Which published improvement could work in this project?']],
  ['remove', ['Remove a feature',
    'What simpler option could replace the feature?',
    'What should keep working after you remove it?',
    'Which published alternative could cover the missing task?']],
  ['loom', ['Branchloom',
    'What new tool would help you try an idea here?',
    'Which part of Branchloom would you make easier to use?',
    'What published feature could you bring into Branchloom?']],
  ['about', ['About Branchloom',
    'Whose story would you add to explain why people contribute?',
    'Which part of the experiment would you explain differently?',
    'Which public contribution could you weave into the story?']],
  ['how', ['How it works',
    'What step would you like to try in a new example?',
    'Which step in the garden example would you change?',
    'Which published project could show how that step works in practice?']],
  ['improve', ['Reading settings',
    'What new reading control would help you?',
    'How would you change the text size or language controls?',
    'Which open-source reading aid could work here too?']],
  ['create', ['Shopping list',
    'What would you add to make shopping faster?',
    'How should the list change when you cook for more people?',
    'Which published recipe tool could use this list?']],
  ['cards', ['Flashcards',
    'What new way to practice would help you remember?',
    'What should happen when you miss a card?',
    'Which openly licensed deck would you bring into practice?']],
  ['garden', ['Garden shifts',
    'What would you add to help a new volunteer join?',
    'How should the filter handle full shifts?',
    'Which public calendar could show these open shifts?']],
]);

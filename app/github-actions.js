'use strict';

// A disclosure has no network or approval callback. Resolve changing form values
// when opened, and use the exact reviewed snapshot for a write.
const githubActions = (() => {
  const reads = {
    project: ['Check project', 'Read the repository, visibility, commit, .branchloom/manifest.js and .branchloom/process.js. Verify the project and workflow.'],
    list: ['Find my projects', 'Check your personal installation and page through accessible repositories, including private ones. Read default-branch manifests and show matching Branchloom projects.'],
    owner: ['Find public projects', 'List this account’s public repositories and check each default branch for a Branchloom manifest.'],
    search: ['Search public work', 'Send search terms to GitHub for public names, descriptions, licenses and activity. Opening a repository starts live public activity checks.'],
    pin: ['Add a reference', 'Read the default branch commit. Add its link, description and credit to your draft on this device. This can reopen earlier checks.'],
    scan: ['Scan public work', 'Read public branches and Branchloom handoffs. A full scan also follows public forks and registered projects. Search within the results stays on this device.'],
    live: ['Follow public activity', 'Read public commits, branches, forks, issues and pull requests. Refresh while visible and catch up on return. Selecting a change can load file names and patches.'],
    changes: ['Inspect a change', 'Fetch public commit or pull request details, changed files and available patches for the selected version.'],
    history: ['Inspect a contribution', 'Read the public commit history and the contribution JSON at its pinned version. Prepare credits and a local coding task.'],
    sources: ['Review sources', 'Check public commits, issues, discussions, forks and contributor notes. Branchloom sends the selected thread, question and any matching cached suggestions for verification. Asking AI is a separate step.'],
    restore: ['Restore a handoff', 'Send the permalink and visibility to Branchloom. Check the owner, repository, starting commit and handoff. Save a verified pointer on this device and check the result branch.'],
    result: ['Check for changes', 'Read the saved handoff, branches, commit ancestry and preview files. Check again on return to My work. Opening a preview takes another click.'],
    preview: ['Try this version', 'Recheck the commit and handoff. Load the standalone HTML from GitHub through Branchloom and run it in a sandboxed frame. Only open code you trust.'],
  };

  function describe(kind, data = {}, login = '', local = false) {
    if (kind === 'lookup') kind = data.single ? 'project' : 'owner';
    const { record, plan, target, revision, visibility, result } = data;
    const user = plan?.user || login;
    const account = data.public ? 'Public GitHub · no sign-in used' :
      user ? '@' + user : local ? 'Local GitHub CLI session' : 'Choose your GitHub account';
    const fields = [];
    function add(name, value) {
      if (value) fields.push([name, value]);
    }
    add('Account', account);
    if (kind === 'issue' || kind === 'compare') {
      fields.length = 0;
      add('Account', 'Your account in the GitHub tab');
      add('Destination', target);
      add('Sent in the link', data.text);
      add('Effect', 'Open a draft on GitHub. The link may remain in your browser history. Only submitting it on GitHub creates a public issue or a pull request.');
      return { title: kind === 'issue' ? 'Review an issue' : 'Review a pull request', fields };
    }
    if (kind === 'login' && data.recovery) {
      add('Access', 'Verify your GitHub identity and find your old drafts in this browser. No AI call, workspace session or repository changes.');
      return { title: 'Recover local drafts', fields };
    }
    if (kind === 'login') {
      add('Access', 'Sign in through the GitHub App. Branchloom verifies your account and opens a session in this tab.');
      add('Next', data.personal ? 'Your coding agent runs separately. AI access is checked when you ask the Guide.' :
        'Check GitHub AI availability. Your idea stays here until you ask the Guide.');
      add('Repository changes', 'None. Signing in does not publish a draft.');
      return { title: 'Sign in with GitHub', fields };
    }
    if (kind === 'access') {
      add('Access', 'Check the personal installation, then open GitHub App settings or installation. You choose repository access on GitHub.');
      add('On return', 'Verify the installation and account. The picker may reload accessible projects. A draft still requires review and approval.');
      add('Repository changes', 'None. Your handoff stays here.');
      return { title: 'Manage GitHub access', fields };
    }

    const flow = record?.flow;
    const seed = flow?.kind === 'seed';
    const destination = seed ? (user ? user + '/' : '') + flow.name : flow?.repo;
    add(plan ? 'Repository' : 'Target', plan?.repo || target || destination);
    add('Visibility', plan?.visibility || visibility || flow?.visibility);
    add('Branch', plan?.branch || data.branch || (record && branchName(record)));
    if (flow?.repo && plan && flow.repo !== plan.repo) add('Source', flow.repo);
    add('Starting version', revision || flow?.revision);
    add('Question', data.question);
    add('Thread', data.scope);
    if (reads[kind]) {
      add('Reads', reads[kind][1]);
      add('Effect', 'Read only on GitHub. No AI request.');
      return { title: reads[kind][0], fields };
    }

    const count = record?.events.length;
    if (kind === 'review') {
      if (data.confirming) add('First', 'Confirm the current Guide proposal on this device. The review will include the new checkpoints alongside the history shown here.');
      add('Sent to ' + (local ? 'the local publisher' : 'Branchloom'), record ?
        'Full handoff · ' + count + ' checkpoints, including earlier wording, deleted text and credits.' :
        'Your goal, test, credit and destination as a project handoff.');
      add('GitHub checks', (local ? 'Check your CLI account. ' : 'Check the signed-in account and personal installation. ') +
        (seed || data.seed ? 'Look up the name, visibility and project identity. Plan a new repository or reuse the matching project.' :
          'Verify the source revision and project or license, then locate your repository or fork.') +
        (data.feedback ? ' Read recent public threads and compare earlier checkpoints.' : ''));
      add('Effect', 'Read only. No AI request. Review the exact destination and approve the write separately.');
      return { title: 'Check the destination', fields };
    }

    const done = kind === 'saved';
    const same = result?.message === 'Already up to date.';
    if (!done) add('Required access', plan.create ?
      'Repository creation or Administration with write access, plus Contents write access to commit.' :
      'Contents write access on the destination.');
    if (plan.access) {
      const a = plan.access;
      add('GitHub App', [a.slug, a.selection && a.selection + ' repositories'].filter(Boolean).join(' · '));
      add('Reported permissions', ['contents', 'repository_creation', 'administration', 'metadata'].filter(k => a[k])
        .map(k => k.replace('_', ' ') + ' · ' + a[k]).join(' / '));
    }
    if (!done) add('Before saving', 'Recheck the account, destination and reviewed history.' +
      (local ? '' : ' Approval applies once. The review expires after five minutes.'));
    if (plan.create === 'seed') {
      add('New repository', 'Initialize ' + plan.repo + ' with ' + plan.visibility + ' visibility. Commit the project goal and workflow on the default branch.');
      add('Default branch files', 'README.md\n.branchloom/manifest.js\n.branchloom/process.js');
    } else if (plan.create === 'fork') {
      add('New fork', 'Fork ' + plan.origin + ' into ' + plan.repo + '. The source repository stays unchanged.');
    } else add('Existing repository', 'Keep the default branch unchanged.');
    add('Contribution', same ? 'Already up to date. No new commit.' :
      done ? 'Saved the handoff on the contribution branch.' :
      'Create or update the contribution branch with a commit. Identical history reuses the existing commit. Conflicting history stops the save.');
    add('File', '.branchloom/contributions/' + record.id + '.json');
    add('Who can read it', (plan.visibility === 'public' ? 'Anyone' : 'People with repository access') +
      ' can read all ' + count + ' checkpoints, including deleted text and credits.');
    add('Commit', result?.commit);
    add('Limits', 'No pull request, merge, coding agent or AI call. GitHub may run workflows configured for a push.');
    if (!done && plan.create) add('If interrupted', 'The repository can exist before the branch is saved. Check GitHub before retrying.');
    return { title: done ? 'GitHub save details' : plan.action, fields };
  }

  const labels = { issue: 'Review', compare: 'Review', login: 'Sign in', access: 'Access', review: 'Review', write: 'Write', saved: 'Saved' };
  function badge(kind, source = {}) {
    const label = labels[kind] || 'Read';
    const node = el('button', undefined, 'gh-badge');
    node.type = 'button';
    node.dataset.action = kind;
    node.setAttribute('aria-haspopup', 'dialog');
    node.setAttribute('aria-label', 'GitHub · ' + label + ' details');
    node.title = reads[kind]?.[0] || node.getAttribute('aria-label');
    if (reads[kind]) node.setAttribute('aria-description', reads[kind][0]);
    node.append($('login-mark').querySelector('svg').cloneNode(true), el('span', label), el('span', 'ⓘ'));
    node.onclick = event => {
      event.stopPropagation();
      const data = typeof source === 'function' ? source() : source;
      const info = describe(kind, data, pilotAccount?.login, companion);
      const dialog = el('dialog', undefined, 'gh-details');
      dialog.setAttribute('aria-label', 'GitHub · ' + info.title);
      const close = button('Close', () => dialog.close(), 'link');
      close.type = 'button';
      const header = el('div', undefined, 'row');
      header.append(el('strong', 'GitHub · ' + label), close);
      const list = el('dl');
      for (const [name, value] of info.fields) list.append(el('dt', name), el('dd', value));
      dialog.append(header, el('h2', info.title), list);
      if (data.plan?.summary) {
        const summary = el('details');
        summary.append(el('summary', 'Publisher plan'), el('pre', data.plan.summary));
        dialog.append(summary);
      }
      if (data.record) {
        const full = el('details');
        full.append(el('summary', data.confirming ? 'History before confirmation' : 'Full handoff'), el('pre', JSON.stringify(data.record, null, 2)));
        dialog.append(full);
      }
      dialog.onclose = () => dialog.remove();
      document.body.append(dialog);
      dialog.showModal();
    };
    return node;
  }

  // Some controls survive route changes. Replace their badge and closure together.
  function beside(control, kind, data) {
    const old = control.nextElementSibling;
    if (old?.classList.contains('gh-badge')) old.remove();
    if (kind) control.after(badge(kind, data));
  }
  return { badge, beside, describe };
})();

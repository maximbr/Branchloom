'use strict';

// Pinned public handoffs for file://, first paint and the protocol examples.
// Each record is the JSON at <location>/.branchloom/contribution.json.
// Never populate this script from a visitor's browser storage or a live scan.
const snapshots = [
  {
    "repo": "maximbr/Branchloom",
    "branch": "branchloom/contributor-credits",
    "location": "https://github.com/maximbr/Branchloom/tree/b78cf18ca4607aa64d481984239600282c08eb4c",
    "record": {
      "protocol": "2.0.0",
      "project": "branchloom",
      "process": "collaborative-creation@1.0.0",
      "extensions": [],
      "id": "contributor-credits",
      "parents": [
        {
          "id": "branchloom",
          "revision": "3d70ad0806c7943d90552c17209d04e6a2155023",
          "repository": "maximbr/Branchloom",
          "relation": "refines",
          "title": "Branchloom",
          "credit": "maximbr/Branchloom contributors",
          "intent": "Anyone can take a software idea as far as they want, then leave it so others can understand, try, extend or combine it.",
          "location": "https://github.com/maximbr/Branchloom/tree/3d70ad0806c7943d90552c17209d04e6a2155023"
        }
      ],
      "events": [
        {
          "id": "aa2b13224b01919bae154e0401c0d205",
          "at": "2026-12-14T14:21:44.911Z",
          "kind": "branch",
          "stage": "imagine",
          "changes": {
            "notes": "A volunteer who reports a problem and a developer who fixes it both need a way to see their work in the finished prototype.",
            "source": "https://github.com/maximbr/Branchloom/tree/3d70ad0806c7943d90552c17209d04e6a2155023",
            "title": "From a Saturday shift to five creative credits",
            "context": "Retrospective handoff for review. Times indicate when the record was assembled. The garden and its contributors are illustrative.",
            "credit": "maximbr — product direction and the public contribution model.\nCodex — documentation, example, implementation and checks."
          }
        },
        {
          "id": "e15f637ab38f2f46ee4cbc2abda10fd2",
          "at": "2026-12-14T14:21:44.913Z",
          "kind": "edit",
          "stage": "define",
          "changes": {
            "intent": "A newcomer can choose Seed or Fork, find the branch for a confirmed stage and trace each source used in a prototype.",
            "notes": "Show the work of a first-time tester alongside a maintainer. Preserve old invitations and point to the full record when a credit list is too long for a review link."
          }
        },
        {
          "id": "901f8375caff7b4c0695aefd58be9242",
          "at": "2026-12-14T14:21:44.913Z",
          "kind": "edit",
          "stage": "design",
          "changes": {
            "notes": "Use one garden feature to connect a question, sketch, implementation, test and release. Show the example branch for each. Keep the GitHub write separate from human confirmation.",
            "result": "Choose a small filter the reader can try. Check whether hiding a full Saturday makes the effect of the test visible."
          }
        },
        {
          "id": "f30933ceb3b468d125e59ba65881504a",
          "at": "2026-12-14T14:21:44.913Z",
          "kind": "edit",
          "stage": "build",
          "changes": {
            "source": "https://github.com/maximbr/Branchloom/tree/0fa8ff1f02bb63fb4369a229fe23e16cdde13134",
            "notes": "Open index.html and select Open Saturdays only. Compare two contributions in The Loom, combine them and open Share to inspect Creative credits.",
            "result": "The Worker build completed. Running the app logic on sample records produced separate source entries, a missing credit prompt and a link to the saved handoff in the pull request preview."
          }
        },
        {
          "id": "6c9f281ce7a4fecfe2ec08b5ca681c5c",
          "at": "2026-12-14T14:21:44.913Z",
          "kind": "edit",
          "stage": "test",
          "changes": {
            "notes": "Check the two entry paths, old links, inherited credits, a missing credit and a long list. Confirm that publishing still requires separate approval.",
            "result": "29 Node tests and 21 Python tests passed. The old #branch and new #fork links open the same setup in the routing test. Legacy handoffs reopened. The publisher fixture kept the handoff link pinned on first save, repeat and update. Browser layout and a timed human trial are still unverified."
          }
        },
        {
          "id": "ac7a487b2cc7056e0bb1c7eade498e27",
          "at": "2026-12-14T14:21:44.913Z",
          "kind": "edit",
          "stage": "share",
          "changes": {
            "notes": "Review the working example and attribution report on this branch. Credits are based on recorded work and require a human check for omissions.",
            "next": "Ask a first-time visitor to find an open Saturday, identify whose report changed the filter and explain when their own contribution becomes public."
          }
        },
        {
          "id": "explorer-define",
          "at": "2026-12-15T05:44:35.508Z",
          "kind": "edit",
          "stage": "define",
          "changes": {
            "title": "Explore the work behind a Saturday shift",
            "intent": "Follow a volunteer’s question through a test and a working fix. Find the people, Git branches and records behind the result.",
            "notes": "A visitor should be able to explore real work and learn without creating an account, then sign in on GitHub to offer an observation. If GitHub is unavailable, the visitor should still be able to try the example and inspect clearly labeled snapshots.",
            "credit": "maximbr — social free software experiment, Explorer-first design, public stage history, credit for every role and the technical detail slider.\nCodex — documentation, example, Explorer, learning controls, implementation and checks.",
            "context": "Follow-up to the contributor credits handoff on PR #1. Timestamps mark when the review notes were assembled. The garden story and its names are illustrative."
          }
        },
        {
          "id": "explorer-design",
          "at": "2026-12-15T05:44:35.509Z",
          "kind": "edit",
          "stage": "design",
          "changes": {
            "notes": "Keep the existing garden story in one place. Let visitors replay the first build and the fix while increasing the detail from people to checks to Git flows and handoffs.",
            "result": "Start with the two pinned handoffs for fast offline reading. Label the snapshots and refresh from GitHub on HTTPS. A repository scan and an on-device search stay separate. Confirm that changing detail does not lose the current chapter."
          }
        },
        {
          "id": "explorer-build",
          "at": "2026-12-15T05:44:35.510Z",
          "kind": "edit",
          "stage": "build",
          "changes": {
            "source": "https://github.com/maximbr/Branchloom/tree/08a258bda82651df19eb583471845762f82cbe0c",
            "notes": "Open index.html, search the public branches, then choose Learn more. Try the Saturday filter, replay the first build and return to the fix. Switch to Protocol and compare the Seed and Fork JSON.",
            "result": "The static site opened directly in Chromium. Both public records could be inspected offline. The live read of maximbr/Branchloom returned both contribution branches and the Fork form pinned the selected commit."
          }
        },
        {
          "id": "explorer-test",
          "at": "2026-12-15T05:44:35.511Z",
          "kind": "edit",
          "stage": "test",
          "changes": {
            "notes": "Check the original filter against the fix, failed GitHub reads, mobile navigation, stage changes, history replay and explicit publication.",
            "result": "33 Node tests and 21 Python tests passed. Worker build passed. Chromium checks covered 320–1920 CSS pixels. The first build showed June 8 and 15. The fix kept only June 15. The slider preserved the chapter and stored the level. Reopening the legacy handoff twice kept a single copy. Tested cancellation with a simulated model and fallback with a simulated 403. The signed-out GitHub link redirected to login with the observation form as its destination. No signed-in posting, real AI run, physical phone or timed newcomer trial."
          }
        },
        {
          "id": "explorer-share",
          "at": "2026-12-15T05:44:35.512Z",
          "kind": "edit",
          "stage": "share",
          "changes": {
            "notes": "Explorer opens on public contributions. GitHub signs people in when they choose to offer an observation. The learning examples do not create drafts. A public observation and a stage commit are separate actions.",
            "next": "Ask a newcomer on a phone to reproduce Lee’s finding, name the person who fixed it and locate the corresponding Test checkpoint without help."
          }
        }
      ],
      "flow": {
        "kind": "branch",
        "repo": "maximbr/Branchloom",
        "revision": "3d70ad0806c7943d90552c17209d04e6a2155023",
        "visibility": "public",
        "change": "change"
      }
    }
  },
  {
    "repo": "maximbr/Branchloom",
    "branch": "branchloom/phone-first",
    "location": "https://github.com/maximbr/Branchloom/tree/6442d8a9bd58efbf31723d32dc961d1b3ece0871",
    "record": {
      "protocol": "2.0.0",
      "project": "branchloom",
      "process": "collaborative-creation@1.0.0",
      "extensions": [],
      "id": "phone-first",
      "parents": [
        {
          "id": "founding",
          "revision": "v1",
          "relation": "tests",
          "title": "Branchloom founding intent",
          "intent": "Anyone can take a software idea as far as they want, then leave it so others can understand, try, extend or combine it.",
          "credit": "Branchloom contributors",
          "location": "https://github.com/maximbr/Branchloom/blob/01d3607d89339558ce7cd7ca8094dd0cc5e88140/INTENT.md"
        }
      ],
      "events": [
        {
          "id": "phone-question",
          "at": "2026-12-14T09:14:07Z",
          "stage": "imagine",
          "kind": "branch",
          "changes": {
            "title": "Five minutes on a phone",
            "credit": "Branchloom contributors",
            "notes": "Can someone sitting on their couch, using only their phone and their existing AI subscription, make a meaningful contribution to a software project in five minutes?",
            "context": "Retrospective record of the first mobile iteration. Times indicate when this handoff was assembled."
          }
        },
        {
          "id": "independent-handoff",
          "at": "2026-12-14T09:14:07Z",
          "stage": "define",
          "kind": "edit",
          "changes": {
            "intent": "A newcomer can leave a useful handoff on a phone in five minutes.",
            "notes": "Another person can explain the aim and add a change without the original chat. Reopening the same file should never duplicate it."
          }
        },
        {
          "id": "local-first",
          "at": "2026-12-14T09:14:07Z",
          "stage": "design",
          "kind": "edit",
          "changes": {
            "notes": "Start a local branch with one sentence. Offer the contributor a prompt, review or handoff at any stage. Make publication explicit."
          }
        },
        {
          "id": "workspace",
          "at": "2026-12-14T09:14:07Z",
          "stage": "build",
          "kind": "edit",
          "changes": {
            "source": "https://github.com/maximbr/Branchloom/tree/fa0ca627e4af0e8e2634472b5f0b2602d7acf2ba",
            "result": "Open index.html. Enter one thought and choose Start a branch. Share the file with a second person."
          }
        },
        {
          "id": "browser-trial",
          "at": "2026-12-14T09:14:07Z",
          "stage": "test",
          "kind": "edit",
          "changes": {
            "result": "Chromium at 360 and 390 CSS pixels passed the handoff checks. A repeated import produced one record. A made-up quote kept review incomplete. No timed human trial yet.",
            "next": "Time a first-time contributor. Ask the recipient what they can do next."
          }
        }
      ]
    }
  }
];

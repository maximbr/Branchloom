const workflow = {
  "id": "collaborative-creation",
  "version": "1.0.0",
  "stages": [
    {
      "id": "imagine",
      "name": "Imagine",
      "question": "What did you notice or wish you could do?",
      "prompt": "Keep the original thought. Describe one real situation and who it affects. For a possible bug, give the shortest reproduction. Separate observations from guesses.",
      "checks": ["A concrete situation", "Who it affects and why"]
    },
    {
      "id": "define",
      "name": "Define",
      "question": "What should change for someone?",
      "prompt": "Describe the before and after for each change. Distinguish a fix from a new expectation. Give a success example, one edge case and what should be preserved.",
      "checks": ["An observable change", "A success case and an edge case with expected results"]
    },
    {
      "id": "design",
      "name": "Design",
      "question": "What could we try?",
      "prompt": "Suggest the smallest reversible experiment. When there is a real choice, compare the alternatives on the same criteria. Identify trade-offs and one way to choose.",
      "checks": ["An approach linked to the aim", "A trade-off and a way to test it"]
    },
    {
      "id": "build",
      "name": "Build",
      "question": "What can someone run?",
      "prompt": "Read the project instructions. Within the authorized scope, implement a minimal change. Provide the files and launch steps. Run relevant checks if possible. Label unexecuted code and missing inputs.",
      "checks": ["A source location or runnable example", "Launch steps and an observed run"]
    },
    {
      "id": "test",
      "name": "Test",
      "question": "What did you expect, and what happened?",
      "prompt": "Compare the original situation and an edge case against the intent. Give the version, steps, expected and actual results. Identify untested claims. A failed experiment can be useful evidence.",
      "checks": ["Expected and observed behavior", "An edge case and any remaining uncertainty"]
    },
    {
      "id": "share",
      "name": "Share",
      "question": "What should the next person know?",
      "prompt": "Write a brief handoff with the aim, source, credits, actual evidence and gaps. Name one next step. Flag private details and missing files before sharing.",
      "checks": ["A starting point and credit", "Evidence or gaps and one next action"]
    }
  ]
};

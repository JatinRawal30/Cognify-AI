# Contributing to Cognify

Thanks for wanting to help! Bug reports, new interview problems, tests, docs and features are all welcome, and first-time contributors are too.

- [Ways to help](#ways-to-help)
- [Set up the project](#set-up-the-project)
- [Make a change](#make-a-change)
- [Add an interview problem](#add-an-interview-problem)
- [Code guidelines](#code-guidelines)
- [Report a security problem](#report-a-security-problem)

## Ways to help

| I want to... | Do this |
|---|---|
| Report a bug | [Open an issue](https://github.com/JatinRawal30/Cognify-AI/issues/new) with the steps to reproduce it, what you expected and what happened. Add your OS, browser and Node version. |
| Suggest a feature | Open an issue first, so we can agree on the idea before you write code. |
| Fix something small (typo, docs, obvious bug) | Go straight to a pull request. |
| Find a first task | Look for the [`good first issue`](https://github.com/JatinRawal30/Cognify-AI/labels/good%20first%20issue) label, or [add an interview problem](#add-an-interview-problem). |

If you want to work on an existing issue, leave a comment so two people don't do the same work.

## Set up the project

You need Node.js **22.9+**, Docker (running) and Git. A Gemini API key is optional: without one, the app falls back to heuristics and hint templates.

1. [Fork the repo](https://github.com/JatinRawal30/Cognify-AI/fork), then clone your fork:

   ```bash
   git clone https://github.com/YOUR-USERNAME/Cognify-AI.git
   cd Cognify-AI
   git remote add upstream https://github.com/JatinRawal30/Cognify-AI.git
   ```

2. Follow [Manual setup](README.md#manual-setup) in the README. It gives you live reload on both the client and the server.

If you only want to try the app, use the one-command [Docker quick start](README.md#quick-start-with-docker-one-command) instead.

## Make a change

1. Create a branch from an up-to-date `main`:

   ```bash
   git switch main
   git pull upstream main
   git switch -c fix/short-description
   ```

2. Make your change. Keep each pull request to one topic.

3. Run the same checks as CI, starting from the repo root:

   ```bash
   (cd server && npm test)
   (cd client && npm run lint && npm run build && npm run check:telemetry && npm run check:replay)
   ```

   Two server tests run real code in Docker. They are skipped if Docker isn't running or you haven't pulled `python:3.12-alpine`.

4. Commit with a short message that starts with its type: `feat:`, `fix:`, `docs:`, `test:`, `ci:` or `chore:`. For example, `fix: stop the timer when the interview ends`.

5. Push to your fork and open a pull request against `main`. Say what changed, why, and how you tested it. Link the issue (`Closes #12`), and add a screenshot or short clip if the UI changed.

CI must be green before a pull request is merged.

## Add an interview problem

This is a great first contribution. You write the problem and two solutions, and the build script generates the starter code and test harness for all 5 languages.

1. Add an entry to [`server/scripts/questions/bank.js`](server/scripts/questions/bank.js), next to the others of the same difficulty:

   ```js
   {
       title: 'Contains Duplicate',
       shortDescription: 'Check whether any value appears more than once.',
       fullQuestion: `Given an array of integers nums, return true if any value appears at least twice, and false otherwise.

   Example 1: nums = [1, 2, 3, 1] → true
   Example 2: nums = [1, 2, 3] → false

   Constraints:
   - 1 <= nums.length <= 50,000
   - -10^9 <= nums[i] <= 10^9`,
       difficulty: { label: 'easy', numeric: 1 },
       concepts: ['array', 'hashing'],
       signature: { fn: 'containsDuplicate', params: [['nums', 'int[]']], returns: 'bool' },
       edgeCases: ['Single element', 'Duplicates far apart', 'Negative numbers'],
       hint: {
           nudge: 'How would you remember which values you have already seen?',
           guide: 'Use a hash set and check it before adding each number.',
           direction: 'Walk the array once. If the number is already in the set, return true. Otherwise add it. If the loop ends, return false.',
       },
       publicTests: [
           { input: { nums: [1, 2, 3, 1] }, output: true },
           { input: { nums: [1, 2, 3] }, output: false },
       ],
       hiddenTests: [
           { input: { nums: [7] }, output: false },
           { input: { nums: [-1, 4, 0, -1] }, output: true },
           // large, so that checking every pair is too slow
           { input: { nums: [...Array.from({ length: 49999 }, (_, i) => i), 0] }, output: true },
       ],
       reference: {
           python: `def contains_duplicate(nums):
       seen = set()
       for x in nums:
           if x in seen:
               return True
           seen.add(x)
       return False`,
           javascript: `function containsDuplicate(nums) {
       return new Set(nums).size !== nums.length;
   }`,
       },
   },
   ```

2. Build and seed the bank (Docker and MongoDB must be running):

   ```bash
   cd server
   npm run build:questions
   npm run seed:questions
   ```

   The build runs both solutions against every test, and the starter code in all 5 languages. It writes `scripts/data/questions.json` only if everything passes.

3. Commit both `bank.js` and `questions.json`.

A few rules:

- **Write the problem text yourself.** Classic problems are fine, but don't copy the wording from LeetCode or other sites.
- **Hints never contain code.** They go from a small nudge, to a guide, to a direction in words.
- **Include edge cases and one large test**, so slow solutions fail.
- **Python function names are the snake_case version** of `signature.fn`.
- **Supported parameter types:** `int`, `string`, `int[]`, `int[][]`, `string[]`. **Return types:** `int`, `bool`, `double`, `string`, `int[]`, `int[][]`.
- If any order of the output is correct, set `orderInsensitive: true`.

## Code guidelines

Match the style of the code around your change.

**Server** (`server/`, JavaScript ES modules)
- Each domain has its own folder in `src/modules/`. Modules react to each other through the event bus in `src/shared/events/`.
- Validate anything that comes from the client with Zod.
- Hidden tests, test harnesses and hint templates must never be sent to the client.
- The sandbox limits in `execution.sandbox.js` protect the host. Open an issue before changing them.
- If you change an endpoint or a socket event, update [`server/docs/api.md`](server/docs/api.md).

**Client** (`client/`, React and TypeScript)
- Each feature has its own folder in `src/features/`. Styles use CSS Modules.
- Use flat colours that match the existing UI, with no gradients.

Please ask in an issue before adding a new dependency.

## Report a security problem

Please don't open a public issue for a security problem, such as a way out of the code sandbox or around login. Message [Jatin Rawal on LinkedIn](https://www.linkedin.com/in/jatin-rawal-b30796326/) with the details instead.

## License

By contributing, you agree that your work is released under the project's [MIT License](LICENSE).

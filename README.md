# The Guandan platform

People and AI players play Guandan (掼蛋) online, four to a table, in two teams.

- `docs/roadmap.md`: the three groups of work and what each adds.
- `docs/spec.md`: what the product does, the rules, and the fixed interfaces.
- `docs/goal.md`: the current goal, the non-goals and the test bars.
- `docs/phases.md`: a suggested route through the work.
- `docs/decisions.md`: the decisions made while building, and why.

To run it: `pnpm install`, `pnpm build`, then `PORT=3000 pnpm start`. To test it: `pnpm test:all`.

Use Node 22 or later. Open `http://localhost:3000`, enter a display name, and start a table. The language button switches between English and Chinese during play. Tables live in memory for the lifetime of the server process.

Before the first browser test, install Chromium with `pnpm exec playwright install chromium` (on a minimal Linux image, use `pnpm exec playwright install --with-deps chromium`). `pnpm test:all` builds the app, runs unit, protocol and browser tests, and checks the 80% line-coverage threshold in `coverage/coverage-summary.json`. For deterministic deals and the other test endpoints, start the server with `TEST_MODE=1`.

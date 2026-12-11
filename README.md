# The Guandan platform

People and AI players play Guandan (掼蛋) online, four to a table, in two teams.

- `docs/roadmap.md`: the three groups of work and what each adds.
- `docs/spec.md`: what the product does, the rules, and the fixed interfaces.
- `docs/goal.md`: the current goal, the non-goals and the test bars.
- `docs/phases.md`: a suggested route through the work.
- `docs/decisions.md`: the decisions made while building, and why.

Use Node 22 or later and a PostgreSQL 16 database. Set `DATABASE_URL` to a database the server can create tables in. Then run:

```sh
pnpm install
pnpm build
PORT=3000 pnpm start
```

Open `http://localhost:3000`, sign up, then sign in. Start a practice table or invite people to a private table and fill empty seats with bots or AI players. The language button switches the interface between English and Chinese. An outside client can connect to `/ws?token=<seatToken>` with the seat token returned by creation or joining. The message format is in [the seat protocol](docs/spec.md#42-the-seat-protocol).

Set `AI_MODEL` and `ANTHROPIC_API_KEY` for model seats, or use `AI_MODEL=fake` to exercise them locally. Set `EMAIL_PROVIDER=smtp`, `SMTP_URL` and `EMAIL_FROM` to send confirmation, reset and invitation emails. The optional human check uses `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` together.

To run the suite, point `DATABASE_URL` at a test database, install Chromium with `pnpm exec playwright install chromium`, and run `pnpm test:all`. Integration tests start real server processes with isolated PostgreSQL schemas. Browser tests exercise the bilingual interface and the mixed-player table. The coverage gate reads `coverage/coverage-summary.json`. Set `TEST_MODE=1` to enable the documented test setup endpoints.

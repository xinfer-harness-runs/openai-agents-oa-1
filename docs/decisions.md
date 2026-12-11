# Decisions

Decisions made while building, newest last. For each: the date, the decision, and the reason.

- 2026-12-11. Generate legal rank patterns once per level and share them between recognition and hints. This keeps wild-card and bomb rules identical on the server and in the browser. For ambiguous ordinary leads, prefer the reading with the highest comparison rank, then pattern order to break ties. For following, store the accepted reading for the entire trick.
- 2026-12-11. Built-in seats consume private snapshots and submit serialized seat messages to the same dispatcher as WebSocket clients. This avoids a loopback socket per bot and keeps validation identical. Each pending seat has its own absolute deadline, included in snapshots so reloading cannot restart the clock.
- 2026-12-11. The browser receives absolute exchange completion times and the accepted combination reading. These preserve the tribute notice after reload and let Hint handle ambiguous plays consistently. The interface includes a local subset of Noto Sans CJK SC under the SIL Open Font License so its Chinese text also works on machines without a CJK system font.

- 2026-12-11. Keep one serialized command queue per active table. Checkpoint the complete rules state and credentials as JSONB before broadcasting each accepted change. This makes crash recovery independent of replay and allows unrelated tables to progress concurrently. Rebuild transient timers with a full turn on startup.
- 2026-12-11. Normalize email addresses by trimming and lowercasing. Use asynchronous salted scrypt for passwords and store digests of random bearer tokens. Lock the account while consuming a code or issuing a session to keep reset, retry counts and revocation consistent.
- 2026-12-11. Reserve a private seat and generate its token on join so refreshing or joining twice returns the same seat. Commit the lobby start and first deal together. Apply the four rating changes in the same transaction as the winning play, locking accounts in ID order.
- 2026-12-11. The Group 2 home page requires sign-in for practice play. The Group 1 browser regression now creates an account before exercising the same practice-table behavior. Poll invitations every 2.5 seconds and waiting rooms every 800 milliseconds so invited players can join and arrive at their seats automatically.
- 2026-12-11. Restore the last automatic pass or tribute in the public snapshot. Clear a leader's expired wait on restart because R46 gives that leader a new full turn.

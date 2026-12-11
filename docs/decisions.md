# Decisions

Decisions made while building, newest last. For each: the date, the decision, and the reason.

- 2026-12-11. Generate legal rank patterns once per level and share them between recognition and hints. This keeps wild-card and bomb rules identical on the server and in the browser. For ambiguous ordinary leads, prefer the reading with the highest comparison rank, then pattern order to break ties. For following, store the accepted reading for the entire trick.
- 2026-12-11. Built-in seats consume private snapshots and submit serialized seat messages to the same dispatcher as WebSocket clients. This avoids a loopback socket per bot and keeps validation identical. Each pending seat has its own absolute deadline, included in snapshots so reloading cannot restart the clock.

# My Code0 development log

These entries separate CodeZero's source analysis, Codex's implementation and integration checks, and test output supplied by the developer.

## Activity 1 — Architecture and Windows startup, 13 December 2026

**Status** · CodeZero review received. Personal unit test results supplied.

**Question asked (summary)** · Trace the Windows startup sequence, React, Express, FastAPI and MongoDB connections, health checks and local credential handling. Identify setup risks on an 8 GB laptop and propose independent PowerShell checks without changing files.

**CodeZero findings** · Express serves the built React app, calls FastAPI for routing and owns persistence. The launcher starts MongoDB, FastAPI and Express in that order. Express checks a live database ping. FastAPI health reports its mode, so a separate prediction request checks the routing rule. CodeZero recommended native rules mode and flagged two nested Git repositories, incomplete version checks, Vite dependency classification and an unused import. Its review was static.

**Files referenced** · `Start-NoteDesk.cmd`, `local.py`, `setup_windows.py`, `server/index.js`, `web/src/main.jsx`, `inference/app.py`, `inference/engine.py`, `setup.py`, `.gitignore` and `web/package.json`.

**Separate verification by Codex** · Confirmed the two repository roots. The inner NoteDesk repository ignores local credentials, data and environments. GET / returned 200, Express reported database true, and MongoDB returned ok 1. FastAPI reported rules. The prediction for “Urgent administrative priority. Records filing.” returned urgent, records, a rule-match score of 1.0, flagged false and version explicit-tags-v1. Three Node domain tests and two Python routing tests passed. The direct prediction check does not save a note.

**Personal verification** · The supplied PowerShell transcript shows `node --test server/domain.test.js` passing 3/3 and `.\.venv\Scripts\python.exe -m unittest discover -s inference -v` passing 2/2. These tests exercise domain validation, ranking and rule matching. Personal startup and database checks have not been reported.

## Activity 2 — Submission, validation and retries

**Question asked (summary)** · Trace the authenticated React submission through Express to MongoDB, review validation, error handling and queue retrieval, and propose independent failure and persistence checks.

**CodeZero findings** · The static review identified a duplicate-write risk after a lost response, stale queue errors and gaps in boundary and failure tests. It suggested an idempotency key, stronger schema constraints and isolated tests. It also noted that queues are unbounded. CodeZero did not execute the tests or change files.

**Implementation by Codex** · In `web/src/main.jsx`, keep an unchanged draft's key across retries, preserve oversized pastes, and separate queue errors from submission errors. In `server/index.js`, validate stored fields and enforce a unique author/key pair for keyed submissions. Queue pagination remains deferred for this small demo.

**Independent checks by Codex** · `tests/submission.py` passed on the native setup. It verified HTTP rejection without invalid writes, a 2,000-character write, recovery from a lost response and a failed queue fetch, duplicate protection under concurrency, matching ID and text after reload and login, and retained text on a real test database outage.

**Personal verification pending** · As staff, submit a uniquely named fictional note. Reload, sign in again and check that the same note appears once. Record the actual result and any design choice you made.

## Activity 3 — Inference failures and competing reviews

**Question asked (summary)** · What happens if inference fails, how are ties ordered, and can simultaneous corrections overwrite the original suggestion or a completed review?

**CodeZero findings** · CodeZero traced the fallback and priority bands in `server/index.js` and `server/domain.js`. The conditional update in the review route writes the decision and audit entry together for an open note. CodeZero flagged missing concurrency and outage coverage in `tests/smoke.py` and `tests/submission.py`, ambiguous retry advice for clients without keys, and the original ranking used for reviewed notes. It reviewed source only.

**Codex implementation and verification** · Kept optional submission keys and gave unkeyed clients different recovery guidance. Matched the open index to the full sort and changed reviewed history to newest decision first. Updated `web/src/main.jsx` to explain ordering and show reviewer and time. Both native suites passed. `tests/routing.py` sent simultaneous requests under the demo admin account. One received 200, the other 409. The stored record retained the original suggestion, submission event and one matching decision and review event. A test endpoint simulated invalid labels, malformed JSON, HTTP 503, a delay and disconnection. All five returned 201 from Express with flagged, unassigned notes. An initial disconnected test still reached the rules service. The test now closes idle connections too.

**Personal verification** · The developer ran `.\.venv\Scripts\python.exe tests\routing.py` on 13 December 2026 and supplied the terminal screenshot. All 11 PASS lines appeared. Concurrent requests returned 200 and 409 with a single decision and two audit entries. The slow-service case saved an unassigned note after 8.02 seconds. The test counted 11 records in its temporary database and verified the correction after a browser reload and sign-in. Browser actions were automated.

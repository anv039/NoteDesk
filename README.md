# NoteDesk

NoteDesk is a MERN application for routing **fictional clinical-office administrative notes**. Staff submit notes. A Python service suggests a category and administrative work priority. A reviewer confirms or corrects the labels. The database preserves the original prediction, reviewer, corrected labels, time, and model version. Use only synthetic text. The priority describes a fictional office task. This project has no patient-acuity validation.

## Start here on Windows

### Native demo for a low-memory laptop

Use Windows x64, Node.js 22 with npm, and Python 3.11–3.13. In a **fresh checkout** open PowerShell at the repository root. The first command assumes Python 3.13 is installed in its usual per-user location. Substitute the path to your interpreter if needed.

```powershell
& "$HOME\AppData\Local\Programs\Python\Python313\python.exe" .\setup_windows.py
.\Start-NoteDesk.cmd
```

Setup installs the two npm lockfiles, builds React, creates a Python environment and generates private demo credentials once. It downloads MongoDB Community 7.0.50 from MongoDB and verifies the ZIP with SHA-256. Allow space for the roughly 610 MiB download and the database. No system service is installed. On subsequent runs, double-click **Start-NoteDesk.cmd**. Leave its terminal open. To stop, press Ctrl+C there or double-click **Stop-NoteDesk.cmd** and allow up to 30 seconds for MongoDB to finish.

Open [NoteDesk](http://127.0.0.1:8080). Sign in as **staff** with `STAFF_PASSWORD` or **admin** (reviewer) with `ADMIN_PASSWORD` from the local `.env`. Keep that file private. In a second PowerShell window check the services.

```powershell
Invoke-RestMethod http://127.0.0.1:8080/health
Invoke-RestMethod http://127.0.0.1:8000/health
```

Expect `database = True` after a successful MongoDB ping and `mode = rules` from FastAPI. The app health check intentionally excludes inference. If routing fails, Express can still save a note for review. Use only synthetic inputs.

The launcher binds services to 127.0.0.1 and uses ports 8080 (app), 8000 (routing), 9101 (metrics) and 27027 (MongoDB). It uses the administrative profile, a 256 MiB WiredTiger cache and an unauthenticated local database for this single-machine demo. Data persists under `.local/data`, separate from Docker volumes. Keep this folder and `.env` out of Git and ZIP submissions. For startup failures check the terminal, `.local/mongo.log` and whether another instance is running. After editing React, run `npm.cmd run build` from the web directory and refresh.

### Optional Docker Compose setup

1. Open the repository root containing this README and compose.yaml.
2. For the Docker route, install Git, Python 3.11, and Docker Desktop with its WSL 2 backend. Start Docker Desktop and wait for its engine to say running. The containers install React, Node, MongoDB and FastAPI. A GPU is optional for later model training. For the lightweight native setup see [the walkthrough](docs/BUILD.md).
3. In the VS Code PowerShell terminal, run these commands **from this folder**.

```powershell
git --version
py -3.11 --version
docker version
docker compose version
py -3.11 setup.py
docker compose config --quiet
docker compose up --build -d
docker compose ps
Invoke-RestMethod http://localhost:8080/health
```

Docker version should show a Server section. If it reports that the daemon is unavailable, start Docker Desktop first. If health is briefly unavailable, wait for startup and rerun the last command. If it persists, run `docker compose logs --tail 40 app inference db`. Successful health returns `database = True`. Open **http://localhost:8080**. Open the generated .env locally in VS Code. Sign in with username **staff** and STAFF_PASSWORD, or **admin** and ADMIN_PASSWORD. Keep .env private. Sessions expire after two hours; refreshing the browser requires sign-in again. The same notes remain after sign-in.

## Application and architecture

```mermaid
flowchart TD
  Login["Sign in"] --> UI["Submit a synthetic note in React"] --> API["Express authenticates and validates"]
  API --> P["FastAPI: synthetic rules or ONNX"]
  P --> D{"Valid prediction?"}
  D -->|Yes| S["Express saves prediction and version"]
  D -->|No| F["Express records unassigned; needs review"]
  F --> DB[(MongoDB)]
  S --> DB
  DB --> Q["Open queue by rank then creation time"]
  Q --> R["Reviewer confirms or corrects"]
  R --> A["Save final decision and append audit event atomically"] --> DB
```

### Delivery workflow

The release path requires manual dispatch, a verified model bundle and configured deployment infrastructure. It has not been run for this assessment.

```mermaid
flowchart TD
  PR["Push or pull request"] --> Unit["Run unit tests"]
  Release["Manual model release"] --> Unit
  Unit --> Build["Build application with Compose"]
  Build --> Integration["HTTP and browser checks"]
  Integration --> Mode{"Manual release?"}
  Mode -->|No| Evidence["Save test screenshots"]
  Mode -->|Yes| Gate{"Bundle and FP32 vs INT8 checks pass?"}
  Gate -->|No| Stop["Stop release"]
  Gate -->|Yes| Images["Publish images"]
  Images --> Host["Deploy if host is configured"]
  Host --> Health["Health checks and optional monitoring"]
```

React calls Express on the same origin. Only Express owns database writes. FastAPI can be replaced or taken offline without losing a valid note while MongoDB is available. Flagged notes share the highest review band with critical demo tasks. Open ties use the oldest submission first, then ascending MongoDB ID. Reviewed notes are ordered by the most recent review time, then descending ID. The server uses one atomic conditional update to write review and audit event together.

| Area | Files | Responsibility |
|---|---|---|
| Frontend | web/src/main.jsx, style.css | Form, session, open/reviewed queues, error messages and audit display |
| Backend | server/index.js, domain.js | JWT, two demo roles, validation, inference timeout, queue order and writes |
| Storage | MongoDB 7 and Mongoose | Note, immutable original suggestion, review and append-only application events |
| Inference | inference/app.py, engine.py | Same response contract in rules and ONNX modes |
| Training | ml/data.py, train_export.py, gate.py | Authored synthetic examples, fine-tuning, export, INT8 and regression checks |
| Delivery | compose.yaml, ops/, .github/workflows/ | Local containers, CI, opt-in release, metrics and dashboard |

## Run the demonstration

[Watch the short synthetic routing demonstration](docs/routing-demo.gif). This illustration renders actual outputs from the bundled rule function. For the full-stack UI demo, follow the steps below.

1. Sign in as staff and submit “Routine administrative priority. A records request needs filing.”
2. Submit “Urgent administrative priority. Scheduling needs to move a booking.” Open the queue. The urgent note appears above the routine note.
3. Submit “Please check the office inbox.” This has no explicit tags. It appears in the top review band, without a confidence value.
4. Sign out. Sign in as admin. Choose a priority and category and click **Save review**. Open **reviewed** and expand the row to see the original suggestion and reviewer action.
5. Refresh, sign in again, and confirm the record remains. Staff can submit and view; only admin can finalize a review.

The rule mode recognizes a single explicit priority and category word. Its value 1.0 means both rule tags matched. ONNX mode returns the largest joint-class softmax value. Neither value estimates patient risk. Unknown or over-token-limit model inputs and inference failures go to manual attention.

## Submission and recovery

A draft must contain 1–2,000 UTF-16 code units after trimming. React keeps oversized input visible while the user edits it. Express also validates direct requests. A failed save leaves the draft in the form. Refreshing or signing out discards unsaved text.

React sends an `Idempotency-Key` with each new submission. MongoDB enforces uniqueness per author and key. A new note returns 201, an unchanged retry returns the saved record with 200, and different text under the same key returns 409. The key lives in memory for the current draft. After a successful save a new submission may intentionally use identical text. Clients omitting the header do not receive retry protection.

### Milestone 2 browser and database test on Windows

Start the native demo first. In a second PowerShell terminal at the repository root, run the first three lines once to install the test browser. The test itself only needs the last line.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\.local\browsers"
.\.venv\Scripts\python.exe -m pip install playwright==1.52.0
.\.venv\Scripts\python.exe -m playwright install chromium --only-shell
.\.venv\Scripts\python.exe tests\submission.py
```

The test uses the running rules service and launches a temporary MongoDB on 27028, Express on 18080 and metrics on 19101. It checks invalid inputs against database counts, drops a real save response, retries, verifies the same ID after signing in again, simulates a queue error and stops the test database to verify draft retention. It uses generated test credentials and leaves the main queue alone.

### Routing, review and audit checks

With the same setup, run this after the submission suite finishes. Both suites reuse the same isolated test ports.

```powershell
.\.venv\Scripts\python.exe tests\routing.py
```

The test forwards normal requests to FastAPI and injects faults through a temporary HTTP service. Express should return 201 for invalid labels, malformed JSON, HTTP errors, timeout and disconnection, with an unassigned prediction marked `unavailable`. Two concurrent PATCH requests by the demo admin should produce 200 and 409. The test reloads the reviewed view, verifies both sets of labels and checks the audit events. The audit records application actions. A database administrator can still change them directly.

The following screenshots come from that isolated browser run. A fictional routine records note was corrected to urgent scheduling.

![Open queue showing priority bands and oldest-first ties](docs/open-queue.png)
![Original suggestion, correction and audit history after sign-in](docs/reviewed.png)

## Tests and screenshots

The following PowerShell command loads the generated settings into the **current terminal** for the Python tools:

```powershell
Get-Content .env | ForEach-Object { $k,$v = $_ -split '=',2; [Environment]::SetEnvironmentVariable($k,$v,'Process') }
py -3.11 tests/smoke.py
docker compose exec app node --test domain.test.js
docker compose exec inference python -m unittest discover -s /app -v
```

The HTTP test creates fictional records and checks login, invalid input, sorting, permissions, review persistence and duplicate review. A fresh dedicated demo database is easiest to inspect. You can also test a service outage with `docker compose stop inference`, submit a note, confirm version **unavailable**, then run `docker compose start inference`. Existing unassigned notes remain available for review.

To capture two **real UI screenshots** from your own run, take them manually or run:

```powershell
py -3.11 -m pip install playwright==1.52.0
py -3.11 -m playwright install chromium
py -3.11 tests/demo_ui.py
```

The optional demo script replaces the two screenshots above. CI also saves its own images as run artifacts.

## AI development experience

The [CodeZero log](docs/CODE0.md) separates three source reviews from implementation and test evidence. Codex assisted with setup, code changes, testing and documentation.

| CodeZero investigation | Finding and follow-up |
|---|---|
| Native startup | Separate database readiness from inference health. The developer ran three Node and two Python unit tests. Codex checked both services. |
| Submission and recovery | A lost response could duplicate a save. Codex added per-author submission keys and verified one persisted note after a dropped response. |
| Routing and competing reviews | The conditional update needed a concurrency test. The developer ran the routing suite and observed one success and one conflict, with the original suggestion preserved. |

The developer's native routing run printed 11 PASS lines. The simulated slow service returned a flagged note after 8.02 seconds. This measures the configured timeout, not model latency.

## Limitations and next stages

The supplied rules demonstrate data flow. The tiny authored model dataset tests the engineering pipeline and contains explicit administrative priorities. Real-world text classification requires separate representative labels and evaluation. The demo uses two local accounts and a single shared workspace. The UI loads the entire selected queue. Session tokens are held in memory. No external notifications or automatic retraining. A local Compose run provides development services; an internet-facing release requires a provisioned host, TLS, secret management, backups and operational testing.

Follow [docs/BUILD.md](docs/BUILD.md) for the sequential implementation guide, optional training and deployment. Stop the stack with `docker compose down`; the named database volume persists.

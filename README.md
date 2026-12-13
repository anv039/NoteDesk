# NoteDesk

A shared queue for **synthetic healthcare administration notes**. Staff submit office tasks. Administrators confirm or correct routing suggestions, and each decision stays linked to the original suggestion and audit history.

**Use fictional data only.** Priority describes office work. Never enter patient details or use NoteDesk for clinical triage.

[Quick start](#quick-start) · [Try the workflow](#try-the-workflow) · [Flowcharts](#flowcharts) · [Routing demo](docs/routing-demo.gif) · [Technical guide](docs/BUILD.md)

## Screenshots

[![Review queue with priority filters, a flagged note awaiting manual review and the new note form](docs/open-queue.png)](docs/open-queue.png)

| Sign in | Review history |
| --- | --- |
| [![NoteDesk sign-in form for staff and administrators](docs/sign-in.png)](docs/sign-in.png) | [![A scheduling note corrected from urgent to routine, with submission and review times](docs/reviewed.png)](docs/reviewed.png) |

## Quick start

Run from the repository root. Choose one setup.

**Windows x64** with Node.js 22, npm and Python 3.11–3.13

```powershell
python setup_windows.py
.\Start-NoteDesk.cmd
```

Setup installs dependencies, builds the UI and downloads a verified MongoDB binary. Leave the launcher running. Stop with `Stop-NoteDesk.cmd`. Data stays in `.local/data`. After frontend changes run `npm.cmd --prefix web run build` and reload.

**Docker Compose** with Python 3.11 and Docker running

```sh
python setup.py
docker compose up --build -d
```

Stop with `docker compose down`. The database volume persists separately from the Windows installation.

Open [localhost:8080](http://localhost:8080). Both setups generate a private `.env` once. Use **staff** with `STAFF_PASSWORD` or **admin** with `ADMIN_PASSWORD`. Keep `.env` private. Sessions last up to two hours and end on page reload.

## Try the workflow

1. **Submit** a built-in example or type `Urgent scheduling request for a fictional booking.` Press **Ctrl+Enter** or **⌘+Enter** in the form. On small screens, expand **New note** first.
2. **Find** a note with **/** to focus search. Combine category and priority filters, or sort by submission date. The default order puts flagged and critical notes first, then urgent and routine, oldest first within each group.
3. **Review** as admin. Change the labels or keep the suggestion, then choose **Save review**. Unsaved selections survive filtering and queue changes in the same session.
4. **Audit** decisions under **Reviewed**. Use **Corrections only** to find changed labels. Expand a decision to see who submitted and reviewed it and when.

## Flowcharts

### How a note enters the queue

The [default rules](inference/engine.py) look for one distinct priority (`critical`, `urgent`, `routine`) and one category (`records`, `scheduling`, `results`). A score of 1 means both tags matched. Missing or conflicting tags, invalid responses and timeouts all trigger manual review.

```mermaid
flowchart TD
    submit(["Express validates the note"]) --> route{"FastAPI result?"}
    route -->|Exact match| match["Suggest priority and category"]
    route -->|No unique match| flag["Flag for manual review"]
    route -->|API failure| flag
    match --> save[("MongoDB stores the open note and submission event")]
    flag --> save
    save --> queue(["Open queue"])
    classDef primary fill:#0b3a40,stroke:#0b3a40,color:#fff
    classDef attention fill:#fff3d6,stroke:#b86b10,color:#743b06
    classDef standard fill:#e2f6f1,stroke:#087569,color:#103b3b
    class submit,queue primary
    class flag attention
    class route,match,save standard
```

The optional ONNX router can also flag a low-confidence suggestion while keeping its labels.

### How a review becomes final

The [review endpoint](server/index.js) checks the note’s status and saves the decision in one database operation. If two administrators save at once, only the first decision is recorded. **Reviewed** keeps the original suggestion alongside the final labels.

```mermaid
flowchart TD
    review(["Admin submits a review"]) --> open{"Still open?"}
    open -->|No| conflict["409 · Already reviewed"]
    conflict --> refresh["Refresh to see the decision"]
    open -->|Yes| commit["Save review and audit event"]
    commit --> compare{"Labels changed?"}
    compare -->|No| confirmed(["Confirmed"])
    compare -->|Yes| corrected(["Corrected"])
    classDef primary fill:#0b3a40,stroke:#0b3a40,color:#fff
    classDef attention fill:#fff3d6,stroke:#b86b10,color:#743b06
    classDef standard fill:#e2f6f1,stroke:#087569,color:#103b3b
    class review,confirmed,corrected primary
    class conflict,refresh attention
    class open,commit,compare standard
```

## Reliability and tests

If a save is unconfirmed, retry the unchanged draft before reloading. The submission key prevents duplicate writes.

```sh
node --test server/domain.test.js web/src/queue.test.js
python -m unittest discover -s inference
python -m unittest discover -s ml
```

[Browser and integration checks](docs/BUILD.md#browser-and-integration-checks) · [CI workflow](.github/workflows/check.yml) · [Development log](docs/CODE0.md)

The local demo uses two shared accounts and loads the selected queue in memory. The [technical guide](docs/BUILD.md) covers API routes, optional ONNX training, monitoring and deployment.

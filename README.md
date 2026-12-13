# NoteDesk

A shared queue for **synthetic healthcare administration notes**. Staff submit office tasks. Administrators confirm or correct routing suggestions, and each decision stays linked to the original suggestion and audit history.

**Use fictional data only.** Priority describes office work. Never enter patient details or use NoteDesk for clinical triage.

[Sign in](docs/sign-in.png) · [Open queue](docs/open-queue.png) · [Review history](docs/reviewed.png) · [Routing demo](docs/routing-demo.gif) · [Technical guide](docs/BUILD.md)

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

In rules mode, use one priority (`critical`, `urgent`, `routine`) and one category (`records`, `scheduling`, `results`). A score of 1 means both tags matched. Missing or conflicting tags and routing outages send notes to manual review. Flagged notes can also have a priority.

## Reliability and tests

React sends notes to Express, which validates the text, requests a FastAPI suggestion and stores the result in MongoDB. If a save is unconfirmed, retry the unchanged draft before reloading. The submission key prevents duplicate writes. A conditional database update allows only one final review and records its audit event together with the decision.

```sh
node --test server/domain.test.js web/src/queue.test.js
python -m unittest discover -s inference
python -m unittest discover -s ml
```

[Browser and integration checks](docs/BUILD.md#browser-and-integration-checks) · [CI workflow](.github/workflows/check.yml) · [Development log](docs/CODE0.md)

The local demo uses two shared accounts and loads the selected queue in memory. The [technical guide](docs/BUILD.md) covers API routes, optional ONNX training, monitoring and deployment.

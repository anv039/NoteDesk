# Implement and verify one stage at a time

## 0 · Decide what you will demonstrate

The employer requires MongoDB, Express, React, Node, a usable workflow, validations, tests, a public GitHub repo, documentation, demo evidence, and genuine Code0 use. The Python model, hosting and observability are extra goals you chose. Keep the early checkpoints usable. A realistic planning range starting from scratch is 8–16 hours for the assessed workflow and another 50–100+ hours for a tested ML service and hosted engineering demo. With these files, budget roughly 1–3 hours to run, investigate, test and document the rules version if Docker already works; downloads and setup can add time. Validation for clinical use is outside those estimates.

## 1 · Bring up the smallest backend dependency

Run `python setup.py` as described in the README. To check each Docker service separately, bring up one layer at a time.

```powershell
docker compose up -d db
docker compose ps
docker compose up -d --build inference
docker compose exec inference python -c "from engine import rules; print(rules('Urgent administrative priority. Records filing.'))"
docker compose up -d --build app
Invoke-RestMethod http://localhost:8080/health
```

Check for urgent, records and explicit-tags-v1. Open inference/engine.py and trace how two matching words produced the result. Change one sample text in the UI to one you wrote and independently verify the resulting label. Record any Code0 activity when it happens.

### Native Windows alternative

Useful if Docker is too heavy for your laptop. Install Node 22 LTS, Python 3.11, and use a running local MongoDB Community service or a personal MongoDB Atlas connection. For Atlas, create a database user for this demo, allow your own IP, and keep the connection string local. Use a dedicated database. In a fresh repository-root terminal:

```powershell
py -3.11 setup.py
py -3.11 -m venv .venv
.\.venv\Scripts\python -m pip install -r inference/requirements.txt
.\.venv\Scripts\python -m uvicorn app:app --app-dir inference --host 127.0.0.1 --port 8000
```

Leave that terminal running. In a second terminal at the root:

```powershell
Get-Content .env | ForEach-Object { $k,$v = $_ -split '=',2; [Environment]::SetEnvironmentVariable($k,$v,'Process') }
$env:MONGODB_URI='mongodb://127.0.0.1:27017/notedesk'
$env:INFERENCE_URL='http://127.0.0.1:8000'
$env:BIND_HOST='127.0.0.1'
npm --prefix web install
npm --prefix web run build
npm --prefix server install
npm --prefix server start
```

With Atlas, substitute your connection URI. With PowerShell execution policy errors on npm.ps1, invoke npm.cmd in the same commands. Open localhost:8080. Keep generated package-lock files with your submission. After changes to the React source, rebuild web and refresh.

## 2 · Trace the API before polishing the UI

Read server/domain.js, then the routes in server/index.js. Express writes one note document containing original text, source, result, model version, audit and review. Each submission receives its MongoDB ID. Express returns 201 once persistence succeeds. If MongoDB is unavailable the save fails visibly. Inference timeouts have a different effect: the note is stored unassigned.

| Method | Route | Expected behavior |
|---|---|---|
| POST | /api/login | Username and password return a two-hour token and role; bad credentials return 401 |
| POST | /api/notes | Authenticated user submits a text field. Blank or >2000 characters returns 400 |
| GET | /api/notes?status=open | Authenticated user receives ordered open records |
| PATCH | /api/notes/:id/review | Admin sends priority and category; staff receives 403, repeat review 409 |
| GET | /api/notes?status=reviewed | Final labels and the original prediction remain available |
| POST | internal /predict | Input is {"text":"Urgent administrative priority. Records filing."} |

Typical inference response:

```json
{"priority":"urgent","category":"records","score":1.0,"flagged":false,"version":"explicit-tags-v1"}
```

**Checkpoint:** Run tests/smoke.py as documented. Read the database only through the application for the demo, or use `docker compose exec db mongosh notedesk_administrative --eval "db.notes.countDocuments()"` to verify persistence.

## 3 · Understand the UI and demonstrate a change

In `web/src`, `main.jsx` owns the login session. `Dashboard.jsx` coordinates the selected queue and in-memory edits. `queue.js` filters and sorts a copy of the results. `NoteForm.jsx` keeps a submission key for retries, `NoteCard.jsx` handles review and audit display, and `api.js` adds the bearer token.

### Browser and integration checks

For the native Windows setup, start NoteDesk and run these commands from the repository root in a second PowerShell terminal. The two suites use temporary databases on port 27028, Express on 18080 and metrics on 19101. Run them in sequence. The routing suite updates the two screenshots in `docs/`.

```powershell
$env:PLAYWRIGHT_BROWSERS_PATH = "$PWD\.local\browsers"
.\.venv\Scripts\python.exe -m pip install playwright==1.52.0
.\.venv\Scripts\python.exe -m playwright install chromium --only-shell
.\.venv\Scripts\python.exe tests/submission.py
.\.venv\Scripts\python.exe tests/routing.py
```

The API smoke test, screenshot capture and workspace checks below create synthetic records in the running demo. Use a disposable database. Load the generated credentials into the current shell first. For Docker, install Playwright and Chromium with your local Python interpreter and use that interpreter for the scripts.

```powershell
Get-Content .env | ForEach-Object { $k,$v = $_ -split '=',2; [Environment]::SetEnvironmentVariable($k,$v,'Process') }
.\.venv\Scripts\python.exe tests/smoke.py
.\.venv\Scripts\python.exe tests/demo_ui.py
.\.venv\Scripts\python.exe tests/workspace.py
```

## 4 · Complete the hiring submission

1. Use Code0 in VS Code for 3–5 real activities during development. Add the actual prompts/findings, your independent checks and outcomes to README. The prompts in CODE0.md are suggestions.
2. Document the app mode you ran and the tests you passed. Add screenshots and mention any issue still open.
3. Initialize Git locally if needed, inspect git status, commit the files you understand. Check that .env, models, .venv and private inputs are excluded. Create a **public** GitHub repository in your account and push. For a new empty repository:

```powershell
git init
git add .
git status --short
git commit -m "Implement synthetic note routing and human review"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

4. Inspect Actions → Check assessment build → check. Download demo-screenshots if needed. Test README from a clean clone. Open the repo link while signed out. Send the link and any demo link to the employer. The main README should reflect your actual progress when you submit.

## 5 · Train a synthetic BioClinicalBERT model

Use an internet-connected Python 3.11 environment, preferably on a GPU machine. Keep the local demo in rules mode while this runs. Use a separate virtual environment for ML. From the repo root on Windows:

```powershell
py -3.11 -m venv .venv-ml
.\.venv-ml\Scripts\python -m pip install -r ml/requirements.txt
.\.venv-ml\Scripts\python ml/data.py
.\.venv-ml\Scripts\python ml/train_export.py --epochs 6
.\.venv-ml\Scripts\python ml/gate.py
```

On Linux/Colab use the corresponding Python interpreter, for example `python ml/data.py`. Inspect torch.cuda.is_available() before assuming GPU acceleration. The first run downloads pretrained weights. Output in models/ includes a tokenizer, manifest, FP32 ONNX and dynamic INT8 ONNX. The training script directly exports PyTorch to ONNX; this pipeline does not depend on Optimum. Results depend on the environment and training. If the gate fails, keep the rules demo, improve the training set and use validation for model selection. Keep the final holdout untouched.

**How the labels work.** Three administrative work priorities × three office categories give nine joint labels, so one classifier predicts both. Train, validation and test use different sentence templates (36/9/9 synthetic examples). Labels occur explicitly in these examples. Prepare more independently authored synthetic cases before drawing conclusions about generalization. The prediction contract exposes the largest joint softmax value; the 0.80 manual-review threshold is an engineering default. The engine sends overlong token sequences for manual attention rather than silently discarding part of a note. An ordinary base BioClinicalBERT checkpoint needs the supervised classification step.

**What the gate measures.** FP32 and INT8 ONNX are evaluated on the same held-out examples. The report includes macro-F1 by task, critical-class recall for the synthetic work flag, fraction flagged, and repeated CPU p95. Example engineering thresholds are 0.75 minimum F1 per task, at most 0.05 F1 loss, 0.90 critical recall and a 500 ms p95 budget. Repeat latency checks on the intended CPU. The gate is allowed to fail. No result is claimed before a run.

**Bring the model into the app.** Copy models/ back beside compose.yaml if trained elsewhere. In the PowerShell terminal used to run Compose:

```powershell
$env:MODEL_MODE='onnx'
$env:WITH_MODEL='true'
docker compose up -d --build inference app
docker compose exec inference python -c "from app import health; print(health())"
$env:EXPECT_RULES='0'
py -3.11 tests/smoke.py
```

Load .env into the terminal first as in the browser checks above. The queue should contain the model-version hash for new predictions. Old notes retain their recorded versions. To switch back set MODEL_MODE=rules, WITH_MODEL=false, EXPECT_RULES=1 and rerun the Compose command.

**Learning loop.** Run `py -3.11 ml/export_reviews.py` after loading .env. Check the exported candidate labels individually. Use reviewed and deduplicated synthetic rows only in a future training split; group related notes by case before splitting. Preserve held-out cases. Training rows need text,priority,category. No automatic relabeling or retraining takes place. A real clinical study would need appropriate data rights, qualified independent labeling, and separate evaluation on the intended population; a specialty label alone cannot supervise a patient urgency classifier.

### Stage 5B · Clinical urgency and specialty research profile

This is the pathway for your original dual-label clinical-text project. It needs synthetic narrative notes with independently assigned urgency AND specialty labels. These labels are an input you must obtain and check. A specialty-only dataset cannot train both outputs. Keep any restricted clinical corpus outside this repository and use only fictional records in the UI. Public release automation here supports only the administrative synthetic fixture.

1. Create a local CSV, outside the Git project, with columns `text,case_group,priority,category,split`. Assign related notes the same case_group and put each group in exactly one split. Use train/validation/test, the three priorities critical/urgent/routine, and the three specialty labels cardiology/respiratory/general. Use independently reviewed labels. Include every priority and category in each split and sufficiently many independent cases for useful estimates. The importer verifies structure and checks for exact duplicate notes and overlapping case groups. It cannot certify label quality.
2. In the separate Python 3.11 ML environment run the commands below. Use a separate copy of the project for the research profile so training artifacts for your administrative demo stay available.

```powershell
$env:NOTE_PROFILE='research'
.\.venv-ml\Scripts\python ml/import_clinical.py C:\your-data\synthetic-reviewed.csv
.\.venv-ml\Scripts\python ml/train_export.py --epochs 6
.\.venv-ml\Scripts\python ml/gate.py
$env:MODEL_MODE='onnx'
$env:WITH_MODEL='true'
docker compose up -d --build inference app
```

3. In the browser log in again, enter a fictional note, inspect both labels, score and model version, and review or correct each label. Confirm the reviewed row preserves the initial suggestion. The local Compose database name includes the profile, keeping the two queues separate. The engine verifies the class map in the manifest on startup. Research profile in rules mode always requests manual review. A low score flags the note for attention. The model's numeric confidence and a passing software gate do not establish clinical suitability.
4. Report the held-out confusion matrices, recall by priority, frequency of manual review, and performance by note length. Revisit threshold selection with a separate validation set. Package or share only data and artifacts for which you hold the appropriate rights. The automated administrative demo smoke tests use administrative labels; validate the research path with your own labeled fixtures and a synthetic browser walkthrough.

## 6 · Inspect monitoring and CI

```powershell
docker compose --profile monitor up -d
py -3.11 tests/load.py
```

Open Prometheus at localhost:9090/targets. Both Express and inference should show UP. Open Grafana at localhost:3000 with username admin and GRAFANA_PASSWORD from .env. Open **NoteDesk operations** for request latency, inference latency, errors, queue size and predicted-label mix. Submit more synthetic examples and allow multiple scrapes. A shift in label mix is an investigation signal. It does not measure model accuracy. tests/load.py measures 40 local queue reads, four at a time.

```mermaid
flowchart TD
  A["Push or PR"] --> B["Unit checks and Compose build"]
  B --> C["HTTP workflows and UI screenshots"]
  R["Manual model release"] --> C
  C --> D["Verify bundle and compare FP32 with INT8"]
  D --> E{"Gate passes?"}
  E -->|No| F["Stop release"]
  E -->|Yes| G["Publish app and inference images"]
  G --> H["Optional host deployment and health checks"]
  H --> I["Prometheus and Grafana"]
```

## 7 · Deploy a synthetic demo host after the assessment

The release is opt-in. You need a Linux host with recent Compose v2 supporting !reset, Docker, curl, storage for MongoDB, and network access to GitHub Container Registry. No provider account is needed for local work. The public GitHub repo and demo screenshots satisfy the evidence format in the email.

1. On the host clone your repository into ~/notedesk, run python3 setup.py, and retain the credentials there. Configure GHCR read access on the host for private images. Keep Git credentials read-only. For remote operator access, SSH-forward the app port with `ssh -L 8080:127.0.0.1:8080 user@host`. The Compose file binds the app and dashboards to loopback. For an internet-facing application, configure a domain and HTTPS reverse proxy to the app only. Use a dedicated demo network and synthetic data. Exercise backup and restore before relying on the host.
2. In your training environment, after a passing gate, run `python ml/package.py`. It writes artifacts/model-bundle.tar.gz plus its SHA-256. Upload the bundle to a trusted HTTPS location you control. Keep weight files outside Git.
3. In GitHub Actions run **Release synthetic ONNX demo** on a reviewed branch. Enter the exact HTTPS bundle URL and SHA-256. The workflow verifies the digest, runs integration tests and the ONNX comparison, then publishes the app and model images tagged with the commit SHA.
4. For automatic host rollout, configure a GitHub environment named synthetic-demo, the variable ENABLE_DEMO_DEPLOY=true, and environment secrets DEPLOY_KEY, DEPLOY_KNOWN_HOSTS and DEPLOY_DEST (user@host). Verify the host key through your host provider. Restrict the environment to reviewed releases. Re-run release; the deploy job updates the host checkout, pulls the tagged images and checks both services. Configure credential access and package permissions in your own account.
5. Verify an actual prediction carries the expected version. For rollback, in the previous release checkout export APP_IMAGE and INFERENCE_IMAGE for the previous SHA and run `sh ops/deploy.sh`. Preserve the database volume.

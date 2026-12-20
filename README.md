# Night Shift

Crash-safe, two-agent overnight maintenance team built on **Future AGI Omega** for the **WeMakeDevs Night Shift Hackathon**.

## Agents

- **Agent 1 (Dependency Updater):** Scans outdated packages (or `./target-app/night-shift.plan.json` in local demo mode), backs up state, updates one package at a time, and records each step to disk.
- **Agent 2 (Flaky Test Guard):** Runs the test suite repeatedly after each update. Passes clean updates, detects and patches flaky tests with minimal fixes, and cleanly rolls back persistent failures.

## Prerequisites

- Node.js `>= 22.18.0`
- npm `>= 10`

## Setup

```bash
cp .env.example .env
npm install @future-agi/omega-core @future-agi/omega-sdk @future-agi/omega-memory express@^4.21.2
```

## Night Shift Mode (One Unified Always-On Mode)

1. **Dashboard (recommended):**
   ```bash
   npm start
   ```
   Open `http://127.0.0.1:3000`. Leave Target Repo URL blank to use `./target-app`, or paste a public GitHub HTTPS URL (`https://github.com/owner/repo`), then click **Start Night Shift**.
   - Runs **Agent 1 (Dependency Updater)** and **Agent 2 (Flaky Test Guard)** step-by-step with atomic crash-safe checkpoints.
   - Once all updates are processed, it **stays running** in green **`Running · Watching`** mode polling every `WATCH_INTERVAL_MS` (default `5000` ms) until you click **Stop**.
   - If a test breaks or a file introduces a regression, it auto-repairs the repo, verifies with tests, updates the **Morning Reporter** (`state/morning-report.md`), records Omega memory, and keeps monitoring.

2. **CLI Night Shift (auto-resumes on restart):**
   ```bash
   npm run shift
   ```

3. **Scheduled Check:**
   ```bash
   npm run schedule
   npm run schedule:once
   ```

## Pull-the-Plug Crash Recovery Demo

1. Start a shift (`npm run shift` or click **Start / Resume Shift** in the dashboard).
2. Wait until Step 2 or Step 3 completes (each step checkpoints atomically with `fsync` + `rename` to `state/checkpoint.json`).
3. Kill the process abruptly (`Ctrl+C` or `kill -9 <pid>`).
4. Restart (`npm run shift` or `npm start` and click **Start / Resume Shift**).
5. Observe `CHECKPOINT` in `runs/night-shift-*.log` and the dashboard KPI card: **Resumed from step 4/6**. Completed steps are skipped automatically.

## Verification

```bash
npm test
npm run test:target
npm run reset
```

## Architecture Notes

- `state/checkpoint.json`: Atomic crash-safe workflow state.
- `state/morning-report.md` and `state/morning-report.json`: Morning report summary finalized when you stop Night Shift and exposed via `GET /api/report`.
- `state/state.log` and `state/state.jsonl`: Persistent master log keeping all events across runs and resets.
- `SONAR_TOKEN` + `SONAR_PROJECT_KEY` (optional in `.env`): queries the real SonarQube Cloud quality gate API. When left blank, runs an honest local static quality gate check over `src/` and `public/`.
- `state/schedule.json`: Idempotent due-window schedule ledger (cookbook #41 pattern).
- `runs/night-shift-<ts>.log` and `.jsonl`: Per-run event logs.
- `.omega/memory.json` and `.omega/runs.sqlite`: Omega memory & durable run stores (gracefully falls back to file-atomic mode if unavailable).
- Set `NIGHT_SHIFT_MODE=live` with a GitHub repo URL to execute real `npm outdated` / `npm install` / `npm test` commands.

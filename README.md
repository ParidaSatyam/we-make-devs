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

## Run Modes

1. **Dashboard + Live Controls (recommended):**
   ```bash
   npm start
   ```
   Open `http://127.0.0.1:3000`. Leave Target Repo URL blank to use `./target-app`, or paste a public GitHub HTTPS URL (`https://github.com/owner/repo`).

2. **CLI Single Shift (auto-resumes on restart):**
   ```bash
   npm run shift
   ```

3. **6-Hour Unattended Loop / Nightly Schedule:**
   ```bash
   npm run shift:loop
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
- `state/schedule.json`: Idempotent due-window schedule ledger (cookbook #41 pattern).
- `runs/night-shift-<ts>.log` and `.jsonl`: Human-readable and structured event logs.
- `.omega/memory.json` and `.omega/runs.sqlite`: Omega memory & durable run stores (gracefully falls back to file-atomic mode if unavailable).
- Set `NIGHT_SHIFT_MODE=live` with a GitHub repo URL to execute real `npm outdated` / `npm install` / `npm test` commands.

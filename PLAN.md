# WhatsApp Active Number Checker - Plan

## Overview

A terminal application that reads phone numbers from an input CSV, checks each number's WhatsApp registration status, and writes results to an output CSV. Features a Terminal User Interface (TUI) with progress tracking and real-time status updates.

## Tech Stack

| Component | Choice | Reason |
|-----------|--------|--------|
| Language | Node.js (TypeScript) | Best WhatsApp Web library ecosystem |
| WhatsApp API | **Baileys** (`@whiskeysockets/baileys`) | Active fork, no browser needed, supports `onWhatsApp()` lookup |
| TUI | **blessed** + **blessed-contrib** | Mature, rich widgets (table, progress bar, log), good keyboard nav |
| CSV | **csv-parse** / **csv-stringify** | Streaming CSV read/write |
| Session storage | Local folder (`auth_info/`) | Baileys saves auth session to disk |

## How WhatsApp Number Checking Works

Baileys exposes `client.onWhatsApp(jid)` which queries the WhatsApp servers and returns:
- Whether the number is **registered** on WhatsApp
- The resolved JID (e.g. `1234567890@s.whatsapp.net`)

This does **not** send a message — it is a lookup only.

**Pre-requisite:** The app must authenticate once by scanning a QR code (like WhatsApp Web). The session is then saved for subsequent runs.

## Project Structure

```
active-whatsapp-checker/
├── src/
│   ├── index.ts              # Entry point, bootstraps TUI + WhatsApp client
│   ├── tui/
│   │   ├── app.ts            # blessed screen, layout, key bindings
│   │   ├── dashboard.ts      # Main screen: stats, progress, results table
│   │   ├── log-panel.ts      # Scrollable log output
│   │   └── qr-modal.ts       # QR code display for initial auth
│   ├── whatsapp/
│   │   ├── client.ts         # Baileys connection, auth, session management
│   │   └── checker.ts        # Number check logic, rate limiting, retries
│   ├── csv/
│   │   ├── reader.ts         # Stream-parse input CSV
│   │   └── writer.ts         # Stream-write output CSV with results
│   └── utils/
│       └── phone.ts          # Phone number normalization (E.164, add country code)
├── input/                    # Drop CSV files here
│   └── .gitkeep
├── output/                   # Results written here
│   └── .gitkeep
├── auth_info/                # Baileys session data (gitignored)
├── PLAN.md
├── package.json
├── tsconfig.json
└── .gitignore
```

## Input/Output CSV Format

### Input CSV (`input/*.csv`)

| Column | Required | Example | Notes |
|--------|----------|---------|-------|
| `phone` | Yes | `+1234567890` | International format preferred |
| `country_code` | No | `1` | Appended if phone lacks country prefix |

Additional columns are preserved as-is in the output.

### Output CSV (`output/<input_name>_result_<timestamp>.csv`)

All input columns plus:

| Column | Example | Meaning |
|--------|---------|---------|
| `status` | `active` / `inactive` / `error` | Registration result |
| `jid` | `1234567890@s.whatsapp.net` | WhatsApp JID (if active) |
| `detail` | `Registered on WhatsApp` / `Not registered` / `Rate limited` | Human-readable detail |
| `checked_at` | `2026-04-28T14:30:00Z` | ISO timestamp of check |

## TUI Design

```
+------------------- WhatsApp Number Checker -------------------+
|                                                                |
|  Total: 1000 | Active: 342 | Inactive: 641 | Errors: 17     |
|                                                                |
|  [████████████████████░░░░░░░░░░░░░░░]  64%  (640/1000)      |
|                                                                |
| +-- Results --------------------------------------------------+ |
| | Phone          | Status   | Detail            | JID       | |
| | +1234567890    | active   | Registered        | 123..@s.w | |
| | +1987654321    | inactive | Not registered    | -         | |
| | +1555000000    | error    | Rate limited      | -         | |
| | ...            | ...      | ...               | ...       | |
| +------------------------------------------------------------+ |
| +-- Log -----------------------------------------------------+ |
| | [14:30:01] Checking +1234567890...                          | |
| | [14:30:02] +1234567890 -> active                           | |
| | [14:30:03] Checking +1987654321...                          | |
| +------------------------------------------------------------+ |
|                                                                |
| [S]tart  [P]ause  [R]esume  [Q]uit  [C]hange file             |
+----------------------------------------------------------------+
```

### Key Bindings

| Key | Action |
|-----|--------|
| `s` | Start checking (prompts to select input CSV) |
| `p` | Pause checking |
| `r` | Resume checking |
| `q` | Quit application |
| `f` | Select input file from `input/` folder |
| `Up/Down` | Scroll results table |
| `PgUp/PgDn` | Scroll log panel |

## Core Workflow

```
1. App starts -> Connect to WhatsApp (Baileys)
   ├── No session? -> Show QR code in TUI, wait for scan
   └── Session exists? -> Auto-connect, restore session

2. User drops CSV in input/ -> presses [S] to start
   ├── Parse CSV, normalize phone numbers
   ├── Stream numbers through checker with concurrency + rate limit
   ├── Update TUI in real-time (progress, stats, results, log)
   └── Write each result row to output CSV as it completes

3. All numbers checked -> Show summary -> Output CSV ready
```

## Implementation Steps

### Phase 1: Foundation
1. Initialize project (package.json, tsconfig, .gitignore)
2. Install dependencies (baileys, blessed, blessed-contrib, csv-parse, csv-stringify)
3. Create folder structure (src/, input/, output/, auth_info/)

### Phase 2: WhatsApp Client
4. Implement `src/whatsapp/client.ts` — connect, authenticate, QR code handling, session persistence
5. Implement `src/whatsapp/checker.ts` — `onWhatsApp()` lookup, concurrency control (5 concurrent), rate limiting (1 request/second), retry on failure (3 retries with exponential backoff)

### Phase 3: CSV Processing
6. Implement `src/csv/reader.ts` — stream-parse input CSV, extract phone column, yield rows
7. Implement `src/csv/writer.ts` — append result rows to output CSV as they complete
8. Implement `src/utils/phone.ts` — normalize to E.164, handle missing country codes

### Phase 4: TUI
9. Implement `src/tui/qr-modal.ts` — display QR code for first-time auth
10. Implement `src/tui/log-panel.ts` — scrollable log with timestamps
11. Implement `src/tui/dashboard.ts` — stats bar, progress bar, results table
12. Implement `src/tui/app.ts` — screen layout, key bindings, wire up all panels

### Phase 5: Integration
13. Implement `src/index.ts` — bootstrap TUI, connect WhatsApp, wire start/pause/resume/quit
14. Handle edge cases (no CSV found, empty phone column, disconnected mid-check, disk full)
15. Graceful shutdown — flush output CSV, save session, clean exit

## Rate Limiting Strategy

WhatsApp may rate-limit `onWhatsApp()` lookups. Mitigation:
- **Default:** 1 check/second, 5 concurrent
- **Configurable** via env vars: `CHECK_INTERVAL_MS`, `MAX_CONCURRENCY`
- On `429` / throttling response: auto-backoff (double interval for 30s, then resume)
- Log all rate-limit events to TUI log panel

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Invalid phone format | Mark `error`, detail = "Invalid phone format" |
| WhatsApp disconnected mid-check | Pause, attempt reconnect, resume |
| Rate limited | Backoff, retry, log warning |
| Input CSV missing phone column | Abort with TUI error message |
| Output CSV write failure | Retry 3x, then abort with error |
| QR scan timeout (5 min) | Show "Scan timed out, press R to retry" |

## Security Considerations

- `auth_info/` is **gitignored** — contains session keys
- No phone numbers logged to disk beyond output CSV
- Output CSV written to `output/` only (no temp files elsewhere)
- Session data encrypted by Baileys by default

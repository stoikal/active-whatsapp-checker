# WhatsApp Active Number Checker

A terminal application that reads phone numbers from an input CSV, checks each number's WhatsApp registration status, and writes results to an output CSV. Features a full Terminal User Interface (TUI) with progress tracking, real-time status updates, and QR-based WhatsApp authentication.

## How It Works

The app uses [Baileys](https://github.com/WhiskeySockets/Baileys) (`@whiskeysockets/baileys`) to connect to WhatsApp and runs `onWhatsApp()` lookups — this queries WhatsApp servers to check if a number is registered. **No message is sent**; it's a lookup only.

**Pre-requisite:** The app must authenticate once by scanning a QR code (like WhatsApp Web). The session is then saved locally for subsequent runs.

## Features

- **WhatsApp number lookup** — check if phone numbers are registered on WhatsApp
- **TUI dashboard** — real-time stats, progress bar, results table, and scrollable log
- **CSV input/output** — read from CSV, write results with status, JID, and timestamp columns
- **Resume support** — progress is saved to disk; resume interrupted checks from where you left off
- **Rate limiting** — configurable concurrency and interval to avoid WhatsApp throttling
- **Auto-reconnection** — reconnects with exponential backoff if the WhatsApp connection drops
- **QR code authentication** — displayed in the terminal on first run

## Tech Stack

| Component | Choice |
|-----------|--------|
| Language | Node.js (TypeScript) |
| WhatsApp API | Baileys (`@whiskeysockets/baileys`) |
| TUI | blessed |
| CSV | csv-parse / csv-stringify |
| QR rendering | qrcode-terminal |
| Logging | pino |

## Getting Started

### Prerequisites

- Node.js >= 18
- A WhatsApp account (for QR code authentication)

### Install

```bash
git clone <repo-url>
cd active-whatsapp-checker
npm install
```

### Build

```bash
npm run build
```

### Run

```bash
npm start
```

Or for development:

```bash
npm run dev
```

### First Run

1. Place your CSV file(s) in the `input/` directory
2. Start the app — a QR code will appear on first run
3. Scan the QR code with WhatsApp (Linked Devices)
4. Once connected, press **`s`** to start checking

## Input/Output

### Input CSV (`input/`)

| Column | Required | Example | Notes |
|--------|----------|---------|-------|
| `phone` | Yes | `+1234567890` | International format preferred |
| `country_code` | No | `1` | Currently unused — numbers without `+` default to Indonesian format (`62`) |

Additional columns are preserved as-is in the output.

### Output CSV (`output/`)

All input columns plus:

| Column | Example | Meaning |
|--------|---------|---------|
| `status` | `active` / `inactive` / `error` | Registration result |
| `jid` | `1234567890@s.whatsapp.net` | WhatsApp JID (if active) |
| `detail` | `Registered on WhatsApp` / `Not registered` / `Rate limited` | Human-readable detail |
| `checked_at` | `2026-04-28T14:30:00Z` | ISO timestamp of check |

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `s` | Start checking (select input CSV) |
| `p` | Pause checking |
| `r` | Resume checking |
| `f` | Select input file from `input/` |
| `q` / `Ctrl+C` | Quit application |
| `Up/Down` | Scroll results table |
| `PgUp/PgDn` | Scroll log panel |

## Configuration

Environment variables for rate limiting:

| Variable | Default | Description |
|----------|---------|-------------|
| `CHECK_INTERVAL_MS` | `1000` | Milliseconds between checks |
| `MAX_CONCURRENCY` | `5` | Maximum concurrent number checks |

## Project Structure

```
active-whatsapp-checker/
├── src/
│   ├── index.ts              # Entry point, orchestration, graceful shutdown
│   ├── tui/
│   │   ├── app.ts            # blessed screen, key bindings, state machine
│   │   ├── dashboard.ts      # Stats bar, progress bar, results table
│   │   ├── log-panel.ts      # Scrollable log with timestamps
│   │   └── qr-modal.ts       # QR code display for authentication
│   ├── whatsapp/
│   │   ├── client.ts         # Baileys connection, auth, reconnection
│   │   └── checker.ts        # Concurrency, rate limiting, retries
│   ├── csv/
│   │   ├── reader.ts         # Stream-parse input CSV
│   │   ├── writer.ts         # Stream-write output CSV
│   │   └── progress.ts       # Resume support via progress file
│   └── utils/
│       └── phone.ts          # Phone number normalization
├── input/                    # Place CSV files here
├── output/                   # Results written here
├── auth_info/                # Baileys session data (gitignored)
├── package.json
├── tsconfig.json
└── .gitignore
```

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Invalid phone format | Mark `error`, detail = "Invalid phone format" |
| WhatsApp disconnected | Auto-reconnect with exponential backoff |
| Rate limited (429) | Auto-backoff, retry with exponential delay |
| Input CSV missing `phone` column | Abort with TUI error message |
| Interrupted check | Progress saved; resume from last checkpoint |

## Security

- `auth_info/` is **gitignored** — contains WhatsApp session keys
- Phone numbers are only written to the output CSV in `output/`
- Session data is encrypted by Baileys by default

## License

Private — all rights reserved.
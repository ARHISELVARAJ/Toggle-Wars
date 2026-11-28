# Flagsmith DevEx Suite

An end-to-end developer experience, CI/CD drift guard, and chaos resilience ecosystem built around **self-hosted Flagsmith** for the **WeMakeDevs × Flagsmith — Toggle Wars** hackathon.

---

## 1. Project Overview & Problem Statement

Feature flags accelerate continuous delivery, but teams frequently run into three operational pain points:

1. **Context Switching & Code Drift:** Developers must leave their editor to check flag states across environments, and typos in flag keys fail silently at runtime.
2. **Stale / Zombie Flags:** Old `if (flagsmith.hasFeature(...))` conditionals accumulate in codebases long after a feature is rolled out or archived.
3. **Untested Outage Behavior:** Applications rarely get tested against slow or failing feature-flag endpoints before a real incident happens.

**Flagsmith DevEx Suite** addresses all three by connecting a self-hosted Flagsmith instance to:
- **Flagsmith DevStudio (`packages/extension`)** — In-editor CodeLens, typo diagnostics + 1-click flag creation, autocomplete, hover environment tables, impact analysis, and AST-based stale flag cleanup.
- **FlagGuard CLI (`packages/cli`)** — AST-powered repository auditor for local checks and GitHub Actions CI (`text`, `json`, `markdown`).
- **Chaos Relay (`packages/chaos-relay`)** — Local HTTP reverse proxy with latency injection, HTTP 500/503 error/outage simulation, in-flight flag overrides, and live SSE traffic logs.
- **ToggleStore (`demo-app`)** — A React + Vite + TypeScript e-commerce storefront wired to the real `flagsmith` JavaScript SDK through Chaos Relay, demonstrating live polling, persona traits, and graceful outage degradation.

---

## 2. Key Features & Benefits

- **TypeScript Compiler AST Scanning (`@flagsmith-devex/core`):** Accurately detects `hasFeature`, `getValue`, `useFlags`, and `isFeatureEnabled` calls along with enclosing `if/else` ranges.
- **In-Editor Flag Intelligence (`flagsmith-lens`):** Multi-environment CodeLens status, environment drift detection, production toggle confirmation, QuickFix flag creation, workspace impact search, and 1-click AST stale flag unwrapping.
- **Automated CI Drift Guard (`flagguard`):** Fails builds (exit code `1`) on undefined flag keys while reporting unused and archived (`is_archived: true`) flags as warnings.
- **Real Network Chaos Testing (`chaos-relay`):** Injects latency, random errors, forced outages, and payload overrides in-flight without mutating the Flagsmith database.
- **Chaos-Resilient Storefront (`demo-app`):** Serialized SDK queue, 2-second non-overlapping polling, confirmed persona switching (`Anonymous` vs `plan=pro`), and automatic recovery after outages.

---

## 3. Architecture Overview

```mermaid
flowchart LR
    Dev["Developer / VS Code<br/>(flagsmith-lens)"] -->|Management API<br/>Authorization: Api-Key / Token| FS["Self-Hosted Flagsmith<br/>(http://localhost:8000)"]
    CI["FlagGuard CLI / GitHub Actions<br/>(flagguard audit)"] -->|Management API| FS
    FS --> PG[("PostgreSQL 15<br/>(docker-compose)")]

    Demo["ToggleStore Demo App<br/>(http://localhost:5173)"] -->|SDK Requests<br/>X-Environment-Key| Proxy["Chaos Relay Proxy<br/>(http://localhost:8090)"]
    Proxy -->|Forwards + CORS + Overrides| FS
    Ctrl["Chaos Control API<br/>(http://localhost:8091)"] -.->|Latency / 500s / Outage / SSE Logs| Proxy
```

---

## 4. Repository Structure

```text
togglewars/
├── .github/
│   └── workflows/
│       └── flagguard.yml          # GitHub Actions CI + optional remote FlagGuard audit
├── demo-app/                      # ToggleStore React + Vite + TypeScript storefront
│   ├── src/
│   │   ├── components/            # Navbar, PromoBanner, OutageBanner, SearchCatalog, Pricing, Checkout, Debug
│   │   └── lib/                   # FlagsmithStoreController + React hook
│   ├── test/                      # Unit tests against real flagsmith v7 SDK
│   └── .env.example               # Demo app environment variable template
├── packages/
│   ├── core/                      # @flagsmith-devex/core (Admin/Edge/Chaos clients, AST scanner, types)
│   │   ├── scripts/seed-flags.mjs # Seeds the 4 hackathon demo flags
│   │   └── test/                  # Pagination and AST scanner tests
│   ├── chaos-relay/               # @flagsmith-devex/chaos-relay (HTTP proxy :8090 + Control API :8091)
│   │   └── test/                  # Proxy, CORS, outage, latency, and override tests
│   ├── cli/                       # @flagsmith-devex/cli (`flagguard` CLI)
│   │   └── test/                  # CLI args, config, audit engine, and formatter tests
│   └── extension/                 # flagsmith-lens VS Code extension
│       └── test/                  # 49 unit/integration tests for editor features
├── docker-compose.yml             # Self-hosted PostgreSQL 15 + Flagsmith
├── package.json                   # npm workspaces root
├── tsconfig.base.json             # Shared TypeScript compiler options
├── sample-test.tsx                # Sample React file for testing VS Code extension features
└── HACKATHON_PLAN.md              # Hackathon execution plan and checklist
```

---

## 5. Technology Stack

- **Runtime & Package Manager:** Node.js (v22+ locally; Node.js 24 in CI), npm workspaces
- **Language:** TypeScript (`^5.7.2`)
- **Backend Infrastructure:** Docker Compose, PostgreSQL (`postgres:15-alpine`), Flagsmith (`flagsmith/flagsmith:latest`)
- **Frontend (`demo-app`):** React 18, Vite 6, `flagsmith` JS SDK (`^7.0.0`)
- **AST & Bundling:** TypeScript Compiler API (`typescript`), `esbuild` (VS Code extension bundling)
- **Testing & CI:** Node.js built-in test runner (`node:test`), GitHub Actions

---

## 6. Prerequisites & Installation

### Prerequisites
- **Node.js** 22+ (tested locally on Node `v22.15.0`; CI runs Node `24`)
- **npm** 10+
- **Docker Desktop** (for running self-hosted Flagsmith locally)
- **VS Code** `^1.90.0` (for running the `flagsmith-lens` extension)

### Install & Build
From the repository root:

```powershell
npm install
npm run build:all
```

> Note: `npm run build:all` builds `@flagsmith-devex/core`, `@flagsmith-devex/chaos-relay`, `@flagsmith-devex/cli`, and `flagsmith-lens`. To build `flagsmith-demo-app` as well:
> ```powershell
> npm run build --workspace=flagsmith-demo-app
> ```

---

## 7. Environment Variables & Configuration

Never commit `.env`, `.env.local`, API keys, or tokens. (`.env` and `.env.local` are listed in `.gitignore`.)

### FlagGuard CLI & Seed Script (`packages/cli`, `packages/core/scripts/seed-flags.mjs`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `FLAGSMITH_API_KEY` | **Yes** | — | Flagsmith Organisation Master API Key or Personal Auth Token |
| `FLAGSMITH_API_URL` | No | `http://localhost:8000` | Base URL of your Flagsmith instance |
| `FLAGSMITH_PROJECT_ID` | Conditional | Auto-detected if 1 project | Numeric Flagsmith project ID (required when multiple projects exist) |

### Chaos Relay (`packages/chaos-relay`)

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `PROXY_PORT` | No | `8090` | Port for the Flagsmith SDK reverse proxy |
| `CONTROL_PORT` | No | `8091` | Port for the Chaos Control REST/SSE API |
| `TARGET_URL` | No | `http://localhost:8000` | Upstream Flagsmith server URL |

### ToggleStore Demo App (`demo-app/.env.local`)

Copy `demo-app/.env.example` to `demo-app/.env.local`:

```powershell
Copy-Item demo-app/.env.example demo-app/.env.local
```

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `VITE_FLAGSMITH_ENV_KEY` | **Yes** | — | Client-side Environment Key from Flagsmith Dashboard |
| `VITE_FLAGSMITH_API_URL` | No | `http://localhost:8090/api/v1/` | Flagsmith SDK endpoint (defaults to Chaos Relay) |
| `VITE_POLL_INTERVAL_MS` | No | `2000` | Live polling cadence in milliseconds |

### VS Code Extension (`packages/extension`)
Configured via VS Code workspace/user settings (`flagsmith.*`) or environment variables:
- `flagsmith.apiUrl` / `FLAGSMITH_API_URL` (default: `http://localhost:8000`)
- `flagsmith.apiKey` / `FLAGSMITH_API_KEY`
- `flagsmith.projectId` / `FLAGSMITH_PROJECT_ID` (default: `1`)
- `flagsmith.activeEnvironment` / `FLAGSMITH_ENVIRONMENT` (default: `Development`)
- `flagsmith.refreshInterval` (default: `10000` ms)

---

## 8. Running Components Independently

| Component | Command | Endpoint / Output |
| :--- | :--- | :--- |
| **Self-Hosted Flagsmith** | `npm run docker:up` | `http://localhost:8000` |
| **Seed Demo Flags** | `node packages/core/scripts/seed-flags.mjs` | Creates 4 test flags in Flagsmith |
| **Chaos Relay Proxy** | `npm run start --workspace=@flagsmith-devex/chaos-relay` | Proxy `:8090`, Control `:8091` |
| **ToggleStore Demo App** | `npm run dev --workspace=flagsmith-demo-app` | `http://localhost:5173` |
| **FlagGuard CLI** | `node packages/cli/dist/index.js audit` | Terminal / JSON / Markdown report |
| **VS Code Extension** | Press `F5` in VS Code (Extension Development Host) | Active on `.ts`, `.tsx`, `.js`, `.jsx` |

---

## 9. FlagGuard CLI (`packages/cli`)

### Build
```powershell
npm run build:core
npm run build:cli
```

### Commands & Options
```text
flagguard audit [options]
flagguard --help     (-h)
flagguard --version  (-v)
```

Options for `audit`:
- `-d, --dir <path>` (or `--dir=<path>`): Directory to scan (defaults to current working directory)
- `-f, --format <format>` (or `--format=<format>`): `text` (default), `json`, or `markdown`
- `-p, --project-id <id>` (or `--project-id=<id>`): Flagsmith project ID (overrides `FLAGSMITH_PROJECT_ID`)

### Audit Checks & Exit Codes
- **Undefined flags (`UNDEFINED_FLAG`, severity `error`):** Referenced in code, missing from Flagsmith. Deduplicated per flag key while preserving file/line locations.
- **Unused flags (`UNUSED_FLAG`, severity `warning`):** Present in Flagsmith, unreferenced in scanned code.
- **Stale flags (`STALE_FLAG`, severity `warning`):** Marked `is_archived: true` in Flagsmith and still referenced in code.

Exit codes:
- `0`: Audit passed (no undefined flags; warnings alone do not fail)
- `1`: Undefined flags found in code
- `2`: Configuration, argument, or API/execution error

### Example Usage (PowerShell)
```powershell
$env:FLAGSMITH_API_URL = "http://localhost:8000"
$env:FLAGSMITH_API_KEY = "<YOUR_MANAGEMENT_API_KEY>"
$env:FLAGSMITH_PROJECT_ID = "1"

# Text report (default)
node packages/cli/dist/index.js audit --dir ./demo-app/src

# JSON report (valid JSON on stdout)
node packages/cli/dist/index.js audit --dir ./demo-app/src --format json

# Markdown report (for PR summaries)
node packages/cli/dist/index.js audit --dir ./demo-app/src --format markdown
```

---

## 10. ToggleStore Demo App (`demo-app`)

### Startup
1. Configure `demo-app/.env.local` with your Flagsmith Development Environment Key (`VITE_FLAGSMITH_ENV_KEY`).
2. Start Flagsmith (`npm run docker:up`) and Chaos Relay (`npm run start --workspace=@flagsmith-devex/chaos-relay`).
3. Start the app:
   ```powershell
   npm run dev --workspace=flagsmith-demo-app
   ```
   Open [http://localhost:5173](http://localhost:5173).

### Feature Flags & Persona Switching
- **`new_pricing_ui`:** Switches between Modern Pricing Cards and the Legacy Pricing Table.
- **`promo_banner_text`:** Displays remote config text in the top banner with graceful fallback when empty/missing.
- **`ai_smart_search`:** Unlocks multi-term semantic search when switching from **Anonymous** to **Pro User (`plan=pro`)** via `flagsmith.setContext(...)` (requires a `plan == "pro"` segment rule in Flagsmith).
- **`legacy_checkout_v1`:** Uses `if (flagsmith.hasFeature('legacy_checkout_v1')) { ... } else { ... }` in `demo-app/src/components/CheckoutSection.tsx` for demonstrating 1-click AST stale flag cleanup in VS Code.

### Chaos / Outage Fallback Demonstration
- ToggleStore polls Flagsmith every 2 seconds using a serialized operation queue (`FlagsmithStoreController`) so high latency never causes overlapping requests.
- When Chaos Relay injects HTTP 500/503 errors or a forced outage, ToggleStore preserves last-known flag values, displays a **Chaos Outage Detected** banner, marks telemetry as **Stale / Fallback Cache**, and recovers automatically once Chaos Relay returns `200`.

---

## 11. Chaos Relay (`packages/chaos-relay`)

### Startup
```powershell
npm run build:chaos
npm run start --workspace=@flagsmith-devex/chaos-relay
```
- **Proxy:** `http://localhost:8090` &rarr; forwards to `http://localhost:8000` with CORS headers.
- **Control API:** `http://localhost:8091`
  - `GET /__chaos/config` — View current chaos configuration
  - `POST /__chaos/config` — Update chaos rules (`enabled`, `latencyMs`, `errorRatePercent`, `forceOutage`, `overrides`)
  - `POST /__chaos/reset` — Reset chaos config to defaults
  - `GET /__chaos/logs` — Recent proxy request logs (JSON, or SSE stream with `Accept: text/event-stream`)

### Demonstrating Chaos Behavior (PowerShell)
```powershell
# Inject 1500ms latency and force a 503 outage
Invoke-RestMethod -Method Post -Uri "http://localhost:8091/__chaos/config" `
  -ContentType "application/json" `
  -Body '{"enabled":true,"latencyMs":1500,"forceOutage":true}'

# Inspect live proxy logs
Invoke-RestMethod -Uri "http://localhost:8091/__chaos/logs"

# Reset to normal healthy proxying
Invoke-RestMethod -Method Post -Uri "http://localhost:8091/__chaos/reset"
```

---

## 12. VS Code Extension (`packages/extension` / `flagsmith-lens`)

### Implemented Scope
The in-editor intelligence suite (`packages/extension/src/editor/`) provides `FlagStore`, `CodeLensProvider`, `DiagnosticProvider` + QuickFix, `CompletionItemProvider`, `HoverProvider`, `StaleFlagCleaner`, and `FeatureFlagImpactAnalyzer`. *(Note: On `feat/cli-and-demo`, `src/views/index.ts` and `src/commands/index.ts` contain baseline stubs; the sidebar TreeView and Studio webviews live on the separate `feat/vscode-views` branch.)*

### Build & Run Locally
```powershell
npm run build:core
npm run build:ext
```
To launch in VS Code:
1. Open the repository root in VS Code.
2. Press `F5` (Extension Development Host) or run VS Code with `--extensionDevelopmentPath=${workspaceFolder}/packages/extension`.
3. Open `sample-test.tsx` or `demo-app/src/components/CheckoutSection.tsx`.

### Package & Install `.vsix`
`packages/extension/package.json` uses `esbuild` to bundle dependencies into `dist/extension.js`. To package a `.vsix` (requires `@vscode/vsce` via `npx`):
```powershell
npm run build:ext
cd packages/extension
npx @vscode/vsce package
code --install-extension flagsmith-lens-0.1.0.vsix
```

---

## 13. Docker Compose Usage

Start PostgreSQL 15 and Flagsmith (`http://localhost:8000`):
```powershell
npm run docker:up
```

Check container health:
```powershell
docker compose ps
```

Stop containers (preserving database volume `pgdata`):
```powershell
npm run docker:down
```

Seed the 4 demo flags after creating an organization, project, and Master API Key in Flagsmith:
```powershell
$env:FLAGSMITH_API_KEY = "<YOUR_MASTER_API_KEY>"
$env:FLAGSMITH_PROJECT_ID = "1"
node packages/core/scripts/seed-flags.mjs
```

---

## 14. Testing & Build Commands

| Workspace | Build | Typecheck | Tests |
| :--- | :--- | :--- | :--- |
| `@flagsmith-devex/core` | `npm run build:core` | — | `node --test packages/core/test/*.test.mjs` |
| `@flagsmith-devex/chaos-relay` | `npm run build:chaos` | — | `node --test packages/chaos-relay/test/chaos.test.mjs` |
| `@flagsmith-devex/cli` | `npm run build --workspace=@flagsmith-devex/cli` | `npm run typecheck --workspace=@flagsmith-devex/cli` | `npm test --workspace=@flagsmith-devex/cli` |
| `flagsmith-demo-app` | `npm run build --workspace=flagsmith-demo-app` | `npm run typecheck --workspace=flagsmith-demo-app` | `npm test --workspace=flagsmith-demo-app` |
| `flagsmith-lens` | `npm run build:ext` | `npm run typecheck --workspace=flagsmith-lens` | `npm test --workspace=flagsmith-lens` |

---

## 15. GitHub Actions CI & Optional Remote Audit

The workflow in `.github/workflows/flagguard.yml` runs on pushes to any branch and pull requests targeting `main` with `contents: read` permissions and Node.js 24:
1. Installs dependencies (`npm ci`), builds Core, and runs Core pagination tests, CLI tests, and Demo App tests.
2. Typechecks and builds both `@flagsmith-devex/cli` and `flagsmith-demo-app`.
3. Optionally runs `flagguard audit --dir . --format markdown` (outputting to `GITHUB_STEP_SUMMARY`) when **both** of the following are configured:
   - **Repository Secret:** `FLAGSMITH_API_KEY`
   - **Repository Variable:** `FLAGSMITH_API_URL` (must be a non-localhost `http://` or `https://` endpoint reachable by GitHub-hosted runners)
   - **Repository Variable (optional):** `FLAGSMITH_PROJECT_ID`

On fork PRs or when credentials/URL are unconfigured, the remote audit emits a GitHub Actions notice and does not report a false pass.

---

## 16. Troubleshooting

- **Docker daemon not running:** Start Docker Desktop before running `npm run docker:up`.
- **Chaos Control API `http://localhost:8091/` returns `404`:** Port `8091` only serves `/__chaos/config`, `/__chaos/reset`, and `/__chaos/logs`. Open `http://localhost:8000` for the Flagsmith dashboard.
- **Demo App shows `Configuration Required`:** Ensure `demo-app/.env.local` exists and `VITE_FLAGSMITH_ENV_KEY` is set to your Flagsmith Environment Key (not the placeholder).
- **FlagGuard CLI exits with `2` (`Multiple Flagsmith projects found`):** Pass `--project-id <id>` or set `FLAGSMITH_PROJECT_ID`.
- **`ai_smart_search` stays OFF for Pro User:** Verify a segment rule matching trait `plan == "pro"` is configured and enabled for `ai_smart_search` in Flagsmith.

---

## 17. Conclusion

**Flagsmith DevEx Suite** closes the loop between feature flag management, everyday IDE workflows, CI/CD drift prevention, and runtime chaos resilience—helping teams ship behind Flagsmith with faster feedback in the editor, automated safety checks on pull requests, and verified fallback behavior during outages.

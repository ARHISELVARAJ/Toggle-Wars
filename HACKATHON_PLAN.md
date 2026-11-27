# Flagsmith DevEx Suite — Hackathon Execution Plan

**Hackathon:** WeMakeDevs × Flagsmith — *Toggle Wars* (Track 3: Build on Open Source Flagsmith)  
**Deadline:** November 29, 2026, 8:00 PM IST  
**Goal:** Build a 100% real, working, end-to-end developer ecosystem for Flagsmith—zero simulated or mocked demos.

---

## 1. Complete Inventory of All Work Needed

Every component talks to a real self-hosted Flagsmith instance (`http://localhost:8000`).

### A. Infrastructure & Flagsmith Auth (The Foundation)
* **Self-Hosted Flagsmith:** Official `docker-compose.yml` running locally on `http://localhost:8000` (Postgres + Flagsmith API + Dashboard).
* **Two Distinct Auth Flows:**
  * **Management API (`Authorization: Token <master_api_key>`):** Used by VS Code & CLI to list projects, environments, features, create new flags, and toggle flag states (`PATCH /api/v1/environments/{env_key}/featurestates/{id}/`).
  * **SDK / Edge API (`X-Environment-Key: <env_key>`):** Used by the Demo App and Persona Tester (`POST /api/v1/identities/`) to evaluate real segment/trait rules.

### B. Shared Core Package (`packages/core`)
* Real TypeScript REST client wrapping both Flagsmith Management & SDK APIs.
* Real **AST Code Scanner** (using the `typescript` compiler API, not fragile regex) that parses `.ts`, `.tsx`, `.js`, `.jsx` files to extract exact line/column ranges of:
  * `flagsmith.hasFeature("...")`
  * `flagsmith.getValue("...")`
  * `if (flagsmith.hasFeature("...")) { ... } else { ... }` blocks (needed for safe AST deletion).

### C. Chaos & Resilience Proxy (`packages/chaos-relay`)
* A real local HTTP reverse proxy (Node `http` + `express`/`fastify`) listening on `localhost:8090` (forwarding to `localhost:8000`) + a local Control API on `localhost:8091`.
* The Demo App points its **real Flagsmith SDK** to `http://localhost:8090/api/v1/`.
* **Real Chaos Rules:**
  * **Latency Injection:** Delays real HTTP responses by `N` ms.
  * **Outage / Error Injection:** Returns real HTTP `500` or `503` for `X%` of requests (or 100% outage), forcing the real Flagsmith SDK to trigger its fallback/default logic.
  * **Local Overrides:** Intercepts real JSON flag payloads and overrides specific flag booleans/values in-flight without modifying the Flagsmith database.
  * **Live Traffic Stream:** Server-Sent Events (SSE) endpoint (`GET /__chaos/logs`) streaming real intercepted requests/latencies/statuses to VS Code.

### D. VS Code Extension (`packages/extension`)
* **CodeLens Provider:** Shows live flag state above code (`🟢 [dev: ON | prod: OFF] • Toggle • Clean`) and triggers real `PATCH` toggles.
* **Diagnostics + QuickFix:** Shows real red squigglies if a flag key in code doesn't exist in Flagsmith, with a 1-click QuickFix that actually creates the flag via `POST /api/v1/projects/{id}/features/`.
* **Autocomplete & Hover:** Real IntelliSense dropdown for flag keys + Markdown hover table showing values across all environments.
* **AST Stale Flag Cleaner:** Real `WorkspaceEdit` refactoring that safely removes `if (flagsmith.hasFeature(...))` wrappers and keeps either the enabled or disabled branch.
* **Sidebar TreeView:** Activity Bar explorer (`Projects -> Environments -> Flags`) with inline toggle/create/refresh buttons.
* **Interactive Webview Panel:**
  * *Persona Tester:* Input real traits (e.g., `plan=pro`), calls `POST /api/v1/identities/`, displays real evaluated flags.
  * *Chaos Controller:* Sliders/toggles talking to `localhost:8091` + live proxy request log viewer.
* **Packaging:** Build a real installable `.vsix` file via `vsce package`.

### E. FlagGuard CLI & GitHub Action (`packages/cli`)
* Real CLI (`flagguard audit`) that scans the repo using `packages/core`'s AST scanner and compares against live Flagsmith API:
  * Fails with **exit code 1** if undefined/typo'd flags exist in code.
  * Lists unused flags (in Flagsmith, not in code) and stale flags.
  * Outputs JSON or **GitHub PR Markdown table** (`--format markdown`).
* Working `.github/workflows/flagguard.yml` + pre-commit hook example.

### F. Real Demo Web App (`demo-app/`)
* A clean React/Vite or Next.js app using the **real `flagsmith` JS SDK** pointed at `http://localhost:8090/api/v1/` (the Chaos Proxy).
* Features 4 real flags:
  1. `new_pricing_ui` (Boolean UI switch)
  2. `promo_banner_text` (Remote config string)
  3. `ai_smart_search` (Trait-gated feature: enabled when `plan=pro`)
  4. `legacy_checkout_v1` (The "zombie" flag that will be 1-click refactored away in the demo)
* Explicit error-boundary / fallback handling so when Chaos Mode triggers a 500 outage, the app visibly survives using defaults.

### G. Documentation, Testing & Demo Video
* Root `README.md` with architecture diagram, 1-command setup, and per-package docs.
* End-to-end integration verification.
* **2–3 minute Demo Video** (worth 25% of total score).

---

## 2. Monorepo Structure & Remote Collaboration Strategy

Use an **npm workspaces monorepo** with **strict folder ownership** and **4 separate Git branches** so all 4 teammates can work remotely without merge conflicts:

```text
flagsmith-devex/
├── docker-compose.yml             <-- Self-hosted Flagsmith setup
├── package.json                   <-- npm workspaces root
├── packages/
│   ├── core/                      <-- [Member 1] Branch: feat/core-and-chaos
│   ├── chaos-relay/               <-- [Member 1] Branch: feat/core-and-chaos
│   ├── extension/
│   │   ├── src/editor/            <-- [Member 2] Branch: feat/vscode-editor
│   │   ├── src/views/             <-- [Member 3] Branch: feat/vscode-views
│   │   └── src/extension.ts       <-- Shared wiring (merged on Day 2)
│   └── cli/                       <-- [Member 4] Branch: feat/cli-and-demo
├── demo-app/                      <-- [Member 4] Branch: feat/cli-and-demo
└── README.md                      <-- [Member 4 + All]
```

**Rule for Zero Blocking:**  
Agree on the **Shared TypeScript Interfaces** in `packages/core/src/types.ts` (e.g., `FlagItem`, `EnvironmentItem`, `ScannedFlagCall`, `ChaosConfig`) first and push them to `main`. Once pushed, Members 2, 3, and 4 can build and test against `packages/core` immediately without waiting for Member 1 to finish every edge case.

---

## 3. Exact 4-Person Work Split

### Member 1: Core API, Self-Hosted Docker & Chaos Relay Proxy
* **Owns:** `docker-compose.yml`, `packages/core/`, `packages/chaos-relay/`
* **Branch:** `feat/core-and-chaos`
* **Tasks:**
  1. Set up self-hosted Flagsmith via `docker-compose.yml` + seed script/instructions to create the 4 test flags.
  2. Build `FlagsmithAdminClient` in `packages/core` (fetch projects, environments, features, featurestates, toggle flag, create flag, evaluate identity).
  3. Build `AstFlagScanner` in `packages/core` using the `typescript` package (returns exact `file`, `line`, `startCol`, `endCol`, `flagKey`, `methodName`, and `ifStatementRange`).
  4. Build `packages/chaos-relay` (HTTP proxy on `:8090` + Control API on `:8091` for latency, HTTP 500 error %, local overrides, and SSE log stream).
* **Independent Testing:** Unit tests / `curl` against `localhost:8000` and `localhost:8090`.

### Member 2: VS Code In-Editor UX & AST Refactoring
* **Owns:** `packages/extension/src/editor/` (CodeLens, Diagnostics, Hover, Autocomplete, Stale Cleaner)
* **Branch:** `feat/vscode-editor`
* **Tasks:**
  1. Build `FlagStore` wrapper in the extension that caches flags from `core` and fires an `EventEmitter` on toggle/refresh.
  2. Build `CodeLensProvider` (`🟢 [dev: ON | prod: OFF] | Toggle | Clean`).
  3. Build `DiagnosticProvider` + `CodeActionProvider` (red squiggly on unknown flag keys + QuickFix to create the flag in Flagsmith).
  4. Build `CompletionItemProvider` (autocomplete flag keys) + `HoverProvider` (multi-environment status table).
  5. Build `StaleFlagCleaner` (`WorkspaceEdit` that unwraps `if (flagsmith.hasFeature(...))` using AST ranges from `core`).
* **Independent Testing:** Run VS Code Extension Development Host (`F5`) against a sample `.ts` file.

### Member 3: VS Code Sidebar, Commands & Chaos/Persona Webview
* **Owns:** `packages/extension/src/views/`, `packages/extension/src/commands/`, `packages/extension/package.json` (UI contributions)
* **Branch:** `feat/vscode-views`
* **Tasks:**
  1. Build `ConfigManager` (VS Code settings for `apiUrl`, `apiKey`, `projectId`, `environmentKey`, `chaosControlUrl` + `SecretStorage` for tokens).
  2. Build `FlagsmithTreeProvider` (Activity Bar icon + TreeView: Environments -> Flags, with inline Toggle, Create Flag, and Refresh buttons).
  3. Build Command Palette commands (`Switch Environment`, `Create Flag`, `Refresh Flags`).
  4. Build the **Webview Panel** (`Flagsmith Studio`):
     * Tab 1: **Persona Simulator** (input traits -> calls `POST /api/v1/identities/` -> shows live evaluated results).
     * Tab 2: **Chaos Controller** (sliders for latency/error rate, outage switch, local overrides -> calls `:8091`, displays live SSE request logs).
* **Independent Testing:** Run Extension Host (`F5`) and test TreeView + Webview directly against Flagsmith API & Chaos Control API.

### Member 4: FlagGuard CLI, GitHub Action, Demo App & Video
* **Owns:** `packages/cli/`, `.github/workflows/flagguard.yml`, `demo-app/`, `README.md`
* **Branch:** `feat/cli-and-demo`
* **Tasks:**
  1. Build `packages/cli` (`flagguard audit`) using `core`'s AST scanner + `FlagsmithAdminClient` to report typos (exit code 1), unused flags, and Markdown PR reports.
  2. Create `.github/workflows/flagguard.yml` so it runs automatically on PRs.
  3. Build `demo-app/` (sleek React/Vite app using real `flagsmith` SDK pointed at `localhost:8090`) with the 4 live flags (`new_pricing_ui`, `promo_banner_text`, `ai_smart_search`, `legacy_checkout_v1`) and visible fallback UI during outages.
  4. Lead `README.md`, `.vsix` packaging test, and record/edit the **2–3 min Demo Video**.
* **Independent Testing:** Run `demo-app` against local Flagsmith, run `npx flagguard audit ./demo-app`.

---

## 4. 54-Hour Execution & Integration Timeline (Nov 27 → Nov 29)

| Time Window | Goal |
| :--- | :--- |
| **Day 1 (Nov 27, Afternoon)** | **Hour 0–3:** Initialize monorepo, lock `packages/core/src/types.ts`, push to `main`. Spin up Flagsmith Docker locally. Everyone pulls `main` and creates their branch. |
| **Day 1 (Nov 27, Evening/Night)** | **Independent Build 1:** M1 finishes API client & AST scanner; M2 gets CodeLens + Autocomplete working; M3 gets Sidebar TreeView + Config working; M4 builds the Demo App with real SDK. |
| **Day 2 (Nov 28, Morning)** | **Independent Build 2:** M1 finishes Chaos Proxy (`:8090/:8091`); M2 finishes Diagnostics QuickFix & Stale Cleaner; M3 finishes Persona & Chaos Webview; M4 finishes FlagGuard CLI. |
| **Day 2 (Nov 28, Evening)** | **INTEGRATION FREEZE:** Merge all 4 branches into `main`. Wire `extension.ts` so M2 & M3 share the same `FlagStore`. Test full flow: VS Code → Flagsmith → Chaos Proxy → Demo App. |
| **Day 3 (Nov 29, Morning–Afternoon)** | Fix integration bugs, test on a fresh machine, package `.vsix`, finalize `README.md` with screenshots/architecture diagram. |
| **Day 3 (Nov 29, 4:00–7:00 PM IST)** | Record & edit 2:30 min Demo Video. **Submit before 8:00 PM IST!** |

---

## 5. Coverage Audit & Gap Analysis (Work Split vs. Full Project)

Comparing the 4-person work split against the full technical & hackathon requirements reveals **7 critical gaps** that must be covered so integration doesn't break on Day 2:

| # | Gap Found | Why It Matters | Owner Assigned |
| :--- | :--- | :--- | :--- |
| **1** | **Monorepo Root & Shared `types.ts` Setup** | Nobody can start coding independently until `package.json` workspaces, `tsconfig.base.json`, and `packages/core/src/types.ts` exist on `main`. | **Member 1** (Hour 0) |
| **2** | **CORS Handling in Chaos Proxy (`:8090`)** | The React/Vite `demo-app` runs in a browser (`localhost:5173`) and sends `OPTIONS` preflight + `X-Environment-Key` headers. Without CORS headers on `chaos-relay`, the demo app will be blocked by the browser. | **Member 1** |
| **3** | **Extension Bundler (`esbuild`) & `.vsix` Packaging** | `vsce package` fails on npm workspace symlinks unless `packages/extension` is bundled into a single `dist/extension.js` using `esbuild`. | **Member 2 & Member 3** (shared build config) |
| **4** | **Shared `extension.ts` & `FlagStore` Sync** | CodeLens (M2) and Sidebar TreeView (M3) must share **one** `FlagStore` instance so toggling a flag in CodeLens immediately updates the Sidebar (and vice versa). | **Member 2** (`FlagStore`) + **Member 3** (`extension.ts` wiring) |
| **5** | **VS Code Status Bar Indicator** | A bottom status bar item (`Flagsmith: dev | Chaos: OFF`) gives instant visibility during the 2-min demo video. | **Member 3** |
| **6** | **Demo App Auto-Polling & Persona Switcher** | For the Demo App to react live when you toggle a flag in VS Code, it needs `flagsmith.getFlags()` polling (e.g., every 2s) and a UI switch for `Anonymous` vs `Pro User (plan=pro)`. | **Member 4** |
| **7** | **CLI Env Vars / CI Config & Pre-Commit Hook** | `flagguard audit` needs `--url`, `--api-key`, `--project-id` (or env vars) to run non-interactively in GitHub Actions and `.husky/pre-commit`. | **Member 4** |

---

## 6. Master Completion Checklist

### Phase 0: Hour-0 Foundation (Everyone)
- [x] Monorepo `package.json` (npm workspaces) + `tsconfig.base.json` + `.gitignore` pushed to `main`
- [x] `packages/core/src/types.ts` locked and pushed to `main`
- [x] Self-hosted Flagsmith running via `docker-compose.yml` on `http://localhost:8000`
- [x] Test project + 4 flags (`new_pricing_ui`, `promo_banner_text`, `ai_smart_search`, `legacy_checkout_v1`) + `pro` segment created in Flagsmith
- [x] All 4 members cloned `main` and created their respective feature branches

### Phase 1: Member 1 (`feat/core-and-chaos`) — ✅ COMPLETED & MERGED TO MAIN
- [x] `FlagsmithAdminClient`: `getProjects`, `getEnvironments`, `getFeatures`, `getFeatureStates`, `toggleFeatureState`, `createFeature`
- [x] `FlagsmithEdgeClient`: `evaluateIdentity(envKey, identifier, traits)` hitting `POST /api/v1/identities/`
- [x] `ChaosClient`: typed client for `:8091` (`getConfig`, `updateConfig`, `subscribeLogs`)
- [x] `AstFlagScanner` (using `typescript` compiler API): detects `hasFeature`, `getValue`, and `if/else` block ranges
- [x] `packages/chaos-relay` HTTP proxy on `:8090` forwarding to `:8000` **with CORS headers (`OPTIONS`, `Access-Control-Allow-*`)**
- [x] Chaos rules working: latency injection (`ms`), error injection (`500`/`503` `%` or outage), local flag overrides
- [x] Control API on `:8091` (`GET/POST /__chaos/config`, `GET /__chaos/logs` SSE stream)
- [x] Automated unit test suites passing for Core Scanner and Chaos Relay

### Phase 2: Member 2 (`feat/vscode-editor`) — ✅ COMPLETED & FULLY TESTED (49/49 TESTS)
- [x] `FlagStore` with in-memory cache, multi-environment resolution, and `onDidUpdateFlags` event emitter
- [x] `CodeLensProvider`: shows `🟢 [DEV: ON | PROD: OFF] ⚡ Drift • Toggle • Clean • 🔍 Impact` above flag calls
- [x] `DiagnosticProvider`: red/yellow squiggly on flag keys missing in Flagsmith (`FLAGSMITH_UNDEFINED_FLAG`)
- [x] `CodeActionProvider` (QuickFix): 1-click *"💡 Create flag in Flagsmith"* via REST API and clears squiggly
- [x] `CompletionItemProvider`: autocomplete flag keys inside `hasFeature("")` / `getValue("")` / `useFlags([""])`
- [x] `HoverProvider`: Markdown card with flag description + live status comparison table across environments
- [x] `StaleFlagCleaner`: `WorkspaceEdit` that unwraps `if (flagsmith.hasFeature(...))` using AST ranges & preserves indentation
- [x] **[Innovation 1] Feature Flag Impact Analyzer (`impactAnalyzer.ts`):** Scans workspace via AST and provides QuickPick jump-to-code
- [x] **[Innovation 2] Smart Toggle with Production Guard:** Confirmation modal with impact preview & production safeguard
- [x] **[Innovation 3] Environment Drift Detector:** Flags `⚡ Drift: DEV [ON] ≠ PROD [OFF]` in CodeLens & Hover
- [x] **[Innovation 4] Chaos & Offline Resilience Indicator:** Gracefully falls back to `USING_CACHE` during 503 outages
- [x] **[Safety Guard] Nested Flag Protection:** Warns developer if unwrapping an if-statement exposes nested child flags
- [x] **[Playground & Tests]:** Interactive `sample-test.tsx` playground + 49 passing automated unit/integration tests

### Phase 3: Member 3 (`feat/vscode-views`)
- [ ] `ConfigManager`: VS Code settings (`apiUrl`, `projectId`, `environmentKey`, `chaosUrl`) + `SecretStorage` for API keys
- [ ] `FlagsmithTreeProvider`: Activity Bar icon + `Projects -> Environments -> Flags` tree with inline Toggle, Create, Refresh buttons
- [ ] Command Palette commands: `Switch Environment`, `Create Flag`, `Refresh Flags`, `Open Studio`
- [ ] VS Code Status Bar item showing active environment & Chaos status
- [ ] Webview Panel (`Flagsmith Studio`) with proper CSP:
  - [ ] Tab 1: **Persona Simulator** (traits input -> real `evaluateIdentity` call -> live flag table)
  - [ ] Tab 2: **Chaos Controller** (latency slider, outage toggle, local override inputs -> `:8091` + live SSE log stream)
- [ ] `extension.ts` wiring + `esbuild` bundle script + `vsce package` producing a working `.vsix`

### Phase 4: Member 4 (`feat/cli-and-demo`)
- [ ] `packages/cli` (`flagguard audit`): scans repo via `AstFlagScanner`, compares with Flagsmith API, exits `1` on undefined/typo flags
- [ ] CLI supports `--url`, `--api-key`, `--project-id`, `--format markdown|json|text`, and env vars
- [ ] `.github/workflows/flagguard.yml` + pre-commit hook example
- [ ] `demo-app/` (React/Vite) using real `flagsmith` JS SDK pointed at `http://localhost:8090/api/v1/`
- [ ] Demo App implements all 4 flags + 2s live polling + User Persona toggle (`Anonymous` vs `plan=pro`) + Error/Fallback UI for Chaos outages
- [ ] Root `README.md` with architecture diagram, setup instructions, and how Flagsmith is used

### Phase 5: Integration, Packaging & Submission (Nov 28 Evening – Nov 29)
- [ ] All 4 branches merged into `main` cleanly
- [ ] End-to-end test: Toggle in VS Code → Flagsmith updates → Demo App updates live
- [ ] End-to-end test: Typo in Demo App → VS Code squiggly + `flagguard audit` fails with exit code `1`
- [ ] End-to-end test: Enable Chaos Outage in VS Code → Proxy returns `500` → Demo App degrades gracefully
- [ ] End-to-end test: 1-click Stale Flag Cleaner removes `legacy_checkout_v1` in Demo App
- [ ] `.vsix` extension installed & verified on a clean VS Code window
- [ ] 2–3 minute Demo Video recorded, edited, and uploaded
- [ ] Submitted on WeMakeDevs before **Nov 29, 8:00 PM IST**


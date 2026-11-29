# ToggleStore — Flagsmith DevEx Demo App

Interactive React + Vite + TypeScript e-commerce storefront wired to the **official Flagsmith JavaScript SDK** through the local **Chaos Relay Proxy** (`http://localhost:8090/api/v1/`).

## Feature Flags Demonstrated

1. `new_pricing_ui`: Switches between the modern card pricing grid and the legacy pricing table.
2. `promo_banner_text`: Displays dynamic remote configuration text in the top announcement banner.
3. `ai_smart_search`: Unlocks multi-term semantic product search when identified as a Pro user (`plan=pro`).
4. `legacy_checkout_v1`: Controls the deprecated checkout form in `src/components/CheckoutSection.tsx` for 1-click AST stale flag cleanup in VS Code.

## Environment Setup

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Set `VITE_FLAGSMITH_ENV_KEY` to your Flagsmith Development environment client key (from `http://localhost:8000`).

## Commands

Run from the monorepo root:

```bash
# Install dependencies (workspaces)
npm install

# Typecheck
npm run typecheck --workspace=flagsmith-demo-app

# Build for production
npm run build --workspace=flagsmith-demo-app

# Start development server (http://localhost:5173)
npm run dev --workspace=flagsmith-demo-app
```

## Chaos Resilience & Live Polling

- Polls Flagsmith every 2 seconds using a non-overlapping request guard (`inFlightRef`) so high-latency chaos rules never cause request pileups.
- When Chaos Relay injects HTTP 500/503 outages, the app retains last-known/default flags, displays a **Chaos Outage Detected** banner, marks telemetry as **Stale / Fallback Cache**, and automatically recovers when connectivity returns.

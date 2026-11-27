#!/usr/bin/env node
import { FlagsmithAdminClient } from '../dist/index.js';

const apiUrl = process.env.FLAGSMITH_URL || 'http://localhost:8000';
const apiKey = process.env.FLAGSMITH_API_KEY;
const projectId = Number(process.env.FLAGSMITH_PROJECT_ID);

if (!apiKey || !projectId) {
  console.error('Usage: FLAGSMITH_API_KEY=<master_key_or_token> FLAGSMITH_PROJECT_ID=<id> node packages/core/scripts/seed-flags.mjs');
  process.exit(1);
}

const client = new FlagsmithAdminClient({ apiUrl, apiKey, projectId });

const SEED_FLAGS = [
  {
    name: 'new_pricing_ui',
    description: 'Toggles the modern tiered pricing UI in the demo store',
    default_enabled: true,
    type: 'STANDARD',
  },
  {
    name: 'promo_banner_text',
    description: 'Remote config text displayed in the top announcement banner',
    default_enabled: true,
    initial_value: 'Toggle Wars Live: 50% OFF Pro Plans!',
    type: 'STANDARD',
  },
  {
    name: 'ai_smart_search',
    description: 'AI semantic search bar (enable via trait rule plan=pro)',
    default_enabled: false,
    type: 'STANDARD',
  },
  {
    name: 'legacy_checkout_v1',
    description: 'Deprecated checkout flow ready for 1-click Stale Flag Cleaner removal',
    default_enabled: true,
    type: 'STANDARD',
  },
];

async function main() {
  const existing = await client.getFeatures(projectId);
  const existingNames = new Set(existing.map((f) => f.name));

  for (const flag of SEED_FLAGS) {
    if (existingNames.has(flag.name)) {
      console.log(`- Skipping "${flag.name}" (already exists)`);
      continue;
    }
    const created = await client.createFeature(projectId, flag.name, flag);
    console.log(`+ Created flag "${created.name}" (id=${created.id})`);
  }

  console.log('Seed complete!');
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});

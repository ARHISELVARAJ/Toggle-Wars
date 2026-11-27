import React from 'react';
import flagsmith from 'flagsmith';

/**
 * 🧪 FLAGSMITH DEVEX SUITE — MANUAL TEST FILE
 * Open this file in VS Code to test all Member 2 features interactively!
 */

export const ManualTestPage: React.FC = () => {
  // 1. TEST CODELENS, DRIFT & TOGGLE:
  // Observe the line above: "🟢 [DEV: ON | PROD: OFF] ⚡ Drift • Toggle • Clean • 🔍 Impact"
  // Click 'Toggle (Development)' to flip its state live!
  if (flagsmith.hasFeature("new_pricing_ui")) {
    return <div className="new-pricing">New Pricing Plans Active</div>;
  } else {
    return <div className="old-pricing">Old Pricing Plans Active</div>;
  }

  // 2. TEST HOVER & AUTOCOMPLETE:
  // - Hover over "promo_banner_text" to see the multi-environment markdown table card!
  // - Try typing below: flagsmith.hasFeature("
  //   Notice IntelliSense suggests available Flagsmith flags!
  const banner = flagsmith.getValue("promo_banner_text");

  // 3. TEST DIAGNOSTICS & QUICKFIX:
  // Observe the red/yellow squiggly line under "typo_feature_flag"!
  // Press Ctrl+. (or click the lightbulb) to select: "💡 Create flag 'typo_feature_flag' in Flagsmith"
  if (flagsmith.hasFeature("typo_feature_flag")) {
    console.log("This flag was created via 1-click QuickFix!");
  }

  // 4. TEST STALE FLAG CLEANER (ZOMBIE CODE):
  // Click 'Clean' on the CodeLens above this if-statement.
  // It automatically unwraps the block, deletes the dead code, and preserves formatting!
  if (flagsmith.hasFeature("legacy_checkout_v1")) {
    return <div className="legacy-checkout">Legacy Checkout UI</div>;
  }

  return <div>{banner}</div>;
};

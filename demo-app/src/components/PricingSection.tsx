import { useState } from 'react';
import { flagsmith } from '../lib/flagsmith';
import { CheckCircleIcon } from './Icons';

const TIERS = [
  {
    name: 'Starter',
    monthly: 0,
    annual: 0,
    description: 'Essential gear protection and standard checkout.',
    features: ['Standard keyword search', 'Community support', '30-day returns'],
    featured: false,
  },
  {
    name: 'Pro',
    monthly: 29,
    annual: 24,
    description: 'Unlocks AI semantic search and priority hardware shipping.',
    features: ['AI Smart Search (plan=pro)', 'Express 24h shipping', 'Extended 2-year warranty'],
    featured: true,
  },
  {
    name: 'Team',
    monthly: 79,
    annual: 64,
    description: 'Bulk workspace provisioning for engineering orgs.',
    features: ['Everything in Pro', 'Dedicated account lead', 'Net-30 invoicing'],
    featured: false,
  },
];

export function PricingSection() {
  const [annualBilling, setAnnualBilling] = useState(true);
  const useModernPricing = flagsmith.hasFeature('new_pricing_ui', { fallback: false });

  return (
    <section id="pricing" className="section section-subtle">
      <div className="container">
        <div className="section-header">
          <div>
            <div className="section-eyebrow">Flag-Gated Experience</div>
            <h2 className="section-title">Membership &amp; Shipping Plans</h2>
            <p className="section-subtitle">
              Presentation controlled live by Flagsmith flag <code>new_pricing_ui</code> (
              {useModernPricing ? 'Modern Card Layout' : 'Legacy Table Layout'}).
            </p>
          </div>

          {useModernPricing ? (
            <div className="billing-toggle" role="group" aria-label="Billing cadence">
              <button
                type="button"
                className={`billing-btn ${annualBilling ? 'active' : ''}`}
                aria-pressed={annualBilling}
                onClick={() => setAnnualBilling(true)}
              >
                Annual (Save 18%)
              </button>
              <button
                type="button"
                className={`billing-btn ${!annualBilling ? 'active' : ''}`}
                aria-pressed={!annualBilling}
                onClick={() => setAnnualBilling(false)}
              >
                Monthly
              </button>
            </div>
          ) : (
            <span className="chip chip-warn">Legacy Table Active (new_pricing_ui = OFF)</span>
          )}
        </div>

        {useModernPricing ? (
          <div className="pricing-grid">
            {TIERS.map((tier) => {
              const price = annualBilling ? tier.annual : tier.monthly;
              return (
                <article
                  key={tier.name}
                  className={`pricing-card ${tier.featured ? 'featured' : ''}`}
                >
                  <div>
                    <div className="pricing-card-head">
                      <h3 className="pricing-name">{tier.name}</h3>
                      {tier.featured && <span className="chip chip-violet">Recommended</span>}
                    </div>
                    <p className="pricing-desc">{tier.description}</p>
                  </div>

                  <div className="pricing-amount">
                    ${price}
                    <span>/mo</span>
                  </div>

                  <ul className="pricing-features">
                    {tier.features.map((feat) => (
                      <li key={feat}>
                        <CheckCircleIcon size={15} className="pricing-check" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    className={`btn ${tier.featured ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    Choose {tier.name}
                  </button>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="table-wrap">
            <div className="legacy-notice">
              <span>
                Rendering legacy pricing comparison table while <code>new_pricing_ui</code> is
                disabled.
              </span>
              <span className="mono">flag: new_pricing_ui = false</span>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Monthly Price</th>
                  <th>Summary</th>
                  <th>Key Perks</th>
                </tr>
              </thead>
              <tbody>
                {TIERS.map((tier) => (
                  <tr key={tier.name}>
                    <td>
                      <strong>{tier.name}</strong>
                    </td>
                    <td className="mono">${tier.monthly}/mo</td>
                    <td>{tier.description}</td>
                    <td>{tier.features.join(' · ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

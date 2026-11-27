import { useState } from 'react';
import { flagsmith } from '../lib/flagsmith';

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
    <section id="pricing" className="section">
      <div className="container">
        <div className="section-header">
          <div>
            <h2 className="section-title">Membership &amp; Shipping Plans</h2>
            <p className="section-subtitle">
              Layout controlled live by Flagsmith flag <code>new_pricing_ui</code> (
              {useModernPricing ? 'Modern Cards' : 'Legacy Table'}).
            </p>
          </div>
          {useModernPricing && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setAnnualBilling((prev) => !prev)}
            >
              Billing: {annualBilling ? 'Annual (Save 18%)' : 'Monthly'}
            </button>
          )}
        </div>

        {useModernPricing ? (
          <div className="pricing-grid">
            {TIERS.map((tier) => {
              const price = annualBilling ? tier.annual : tier.monthly;
              return (
                <div
                  key={tier.name}
                  className={`pricing-card ${tier.featured ? 'featured' : ''}`}
                >
                  <div>
                    <h3>{tier.name}</h3>
                    <p className="section-subtitle">{tier.description}</p>
                  </div>
                  <div className="pricing-amount">
                    ${price}
                    <span>/mo</span>
                  </div>
                  <ul className="pricing-features">
                    {tier.features.map((feat) => (
                      <li key={feat}>&#10003; {feat}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className={`btn ${tier.featured ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    Choose {tier.name}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="legacy-table-wrap">
            <table className="legacy-table">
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
                    <td>${tier.monthly}/mo</td>
                    <td>{tier.description}</td>
                    <td>{tier.features.join(' • ')}</td>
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

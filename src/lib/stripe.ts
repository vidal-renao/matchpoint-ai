import Stripe from 'stripe';

// Lazy singleton — avoids crashing at build time when env vars aren't present
let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error('STRIPE_SECRET_KEY is not set');
    }
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}

// Keep named export for callers that import `stripe` directly
export const stripe = new Proxy({} as Stripe, {
  get(_target, prop) {
    return getStripe()[prop as keyof Stripe];
  },
});

export const PLANS = {
  starter: {
    name: 'Starter',
    price: 199,
    currency: 'eur',
    priceId: process.env.STRIPE_STARTER_PRICE_ID ?? '',
    jobsLimit: 10,
    features: [
      '10 active jobs',
      'Unlimited AI matchings',
      'Candidate scoring 4D',
      'WhatsApp recruiter alerts',
      'Email support',
    ],
  },
  growth: {
    name: 'Growth',
    price: 599,
    currency: 'eur',
    priceId: process.env.STRIPE_GROWTH_PRICE_ID ?? '',
    jobsLimit: 50,
    features: [
      '50 active jobs',
      'Unlimited AI matchings',
      'Candidate scoring 4D',
      'WhatsApp recruiter alerts',
      'White-label candidate portal',
      'Team members (up to 5)',
      'Priority support',
      'Custom branding',
    ],
  },
} as const;

export type PlanKey = keyof typeof PLANS;

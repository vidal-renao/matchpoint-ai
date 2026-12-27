'use client';

import { useState, useTransition } from 'react';
import { createCheckoutSession, createBillingPortalSession } from '@/lib/actions/billing';
import { PLANS } from '@/lib/stripe';
import type { AgencyWithRole } from '@/lib/actions/agency';

interface Props {
  agency: AgencyWithRole;
  locale: string;
}

export function AgencyBilling({ agency }: Props) {
  const [isPending, start] = useTransition();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isActive = agency.plan !== 'trial';

  function checkout(plan: 'starter' | 'growth') {
    setError(null);
    setLoadingPlan(plan);
    start(async () => {
      const result = await createCheckoutSession(plan);
      if (result.url) {
        window.location.href = result.url;
      } else {
        setError(result.error ?? 'Could not create checkout session.');
        setLoadingPlan(null);
      }
    });
  }

  function openPortal() {
    setError(null);
    setLoadingPlan('portal');
    start(async () => {
      const result = await createBillingPortalSession();
      if (result.url) {
        window.location.href = result.url;
      } else {
        setError(result.error ?? 'Could not open billing portal.');
        setLoadingPlan(null);
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* Current plan status */}
      <div className="glass rounded-2xl p-6">
        <h2 className="text-sm font-medium text-text-muted uppercase tracking-wider mb-4">Current Plan</h2>
        <div className="flex items-center justify-between">
          <div>
            <span className="text-lg font-medium text-text capitalize">{agency.plan}</span>
            <p className="text-xs text-text-dim mt-0.5">
              {agency.plan === 'trial'
                ? `Trial · ${agency.active_jobs_limit} active jobs · ${agency.trial_ends_at ? `Expires ${new Date(agency.trial_ends_at).toLocaleDateString()}` : 'No expiry set'}`
                : `${agency.active_jobs_limit} active jobs`}
            </p>
          </div>
          {isActive && (
            <button
              onClick={openPortal}
              disabled={isPending}
              className="text-xs px-3 py-1.5 rounded-lg border border-border-subtle text-text-muted hover:text-text hover:bg-surface-raised transition-all disabled:opacity-60"
            >
              {loadingPlan === 'portal' ? 'Opening…' : 'Manage subscription'}
            </button>
          )}
        </div>
      </div>

      {/* Plan cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {(Object.entries(PLANS) as [keyof typeof PLANS, typeof PLANS[keyof typeof PLANS]][]).map(([key, plan]) => {
          const isCurrent = agency.plan === key;
          return (
            <div
              key={key}
              className={`glass rounded-2xl p-6 flex flex-col gap-4 ${key === 'growth' ? 'border border-accent/30' : ''}`}
            >
              {key === 'growth' && (
                <span className="self-start text-xs px-2.5 py-0.5 rounded-full bg-accent/10 text-accent border border-accent/20">
                  Most popular
                </span>
              )}
              <div>
                <h3 className="text-base font-medium text-text">{plan.name}</h3>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="text-3xl font-semibold text-text">€{plan.price}</span>
                  <span className="text-xs text-text-dim">/month</span>
                </div>
              </div>

              <ul className="space-y-2 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-xs text-text-muted">
                    <span className="text-success mt-0.5">✓</span>
                    {f}
                  </li>
                ))}
              </ul>

              <button
                disabled={isCurrent || isPending}
                onClick={() => checkout(key)}
                className={`w-full py-2.5 rounded-xl text-sm font-medium transition-all disabled:opacity-60 ${
                  isCurrent
                    ? 'bg-surface border border-border-subtle text-text-dim cursor-default'
                    : key === 'growth'
                    ? 'bg-accent text-base-dark hover:bg-accent-hover'
                    : 'border border-accent/30 text-accent hover:bg-accent/8'
                }`}
              >
                {isCurrent ? 'Current plan' : loadingPlan === key ? 'Redirecting…' : `Upgrade to ${plan.name}`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Enterprise */}
      <div className="glass rounded-2xl p-6 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium text-text">Enterprise</h3>
          <p className="text-xs text-text-dim mt-0.5">Unlimited jobs · Custom integrations · Dedicated support · SLA</p>
        </div>
        <a
          href="mailto:sales@matchpoint.ai"
          className="shrink-0 text-xs px-4 py-2 rounded-xl border border-border-subtle text-text-muted hover:text-text hover:bg-surface-raised transition-all"
        >
          Contact sales
        </a>
      </div>

      {error && (
        <p className="text-sm text-red-400 px-4 py-3 rounded-xl border border-red-400/20 bg-red-400/8">{error}</p>
      )}

      <p className="text-xs text-text-dim text-center">
        Payments processed securely by Stripe. Cancel anytime.
      </p>
    </div>
  );
}

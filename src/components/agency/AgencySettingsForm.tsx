'use client';

import { useState, useTransition } from 'react';
import { updateAgency } from '@/lib/actions/agency';
import type { AgencyWithRole } from '@/lib/actions/agency';

interface Props {
  agency: AgencyWithRole;
  locale: string;
}

export function AgencySettingsForm({ agency, locale }: Props) {
  const [isPending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const result = await updateAgency(agency.id, fd);
      if (result.success) {
        setSuccess(true);
      } else {
        setError(result.error ?? 'Failed to save.');
      }
    });
  }

  const inputCls = 'w-full px-4 py-3 rounded-xl bg-surface border border-border-subtle text-text placeholder:text-text-dim focus:outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all text-sm';
  const labelCls = 'block text-xs font-medium text-text-muted mb-1.5';

  return (
    <form onSubmit={handleSubmit} className="space-y-5">

      <div className="glass rounded-2xl p-6 space-y-5">
        <h2 className="text-sm font-medium text-text-muted uppercase tracking-wider">Profile</h2>

        <div>
          <label className={labelCls}>Agency Name *</label>
          <input
            name="name"
            defaultValue={agency.name}
            required
            minLength={2}
            maxLength={80}
            placeholder="Acme Recruiting"
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Website</label>
          <input
            name="website"
            type="url"
            defaultValue={agency.website ?? ''}
            placeholder="https://yoursite.com"
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Description</label>
          <textarea
            name="description"
            defaultValue={agency.description ?? ''}
            rows={3}
            maxLength={500}
            placeholder="Brief description of your agency..."
            className={`${inputCls} resize-none`}
          />
          <p className="text-xs text-text-dim mt-1">Shown on your public portal. Max 500 characters.</p>
        </div>
      </div>

      {/* Plan info (read-only) */}
      <div className="glass rounded-2xl p-6">
        <h2 className="text-sm font-medium text-text-muted uppercase tracking-wider mb-4">Plan</h2>
        <div className="flex items-center justify-between">
          <div>
            <span className="text-sm font-medium text-text capitalize">{agency.plan}</span>
            {agency.trial_ends_at && (
              <p className="text-xs text-text-dim mt-0.5">
                Trial ends {new Date(agency.trial_ends_at).toLocaleDateString()}
              </p>
            )}
          </div>
          <a
            href={`/${locale}/agency/billing`}
            className="text-xs px-3 py-1.5 rounded-lg border border-accent/30 text-accent hover:bg-accent/8 transition-all"
          >
            Manage billing →
          </a>
        </div>
      </div>

      {/* Public portal link */}
      <div className="glass rounded-2xl p-6">
        <h2 className="text-sm font-medium text-text-muted uppercase tracking-wider mb-3">Public Portal</h2>
        <p className="text-xs text-text-dim mb-3">Your white-label candidate portal URL:</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 text-xs px-3 py-2 rounded-lg bg-surface border border-border-subtle text-accent truncate">
            {typeof window !== 'undefined' ? window.location.origin : ''}/{locale}/portal/{agency.slug}
          </code>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(`${window.location.origin}/${locale}/portal/${agency.slug}`)}
            className="text-xs px-3 py-2 rounded-lg border border-border-subtle text-text-muted hover:text-text hover:bg-surface-raised transition-all shrink-0"
          >
            Copy
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-red-400 px-4 py-3 rounded-xl border border-red-400/20 bg-red-400/8">
          {error}
        </div>
      )}
      {success && (
        <div className="text-sm text-success px-4 py-3 rounded-xl border border-success/20 bg-success/8">
          Settings saved successfully.
        </div>
      )}

      <button
        type="submit"
        disabled={isPending || agency.role !== 'owner'}
        className="w-full py-3 rounded-xl bg-accent text-base-dark font-medium text-sm hover:bg-accent-hover transition-all disabled:opacity-60"
      >
        {isPending ? 'Saving…' : 'Save Changes'}
      </button>

      {agency.role !== 'owner' && (
        <p className="text-xs text-text-dim text-center">Only owners can edit agency settings.</p>
      )}
    </form>
  );
}

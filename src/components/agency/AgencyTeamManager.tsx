'use client';

import { useState, useTransition } from 'react';
import { inviteTeamMember, removeMember, cancelInvitation } from '@/lib/actions/agency';
import type { AgencyWithRole, TeamMember, PendingInvitation } from '@/lib/actions/agency';

interface Props {
  agency: AgencyWithRole;
  members: TeamMember[];
  invitations: PendingInvitation[];
  locale: string;
}

const ROLE_LABEL: Record<string, string> = {
  owner: 'Owner',
  recruiter: 'Recruiter',
  viewer: 'Viewer',
};

const ROLE_DESC: Record<string, string> = {
  recruiter: 'Can post jobs, view candidates and manage applications.',
  viewer: 'Can view candidates and jobs. Cannot post or edit.',
};

export function AgencyTeamManager({ agency, members: initialMembers, invitations: initialInvites }: Props) {
  const [members, setMembers] = useState(initialMembers);
  const [invitations, setInvitations] = useState(initialInvites);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'recruiter' | 'viewer'>('recruiter');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  const isOwner = agency.role === 'owner';

  function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    start(async () => {
      const result = await inviteTeamMember(agency.id, email, role);
      if (result.success) {
        setSuccess(`Invitation sent to ${email}`);
        setEmail('');
      } else {
        setError(result.error ?? 'Failed to send invitation.');
      }
    });
  }

  function handleRemove(memberId: string, memberEmail: string | null) {
    start(async () => {
      const result = await removeMember(agency.id, memberId);
      if (result.success) {
        setMembers((prev) => prev.filter((m) => m.id !== memberId));
        setSuccess(`${memberEmail ?? 'Member'} removed.`);
      } else {
        setError(result.error ?? 'Failed to remove member.');
      }
    });
  }

  function handleCancelInvite(inviteId: string, inviteEmail: string) {
    start(async () => {
      const result = await cancelInvitation(inviteId);
      if (result.success) {
        setInvitations((prev) => prev.filter((i) => i.id !== inviteId));
        setSuccess(`Invitation to ${inviteEmail} canceled.`);
      } else {
        setError(result.error ?? 'Failed to cancel invitation.');
      }
    });
  }

  const inputCls = 'flex-1 px-4 py-2.5 rounded-xl bg-surface border border-border-subtle text-text placeholder:text-text-dim focus:outline-none focus:border-accent/50 text-sm transition-all';

  return (
    <div className="space-y-6">

      {/* Current members */}
      <div className="glass rounded-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-border-subtle">
          <h2 className="text-sm font-medium text-text">Members ({members.length})</h2>
        </div>
        <div className="divide-y divide-border-subtle">
          {members.map((m) => (
            <div key={m.id} className="flex items-center justify-between px-6 py-4">
              <div>
                <p className="text-sm text-text">{m.email ?? 'Unknown'}</p>
                <p className="text-xs text-text-dim mt-0.5">{ROLE_LABEL[m.role] ?? m.role}</p>
              </div>
              {isOwner && m.role !== 'owner' && (
                <button
                  onClick={() => handleRemove(m.id, m.email)}
                  disabled={isPending}
                  className="text-xs text-red-400/70 hover:text-red-400 transition-colors disabled:opacity-40"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Pending invitations */}
      {invitations.length > 0 && (
        <div className="glass rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-border-subtle">
            <h2 className="text-sm font-medium text-text">Pending Invitations ({invitations.length})</h2>
          </div>
          <div className="divide-y divide-border-subtle">
            {invitations.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between px-6 py-4">
                <div>
                  <p className="text-sm text-text">{inv.email}</p>
                  <p className="text-xs text-text-dim mt-0.5">
                    {ROLE_LABEL[inv.role] ?? inv.role} · Expires {new Date(inv.expires_at).toLocaleDateString()}
                  </p>
                </div>
                {isOwner && (
                  <button
                    onClick={() => handleCancelInvite(inv.id, inv.email)}
                    disabled={isPending}
                    className="text-xs text-text-dim hover:text-text-muted transition-colors disabled:opacity-40"
                  >
                    Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Invite form (owners only) */}
      {isOwner && (
        <div className="glass rounded-2xl p-6">
          <h2 className="text-sm font-medium text-text mb-4">Invite a team member</h2>
          <form onSubmit={handleInvite} className="space-y-4">
            <div className="flex gap-3">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="colleague@company.com"
                className={inputCls}
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'recruiter' | 'viewer')}
                className="px-3 py-2.5 rounded-xl bg-surface border border-border-subtle text-text text-sm focus:outline-none focus:border-accent/50 transition-all cursor-pointer"
              >
                <option value="recruiter">Recruiter</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
            <p className="text-xs text-text-dim">{ROLE_DESC[role]}</p>

            {error && <p className="text-xs text-red-400">{error}</p>}
            {success && <p className="text-xs text-success">{success}</p>}

            <button
              type="submit"
              disabled={isPending}
              className="w-full py-2.5 rounded-xl bg-accent text-base-dark font-medium text-sm hover:bg-accent-hover transition-all disabled:opacity-60"
            >
              {isPending ? 'Sending…' : 'Send invitation'}
            </button>
          </form>
        </div>
      )}

      {!isOwner && (
        <p className="text-xs text-text-dim text-center">Only owners can manage team members.</p>
      )}
    </div>
  );
}

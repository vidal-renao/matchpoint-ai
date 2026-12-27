'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateJob, archiveJob, type PostJobPayload } from '@/lib/actions/agency';
import { SECTORS, SECTOR_SKILLS, SALARY_PERIODS } from '@/lib/constants/jobs';
import type { Job } from '@/types/database';

interface Props {
  job: Job;
  agencyId: string;
  locale: string;
}

const REMOTE_OPTIONS = [
  { value: 'onsite',   label: 'On-site' },
  { value: 'hybrid',   label: 'Hybrid' },
  { value: 'remote',   label: 'Remote' },
  { value: 'flexible', label: 'Flexible' },
];

const selectCls = 'w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-sm text-text focus:outline-none focus:border-accent/50 transition-colors cursor-pointer';
const inputCls  = 'w-full bg-surface border border-border rounded-lg px-3 py-2.5 text-sm text-text placeholder:text-text-dim focus:outline-none focus:border-accent/50 transition-colors';

export function AgencyJobEditForm({ job, locale }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [archiving, startArchive] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);

  const initialSector = job.required_skills[0] ?? '';
  const [sector, setSector] = useState(initialSector);
  const [skills, setSkills] = useState<string[]>(job.required_skills.slice(1));
  const [skillInput, setSkillInput] = useState('');

  const suggestedSkills = sector
    ? (SECTOR_SKILLS as Record<string, string[]>)[sector]?.filter((s) => !skills.includes(s)) ?? []
    : [];

  const addSkill = (s: string) => {
    const trimmed = s.trim();
    if (trimmed && !skills.includes(trimmed) && skills.length < 15) {
      setSkills((prev) => [...prev, trimmed]);
      setSkillInput('');
    }
  };

  const removeSkill = (s: string) => setSkills((prev) => prev.filter((x) => x !== s));

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const fd = new FormData(e.currentTarget);
    const payload = {
      title:            (fd.get('title') as string).trim(),
      company:          (fd.get('company') as string).trim(),
      location:         (fd.get('location') as string).trim(),
      remote_policy:    fd.get('remote_policy') as 'onsite' | 'hybrid' | 'remote' | 'flexible',
      description:      (fd.get('description') as string).trim(),
      required_skills:  skills,
      experience_years: fd.get('experience_years') ? Number(fd.get('experience_years')) : null,
      salary_min:       fd.get('salary_min') ? Number(fd.get('salary_min')) : null,
      salary_max:       fd.get('salary_max') ? Number(fd.get('salary_max')) : null,
      salary_currency:  ((fd.get('salary_currency') as string) || 'EUR') as PostJobPayload['salary_currency'],
      salary_period:    ((fd.get('salary_period') as string) || 'annual') as PostJobPayload['salary_period'],
      sector,
    };

    start(async () => {
      const result = await updateJob(job.id, payload);
      if (result.success) {
        router.push(`/${locale}/agency`);
      } else {
        setError(result.error ?? 'Failed to save.');
      }
    });
  }

  function handleArchive() {
    startArchive(async () => {
      const result = await archiveJob(job.id);
      if (result.success) {
        router.push(`/${locale}/agency`);
      } else {
        setError(result.error ?? 'Failed to archive.');
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Job Title *</label>
          <input name="title" required defaultValue={job.title} placeholder="Senior Engineer" className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Company *</label>
          <input name="company" required defaultValue={job.company} placeholder="Acme Corp" className={inputCls} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Location</label>
          <input name="location" defaultValue={job.location ?? ''} placeholder="Zurich, Switzerland" className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Work Type *</label>
          <select name="remote_policy" required defaultValue={job.remote_policy} className={selectCls}>
            {REMOTE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-text-muted mb-1.5">Sector *</label>
        <select
          name="sector"
          required
          value={sector}
          onChange={(e) => { setSector(e.target.value); setSkills([]); }}
          className={selectCls}
        >
          <option value="">Select sector…</option>
          {SECTORS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>

      {/* Skills */}
      <div>
        <label className="block text-xs font-medium text-text-muted mb-1.5">Required Skills</label>
        {skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {skills.map((s) => (
              <span key={s} className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-accent/10 text-accent border border-accent/20">
                {s}
                <button type="button" onClick={() => removeSkill(s)} className="hover:text-red-400 transition-colors">×</button>
              </span>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <input
            value={skillInput}
            onChange={(e) => setSkillInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkill(skillInput); } }}
            placeholder="Type a skill and press Enter"
            className={inputCls}
          />
          <button type="button" onClick={() => addSkill(skillInput)} className="shrink-0 px-4 py-2 rounded-lg border border-border text-sm text-text-muted hover:text-text hover:bg-surface-raised transition-all">Add</button>
        </div>
        {suggestedSkills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2">
            {suggestedSkills.slice(0, 8).map((s) => (
              <button key={s} type="button" onClick={() => addSkill(s)}
                className="text-xs px-2 py-0.5 rounded-full border border-border-subtle text-text-dim hover:border-accent/30 hover:text-accent transition-all">
                + {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <label className="block text-xs font-medium text-text-muted mb-1.5">Description *</label>
        <textarea name="description" required rows={6} defaultValue={job.description} placeholder="Describe the role, responsibilities, and requirements…" className={`${inputCls} resize-y`} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Min Salary</label>
          <input name="salary_min" type="number" min={0} defaultValue={job.salary_min ?? ''} placeholder="60000" className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Max Salary</label>
          <input name="salary_max" type="number" min={0} defaultValue={job.salary_max ?? ''} placeholder="90000" className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Currency</label>
          <select name="salary_currency" defaultValue={job.salary_currency ?? 'EUR'} className={selectCls}>
            {['EUR', 'CHF', 'USD', 'GBP'].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-text-muted mb-1.5">Period</label>
          <select name="salary_period" defaultValue={job.salary_period ?? 'annual'} className={selectCls}>
            {SALARY_PERIODS.map((p) => (
              <option key={p.value} value={p.value}>{p.label.en}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-text-muted mb-1.5">Experience (years)</label>
        <input name="experience_years" type="number" min={0} max={30} defaultValue={job.experience_years ?? ''} placeholder="3" className={inputCls} />
      </div>

      {error && (
        <div className="text-sm text-red-400 px-4 py-3 rounded-xl border border-red-400/20 bg-red-400/8">{error}</div>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={isPending}
          className="flex-1 py-3 rounded-xl bg-accent text-base-dark font-medium text-sm hover:bg-accent-hover transition-all disabled:opacity-60"
        >
          {isPending ? 'Saving…' : 'Save Changes'}
        </button>

        {!showArchiveConfirm ? (
          <button
            type="button"
            onClick={() => setShowArchiveConfirm(true)}
            className="px-5 py-3 rounded-xl border border-red-400/30 text-red-400 text-sm hover:bg-red-400/8 transition-all"
          >
            Archive
          </button>
        ) : (
          <button
            type="button"
            onClick={handleArchive}
            disabled={archiving}
            className="px-5 py-3 rounded-xl bg-red-500 text-white text-sm font-medium hover:bg-red-600 transition-all disabled:opacity-60"
          >
            {archiving ? 'Archiving…' : 'Confirm Archive'}
          </button>
        )}
      </div>
    </form>
  );
}

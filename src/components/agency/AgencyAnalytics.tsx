'use client';

import type { AgencyWithRole } from '@/lib/actions/agency';
import type {
  AgencyAnalytics as AnalyticsData,
  ScoreBucket,
  FunnelStage,
  TopJob,
  DailyMatches,
} from '@/lib/actions/analytics';
import { useState } from 'react';

interface Props {
  agency: AgencyWithRole;
  data: AnalyticsData;
  locale: string;
}

// ─── KPI tile ────────────────────────────────────────────────────────────────

function KpiTile({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="glass rounded-xl p-5 flex flex-col gap-1">
      <p className="text-[10px] text-text-dim uppercase tracking-widest">{label}</p>
      <p
        className={`font-display text-3xl font-semibold tabular-nums ${
          accent ? 'text-accent' : 'text-text'
        }`}
      >
        {value}
      </p>
      {sub && <p className="text-xs text-text-dim">{sub}</p>}
    </div>
  );
}

// ─── Score distribution bar chart ────────────────────────────────────────────
// Horizontal bar chart; each bucket is one bar.
// Color: sequential single hue (accent, light→dark by pct), no dual axis.

function ScoreDistributionChart({ buckets }: { buckets: ScoreBucket[] }) {
  const [hovered, setHovered] = useState<number | null>(null);

  if (buckets.length === 0) {
    return <EmptyState message="No match data yet." />;
  }

  return (
    <div className="space-y-2" role="list" aria-label="Score distribution">
      {buckets.map((b, i) => {
        const isHigh = b.label.startsWith('90') || b.label.startsWith('80');
        const barColor = isHigh
          ? 'bg-accent'
          : b.label.startsWith('70')
          ? 'bg-accent/70'
          : b.label.startsWith('60')
          ? 'bg-accent/50'
          : 'bg-accent/30';

        return (
          <div
            key={b.label}
            role="listitem"
            className="flex items-center gap-3 group cursor-default"
            onMouseEnter={() => setHovered(i)}
            onMouseLeave={() => setHovered(null)}
          >
            <span className="text-[11px] text-text-dim w-[52px] shrink-0 tabular-nums text-right">
              {b.label}
            </span>
            <div className="flex-1 h-5 bg-surface-raised rounded-sm overflow-hidden relative">
              <div
                className={`h-full rounded-sm transition-all duration-300 ${barColor}`}
                style={{ width: `${b.pct}%` }}
              />
              {/* 2px surface gap at bar end for visual separation */}
              {b.pct > 0 && b.pct < 100 && (
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-base/60"
                  style={{ left: `calc(${b.pct}% - 1px)` }}
                />
              )}
            </div>
            <span
              className={`text-[11px] tabular-nums w-8 text-right transition-colors ${
                hovered === i ? 'text-text' : 'text-text-dim'
              }`}
            >
              {b.count}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── Application funnel ───────────────────────────────────────────────────────
// Sequential horizontal bars; color lightens as funnel narrows (less = lighter).

function FunnelChart({ stages }: { stages: FunnelStage[] }) {
  const [hovered, setHovered] = useState<string | null>(null);

  if (stages.length === 0 || stages[0].count === 0) {
    return <EmptyState message="No application data yet." />;
  }

  return (
    <div className="space-y-2" role="list" aria-label="Application funnel">
      {stages.map((s) => {
        const opacity = s.pct >= 80 ? 1 : s.pct >= 60 ? 0.75 : s.pct >= 40 ? 0.55 : s.pct >= 20 ? 0.40 : 0.25;
        const isHired = s.stage === 'hired';

        return (
          <div
            key={s.stage}
            role="listitem"
            className="flex items-center gap-3 cursor-default"
            onMouseEnter={() => setHovered(s.stage)}
            onMouseLeave={() => setHovered(null)}
          >
            <span className="text-[11px] text-text-dim w-[108px] shrink-0">{s.label}</span>
            <div className="flex-1 h-6 bg-surface-raised rounded-sm overflow-hidden">
              <div
                className={`h-full rounded-sm transition-all duration-300 ${
                  isHired ? 'bg-[#4ade80]' : 'bg-accent'
                }`}
                style={{ width: `${s.pct}%`, opacity }}
              />
            </div>
            <div className="flex items-center gap-2 w-20 justify-end">
              <span
                className={`text-[11px] tabular-nums transition-colors ${
                  hovered === s.stage ? 'text-text' : 'text-text-dim'
                }`}
              >
                {s.count}
              </span>
              <span className="text-[10px] text-text-dim tabular-nums w-9 text-right">
                {s.pct > 0 ? `${s.pct}%` : '—'}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Sparkline (matches over 30 days) ────────────────────────────────────────
// SVG polyline; no dual axis, one series → no legend needed.

function SparklineChart({ days }: { days: DailyMatches[] }) {
  const [tooltip, setTooltip] = useState<{ x: number; y: number; label: string; count: number } | null>(null);

  if (days.length === 0) return <EmptyState message="No data yet." />;

  const maxCount = Math.max(...days.map((d) => d.count), 1);
  const W = 500;
  const H = 80;
  const PAD = { top: 8, right: 8, bottom: 20, left: 28 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const xScale = (i: number) => PAD.left + (i / (days.length - 1)) * plotW;
  const yScale = (v: number) => PAD.top + plotH - (v / maxCount) * plotH;

  const points = days.map((d, i) => `${xScale(i)},${yScale(d.count)}`).join(' ');

  // Fill area under line
  const areaPoints = [
    `${xScale(0)},${PAD.top + plotH}`,
    ...days.map((d, i) => `${xScale(i)},${yScale(d.count)}`),
    `${xScale(days.length - 1)},${PAD.top + plotH}`,
  ].join(' ');

  // Y-axis ticks (3 ticks: 0, mid, max)
  const yTicks = [0, Math.round(maxCount / 2), maxCount];

  // X-axis: show first, middle, last date labels
  const xLabels = [
    { i: 0, label: fmtDate(days[0].date) },
    { i: Math.floor(days.length / 2), label: fmtDate(days[Math.floor(days.length / 2)].date) },
    { i: days.length - 1, label: fmtDate(days[days.length - 1].date) },
  ];

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        style={{ height: 100 }}
        onMouseLeave={() => setTooltip(null)}
      >
        {/* Grid lines (recessive) */}
        {yTicks.map((v) => (
          <line
            key={v}
            x1={PAD.left}
            x2={W - PAD.right}
            y1={yScale(v)}
            y2={yScale(v)}
            stroke="currentColor"
            strokeOpacity={0.07}
            strokeWidth={1}
            className="text-text"
          />
        ))}

        {/* Y-axis labels */}
        {yTicks.map((v) => (
          <text
            key={v}
            x={PAD.left - 4}
            y={yScale(v) + 4}
            textAnchor="end"
            fontSize={9}
            fill="currentColor"
            fillOpacity={0.4}
            className="text-text"
          >
            {v}
          </text>
        ))}

        {/* X-axis labels */}
        {xLabels.map(({ i, label }) => (
          <text
            key={i}
            x={xScale(i)}
            y={H - 4}
            textAnchor={i === 0 ? 'start' : i === days.length - 1 ? 'end' : 'middle'}
            fontSize={9}
            fill="currentColor"
            fillOpacity={0.35}
            className="text-text"
          >
            {label}
          </text>
        ))}

        {/* Area fill */}
        <defs>
          <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent, #6ee7b7)" stopOpacity={0.18} />
            <stop offset="100%" stopColor="var(--color-accent, #6ee7b7)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <polygon points={areaPoints} fill="url(#spark-fill)" />

        {/* Line — 2px weight */}
        <polyline
          points={points}
          fill="none"
          stroke="var(--color-accent, #6ee7b7)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Invisible hit targets per day */}
        {days.map((d, i) => (
          <rect
            key={i}
            x={xScale(i) - plotW / days.length / 2}
            y={PAD.top}
            width={plotW / days.length}
            height={plotH}
            fill="transparent"
            onMouseEnter={() =>
              setTooltip({ x: xScale(i), y: yScale(d.count), label: d.date, count: d.count })
            }
            className="cursor-crosshair"
          />
        ))}

        {/* Hover dot — ≥8px marker */}
        {tooltip && (
          <>
            <line
              x1={tooltip.x}
              x2={tooltip.x}
              y1={PAD.top}
              y2={PAD.top + plotH}
              stroke="currentColor"
              strokeOpacity={0.15}
              strokeWidth={1}
              className="text-text"
            />
            <circle
              cx={tooltip.x}
              cy={tooltip.y}
              r={4}
              fill="var(--color-accent, #6ee7b7)"
              stroke="var(--color-base, #0d1117)"
              strokeWidth={2}
            />
          </>
        )}
      </svg>

      {/* Tooltip */}
      {tooltip && tooltip.count > 0 && (
        <div
          className="absolute -translate-x-1/2 pointer-events-none"
          style={{
            left: `${(tooltip.x / W) * 100}%`,
            top: 0,
            transform: 'translateX(-50%) translateY(-110%)',
          }}
        >
          <div className="glass text-xs px-2.5 py-1.5 rounded-lg whitespace-nowrap border border-border-subtle">
            <span className="text-text-dim">{fmtDate(tooltip.label)}</span>
            <span className="ml-2 font-medium text-accent">{tooltip.count} match{tooltip.count !== 1 ? 'es' : ''}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Top jobs table ───────────────────────────────────────────────────────────

function TopJobsTable({ jobs, locale }: { jobs: TopJob[]; locale: string }) {
  if (jobs.length === 0) return <EmptyState message="No jobs with matches yet." />;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b border-border-subtle">
            {['Job', 'Company', 'Matches', 'Avg Score', 'Elite (≥90)'].map((h) => (
              <th
                key={h}
                className="text-left pb-2 pr-4 text-[10px] text-text-dim uppercase tracking-widest font-normal"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {jobs.map((j) => (
            <tr
              key={j.id}
              className="border-b border-border-subtle/50 hover:bg-surface-raised/40 transition-colors"
            >
              <td className="py-3 pr-4">
                <a
                  href={`/${locale}/agency/jobs/${j.id}/edit`}
                  className="text-text hover:text-accent transition-colors truncate max-w-[180px] block"
                >
                  {j.title}
                </a>
              </td>
              <td className="py-3 pr-4 text-text-dim truncate max-w-[140px]">{j.company}</td>
              <td className="py-3 pr-4 tabular-nums text-text">{j.matchCount}</td>
              <td className="py-3 pr-4">
                <span
                  className={`tabular-nums font-medium ${
                    j.avgScore >= 80
                      ? 'text-accent'
                      : j.avgScore >= 65
                      ? 'text-text'
                      : 'text-text-dim'
                  }`}
                >
                  {j.matchCount > 0 ? `${j.avgScore}%` : '—'}
                </span>
              </td>
              <td className="py-3 tabular-nums">
                <span
                  className={j.eliteCount > 0 ? 'text-[#4ade80] font-medium' : 'text-text-dim'}
                >
                  {j.eliteCount > 0 ? j.eliteCount : '—'}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center h-20">
      <p className="text-xs text-text-dim">{message}</p>
    </div>
  );
}

function ChartCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="glass rounded-2xl p-6">
      <p className="text-xs text-text-dim uppercase tracking-widest mb-5">{title}</p>
      {children}
    </div>
  );
}

function fmtDate(iso: string) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export function AgencyAnalytics({ agency, data, locale }: Props) {
  const { kpis, scoreDistribution, funnel, topJobs, matchesByDay } = data;
  const isEmpty = kpis.totalMatches === 0 && kpis.activeJobs === 0;

  return (
    <div className="max-w-[1100px] mx-auto px-6 pt-28 pb-20">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <a
            href={`/${locale}/agency`}
            className="text-xs text-text-dim hover:text-text-muted transition-colors"
          >
            ← Dashboard
          </a>
          <h1 className="font-display text-3xl font-normal tracking-tight mt-2">Analytics</h1>
          <p className="text-sm text-text-muted mt-0.5">{agency.name}</p>
        </div>
      </div>

      {isEmpty ? (
        <div className="glass rounded-2xl p-16 text-center">
          <div className="text-5xl mb-5">📊</div>
          <h2 className="font-display text-2xl font-normal mb-3">No data yet</h2>
          <p className="text-text-muted text-sm max-w-sm mx-auto">
            Post your first job and let candidates apply. Analytics will appear once matches are
            generated by the AI.
          </p>
          <a
            href={`/${locale}/agency/jobs/new`}
            className="inline-block mt-6 px-6 py-2.5 rounded-xl bg-accent text-base-dark text-sm font-medium hover:bg-accent-hover transition-all"
          >
            Post your first job →
          </a>
        </div>
      ) : (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
            <KpiTile label="Active Jobs" value={kpis.activeJobs} accent />
            <KpiTile label="Total Matches" value={kpis.totalMatches} />
            <KpiTile
              label="Elite (≥90%)"
              value={kpis.eliteMatches}
              sub={kpis.totalMatches > 0 ? `${Math.round((kpis.eliteMatches / kpis.totalMatches) * 100)}% of matches` : undefined}
              accent={kpis.eliteMatches > 0}
            />
            <KpiTile
              label="Avg Score"
              value={kpis.totalMatches > 0 ? `${kpis.avgScore}%` : '—'}
              accent={kpis.avgScore >= 75}
            />
            <KpiTile label="Hired" value={kpis.hired} />
            <KpiTile
              label="Conversion"
              value={kpis.hired > 0 ? `${kpis.conversionRate}%` : '—'}
              sub="matches → hired"
            />
          </div>

          {/* Row 1: Score distribution + Funnel */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
            <ChartCard title="Score Distribution">
              <ScoreDistributionChart buckets={scoreDistribution} />
            </ChartCard>
            <ChartCard title="Application Funnel">
              <FunnelChart stages={funnel} />
            </ChartCard>
          </div>

          {/* Row 2: Sparkline (full width) */}
          <div className="mb-5">
            <ChartCard title="Matches — last 30 days">
              <SparklineChart days={matchesByDay} />
            </ChartCard>
          </div>

          {/* Row 3: Top jobs table (full width) */}
          <ChartCard title="Top Jobs by Match Volume">
            <TopJobsTable jobs={topJobs} locale={locale} />
          </ChartCard>
        </>
      )}
    </div>
  );
}

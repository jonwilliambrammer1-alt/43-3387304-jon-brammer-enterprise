import React, { useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  MessageSquare,
  RefreshCw,
  AlertTriangle,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { DocumentRecord, RoadmapStep } from '../types';

interface CompliancePlanViewProps {
  doc: DocumentRecord;
  completedIds: Record<string, boolean>;
  onToggleStep: (stepId: string) => void;
  onRegenerateRoadmap: (focusArea: string) => Promise<void>;
  isRegenerating: boolean;
  roadmapError: string | null;
  onAskAboutStep: (step: RoadmapStep) => void;
}

export const CompliancePlanView: React.FC<CompliancePlanViewProps> = ({
  doc,
  completedIds,
  onToggleStep,
  onRegenerateRoadmap,
  isRegenerating,
  roadmapError,
  onAskAboutStep,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'high' | 'medium' | 'standard'>('all');
  const [sortBy, setSortBy] = useState<'step' | 'priority' | 'pending-first'>('step');
  const [focusArea, setFocusArea] = useState('');

  const steps = doc.roadmap;
  const completedCount = steps.filter((s) => Boolean(completedIds[s.id])).length;

  const filteredSteps = useMemo(() => {
    const priorityRank = { high: 3, medium: 2, standard: 1 };
    const filtered = steps.filter((step) => {
      const done = Boolean(completedIds[step.id]);
      if (filter === 'pending' && done) return false;
      if (filter === 'completed' && !done) return false;
      if (priorityFilter !== 'all' && step.priority !== priorityFilter) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = priorityRank[b.priority] - priorityRank[a.priority];
        return diff !== 0 ? diff : a.stepNumber - b.stepNumber;
      }
      if (sortBy === 'pending-first') {
        const aDone = completedIds[a.id] ? 1 : 0;
        const bDone = completedIds[b.id] ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const diff = priorityRank[b.priority] - priorityRank[a.priority];
        return diff !== 0 ? diff : a.stepNumber - b.stepNumber;
      }
      return a.stepNumber - b.stepNumber;
    });
  }, [steps, completedIds, filter, priorityFilter, sortBy]);

  const handleRegenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRegenerateRoadmap(focusArea.trim());
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-6 space-y-6">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Action Roadmap</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {completedCount}/{steps.length} completed
              </span>
              <span aria-hidden="true">·</span>
              <span>{doc.analysis.entityName}</span>
            </div>
            <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
              Compliance &amp; Filing Schedule
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Step-by-step requirements derived from {doc.analysis.noticeCode} ({doc.analysis.noticeDate}).
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1 self-start sm:self-auto">
            {(['all', 'pending', 'completed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(
              [
                { id: 'all', label: 'All Priorities' },
                { id: 'high', label: 'High Priority' },
                { id: 'medium', label: 'Scheduled' },
                { id: 'standard', label: 'Baseline' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPriorityFilter(item.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  priorityFilter === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="roadmap-sort" className="text-xs font-medium text-slate-500">
              Sort:
            </label>
            <select
              id="roadmap-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'step' | 'priority' | 'pending-first')}
              aria-label="Sort compliance roadmap steps"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none"
            >
              <option value="step">Step Sequence</option>
              <option value="priority">Priority (High first)</option>
              <option value="pending-first">Pending Deadlines First</option>
            </select>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleRegenerate}
        className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={focusArea}
          onChange={(e) => setFocusArea(e.target.value)}
          placeholder="Optional focus (e.g., Texas 501(c)(3) setup, Section 115 government status, Form 1023-EZ)"
          aria-label="Optional compliance focus area"
          className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={isRegenerating}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {isRegenerating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{isRegenerating ? 'Generating...' : 'Regenerate Plan'}</span>
        </button>
      </form>

      {roadmapError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{roadmapError}</span>
        </div>
      )}

      {filteredSteps.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-900">
            No roadmap deadlines match your active filters.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Clear the status or priority filters above, or regenerate the compliance roadmap for this PDF.
          </p>
          {(filter !== 'all' || priorityFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setPriorityFilter('all');
              }}
              className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {filteredSteps.map((step) => {
            const isDone = Boolean(completedIds[step.id]);
            const priorityMeta =
              step.priority === 'high'
                ? { label: 'High priority', textClass: 'text-red-700', Icon: AlertTriangle }
                : step.priority === 'medium'
                ? { label: 'Scheduled priority', textClass: 'text-amber-700', Icon: Clock }
                : { label: 'Standard baseline', textClass: 'text-emerald-700', Icon: ShieldCheck };

            return (
              <div
                key={step.id}
                className={`p-5 transition-colors ${isDone ? 'bg-slate-50/70' : 'bg-white'}`}
              >
                <div className="flex items-start gap-4">
                  <button
                    type="button"
                    onClick={() => onToggleStep(step.id)}
                    aria-label={isDone ? `Mark ${step.title} incomplete` : `Mark ${step.title} complete`}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      isDone
                        ? 'border-blue-700 bg-blue-700 text-white'
                        : 'border-slate-300 bg-white hover:border-slate-400'
                    }`}
                  >
                    {isDone && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  </button>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono tabular-nums font-medium text-slate-700">
                          0{step.stepNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{step.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`inline-flex items-center gap-1 font-medium ${priorityMeta.textClass}`}>
                          <priorityMeta.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{priorityMeta.label}</span>
                        </span>
                      </div>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {step.timingWindow}
                      </span>
                    </div>

                    <h3
                      className={`font-display text-base font-semibold ${
                        isDone ? 'line-through text-slate-400' : 'text-slate-900'
                      }`}
                    >
                      {step.title}
                    </h3>

                    <p className="text-sm leading-relaxed text-slate-600">{step.actionSummary}</p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="text-xs text-slate-500">
                        <span className="font-medium text-slate-700">Reference:</span>{' '}
                        <span className="font-mono text-slate-700">{step.formOrReference}</span>
                        <span className="mx-2 text-slate-300" aria-hidden="true">
                          |
                        </span>
                        <span>{step.verificationCriteria}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onAskAboutStep(step)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-blue-700 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ask AI</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

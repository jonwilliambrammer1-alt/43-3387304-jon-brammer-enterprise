import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  FileText,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CorpusDomain, CorpusItem } from '../types';

interface CredentialLedgerViewProps {
  items: CorpusItem[];
  initialIssuerFilter?: string;
  initialStatusFilter?: string;
  initialDomainFilter?: CorpusDomain | 'all';
  onOpenPdf: (fileName: string, pageNumber?: number) => void;
  onAskAboutItem: (item: CorpusItem) => void;
}

type CompliancePriority = 'critical' | 'high' | 'standard';
type PriorityFilter = 'all' | 'critical-high' | 'critical' | 'high' | 'standard';
type SortField = 'priority' | 'date' | 'title' | 'issuer' | 'hours' | 'status';
type SortDirection = 'asc' | 'desc';

interface ItemComplianceMeta {
  priority: CompliancePriority;
  priorityRank: number;
  priorityLabel: string;
  hasDeadline: boolean;
  deadlineNote: string | null;
}

function getItemComplianceMeta(item: CorpusItem): ItemComplianceMeta {
  if (item.status === 'Active Notice') {
    return {
      priority: 'critical',
      priorityRank: 3,
      priorityLabel: 'Critical',
      hasDeadline: true,
      deadlineNote: 'Deadline: Exemption filing & Form 990 3-yr clock (Dec 09, 2026)',
    };
  }
  if (item.issuer === 'IRS') {
    return {
      priority: 'high',
      priorityRank: 2,
      priorityLabel: 'High',
      hasDeadline: true,
      deadlineNote: item.id.includes('exm')
        ? 'Official IRS tax-exemption form — ready to review, fill & file'
        : 'Fillable IRS federal tax extension PDF — ready to fill & file',
    };
  }
  if (item.status === 'Needs Improvement') {
    return {
      priority: 'high',
      priorityRank: 2,
      priorityLabel: 'High',
      hasDeadline: true,
      deadlineNote: 'Action required: Complete remediation module',
    };
  }
  if (
    item.status === 'Indexed' ||
    item.domain === 'Entity & Tax Compliance' ||
    item.domain === 'Emergency & Command' ||
    item.domain === 'Legal & Law'
  ) {
    return {
      priority: 'high',
      priorityRank: 2,
      priorityLabel: 'High',
      hasDeadline: item.status === 'Indexed' || item.domain === 'Entity & Tax Compliance',
      deadlineNote:
        item.status === 'Indexed'
          ? 'Uploaded compliance record — verify filing obligations'
          : null,
    };
  }
  return {
    priority: 'standard',
    priorityRank: 1,
    priorityLabel: 'Standard',
    hasDeadline: false,
    deadlineNote: null,
  };
}

const STATUS_RANK: Record<CorpusItem['status'], number> = {
  'Active Notice': 4,
  'Needs Improvement': 3,
  Indexed: 2,
  Passed: 1,
};

export const CredentialLedgerView: React.FC<CredentialLedgerViewProps> = ({
  items,
  initialIssuerFilter = 'all',
  initialStatusFilter = 'all',
  initialDomainFilter = 'all',
  onOpenPdf,
  onAskAboutItem,
}) => {
  const [query, setQuery] = useState('');
  const [issuerFilter, setIssuerFilter] = useState<string>(initialIssuerFilter);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatusFilter);
  const [domainFilter, setDomainFilter] = useState<string>(initialDomainFilter);
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [deadlinesOnly, setDeadlinesOnly] = useState<boolean>(false);
  const [sortField, setSortField] = useState<SortField>('priority');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const enrichedItems = useMemo(
    () => items.map((item) => ({ item, meta: getItemComplianceMeta(item) })),
    [items]
  );

  const counts = useMemo(() => {
    let critical = 0;
    let high = 0;
    let deadlines = 0;
    for (const entry of enrichedItems) {
      if (entry.meta.priority === 'critical') critical += 1;
      if (entry.meta.priority === 'high') high += 1;
      if (entry.meta.hasDeadline) deadlines += 1;
    }
    return { critical, high, criticalHigh: critical + high, deadlines };
  }, [enrichedItems]);

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();

    const filtered = enrichedItems.filter(({ item, meta }) => {
      if (issuerFilter !== 'all' && item.issuer !== issuerFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (domainFilter !== 'all' && item.domain !== domainFilter) return false;

      if (priorityFilter === 'critical' && meta.priority !== 'critical') return false;
      if (priorityFilter === 'high' && meta.priority !== 'high') return false;
      if (priorityFilter === 'standard' && meta.priority !== 'standard') return false;
      if (
        priorityFilter === 'critical-high' &&
        meta.priority !== 'critical' &&
        meta.priority !== 'high'
      ) {
        return false;
      }

      if (deadlinesOnly && !meta.hasDeadline) return false;

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.issuer.toLowerCase().includes(q) ||
        item.domain.toLowerCase().includes(q) ||
        meta.priorityLabel.toLowerCase().includes(q) ||
        (meta.deadlineNote && meta.deadlineNote.toLowerCase().includes(q)) ||
        (item.code && item.code.toLowerCase().includes(q)) ||
        item.summary.toLowerCase().includes(q)
      );
    });

    const dir = sortDirection === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'priority':
          cmp = a.meta.priorityRank - b.meta.priorityRank;
          if (cmp === 0) cmp = STATUS_RANK[a.item.status] - STATUS_RANK[b.item.status];
          if (cmp === 0) cmp = a.item.sortDate.localeCompare(b.item.sortDate);
          break;
        case 'date':
          cmp = a.item.sortDate.localeCompare(b.item.sortDate);
          break;
        case 'title':
          cmp = a.item.title.localeCompare(b.item.title);
          break;
        case 'issuer':
          cmp = a.item.issuer.localeCompare(b.item.issuer);
          if (cmp === 0) cmp = a.item.title.localeCompare(b.item.title);
          break;
        case 'hours':
          cmp = a.item.clockHours - b.item.clockHours;
          break;
        case 'status':
          cmp = STATUS_RANK[a.item.status] - STATUS_RANK[b.item.status];
          break;
      }
      if (cmp === 0) {
        return a.item.title.localeCompare(b.item.title);
      }
      return cmp * dir;
    });
  }, [
    enrichedItems,
    query,
    issuerFilter,
    statusFilter,
    domainFilter,
    priorityFilter,
    deadlinesOnly,
    sortField,
    sortDirection,
  ]);

  const filteredHours = filteredAndSorted.reduce((sum, { item }) => sum + item.clockHours, 0);
  const filteredCeus = filteredAndSorted.reduce((sum, { item }) => sum + item.ceus, 0);

  const hasActiveFilters =
    query.trim() !== '' ||
    issuerFilter !== 'all' ||
    statusFilter !== 'all' ||
    domainFilter !== 'all' ||
    priorityFilter !== 'all' ||
    deadlinesOnly;

  const resetAllFilters = () => {
    setQuery('');
    setIssuerFilter('all');
    setStatusFilter('all');
    setDomainFilter('all');
    setPriorityFilter('all');
    setDeadlinesOnly(false);
    setSortField('priority');
    setSortDirection('desc');
  };

  const handleHeaderSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(
        field === 'title' || field === 'issuer' ? 'asc' : 'desc'
      );
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 text-slate-400" aria-hidden="true" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-blue-700" aria-hidden="true" />
    ) : (
      <ArrowDown className="h-3 w-3 text-blue-700" aria-hidden="true" />
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-6 space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Unified Record Ledger</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {filteredAndSorted.length} of {items.length} shown
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {filteredHours.toFixed(2)} hrs / {filteredCeus.toFixed(2)} CEUs
            </span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-900">
            IRS Notices &amp; Compliance Record Ledger
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Filter, sort, and isolate critical IRS deadlines, active notices, and high-priority compliance records.
          </p>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 sm:self-auto"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Filters</span>
          </button>
        )}
      </div>

      {/* Filters, Quick Isolation & Sorting Controls */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4">
        {/* Quick Compliance Isolation Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="me-1 text-xs font-medium text-slate-500 whitespace-nowrap">
              Quick Isolate:
            </span>
            <button
              type="button"
              onClick={() => {
                setPriorityFilter('all');
                setDeadlinesOnly(false);
                setIssuerFilter('all');
                setStatusFilter('all');
              }}
              aria-pressed={
                priorityFilter === 'all' &&
                !deadlinesOnly &&
                issuerFilter === 'all' &&
                statusFilter === 'all'
              }
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                priorityFilter === 'all' &&
                !deadlinesOnly &&
                issuerFilter === 'all' &&
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              All Records ({items.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setDeadlinesOnly((prev) => !prev);
                setSortField('priority');
                setSortDirection('desc');
              }}
              aria-pressed={deadlinesOnly}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                deadlinesOnly
                  ? 'bg-red-700 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>Critical Deadlines ({counts.deadlines})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPriorityFilter((prev) =>
                  prev === 'critical-high' ? 'all' : 'critical-high'
                );
                setSortField('priority');
                setSortDirection('desc');
              }}
              aria-pressed={priorityFilter === 'critical-high'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                priorityFilter === 'critical-high'
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
              <span>High &amp; Critical Priority ({counts.criticalHigh})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIssuerFilter((prev) => (prev === 'IRS' ? 'all' : 'IRS'));
                setSortField('date');
                setSortDirection('desc');
              }}
              aria-pressed={issuerFilter === 'IRS'}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                issuerFilter === 'IRS'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              IRS Notices Only
            </button>
          </div>

          {/* Sort Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <label htmlFor="ledger-sort-field" className="text-xs font-medium text-slate-500">
              Sort:
            </label>
            <select
              id="ledger-sort-field"
              value={sortField}
              onChange={(e) => setSortField(e.target.value as SortField)}
              aria-label="Sort ledger records by"
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
            >
              <option value="priority">Compliance Priority</option>
              <option value="date">Notice / Issue Date</option>
              <option value="status">Record Status</option>
              <option value="title">Title (A–Z)</option>
              <option value="issuer">Issuer</option>
              <option value="hours">Clock Hours</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              aria-label={`Toggle sort direction, currently ${sortDirection === 'asc' ? 'ascending' : 'descending'}`}
              title={sortDirection === 'asc' ? 'Ascending' : 'Descending'}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              {sortDirection === 'asc' ? (
                <ArrowUp className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              ) : (
                <ArrowDown className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
              )}
              <span>{sortDirection === 'asc' ? 'Asc' : 'Desc'}</span>
            </button>
          </div>
        </div>

        {/* Search, Domain & Priority Selectors */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search EIN, notice code, deadline, title, or keyword..."
              aria-label="Search merged ledger"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pe-3 ps-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as PriorityFilter)}
            aria-label="Filter by compliance priority"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
          >
            <option value="all">All Priorities</option>
            <option value="critical-high">Critical &amp; High Only</option>
            <option value="critical">Critical ({counts.critical})</option>
            <option value="high">High ({counts.high})</option>
            <option value="standard">Standard</option>
          </select>

          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            aria-label="Filter by domain"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
          >
            <option value="all">All Domains</option>
            <option value="Entity & Tax Compliance">Entity &amp; Tax Compliance</option>
            <option value="Technology & AI">Technology &amp; AI</option>
            <option value="Emergency & Command">Emergency &amp; Command</option>
            <option value="Leadership & Governance">Leadership &amp; Governance</option>
            <option value="Safety & Corrections">Safety &amp; Corrections</option>
            <option value="Legal & Law">Legal &amp; Law</option>
            <option value="Communication & Media">Communication &amp; Media</option>
          </select>
        </div>

        {/* Issuer & Status Segmented Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['all', 'IRS', 'Edovo', 'CypherWorx', 'Uploaded'] as const).map((iss) => (
              <button
                key={iss}
                type="button"
                onClick={() => setIssuerFilter(iss)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  issuerFilter === iss
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {iss === 'all' ? 'All Issuers' : iss}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
            {(['all', 'Active Notice', 'Needs Improvement', 'Passed', 'Indexed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    statusFilter === st
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'all' ? 'All Statuses' : st}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      {/* High-Density Sortable Ledger Table */}
      {filteredAndSorted.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-900">No records match your filters.</p>
          <p className="mt-1 text-xs text-slate-500">
            Clear active priority, deadline, or issuer filters to view all {items.length} records.
          </p>
          <button
            type="button"
            onClick={resetAllFilters}
            className="mt-3 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[780px] border-collapse text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('title')}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Record / Course Title</span>
                    {renderSortIcon('title')}
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('issuer')}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Issuer &amp; Code</span>
                    {renderSortIcon('issuer')}
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('date')}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Date</span>
                    {renderSortIcon('date')}
                  </button>
                </th>
                <th className="px-4 py-2.5 text-end">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('hours')}
                    className="inline-flex items-center justify-end gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Hrs / CEUs</span>
                    {renderSortIcon('hours')}
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('priority')}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Priority</span>
                    {renderSortIcon('priority')}
                  </button>
                </th>
                <th className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => handleHeaderSort('status')}
                    className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    <span>Status</span>
                    {renderSortIcon('status')}
                  </button>
                </th>
                <th className="px-4 py-2.5 text-end">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredAndSorted.map(({ item, meta }) => {
                const statusMeta =
                  item.status === 'Passed'
                    ? { color: 'text-emerald-700', Icon: CheckCircle2 }
                    : item.status === 'Needs Improvement'
                    ? { color: 'text-amber-700', Icon: AlertTriangle }
                    : { color: 'text-blue-700', Icon: ShieldCheck };

                const priorityMeta =
                  meta.priority === 'critical'
                    ? { color: 'text-red-700', Icon: ShieldAlert }
                    : meta.priority === 'high'
                    ? { color: 'text-amber-700', Icon: AlertTriangle }
                    : { color: 'text-slate-600', Icon: ShieldCheck };

                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{item.title}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {item.domain}
                        {item.pageNumber ? ` · Page ${item.pageNumber}` : ''}
                      </div>
                      {meta.deadlineNote && (
                        <div className="mt-0.5 flex items-center gap-1 text-xs font-medium text-red-700">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{meta.deadlineNote}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <div>{item.issuer}</div>
                      {item.code && (
                        <div className="font-mono text-[11px] text-slate-500">{item.code}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {item.date}
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {item.clockHours > 0
                        ? `${item.clockHours.toFixed(2)}h / ${item.ceus.toFixed(2)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${priorityMeta.color}`}
                      >
                        <priorityMeta.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{meta.priorityLabel}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${statusMeta.color}`}
                      >
                        <statusMeta.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{item.status}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenPdf(item.fileName, item.pageNumber)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAskAboutItem(item)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-700"
                        >
                          <MessageSquare className="h-3 w-3" aria-hidden="true" />
                          <span>Ask AI</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

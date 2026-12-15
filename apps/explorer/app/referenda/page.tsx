'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Gavel,
  ChevronRight,
  Building2,
  ArrowRight,
  Vote,
  Lock,
  Search,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import {
  LazyTableRow,
  ExplorerPaginationToolbar,
} from '@/components/ui/PaginationAndLazyRow';
import { formatReferendumDocketId } from '@/lib/privacy/charterAnonymizer';
import type { IndexedReferendum } from '@/lib/indexer/explorerGraphql';

export default function ReferendaDirectoryPage() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [searchInput, setSearchInput] = useState(initialQ);
  const [appliedQuery, setAppliedQuery] = useState(initialQ);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [referenda, setReferenda] = useState<IndexedReferendum[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadReferenda = useCallback(
    async (q: string, status: string, page: number, limit: number) => {
      setLoading(true);
      try {
        const url = new URL('/api/explorer/referenda', window.location.origin);
        if (q.trim()) url.searchParams.set('q', q.trim());
        if (status !== 'ALL') url.searchParams.set('status', status);
        url.searchParams.set('page', String(page));
        url.searchParams.set('limit', String(limit));

        const res = await fetch(url.toString());
        if (res.ok) {
          const data = await res.json();
          setReferenda(data.referenda || []);
          setTotalCount(data.totalCount ?? 0);
        }
      } catch {
        // Ignore
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setSearchInput(initialQ);
    setAppliedQuery(initialQ);
    setCurrentPage(1);
  }, [initialQ]);

  useEffect(() => {
    loadReferenda(appliedQuery, statusFilter, currentPage, pageSize);
  }, [appliedQuery, statusFilter, currentPage, pageSize, loadReferenda]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    setAppliedQuery(searchInput);
  };

  const handleReset = () => {
    setSearchInput('');
    setAppliedQuery('');
    setStatusFilter('ALL');
    setCurrentPage(1);
  };

  return (
    <div>
      {/* Breadcrumb */}
      <nav className="breadcrumb-nav" aria-label="Breadcrumb">
        <ol className="breadcrumb-list">
          <li>
            <Link href="/" className="breadcrumb-link">
              Explorer Home
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </li>
          <li>
            <span aria-current="page" className="breadcrumb-current">
              Referenda &amp; Certified Elections
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="referenda-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Gavel className="w-6 h-6" />
              </div>
              <h1 id="referenda-heading" className="text-2xl font-extrabold text-text-primary m-0">
                Referenda Docket &amp; Election Tally Directory
              </h1>
              <span className="badge badge-purple">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Shielded Proposal Titles</span>
              </span>
              <span className="badge badge-blue">pallet_hao_referenda</span>
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-3xl">
              To protect internal association deliberations and special assessment proposals from
              automated web scrapers, referenda are identified publicly by their{' '}
              <strong>On-Chain Docket ID</strong> (e.g.,{' '}
              <code className="font-mono text-brand">AQ-REF-0064-0001</code>) and{' '}
              <strong>32-Byte Docket Verification Hash</strong>. Homeowners and auditors can look up
              a specific referendum by Docket ID, Docket Hash, Charter ID, or exact proposal title.
            </p>
          </div>
        </div>

        {/* Lookup & Status Filter Form */}
        <form
          onSubmit={handleFilterSubmit}
          className="mt-5 pt-5 border-t border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-6">
            <label
              htmlFor="referenda-search-input"
              className="block text-xs font-bold uppercase text-text-secondary mb-1"
            >
              Lookup by Docket ID (AQ-REF-0064-0001), Docket Hash (0x...), or Exact Proposal Title
            </label>
            <input
              id="referenda-search-input"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Enter AQ-REF-0064-0001, AQ-FL-0064, 0x docket hash, or exact proposal title..."
              className="w-full px-3.5 py-2 text-xs font-mono min-h-[40px]"
            />
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="ref-status-filter"
              className="block text-xs font-bold uppercase text-text-secondary mb-1"
            >
              Referendum Status
            </label>
            <select
              id="ref-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2 text-xs min-h-[40px]"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Voting</option>
              <option value="CERTIFIED">Certified Results</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div className="sm:col-span-3 flex items-center gap-2">
            <button type="submit" className="btn btn-primary flex-1 text-xs">
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Lookup ({totalCount})</span>
            </button>
            {(appliedQuery || statusFilter !== 'ALL') && (
              <button
                type="button"
                onClick={handleReset}
                aria-label="Reset filters"
                className="btn btn-secondary text-xs px-3"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Referenda Table + Lazy Loaded Rows + Pagination Toolbar */}
      <div className="data-table-container">
        <table className="data-table" aria-label="Community Referenda Directory">
          <thead>
            <tr>
              <th scope="col">On-Chain Docket ID</th>
              <th scope="col">Docket Classification &amp; Charter</th>
              <th scope="col">Track</th>
              <th scope="col">Status</th>
              <th scope="col">Committed Votes &amp; Tally</th>
              <th scope="col">Created Block</th>
              <th scope="col" style={{ textAlign: 'right' }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-10 text-text-secondary">
                  Loading referenda dockets (Page {currentPage})...
                </td>
              </tr>
            ) : referenda.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-10 text-text-secondary">
                  No referenda matched your lookup. Note: partial title scraping is disabled — enter
                  the full proposal title, Docket ID (e.g.{' '}
                  <code className="font-mono">AQ-REF-0064-0001</code>), or 32-byte Docket Hash.
                </td>
              </tr>
            ) : (
              referenda.map((ref) => {
                const docketId =
                  ref.docketId || formatReferendumDocketId(ref.haoId, ref.referendumId);
                return (
                  <LazyTableRow
                    key={ref.id}
                    rowKey={`docket-${ref.id}`}
                    colSpan={7}
                    estimatedHeightPx={78}
                  >
                    <td className="font-mono font-extrabold text-brand">
                      <Link href={`/referenda/${ref.id}`} className="hover:underline">
                        {docketId}
                      </Link>
                    </td>
                    <td>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/referenda/${ref.id}`}
                          className="font-bold text-text-primary hover:text-brand hover:underline"
                        >
                          {ref.title}
                        </Link>
                        {ref.isAnonymized !== false ? (
                          <span
                            className="badge badge-purple"
                            style={{ fontSize: '0.65rem', padding: '1px 6px' }}
                          >
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Shielded Docket</span>
                          </span>
                        ) : (
                          <span
                            className="badge badge-green"
                            style={{ fontSize: '0.65rem', padding: '1px 6px' }}
                          >
                            <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                            <span>Public Opt-In</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap mt-1">
                        {ref.association && (
                          <Link
                            href={`/registry/${ref.haoId}`}
                            className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1"
                          >
                            <Building2 className="w-3 h-3" aria-hidden="true" />
                            <span>{ref.association.name}</span>
                          </Link>
                        )}
                        {ref.docketHash && (
                          <CopyHashBadge
                            hash={ref.docketHash}
                            prefixLength={8}
                            suffixLength={6}
                            label="Docket Hash"
                          />
                        )}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-purple">Track #{ref.trackId}</span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          ref.status.includes('PASSED')
                            ? 'badge-green'
                            : ref.status.includes('FAILED')
                              ? 'badge-red'
                              : 'badge-blue'
                        }`}
                      >
                        {ref.status}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <Vote className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
                        <span>
                          <strong>{ref.totalVotes}</strong> votes (Aye: {ref.ayesTally} / Nay:{' '}
                          {ref.naysTally})
                        </span>
                      </div>
                    </td>
                    <td className="font-mono text-xs">
                      <Link
                        href={`/blocks/${ref.createdAtBlock}`}
                        className="text-brand font-bold hover:underline"
                      >
                        #{ref.createdAtBlock.toLocaleString()}
                      </Link>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/referenda/${ref.id}`}
                        aria-label={`Inspect ${docketId}`}
                        className="btn btn-secondary text-xs py-1.5 px-3"
                      >
                        <span>Audit Docket</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </LazyTableRow>
                );
              })
            )}
          </tbody>
        </table>

        <ExplorerPaginationToolbar
          idPrefix="referenda"
          currentPage={currentPage}
          pageSize={pageSize}
          totalItems={totalCount}
          itemLabel="referenda dockets"
          loading={loading}
          onPageChange={(page) => setCurrentPage(page)}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
        />
      </div>
    </div>
  );
}

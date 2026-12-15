'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  ChevronRight,
  Search,
  CheckCircle2,
  ArrowRight,
  Scale,
  Lock,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import {
  LazyTableRow,
  ExplorerPaginationToolbar,
} from '@/components/ui/PaginationAndLazyRow';
import { formatCharterId } from '@/lib/privacy/charterAnonymizer';
import type { IndexedAssociation } from '@/lib/indexer/explorerGraphql';

export default function RegistryDirectoryPage() {
  const searchParams = useSearchParams();
  const initialQ = searchParams.get('q') || '';

  const [searchInput, setSearchInput] = useState(initialQ);
  const [appliedQuery, setAppliedQuery] = useState(initialQ);
  const [jurisdiction, setJurisdiction] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const [associations, setAssociations] = useState<IndexedAssociation[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadDirectory = useCallback(
    async (q: string, jur: string, page: number, limit: number) => {
      setLoading(true);
      try {
        const url = new URL('/api/explorer/registry', window.location.origin);
        if (q.trim()) url.searchParams.set('q', q.trim());
        if (jur !== 'ALL') url.searchParams.set('jurisdiction', jur);
        url.searchParams.set('page', String(page));
        url.searchParams.set('limit', String(limit));

        const res = await fetch(url.toString());
        if (res.ok) {
          const data = await res.json();
          setAssociations(data.associations || []);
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
    loadDirectory(appliedQuery, jurisdiction, currentPage, pageSize);
  }, [appliedQuery, jurisdiction, currentPage, pageSize, loadDirectory]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    setAppliedQuery(searchInput);
  };

  const handleReset = () => {
    setSearchInput('');
    setAppliedQuery('');
    setJurisdiction('ALL');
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
              HOA Charter Registry &amp; Track Inspector
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="registry-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Building2 className="w-6 h-6" />
              </div>
              <h1 id="registry-heading" className="text-2xl font-extrabold text-text-primary m-0">
                On-Chain HOA Charter Registry
              </h1>
              <span className="badge badge-purple">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Anonymized by Default</span>
              </span>
              <span className="badge badge-green">
                <Scale className="w-3 h-3" aria-hidden="true" />
                <span>pallet_hao_registry</span>
              </span>
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-3xl">
              To protect residential communities from automated web scrapers, associations are
              identified publicly by their <strong>On-Chain Registry Charter ID</strong> (e.g.,{' '}
              <code className="font-mono text-brand">AQ-FL-0064</code>) and{' '}
              <strong>Charter Verification Hash</strong> unless the board explicitly opts into a
              Public Transparency Badge. Homeowners and auditors can look up their community using
              their Charter ID, CC&amp;R/Bylaws hash, or exact legal association name.
            </p>
          </div>
        </div>

        {/* Search & Jurisdiction Filter Bar */}
        <form
          onSubmit={handleFilterSubmit}
          className="mt-5 pt-5 border-t border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <div className="sm:col-span-6">
            <label
              htmlFor="hoa-search-input"
              className="block text-xs font-bold uppercase text-text-secondary mb-1"
            >
              Lookup by Charter ID (AQ-FL-0064), Charter Hash (0x...), or Exact Legal Name
            </label>
            <input
              id="hoa-search-input"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Enter AQ-FL-0064, 0x charter hash, or exact HOA legal name..."
              className="w-full px-3.5 py-2 text-xs font-mono min-h-[40px]"
            />
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="hoa-jurisdiction-select"
              className="block text-xs font-bold uppercase text-text-secondary mb-1"
            >
              Statutory Jurisdiction
            </label>
            <select
              id="hoa-jurisdiction-select"
              value={jurisdiction}
              onChange={(e) => {
                setJurisdiction(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full px-3.5 py-2 text-xs min-h-[40px]"
            >
              <option value="ALL">All Jurisdictions</option>
              <option value="720">Florida Chapter 720 (HOA)</option>
              <option value="718">Florida Chapter 718 (Condominium)</option>
              <option value="Generic">Generic US Common Interest</option>
            </select>
          </div>

          <div className="sm:col-span-3 flex items-center gap-2">
            <button type="submit" className="btn btn-primary flex-1 text-xs">
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>Lookup ({totalCount})</span>
            </button>
            {(appliedQuery || jurisdiction !== 'ALL') && (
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

      {/* Registered Communities Table + Lazy Loaded Rows + Pagination Toolbar */}
      <div className="data-table-container">
        <table className="data-table" aria-label="Registered Homeowner Association Charters">
          <thead>
            <tr>
              <th scope="col">On-Chain Charter ID</th>
              <th scope="col">Charter Identity &amp; Privacy Mode</th>
              <th scope="col">Jurisdiction</th>
              <th scope="col">Parcels</th>
              <th scope="col">Bylaws &amp; CC&amp;R Hashes</th>
              <th scope="col">Registration Block</th>
              <th scope="col" style={{ textAlign: 'right' }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-10 text-text-secondary">
                  Loading registered association charters (Page {currentPage})...
                </td>
              </tr>
            ) : associations.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-10 text-text-secondary">
                  No association charter matched your lookup. Note: partial name scraping is
                  disabled — enter the full legal name, Charter ID (e.g.{' '}
                  <code className="font-mono">AQ-FL-0064</code>), or 32-byte Charter Hash.
                </td>
              </tr>
            ) : (
              associations.map((assoc) => {
                const charterId =
                  assoc.chainCharterId || formatCharterId(assoc.haoId, assoc.jurisdiction);
                return (
                  <LazyTableRow
                    key={assoc.id}
                    rowKey={`charter-${assoc.id}`}
                    colSpan={7}
                    estimatedHeightPx={78}
                  >
                    <td className="font-mono font-extrabold text-brand">
                      <Link href={`/registry/${assoc.haoId}`} className="hover:underline">
                        {charterId}
                      </Link>
                    </td>
                    <td>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/registry/${assoc.haoId}`}
                          className="font-bold text-text-primary hover:text-brand hover:underline"
                        >
                          {assoc.name}
                        </Link>
                        {assoc.isAnonymized !== false ? (
                          <span
                            className="badge badge-purple"
                            style={{ fontSize: '0.65rem', padding: '1px 6px' }}
                          >
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Shielded Charter</span>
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
                      {assoc.charterHash && (
                        <div className="mt-1">
                          <CopyHashBadge
                            hash={assoc.charterHash}
                            prefixLength={8}
                            suffixLength={6}
                            label="Charter Hash"
                          />
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-blue">{assoc.jurisdiction}</span>
                    </td>
                    <td className="font-bold">{assoc.totalParcels.toLocaleString()}</td>
                    <td>
                      <div className="flex flex-col gap-1">
                        <CopyHashBadge
                          hash={assoc.bylawsHash}
                          prefixLength={8}
                          suffixLength={6}
                          label="Bylaws"
                        />
                        <CopyHashBadge
                          hash={assoc.ccrHash}
                          prefixLength={8}
                          suffixLength={6}
                          label="CC&R"
                        />
                      </div>
                    </td>
                    <td className="font-mono text-xs">
                      {assoc.createdAtBlock > 0 ? (
                        <Link
                          href={`/blocks/${assoc.createdAtBlock}`}
                          className="text-brand font-bold hover:underline"
                        >
                          #{assoc.createdAtBlock.toLocaleString()}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Verified Active</span>
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/registry/${assoc.haoId}`}
                        aria-label={`Inspect ${charterId}`}
                        className="btn btn-secondary text-xs py-1.5 px-3"
                      >
                        <span>Inspect Charter</span>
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
          idPrefix="registry"
          currentPage={currentPage}
          pageSize={pageSize}
          totalItems={totalCount}
          itemLabel="registered charters"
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

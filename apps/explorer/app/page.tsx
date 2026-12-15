'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Blocks,
  FileCheck2,
  Vote,
  Building2,
  Gavel,
  Code2,
  Activity,
  Clock,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';
import { usePolkadotRpc } from '@/lib/rpc/PolkadotRpcContext';
import { UniversalSearchBar } from '@/components/search/UniversalSearchBar';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import { translateChainAction } from '@/lib/translators/civicDecoder';
import type { IndexedStateChangeEvent } from '@/lib/indexer/explorerGraphql';

interface OverviewResponse {
  rpcBestBlock: number;
  totalCommunities: number;
  totalDocumentsAnchored: number;
  totalReferenda: number;
  totalSecretBallots: number;
  totalStateEvents: number;
  recentEvents: IndexedStateChangeEvent[];
}

export default function ExplorerHomePage() {
  const {
    bestBlock,
    finalizedBlock,
    recentBlocks,
    status: rpcStatus,
    specName,
    specVersion,
  } = usePolkadotRpc();

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/explorer/stats?limit=15');
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
      }
    } catch {
      // Fallback to live RPC telemetry
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
    const timer = setInterval(loadStats, 12000);
    return () => clearInterval(timer);
  }, [loadStats]);

  const effectiveBestBlock = bestBlock || overview?.rpcBestBlock || 0;
  const effectiveFinalized = finalizedBlock || effectiveBestBlock;

  return (
    <div>
      {/* Hero Banner with Universal Smart Search */}
      <section className="hero-card hero-card-glow" aria-labelledby="explorer-hero-heading">
        <div className="hero-card-header mb-5">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1
                id="explorer-hero-heading"
                className="text-2xl sm:text-3xl font-extrabold text-text-primary m-0"
              >
                Aequitas Nexus Civic Blockchain Explorer
              </h1>
              <span className="badge badge-green">Zero-Wallet Audit Portal</span>
            </div>
            <p className="text-text-secondary text-sm sm:text-base max-w-3xl m-0">
              Independently audit Florida Chapter 720 &amp; Chapter 718 association governance:
              verify anonymous secret ballot receipts, SHA-256 statutory document hashes,
              14-day notice compliance clocks, and live Substrate block extrinsics.
            </p>
          </div>
        </div>

        <UniversalSearchBar />

        {/* Quick Audit Module Shortcuts */}
        <div className="mt-4 pt-4 border-t border-surface-border flex items-center gap-2 flex-wrap text-xs">
          <span className="font-bold text-text-secondary uppercase tracking-wider mr-1">
            Audit Portals:
          </span>
          <Link
            href="/verify-document"
            className="btn btn-secondary text-xs py-1.5 px-3 min-h-[34px]"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
            <span>Verify Document SHA-256</span>
          </Link>
          <Link
            href="/verify-ballot"
            className="btn btn-secondary text-xs py-1.5 px-3 min-h-[34px]"
          >
            <Vote className="w-3.5 h-3.5 text-purple-700" aria-hidden="true" />
            <span>Verify Anonymous Ballot</span>
          </Link>
          <Link
            href="/registry"
            className="btn btn-secondary text-xs py-1.5 px-3 min-h-[34px]"
          >
            <Building2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
            <span>Browse HOA Registry</span>
          </Link>
          <Link
            href="/referenda"
            className="btn btn-secondary text-xs py-1.5 px-3 min-h-[34px]"
          >
            <Gavel className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            <span>Active Referenda</span>
          </Link>
          <Link
            href="/code-trust"
            className="btn btn-secondary text-xs py-1.5 px-3 min-h-[34px]"
          >
            <Code2 className="w-3.5 h-3.5 text-brand" aria-hidden="true" />
            <span>Verify WASM Runtime</span>
          </Link>
        </div>
      </section>

      {/* Polkadot.js + Civic KPI Telemetry Metric Grid */}
      <section aria-label="Network and Civic Governance Metrics" className="mb-8">
        <div className="metric-grid">
          <div className="metric-card metric-card-blue">
            <div className="metric-card-label">
              <Blocks className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Best Block Height</span>
            </div>
            <div className="metric-card-value font-mono">
              #{effectiveBestBlock.toLocaleString()}
            </div>
            <div className="text-xs text-text-secondary mt-1">
              Finalized: #{effectiveFinalized.toLocaleString()} (6s target)
            </div>
          </div>

          <div className="metric-card metric-card-success">
            <div className="metric-card-label">
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Registered Communities</span>
            </div>
            <div className="metric-card-value">
              {(overview?.totalCommunities ?? 0).toLocaleString()}
            </div>
            <div className="text-xs text-emerald-800 mt-1">
              On-Chain pallet_hao_registry
            </div>
          </div>

          <div className="metric-card metric-card-warning">
            <div className="metric-card-label">
              <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Anchored Document Proofs</span>
            </div>
            <div className="metric-card-value">
              {(overview?.totalDocumentsAnchored ?? 0).toLocaleString()}
            </div>
            <div className="text-xs text-amber-800 mt-1">
              SHA-256 Statutory Fingerprints
            </div>
          </div>

          <div className="metric-card metric-card-purple">
            <div className="metric-card-label">
              <Vote className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Referenda &amp; Secret Ballots</span>
            </div>
            <div className="metric-card-value">
              {(overview?.totalReferenda ?? 0).toLocaleString()}{' '}
              <span className="text-sm font-semibold">
                ({(overview?.totalSecretBallots ?? 0).toLocaleString()} ZK Receipts)
              </span>
            </div>
            <div className="text-xs text-purple-900 mt-1">
              Zero-PII Ballot Commitments
            </div>
          </div>

          <div className="metric-card">
            <div className="metric-card-label">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span>Runtime Spec</span>
            </div>
            <div className="metric-card-value text-lg font-mono">
              {specName} v{specVersion}
            </div>
            <div className="text-xs text-text-secondary mt-1">
              Status: {rpcStatus}
            </div>
          </div>
        </div>
      </section>

      {/* Dual Polkadot.js Explorer Columns: Live Blocks (Left) & Civic Events Feed (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Live Finalized & Best Blocks Stream */}
        <section
          aria-labelledby="recent-blocks-heading"
          className="lg:col-span-5 card p-5 flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-surface-border">
              <div className="flex items-center gap-2">
                <Blocks className="w-5 h-5 text-brand" aria-hidden="true" />
                <h2 id="recent-blocks-heading" className="text-base font-bold m-0">
                  Recent Blocks (Live RPC Stream)
                </h2>
              </div>
              <Link
                href="/blocks"
                className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 min-h-[24px]"
              >
                <span>All Blocks</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>

            {recentBlocks.length === 0 ? (
              <div className="py-10 text-center text-sm text-text-secondary bg-canvas-subtle rounded-xl border border-dashed border-surface-border p-4">
                {effectiveBestBlock > 0 ? (
                  <div>
                    <p className="font-semibold text-text-primary mb-2">
                      Chain Head at Block #{effectiveBestBlock.toLocaleString()}
                    </p>
                    <Link
                      href={`/blocks/${effectiveBestBlock}`}
                      className="btn btn-secondary text-xs"
                    >
                      Inspect Latest Block #{effectiveBestBlock.toLocaleString()}
                    </Link>
                  </div>
                ) : (
                  <p className="m-0">
                    Waiting for live WebSocket block stream from Substrate node...
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentBlocks.slice(0, 8).map((blk) => (
                  <div
                    key={blk.number}
                    className="p-3 rounded-xl border border-surface-border bg-canvas-subtle hover:bg-slate-100 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/blocks/${blk.number}`}
                          className="font-mono font-extrabold text-sm text-brand hover:underline"
                        >
                          #{blk.number.toLocaleString()}
                        </Link>
                        {blk.number <= finalizedBlock && (
                          <span
                            className="badge badge-green"
                            style={{ fontSize: '0.65rem', padding: '1px 6px' }}
                          >
                            Finalized
                          </span>
                        )}
                      </div>
                      <div className="mt-1">
                        <CopyHashBadge
                          hash={blk.hash}
                          prefixLength={10}
                          suffixLength={6}
                          label="Hash"
                        />
                      </div>
                    </div>

                    <Link
                      href={`/blocks/${blk.number}`}
                      aria-label={`Inspect Block ${blk.number}`}
                      className="btn btn-secondary text-xs px-3 py-1.5 min-h-[34px] shrink-0"
                    >
                      Inspect
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Civic-Readable State Transition Feed */}
        <section
          aria-labelledby="civic-feed-heading"
          className="lg:col-span-7 card p-5"
        >
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-surface-border flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-700" aria-hidden="true" />
              <h2 id="civic-feed-heading" className="text-base font-bold m-0">
                Civic-Decoded Extrinsic &amp; Event Feed
              </h2>
            </div>

            <button
              type="button"
              onClick={loadStats}
              disabled={loading}
              aria-label="Refresh Civic Event Feed"
              className="btn btn-secondary text-xs px-3 py-1.5 min-h-[34px]"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>

          {!overview?.recentEvents || overview.recentEvents.length === 0 ? (
            <div className="py-12 text-center text-sm text-text-secondary bg-canvas-subtle rounded-xl border border-dashed border-surface-border p-6">
              <p className="font-semibold text-text-primary mb-1">
                {loading
                  ? 'Loading indexed civic governance events...'
                  : 'No indexed governance events returned yet.'}
              </p>
              <p className="text-xs text-text-secondary m-0">
                You can still inspect live blocks, verify document SHA-256 hashes, or inspect runtime code-trust directly via RPC.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {overview.recentEvents.map((evt) => {
                const decoded = translateChainAction(
                  evt.pallet,
                  evt.eventName,
                  evt.description
                );

                return (
                  <article
                    key={evt.id}
                    className="p-3.5 rounded-xl border border-surface-border bg-surface hover:border-slate-300 transition-all"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`badge ${decoded.badgeClass}`}>
                          {decoded.civicTitle}
                        </span>
                        <span className="font-mono text-xs text-text-secondary">
                          {evt.pallet}.{evt.eventName}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-text-secondary">
                        <Link
                          href={`/blocks/${evt.blockNumber}`}
                          className="font-mono font-bold text-brand hover:underline"
                        >
                          Block #{evt.blockNumber.toLocaleString()}
                        </Link>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {new Date(evt.timestamp).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-text-primary font-medium m-0 mb-2">
                      {decoded.civicSummary}
                    </p>

                    <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                      <div className="flex items-center gap-2 flex-wrap">
                        {evt.association?.name && (
                          <Link
                            href={`/registry/${evt.haoId}`}
                            className="font-semibold text-brand hover:underline"
                          >
                            {evt.association.name} (HOA #{evt.haoId})
                          </Link>
                        )}
                        {evt.extrinsicHash && (
                          <CopyHashBadge
                            hash={evt.extrinsicHash}
                            prefixLength={8}
                            suffixLength={6}
                            label="Tx"
                          />
                        )}
                      </div>

                      {evt.extrinsicHash && (
                        <Link
                          href={`/tx/${encodeURIComponent(evt.extrinsicHash)}`}
                          className="text-xs font-semibold text-brand hover:underline inline-flex items-center gap-1 min-h-[24px]"
                        >
                          <span>Inspect Tx</span>
                          <ArrowRight className="w-3 h-3" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

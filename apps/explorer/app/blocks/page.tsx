'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Blocks,
  ChevronRight,
  Search,
  CheckCircle2,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { usePolkadotRpc, type LiveBlockSummary } from '@/lib/rpc/PolkadotRpcContext';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import { useRouter } from 'next/navigation';

export default function BlocksListPage() {
  const router = useRouter();
  const { api, bestBlock, finalizedBlock, recentBlocks } = usePolkadotRpc();
  const [historicalBlocks, setHistoricalBlocks] = useState<LiveBlockSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [jumpBlockInput, setJumpBlockInput] = useState('');

  // Load up to 15 recent blocks from RPC when page opens if stream buffer is short
  useEffect(() => {
    let cancelled = false;
    async function backfillBlocks() {
      if (!api || !bestBlock) return;
      if (recentBlocks.length >= 12) return;
      setLoadingHistory(true);
      try {
        const fetched: LiveBlockSummary[] = [];
        const start = bestBlock;
        const count = Math.min(15, start + 1);
        for (let i = 0; i < count; i++) {
          const num = start - i;
          if (num < 0) break;
          const bHash = await api.rpc.chain.getBlockHash(num);
          const header = await api.rpc.chain.getHeader(bHash);
          fetched.push({
            number: num,
            hash: bHash.toHex(),
            parentHash: header.parentHash.toHex(),
            stateRoot: header.stateRoot.toHex(),
            extrinsicsRoot: header.extrinsicsRoot.toHex(),
            timestamp: Date.now() - i * 6000,
          });
        }
        if (!cancelled) {
          setHistoricalBlocks(fetched);
        }
      } catch {
        // Ignore backfill errors
      } finally {
        if (!cancelled) setLoadingHistory(false);
      }
    }
    backfillBlocks();
    return () => {
      cancelled = true;
    };
  }, [api, bestBlock, recentBlocks.length]);

  const combinedBlocks = React.useMemo(() => {
    const map = new Map<number, LiveBlockSummary>();
    for (const b of recentBlocks) map.set(b.number, b);
    for (const b of historicalBlocks) {
      if (!map.has(b.number)) map.set(b.number, b);
    }
    return Array.from(map.values()).sort((a, b) => b.number - a.number);
  }, [recentBlocks, historicalBlocks]);

  const handleJump = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = jumpBlockInput.trim();
    if (!clean) return;
    router.push(`/blocks/${encodeURIComponent(clean)}`);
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
              Blocks &amp; Extrinsics
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="blocks-page-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Blocks className="w-6 h-6" />
              </div>
              <h1
                id="blocks-page-heading"
                className="text-2xl font-extrabold text-text-primary m-0"
              >
                Substrate Block &amp; Extrinsic Explorer
              </h1>
              <span className="badge badge-blue">Live WebSocket RPC</span>
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-2xl">
              Real-time block production feed from the Aequitas Nexus Solochain. Inspect any block
              by height or 32-byte hash to verify extrinsics, state roots, and civic events.
            </p>
          </div>

          <form onSubmit={handleJump} className="flex items-center gap-2 w-full sm:w-auto">
            <label htmlFor="jump-block-input" className="sr-only">
              Jump to Block Height or Block Hash
            </label>
            <input
              id="jump-block-input"
              type="text"
              value={jumpBlockInput}
              onChange={(e) => setJumpBlockInput(e.target.value)}
              placeholder="Block # or 0x block hash..."
              className="px-3.5 py-2 text-xs font-mono min-h-[40px] w-full sm:w-64"
            />
            <button type="submit" className="btn btn-primary text-xs shrink-0">
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Go to Block</span>
            </button>
          </form>
        </div>
      </section>

      {/* Blocks Data Table */}
      <div className="data-table-container">
        <table className="data-table" aria-label="Recent Substrate Blocks">
          <thead>
            <tr>
              <th scope="col">Block Height</th>
              <th scope="col">Status</th>
              <th scope="col">Block Hash</th>
              <th scope="col">Parent Hash</th>
              <th scope="col">State Root</th>
              <th scope="col" style={{ textAlign: 'right' }}>
                Action
              </th>
            </tr>
          </thead>
          <tbody>
            {combinedBlocks.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-10 text-text-secondary">
                  {loadingHistory
                    ? 'Querying recent blocks from Substrate WebSocket RPC...'
                    : 'Enter a block number above to inspect block headers and extrinsics.'}
                </td>
              </tr>
            ) : (
              combinedBlocks.map((blk) => {
                const isFinalized = blk.number <= finalizedBlock;
                return (
                  <tr key={blk.number} className="hoverable">
                    <td>
                      <Link
                        href={`/blocks/${blk.number}`}
                        className="font-mono font-extrabold text-brand hover:underline text-sm"
                      >
                        #{blk.number.toLocaleString()}
                      </Link>
                    </td>
                    <td>
                      {isFinalized ? (
                        <span className="badge badge-green">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          <span>Finalized</span>
                        </span>
                      ) : (
                        <span className="badge badge-amber">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          <span>Best</span>
                        </span>
                      )}
                    </td>
                    <td>
                      <CopyHashBadge hash={blk.hash} prefixLength={10} suffixLength={8} />
                    </td>
                    <td>
                      <CopyHashBadge hash={blk.parentHash} prefixLength={8} suffixLength={6} />
                    </td>
                    <td>
                      <CopyHashBadge hash={blk.stateRoot} prefixLength={8} suffixLength={6} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/blocks/${blk.number}`}
                        aria-label={`Inspect Block ${blk.number}`}
                        className="btn btn-secondary text-xs py-1.5 px-3"
                      >
                        <span>Inspect Block</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

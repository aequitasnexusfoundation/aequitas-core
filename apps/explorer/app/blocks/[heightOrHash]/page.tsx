'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Blocks,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Clock,
  FileCode2,
  Activity,
  AlertCircle,
} from 'lucide-react';
import { usePolkadotRpc } from '@/lib/rpc/PolkadotRpcContext';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import { translateChainAction } from '@/lib/translators/civicDecoder';
import type { IndexedStateChangeEvent } from '@/lib/indexer/explorerGraphql';

interface DecodedExtrinsic {
  index: number;
  hash: string;
  section: string;
  method: string;
  signer: string;
  isSigned: boolean;
  argsJson: string;
}

interface DecodedBlockEvent {
  index: number;
  section: string;
  method: string;
  phase: string;
  dataJson: string;
}

export default function SingleBlockDetailPage() {
  const params = useParams();
  const heightOrHash = decodeURIComponent(String(params?.heightOrHash || '')).trim();
  const { api, finalizedBlock } = usePolkadotRpc();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [blockNumber, setBlockNumber] = useState<number | null>(null);
  const [blockHash, setBlockHash] = useState<string>('');
  const [parentHash, setParentHash] = useState<string>('');
  const [stateRoot, setStateRoot] = useState<string>('');
  const [extrinsicsRoot, setExtrinsicsRoot] = useState<string>('');
  const [blockTimestamp, setBlockTimestamp] = useState<number | null>(null);
  const [extrinsics, setExtrinsics] = useState<DecodedExtrinsic[]>([]);
  const [chainEvents, setChainEvents] = useState<DecodedBlockEvent[]>([]);
  const [indexedEvents, setIndexedEvents] = useState<IndexedStateChangeEvent[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function inspectBlock() {
      if (!heightOrHash) return;
      setLoading(true);
      setError(null);

      // 1. Fetch indexed events for numeric block height via BFF in parallel
      if (/^\d+$/.test(heightOrHash)) {
        const num = parseInt(heightOrHash, 10);
        setBlockNumber(num);
        fetch(`/api/explorer/tx?block=${num}`)
          .then((r) => r.json())
          .then((d) => {
            if (!cancelled && d.stateEvents) {
              setIndexedEvents(d.stateEvents);
            }
          })
          .catch(() => {});
      }

      // 2. Direct RPC inspection via @polkadot/api
      if (!api) {
        setLoading(false);
        return;
      }

      try {
        let targetHash = heightOrHash;
        if (/^\d+$/.test(heightOrHash)) {
          const hashObj = await api.rpc.chain.getBlockHash(parseInt(heightOrHash, 10));
          targetHash = hashObj.toHex();
        }

        const signedBlock = await api.rpc.chain.getBlock(targetHash);
        const header = signedBlock.block.header;
        const resolvedNum = header.number.toNumber();

        if (cancelled) return;

        setBlockNumber(resolvedNum);
        setBlockHash(header.hash.toHex());
        setParentHash(header.parentHash.toHex());
        setStateRoot(header.stateRoot.toHex());
        setExtrinsicsRoot(header.extrinsicsRoot.toHex());

        // Decode extrinsics
        let extractedTs: number | null = null;
        const decodedExs: DecodedExtrinsic[] = signedBlock.block.extrinsics.map((ex, idx) => {
          const section = ex.method.section;
          const method = ex.method.method;
          const argsHuman = ex.method.args.map((a) => a.toHuman());

          if (section === 'timestamp' && method === 'set' && ex.method.args[0]) {
            const rawTs = Number(ex.method.args[0].toString());
            if (!isNaN(rawTs) && rawTs > 0) extractedTs = rawTs;
          }

          return {
            index: idx,
            hash: ex.hash.toHex(),
            section,
            method,
            signer: ex.isSigned ? ex.signer.toString() : 'System / Consensus Inherent',
            isSigned: ex.isSigned,
            argsJson: JSON.stringify(argsHuman),
          };
        });
        setExtrinsics(decodedExs);
        setBlockTimestamp(extractedTs);

        // Query system.events at blockHash
        try {
          const apiAt = await api.at(targetHash);
          const rawEvents: any = await apiAt.query.system.events();
          if (!cancelled && Array.isArray(rawEvents)) {
            const mappedEvents: DecodedBlockEvent[] = rawEvents.map((record: any, idx: number) => ({
              index: idx,
              section: record.event.section,
              method: record.event.method,
              phase: record.phase.toString(),
              dataJson: JSON.stringify(record.event.data.toHuman()),
            }));
            setChainEvents(mappedEvents);
          }
        } catch {
          // Pruned state for older blocks; indexed events still available
        }

        // Also fetch indexed events if resolved by block hash
        if (!/^\d+$/.test(heightOrHash)) {
          fetch(`/api/explorer/tx?block=${resolvedNum}`)
            .then((r) => r.json())
            .then((d) => {
              if (!cancelled && d.stateEvents) {
                setIndexedEvents(d.stateEvents);
              }
            })
            .catch(() => {});
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(
            err?.message || 'Could not retrieve block header from Substrate node.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    inspectBlock();
    return () => {
      cancelled = true;
    };
  }, [api, heightOrHash]);

  const isFinalized = blockNumber !== null && finalizedBlock > 0 && blockNumber <= finalizedBlock;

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
            <Link href="/blocks" className="breadcrumb-link">
              Blocks
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </li>
          <li>
            <span aria-current="page" className="breadcrumb-current">
              {blockNumber !== null ? `Block #${blockNumber.toLocaleString()}` : heightOrHash}
            </span>
          </li>
        </ol>
      </nav>

      {/* Block Header Hero Card */}
      <section className="hero-card hero-card-glow" aria-labelledby="single-block-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Blocks className="w-6 h-6" />
              </div>
              <h1
                id="single-block-heading"
                className="text-2xl font-extrabold text-text-primary m-0 font-mono"
              >
                {blockNumber !== null
                  ? `Block #${blockNumber.toLocaleString()}`
                  : `Block ${heightOrHash.slice(0, 14)}...`}
              </h1>
              {isFinalized ? (
                <span className="badge badge-green">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Finalized</span>
                </span>
              ) : (
                <span className="badge badge-amber">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>In Block</span>
                </span>
              )}
            </div>
            {blockTimestamp && (
              <p className="text-sm text-text-secondary m-0">
                Consensus Timestamp: <strong>{new Date(blockTimestamp).toUTCString()}</strong> (
                {new Date(blockTimestamp).toLocaleString()})
              </p>
            )}
          </div>

          {blockNumber !== null && (
            <div className="flex items-center gap-2">
              {blockNumber > 0 && (
                <Link
                  href={`/blocks/${blockNumber - 1}`}
                  className="btn btn-secondary text-xs py-2 px-3"
                  aria-label={`Previous Block ${blockNumber - 1}`}
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  <span>#{blockNumber - 1}</span>
                </Link>
              )}
              <Link
                href={`/blocks/${blockNumber + 1}`}
                className="btn btn-secondary text-xs py-2 px-3"
                aria-label={`Next Block ${blockNumber + 1}`}
              >
                <span>#{blockNumber + 1}</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>

        {/* Cryptographic Block Header Metadata */}
        <div className="mt-6 pt-5 border-t border-surface-border grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="font-bold text-text-secondary uppercase mb-1">Block Hash</div>
            <CopyHashBadge hash={blockHash || heightOrHash} fullWidth />
          </div>
          <div>
            <div className="font-bold text-text-secondary uppercase mb-1">Parent Hash</div>
            <CopyHashBadge hash={parentHash} fullWidth />
          </div>
          <div>
            <div className="font-bold text-text-secondary uppercase mb-1">State Root</div>
            <CopyHashBadge hash={stateRoot} fullWidth />
          </div>
          <div>
            <div className="font-bold text-text-secondary uppercase mb-1">Extrinsics Root</div>
            <CopyHashBadge hash={extrinsicsRoot} fullWidth />
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="card p-4 mb-6 border-red-200 bg-red-50 text-red-800 flex items-center gap-2 text-sm"
        >
          <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Extrinsics in Block */}
      <section aria-labelledby="block-extrinsics-heading" className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <FileCode2 className="w-5 h-5 text-brand" aria-hidden="true" />
          <h2 id="block-extrinsics-heading" className="text-lg font-bold m-0">
            Block Extrinsics ({extrinsics.length})
          </h2>
        </div>

        <div className="data-table-container">
          <table className="data-table" aria-label="Extrinsics included in block">
            <thead>
              <tr>
                <th scope="col">Index</th>
                <th scope="col">Civic Action &amp; Call</th>
                <th scope="col">Extrinsic Hash</th>
                <th scope="col">Signer / Origin</th>
                <th scope="col">Decoded Arguments</th>
              </tr>
            </thead>
            <tbody>
              {extrinsics.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    {loading
                      ? 'Decoding block extrinsics from Substrate node...'
                      : 'No direct RPC extrinsics decoded (see indexed events below).'}
                </td>
                </tr>
              ) : (
                extrinsics.map((ex) => {
                  const civic = translateChainAction(ex.section, ex.method);
                  return (
                    <tr key={ex.index} className="hoverable">
                      <td className="font-mono font-bold text-xs">
                        {blockNumber !== null ? `${blockNumber}-${ex.index}` : ex.index}
                      </td>
                      <td>
                        <div className="flex flex-col gap-1">
                          <span className={`badge ${civic.badgeClass} w-fit`}>
                            {civic.civicTitle}
                          </span>
                          <span className="font-mono text-xs text-text-secondary">
                            {ex.section}.{ex.method}
                          </span>
                        </div>
                      </td>
                      <td>
                        <Link href={`/tx/${encodeURIComponent(ex.hash)}`}>
                          <CopyHashBadge hash={ex.hash} prefixLength={10} suffixLength={6} />
                        </Link>
                      </td>
                      <td className="font-mono text-xs">{ex.signer}</td>
                      <td>
                        <div className="code-digest-box max-w-md truncate">{ex.argsJson}</div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Civic & System Events in Block */}
      <section aria-labelledby="block-events-heading">
        <div className="flex items-center gap-2 mb-3">
          <Activity className="w-5 h-5 text-emerald-700" aria-hidden="true" />
          <h2 id="block-events-heading" className="text-lg font-bold m-0">
            Emitted Events ({chainEvents.length || indexedEvents.length})
          </h2>
        </div>

        <div className="data-table-container">
          <table className="data-table" aria-label="Events emitted in block">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Civic Translation</th>
                <th scope="col">Parameters / Details</th>
              </tr>
            </thead>
            <tbody>
              {chainEvents.length > 0 ? (
                chainEvents.map((ev) => {
                  const civic = translateChainAction(ev.section, ev.method);
                  return (
                    <tr key={ev.index} className="hoverable">
                      <td className="font-mono text-xs font-semibold">
                        {ev.section}.{ev.method}
                      </td>
                      <td>
                        <span className={`badge ${civic.badgeClass}`}>{civic.civicTitle}</span>
                      </td>
                      <td>
                        <div className="code-digest-box max-w-xl">{ev.dataJson}</div>
                      </td>
                    </tr>
                  );
                })
              ) : indexedEvents.length > 0 ? (
                indexedEvents.map((ev) => {
                  const civic = translateChainAction(ev.pallet, ev.eventName, ev.description);
                  return (
                    <tr key={ev.id} className="hoverable">
                      <td className="font-mono text-xs font-semibold">
                        {ev.pallet}.{ev.eventName}
                      </td>
                      <td>
                        <span className={`badge ${civic.badgeClass}`}>{civic.civicTitle}</span>
                      </td>
                      <td className="text-xs">{ev.description}</td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={3} className="text-center py-8 text-text-secondary">
                    No events recorded for this block.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

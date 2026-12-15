'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  FileCode2,
  ChevronRight,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building2,
  ExternalLink,
} from 'lucide-react';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import { translateChainAction } from '@/lib/translators/civicDecoder';
import type {
  IndexedStateChangeEvent,
  IndexedAnchoredRecord,
  IndexedSecretBallot,
  IndexedVoteRecord,
} from '@/lib/indexer/explorerGraphql';

export default function ExtrinsicInspectorPage() {
  const params = useParams();
  const txHash = decodeURIComponent(String(params?.hash || '')).trim();

  const [loading, setLoading] = useState(true);
  const [stateEvents, setStateEvents] = useState<IndexedStateChangeEvent[]>([]);
  const [anchoredRecords, setAnchoredRecords] = useState<IndexedAnchoredRecord[]>([]);
  const [secretBallots, setSecretBallots] = useState<IndexedSecretBallot[]>([]);
  const [publicVotes, setPublicVotes] = useState<IndexedVoteRecord[]>([]);

  useEffect(() => {
    async function loadTx() {
      if (!txHash) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/explorer/tx?hash=${encodeURIComponent(txHash)}`);
        if (res.ok) {
          const data = await res.json();
          setStateEvents(data.stateEvents || []);
          setAnchoredRecords(data.anchoredRecords || []);
          setSecretBallots(data.secretBallots || []);
          setPublicVotes(data.publicVotes || []);
        }
      } catch {
        // Ignore
      } finally {
        setLoading(false);
      }
    }
    loadTx();
  }, [txHash]);

  const primaryEvent = stateEvents[0];
  const blockNumber =
    primaryEvent?.blockNumber ||
    anchoredRecords[0]?.blockNumber ||
    secretBallots[0]?.blockNumber ||
    publicVotes[0]?.blockNumber ||
    null;

  const timestamp =
    primaryEvent?.timestamp ||
    anchoredRecords[0]?.timestamp ||
    secretBallots[0]?.timestamp ||
    publicVotes[0]?.timestamp ||
    null;

  const civicTranslation = primaryEvent
    ? translateChainAction(primaryEvent.pallet, primaryEvent.eventName, primaryEvent.description)
    : anchoredRecords[0]
      ? translateChainAction('HaoAuditRecords', 'RecordAnchored')
      : secretBallots[0]
        ? translateChainAction('HaoReferenda', 'SecretBallotCast')
        : null;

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
              Blocks &amp; Extrinsics
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </li>
          <li>
            <span aria-current="page" className="breadcrumb-current">
              Extrinsic Inspector
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="tx-inspector-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <FileCode2 className="w-6 h-6" />
              </div>
              <h1
                id="tx-inspector-heading"
                className="text-2xl font-extrabold text-text-primary m-0"
              >
                Civic-Decoded Extrinsic Inspector
              </h1>
              {blockNumber !== null && (
                <span className="badge badge-green">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Confirmed in Block #{blockNumber.toLocaleString()}</span>
                </span>
              )}
            </div>
            <p className="text-sm text-text-secondary m-0">
              Plain-English civic translation and cryptographic audit trail for Substrate extrinsic
              hash.
            </p>
          </div>

          {blockNumber !== null && (
            <Link href={`/blocks/${blockNumber}`} className="btn btn-secondary text-xs">
              <span>View Block #{blockNumber.toLocaleString()}</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-surface-border">
          <div className="text-xs font-bold uppercase text-text-secondary mb-1">
            Extrinsic Hash (32-Byte Blake2 / SHA-256)
          </div>
          <CopyHashBadge hash={txHash} fullWidth />
        </div>
      </section>

      {/* Civic Translation Summary Card */}
      {civicTranslation && (
        <section
          aria-labelledby="civic-summary-heading"
          className="card p-6 mb-6 border-emerald-200 bg-emerald-50/50"
        >
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <ShieldCheck className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <h2 id="civic-summary-heading" className="text-base font-extrabold text-emerald-950 m-0">
              Plain-English Civic Translation
            </h2>
            <span className={`badge ${civicTranslation.badgeClass}`}>
              {civicTranslation.civicTitle}
            </span>
            {civicTranslation.statutoryRef && (
              <span className="badge badge-slate">{civicTranslation.statutoryRef}</span>
            )}
          </div>
          <p className="text-sm text-text-primary font-semibold m-0 mb-3">
            {civicTranslation.civicSummary}
          </p>
          <div className="flex items-center gap-4 flex-wrap text-xs text-text-secondary">
            {timestamp && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Timestamp: {new Date(timestamp).toLocaleString()}</span>
              </span>
            )}
            {primaryEvent?.association && (
              <Link
                href={`/registry/${primaryEvent.haoId}`}
                className="inline-flex items-center gap-1 font-bold text-brand hover:underline"
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {primaryEvent.association.name} (HOA #{primaryEvent.haoId})
                </span>
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Detailed State Events Table */}
      <section aria-labelledby="tx-events-heading">
        <h2 id="tx-events-heading" className="text-lg font-bold mb-3">
          Indexed State Transitions &amp; Cryptographic Commitments
        </h2>

        <div className="data-table-container">
          <table className="data-table" aria-label="State events emitted by extrinsic">
            <thead>
              <tr>
                <th scope="col">Block</th>
                <th scope="col">Pallet &amp; Event</th>
                <th scope="col">Description</th>
                <th scope="col">Caller / Submitter</th>
                <th scope="col">Decoded Payload</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    Querying Subsquid indexer for extrinsic records...
                  </td>
                </tr>
              ) : stateEvents.length === 0 &&
                anchoredRecords.length === 0 &&
                secretBallots.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    No indexed events found matching this extrinsic hash. You can also inspect it
                    via the{' '}
                    <Link href="/blocks" className="text-brand font-semibold hover:underline">
                      Block Explorer
                    </Link>{' '}
                    or{' '}
                    <Link
                      href={`/verify-document?hash=${encodeURIComponent(txHash)}`}
                      className="text-brand font-semibold hover:underline"
                    >
                      Document Hash Verifier
                    </Link>
                    .
                  </td>
                </tr>
              ) : (
                stateEvents.map((ev) => (
                  <tr key={ev.id} className="hoverable">
                    <td className="font-mono font-bold">
                      <Link
                        href={`/blocks/${ev.blockNumber}`}
                        className="text-brand hover:underline"
                      >
                        #{ev.blockNumber.toLocaleString()}
                      </Link>
                    </td>
                    <td className="font-mono text-xs font-semibold">
                      {ev.pallet}.{ev.eventName}
                    </td>
                    <td className="text-xs font-medium">{ev.description}</td>
                    <td>
                      <CopyHashBadge hash={ev.caller} prefixLength={8} suffixLength={6} />
                    </td>
                    <td>
                      <div className="code-digest-box max-w-md">
                        {ev.detailsJson || 'Standard Event'}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

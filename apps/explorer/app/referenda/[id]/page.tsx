'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Gavel,
  ChevronRight,
  Lock,
  CheckCircle2,
  Vote,
  Building2,
  KeyRound,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import { formatPpmPercentage } from '@/lib/translators/civicDecoder';
import {
  formatReferendumDocketId,
  computeReferendumDocketHash,
} from '@/lib/privacy/charterAnonymizer';
import type {
  IndexedReferendum,
  IndexedTrackConfig,
  IndexedSecretBallot,
  IndexedVoteRecord,
} from '@/lib/indexer/explorerGraphql';

export default function ReferendumDetailPage() {
  const params = useParams();
  const id = decodeURIComponent(String(params?.id || '')).trim();

  const [loading, setLoading] = useState(true);
  const [referendum, setReferendum] = useState<IndexedReferendum | null>(null);
  const [trackConfig, setTrackConfig] = useState<IndexedTrackConfig | null>(null);
  const [secretBallots, setSecretBallots] = useState<IndexedSecretBallot[]>([]);
  const [publicVotes, setPublicVotes] = useState<IndexedVoteRecord[]>([]);

  // Zero-Knowledge Client-Side Proposal Title Verifier State
  const [verifyTitleInput, setVerifyTitleInput] = useState('');
  const [verifiedLocalTitle, setVerifiedLocalTitle] = useState<string | null>(null);
  const [verifyMismatch, setVerifyMismatch] = useState(false);

  useEffect(() => {
    async function loadDetail() {
      if (!id) return;
      setLoading(true);
      setVerifiedLocalTitle(null);
      setVerifyMismatch(false);
      try {
        const res = await fetch(`/api/explorer/referenda?id=${encodeURIComponent(id)}`);
        if (res.ok) {
          const data = await res.json();
          setReferendum(data.referendum || null);
          setTrackConfig(data.trackConfig || null);
          setSecretBallots(data.secretBallots || []);
          setPublicVotes(data.publicVotes || []);
        }
      } catch {
        // Ignore
      } finally {
        setLoading(false);
      }
    }
    loadDetail();
  }, [id]);

  const handleVerifyDocketTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = verifyTitleInput.trim();
    if (!candidate || !referendum?.docketHash) return;

    const computed = await computeReferendumDocketHash(
      referendum.referendumId,
      candidate
    );
    if (computed.toLowerCase() === referendum.docketHash.toLowerCase()) {
      setVerifiedLocalTitle(candidate);
      setVerifyMismatch(false);
    } else {
      setVerifiedLocalTitle(null);
      setVerifyMismatch(true);
    }
  };

  const docketId = referendum
    ? referendum.docketId || formatReferendumDocketId(referendum.haoId, referendum.referendumId)
    : `AQ-REF-${id}`;

  const totalParcels = referendum?.association?.totalParcels || 100;
  const totalVotes = referendum?.totalVotes || 0;
  const turnoutPct = Math.min(
    100,
    Number(((totalVotes / Math.max(1, totalParcels)) * 100).toFixed(1))
  );
  const requiredQuorumPct = trackConfig ? trackConfig.minQuorumPpm / 10000 : 30;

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
            <Link href="/referenda" className="breadcrumb-link">
              Referenda Dockets
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </li>
          <li>
            <span aria-current="page" className="breadcrumb-current">
              {docketId}
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="ref-detail-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Gavel className="w-6 h-6" />
              </div>
              <h1 id="ref-detail-heading" className="text-2xl font-extrabold text-text-primary m-0">
                {verifiedLocalTitle
                  ? `${verifiedLocalTitle} (${docketId})`
                  : referendum?.title || `Docket ${docketId}`}
              </h1>
              {verifiedLocalTitle ? (
                <span className="badge badge-green">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Proposal Title Verified Locally</span>
                </span>
              ) : referendum?.isAnonymized !== false ? (
                <span className="badge badge-purple">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Shielded Referendum Docket</span>
                </span>
              ) : null}
              {referendum && (
                <span
                  className={`badge ${
                    referendum.status.includes('PASSED')
                      ? 'badge-green'
                      : referendum.status.includes('FAILED')
                        ? 'badge-red'
                        : 'badge-blue'
                  }`}
                >
                  {referendum.status}
                </span>
              )}
              {referendum && (
                <span className="badge badge-purple">Track #{referendum.trackId}</span>
              )}
            </div>

            {referendum?.association && (
              <div className="text-sm text-text-secondary flex items-center gap-2 flex-wrap">
                <Building2 className="w-4 h-4 text-brand" aria-hidden="true" />
                <Link
                  href={`/registry/${referendum.haoId}`}
                  className="font-bold text-brand hover:underline"
                >
                  {referendum.association.name}
                </Link>
                <span>•</span>
                <span>
                  Created in Block #{referendum.createdAtBlock.toLocaleString()} (
                  {new Date(referendum.createdAtTimestamp).toLocaleString()})
                </span>
              </div>
            )}
          </div>

          <Link href="/verify-ballot" className="btn btn-primary text-xs">
            <Vote className="w-4 h-4" aria-hidden="true" />
            <span>Verify My Ballot Receipt</span>
          </Link>
        </div>

        {/* Zero-Knowledge Client-Side Proposal Title Verifier */}
        {referendum?.docketHash && (
          <div className="mt-5 p-4 rounded-xl bg-canvas-subtle border border-surface-border">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-text-primary">
                  <KeyRound className="w-4 h-4 text-brand" aria-hidden="true" />
                  <span>Verify Referendum Proposal Title (Client-Side SHA-256 Check)</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap text-xs text-text-secondary">
                  <span>On-Chain Docket Verification Digest:</span>
                  <CopyHashBadge
                    hash={referendum.docketHash}
                    prefixLength={12}
                    suffixLength={8}
                  />
                </div>
              </div>

              <form
                onSubmit={handleVerifyDocketTitle}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 max-w-lg"
              >
                <label htmlFor="verify-docket-title-input" className="sr-only">
                  Enter exact referendum proposal title to verify against {docketId}
                </label>
                <input
                  id="verify-docket-title-input"
                  type="text"
                  value={verifyTitleInput}
                  onChange={(e) => {
                    setVerifyTitleInput(e.target.value);
                    if (verifyMismatch) setVerifyMismatch(false);
                  }}
                  placeholder={`Paste proposal title from your notice packet to verify ${docketId}...`}
                  className="flex-1 px-3 py-2 text-xs min-h-[38px]"
                />
                <button type="submit" className="btn btn-primary text-xs py-2 px-4 min-h-[38px]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Verify Title</span>
                </button>
              </form>
            </div>

            {verifiedLocalTitle && (
              <div
                role="status"
                className="mt-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>
                  100% Cryptographic Match: Proposal <strong>&ldquo;{verifiedLocalTitle}&rdquo;</strong>{' '}
                  corresponds to On-Chain Docket <strong>{docketId}</strong>. (Unlocked locally in
                  your browser session only.)
                </span>
              </div>
            )}

            {verifyMismatch && (
              <div
                role="alert"
                className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" aria-hidden="true" />
                <span>
                  The entered title does not match the SHA-256 Docket Hash for {docketId}. Check the
                  exact proposal title on your official meeting notice or ballot receipt.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Metrics Summary */}
        {referendum && (
          <div className="metric-grid mt-6 pt-5 border-t border-surface-border">
            <div className="metric-card metric-card-blue">
              <div className="metric-card-label">Turnout vs. Statutory Quorum</div>
              <div className="metric-card-value">
                {turnoutPct}%{' '}
                <span className="text-xs font-semibold text-text-secondary">
                  ({totalVotes} / {totalParcels} parcels)
                </span>
              </div>
              <div className="text-xs text-text-secondary mt-1">
                Required Quorum:{' '}
                {trackConfig ? formatPpmPercentage(trackConfig.minQuorumPpm) : `${requiredQuorumPct}%`}
              </div>
            </div>

            <div className="metric-card metric-card-success">
              <div className="metric-card-label">Aye Tally</div>
              <div className="metric-card-value">{referendum.ayesTally}</div>
            </div>

            <div className="metric-card">
              <div className="metric-card-label">Nay Tally</div>
              <div className="metric-card-value">{referendum.naysTally}</div>
            </div>

            <div className="metric-card metric-card-purple">
              <div className="metric-card-label">Anonymous ZK Commitments</div>
              <div className="metric-card-value">{secretBallots.length}</div>
            </div>
          </div>
        )}
      </section>

      {/* Anonymous Secret Ballot Commitments Roll */}
      <section aria-labelledby="ballot-roll-heading" className="mb-8">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-purple-700" aria-hidden="true" />
            <h2 id="ballot-roll-heading" className="text-lg font-bold m-0">
              Anonymous Secret Ballot Commitment Roll ({secretBallots.length})
            </h2>
          </div>
          <span className="badge badge-purple">Zero-PII Nullifier &amp; Commitment Ledger</span>
        </div>

        <div className="data-table-container">
          <table className="data-table" aria-label="Anonymous Secret Ballot Commitments">
            <thead>
              <tr>
                <th scope="col">Block</th>
                <th scope="col">Ballot Nullifier (Anti-Double-Vote)</th>
                <th scope="col">Encrypted Choice Commitment</th>
                <th scope="col">Timestamp</th>
                <th scope="col" style={{ textAlign: 'right' }}>
                  Verify Receipt
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    Loading ballot commitments...
                  </td>
                </tr>
              ) : secretBallots.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    No secret ballot commitments recorded for this referendum.
                  </td>
                </tr>
              ) : (
                secretBallots.map((b) => (
                  <tr key={b.id} className="hoverable">
                    <td className="font-mono font-bold">
                      <Link
                        href={`/blocks/${b.blockNumber}`}
                        className="text-brand hover:underline"
                      >
                        #{b.blockNumber.toLocaleString()}
                      </Link>
                    </td>
                    <td>
                      <CopyHashBadge hash={b.nullifier} prefixLength={12} suffixLength={8} />
                    </td>
                    <td>
                      <CopyHashBadge hash={b.commitment} prefixLength={12} suffixLength={8} />
                    </td>
                    <td className="text-xs">{new Date(b.timestamp).toLocaleString()}</td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/verify-ballot?receipt=${encodeURIComponent(b.nullifier)}`}
                        className="btn btn-secondary text-xs py-1.5 px-3"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>Verify</span>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Public Signed Votes (if any) */}
      {publicVotes.length > 0 && (
        <section aria-labelledby="public-votes-heading">
          <h2 id="public-votes-heading" className="text-lg font-bold mb-3">
            Signed Public Votes ({publicVotes.length})
          </h2>
          <div className="data-table-container">
            <table className="data-table" aria-label="Signed Public Votes">
              <thead>
                <tr>
                  <th scope="col">Block</th>
                  <th scope="col">Voter Account</th>
                  <th scope="col">Vote Direction</th>
                  <th scope="col">Weight</th>
                  <th scope="col">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {publicVotes.map((v) => (
                  <tr key={v.id} className="hoverable">
                    <td className="font-mono font-bold">#{v.blockNumber.toLocaleString()}</td>
                    <td>
                      <CopyHashBadge hash={v.voter} prefixLength={10} suffixLength={8} />
                    </td>
                    <td>
                      <span className={`badge ${v.vote ? 'badge-green' : 'badge-red'}`}>
                        {v.vote ? 'AYE' : 'NAY'}
                      </span>
                    </td>
                    <td className="font-bold">{v.weight}</td>
                    <td className="text-xs">{new Date(v.timestamp).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

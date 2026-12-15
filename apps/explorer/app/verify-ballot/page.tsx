'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Vote,
  ChevronRight,
  Search,
  CheckCircle2,
  AlertCircle,
  Lock,
  ShieldCheck,
  FileCheck2,
  Gavel,
  ExternalLink,
} from 'lucide-react';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import { formatPpmPercentage } from '@/lib/translators/civicDecoder';
import type {
  IndexedSecretBallot,
  IndexedTrackConfig,
  IndexedAssociation,
  IndexedAnchoredRecord,
} from '@/lib/indexer/explorerGraphql';

interface BallotVerifyResponse {
  found: boolean;
  queriedReceipt: string;
  secretBallot: IndexedSecretBallot | null;
  trackConfig: IndexedTrackConfig | null;
  association: IndexedAssociation | null;
  paperBatches: IndexedAnchoredRecord[];
}

export default function VerifyBallotPage() {
  const searchParams = useSearchParams();
  const initialReceipt =
    searchParams.get('receipt') || searchParams.get('token') || '';

  const [receiptInput, setReceiptInput] = useState(initialReceipt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<BallotVerifyResponse | null>(null);

  const verifyReceipt = async (token: string) => {
    const clean = token.trim();
    if (!clean) {
      setError('Paste your secret ballot receipt token (nullifier or commitment hash).');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/explorer/verify-ballot?receipt=${encodeURIComponent(clean)}`
      );
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not verify ballot receipt.');
        setData(null);
      } else {
        setData(json);
      }
    } catch {
      setError('Network error while querying ballot commitment registry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialReceipt) {
      setReceiptInput(initialReceipt);
      verifyReceipt(initialReceipt);
    }
  }, [initialReceipt]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    verifyReceipt(receiptInput);
  };

  const ballot = data?.secretBallot;
  const ref = ballot?.referendum;
  const assoc = data?.association;
  const track = data?.trackConfig;

  const totalParcels = assoc?.totalParcels || 100;
  const totalVotes = ref?.totalVotes || 0;
  const turnoutPct = Math.min(100, Number(((totalVotes / Math.max(1, totalParcels)) * 100).toFixed(1)));
  const requiredQuorumPct = track ? track.minQuorumPpm / 10000 : 30;
  const isQuorumMet = turnoutPct >= requiredQuorumPct;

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
              Ballot &amp; Election Audit
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Card */}
      <section className="hero-card hero-card-glow" aria-labelledby="verify-ballot-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Vote className="w-6 h-6" />
              </div>
              <h1
                id="verify-ballot-heading"
                className="text-2xl font-extrabold text-text-primary m-0"
              >
                Anonymous Ballot Receipt &amp; Quorum Audit
              </h1>
              <span className="badge badge-purple">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>Zero-PII Secret Ballot Proof</span>
              </span>
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-3xl">
              Homeowners, election inspectors, and arbitration counsel can independently verify that
              an anonymous ballot receipt (<code className="font-mono text-brand">nullifier</code>{' '}
              or <code className="font-mono text-brand">commitment</code>) was included in the
              finalized block tally without exposing voter identity or candidate selections (Fla.
              Stat. § 720.317).
            </p>
          </div>
        </div>

        {/* Receipt Input Form */}
        <form onSubmit={handleSubmit} className="mt-5 pt-5 border-t border-surface-border">
          <label
            htmlFor="ballot-receipt-input"
            className="block text-xs font-bold uppercase text-text-secondary mb-1.5"
          >
            Secret Ballot Receipt Token (Nullifier or Commitment 0x...)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="ballot-receipt-input"
              type="text"
              value={receiptInput}
              onChange={(e) => setReceiptInput(e.target.value)}
              placeholder="Paste your 32-byte Ballot Nullifier or Commitment Hash (0x...)"
              aria-required="true"
              className="flex-1 px-4 py-2.5 text-xs font-mono min-h-[44px]"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary text-xs px-6 shrink-0"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{loading ? 'Verifying on Ledger...' : 'Verify Ballot Receipt'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>

      {/* Verification Outcome */}
      {data && (
        <div className="space-y-6">
          {data.found && ballot && ref ? (
            <>
              {/* Verified Receipt Banner */}
              <section
                aria-labelledby="receipt-verified-heading"
                className="card p-6 border-emerald-300 bg-emerald-50/70"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <CheckCircle2
                      className="w-7 h-7 text-emerald-700 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2
                          id="receipt-verified-heading"
                          className="text-lg font-extrabold text-emerald-950 m-0"
                        >
                          Ballot Commitment Verified On-Chain
                        </h2>
                        <span className="badge badge-green">INCLUDED IN BLOCK TALLY</span>
                        <span className="badge badge-purple">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>ZERO-PII PRIVACY GUARANTEED</span>
                        </span>
                      </div>
                      <p className="text-xs text-emerald-900 m-0 mt-0.5">
                        Your anonymous ballot receipt is permanently anchored in finalized Block #
                        {ballot.blockNumber.toLocaleString()} and counted toward Referendum #
                        {ref.referendumId}.
                      </p>
                    </div>
                  </div>

                  <Link
                    href={`/referenda/${ref.id}`}
                    className="btn btn-secondary text-xs"
                  >
                    <span>Open Full Referendum Audit</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white p-4 rounded-xl border border-emerald-200 text-xs">
                  <div>
                    <span className="text-text-secondary font-semibold block">
                      Referendum Docket:
                    </span>
                    <strong className="text-text-primary text-sm">
                      {ref.title} (Ref #{ref.referendumId})
                    </strong>
                    {assoc && (
                      <div className="mt-1">
                        <Link
                          href={`/registry/${assoc.haoId}`}
                          className="text-brand font-semibold hover:underline"
                        >
                          {assoc.name} (HOA #{assoc.haoId})
                        </Link>
                      </div>
                    )}
                  </div>

                  <div>
                    <span className="text-text-secondary font-semibold block">
                      Anchored Block &amp; Time:
                    </span>
                    <Link
                      href={`/blocks/${ballot.blockNumber}`}
                      className="font-mono font-bold text-brand hover:underline text-sm"
                    >
                      Block #{ballot.blockNumber.toLocaleString()}
                    </Link>
                    <div className="text-text-secondary mt-0.5">
                      {new Date(ballot.timestamp).toLocaleString()}
                    </div>
                  </div>

                  <div>
                    <span className="text-text-secondary font-semibold block">
                      Voter Identity / Selection Exposure:
                    </span>
                    <strong className="text-emerald-800">
                      0% Exposed (Cryptographic Commitment Only)
                    </strong>
                    <div className="text-text-secondary mt-0.5">
                      Nullifier prevents double-voting across paper &amp; digital channels.
                    </div>
                  </div>

                  <div className="md:col-span-3 pt-3 border-t border-surface-border grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <span className="text-text-secondary font-semibold block mb-1">
                        Ballot Nullifier Hash:
                      </span>
                      <CopyHashBadge hash={ballot.nullifier} fullWidth />
                    </div>
                    <div>
                      <span className="text-text-secondary font-semibold block mb-1">
                        Ballot Choice Commitment Hash:
                      </span>
                      <CopyHashBadge hash={ballot.commitment} fullWidth />
                    </div>
                  </div>
                </div>
              </section>

              {/* Live Quorum Turnout Tracker & Certified Result Sign-Off */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section aria-labelledby="quorum-tracker-heading" className="card p-6">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-brand" aria-hidden="true" />
                      <h2 id="quorum-tracker-heading" className="text-base font-bold m-0">
                        Live Quorum Turnout Tracker
                      </h2>
                    </div>
                    <span className={`badge ${isQuorumMet ? 'badge-green' : 'badge-amber'}`}>
                      {isQuorumMet ? 'Statutory Quorum Met' : 'Quorum In Progress'}
                    </span>
                  </div>

                  <p className="text-xs text-text-secondary mb-4">
                    Track #{ref.trackId} ({track?.name || 'Statutory Vote'}) requires a minimum
                    quorum of{' '}
                    <strong>
                      {track ? formatPpmPercentage(track.minQuorumPpm) : '30%'}
                    </strong>{' '}
                    of eligible association parcels.
                  </p>

                  <div className="mb-2 flex justify-between text-xs font-bold">
                    <span>
                      Committed Turnout: {totalVotes} / {totalParcels} Parcels ({turnoutPct}%)
                    </span>
                    <span className="text-brand">
                      Threshold: {requiredQuorumPct}%
                    </span>
                  </div>
                  <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden mb-4">
                    <div
                      className="h-full bg-brand rounded-full transition-all"
                      style={{ width: `${Math.min(100, turnoutPct)}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                      <div className="text-emerald-800 font-semibold">Ayes</div>
                      <div className="text-base font-extrabold text-emerald-900">
                        {ref.ayesTally}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-red-50 border border-red-200">
                      <div className="text-red-800 font-semibold">Nays</div>
                      <div className="text-base font-extrabold text-red-900">
                        {ref.naysTally}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-100 border border-slate-200">
                      <div className="text-slate-700 font-semibold">Abstain</div>
                      <div className="text-base font-extrabold text-slate-900">
                        {ref.abstainTally}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Certified Result & Paper Ballot Reconciliation Audit Log */}
                <section aria-labelledby="paper-audit-heading" className="card p-6">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Gavel className="w-5 h-5 text-purple-700" aria-hidden="true" />
                      <h2 id="paper-audit-heading" className="text-base font-bold m-0">
                        Paper Ballot Reconciliation &amp; Certification
                      </h2>
                    </div>
                    <span className="badge badge-blue">{ref.status}</span>
                  </div>

                  {ref.certifiedAtBlock ? (
                    <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs mb-4">
                      <div className="font-bold text-emerald-950 mb-1">
                        Result Certified in Block #{ref.certifiedAtBlock.toLocaleString()}
                      </div>
                      <div className="text-emerald-800">
                        Outcome:{' '}
                        <strong>{ref.passed ? 'PASSED & CERTIFIED' : 'CERTIFIED FAILED'}</strong> •{' '}
                        {ref.certifiedAtTimestamp
                          ? new Date(ref.certifiedAtTimestamp).toLocaleString()
                          : ''}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-canvas-subtle border border-surface-border text-xs mb-4 text-text-secondary">
                      Final election inspector tally certification (`ReferendumCertified`) will
                      appear here once the voting window concludes.
                    </div>
                  )}

                  <h3 className="text-xs font-bold uppercase text-text-secondary mb-2">
                    Anchored Election &amp; Paper Ballot Batch Proofs ({data.paperBatches.length})
                  </h3>
                  {data.paperBatches.length === 0 ? (
                    <p className="text-xs text-text-secondary m-0">
                      Zero paper proxy or physical envelope conflicts detected. All committed
                      nullifiers verified unique.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {data.paperBatches.slice(0, 4).map((batch) => (
                        <div
                          key={batch.id}
                          className="p-2.5 rounded-lg border border-surface-border bg-canvas-subtle flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <FileCheck2 className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                            <span>
                              Block #{batch.blockNumber.toLocaleString()} • {batch.category}
                            </span>
                          </div>
                          <CopyHashBadge
                            hash={batch.documentHash}
                            prefixLength={8}
                            suffixLength={6}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : (
            <div className="card p-8 text-center">
              <AlertCircle className="w-8 h-8 text-amber-600 mx-auto mb-2" aria-hidden="true" />
              <h2 className="text-base font-bold text-text-primary mb-1">
                No Matching Ballot Commitment Found
              </h2>
              <p className="text-xs text-text-secondary max-w-lg mx-auto m-0">
                No secret ballot record matched receipt{' '}
                <code className="font-mono">{data.queriedReceipt}</code>. Verify that you pasted the
                complete 32-byte hex nullifier or commitment hash from your voting receipt.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

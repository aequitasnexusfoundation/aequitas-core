'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  ChevronRight,
  ShieldCheck,
  FileCheck2,
  Scale,
  Gavel,
  ExternalLink,
  CheckCircle2,
  Lock,
  AlertCircle,
  KeyRound,
} from 'lucide-react';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import {
  formatPpmPercentage,
  formatBlocksDuration,
  translateChainAction,
} from '@/lib/translators/civicDecoder';
import {
  formatCharterId,
  computeCharterNameHash,
} from '@/lib/privacy/charterAnonymizer';
import type {
  IndexedAssociation,
  IndexedTrackConfig,
  IndexedDocument,
  IndexedAnchoredRecord,
  IndexedReferendum,
  IndexedStateChangeEvent,
} from '@/lib/indexer/explorerGraphql';

const DEFAULT_STATUTORY_TRACKS = [
  {
    trackId: 1,
    name: 'Track 1: Non-Binding Advisory Polls',
    minQuorumPpm: 150000,
    minApprovalPpm: 500000,
    votingPeriodBlocks: 100800,
    privacyMode: 'Pseudonymous',
  },
  {
    trackId: 2,
    name: 'Track 2: Routine Board Resolutions (§ 720.303(2))',
    minQuorumPpm: 500000,
    minApprovalPpm: 500000,
    votingPeriodBlocks: 28800,
    privacyMode: 'PublicSigned',
  },
  {
    trackId: 3,
    name: 'Track 3: Annual Budget & Reserve Adoption (§ 720.303(6))',
    minQuorumPpm: 300000,
    minApprovalPpm: 500000,
    votingPeriodBlocks: 201600,
    privacyMode: 'PublicSigned',
  },
  {
    trackId: 4,
    name: 'Track 4: Architectural Review (ARC) (§ 720.3035)',
    minQuorumPpm: 500000,
    minApprovalPpm: 500000,
    votingPeriodBlocks: 43200,
    privacyMode: 'PublicSigned',
  },
  {
    trackId: 5,
    name: 'Track 5: Special Assessments & Capital Projects (§ 720.303(2)(c)2)',
    minQuorumPpm: 300000,
    minApprovalPpm: 666667,
    votingPeriodBlocks: 201600,
    privacyMode: 'SecretBallot',
  },
  {
    trackId: 6,
    name: 'Track 6: CC&R / Bylaw Amendments (§ 720.306(1)(b))',
    minQuorumPpm: 500000,
    minApprovalPpm: 666667,
    votingPeriodBlocks: 302400,
    privacyMode: 'SecretBallot',
  },
  {
    trackId: 7,
    name: 'Track 7: Annual Board of Directors Election (§ 720.306(9) / § 720.317)',
    minQuorumPpm: 300000,
    minApprovalPpm: 500000,
    votingPeriodBlocks: 201600,
    privacyMode: 'SecretBallot',
  },
];

export default function AssociationProfilePage() {
  const params = useParams();
  const haoId = parseInt(String(params?.haoId || '1'), 10) || 1;

  const [loading, setLoading] = useState(true);
  const [association, setAssociation] = useState<IndexedAssociation | null>(null);
  const [tracks, setTracks] = useState<IndexedTrackConfig[]>([]);
  const [documents, setDocuments] = useState<IndexedDocument[]>([]);
  const [anchoredRecords, setAnchoredRecords] = useState<IndexedAnchoredRecord[]>([]);
  const [referenda, setReferenda] = useState<IndexedReferendum[]>([]);
  const [recentEvents, setRecentEvents] = useState<IndexedStateChangeEvent[]>([]);
  const [activeTab, setActiveTab] = useState<'TRACKS' | 'DOCUMENTS' | 'REFERENDA' | 'TIMELINE'>(
    'TRACKS'
  );

  // Zero-Knowledge Client-Side Charter Identity Verifier State
  const [verifyNameInput, setVerifyNameInput] = useState('');
  const [verifiedLocalName, setVerifiedLocalName] = useState<string | null>(null);
  const [verifyMismatch, setVerifyMismatch] = useState(false);

  useEffect(() => {
    async function fetchDetail() {
      setLoading(true);
      setVerifiedLocalName(null);
      setVerifyMismatch(false);
      try {
        const res = await fetch(`/api/explorer/registry?haoId=${haoId}`);
        if (res.ok) {
          const data = await res.json();
          setAssociation(data.association || null);
          setTracks(data.tracks || []);
          setDocuments(data.documents || []);
          setAnchoredRecords(data.anchoredRecords || []);
          setReferenda(data.referenda || []);
          setRecentEvents(data.recentEvents || []);
        }
      } catch {
        // Ignore
      } finally {
        setLoading(false);
      }
    }
    fetchDetail();
  }, [haoId]);

  const handleVerifyCharterName = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = verifyNameInput.trim();
    if (!candidate || !association?.charterHash) return;

    const computed = await computeCharterNameHash(haoId, candidate);
    if (computed.toLowerCase() === association.charterHash.toLowerCase()) {
      setVerifiedLocalName(candidate);
      setVerifyMismatch(false);
    } else {
      setVerifiedLocalName(null);
      setVerifyMismatch(true);
    }
  };

  const charterId =
    association?.chainCharterId || formatCharterId(haoId, association?.jurisdiction);
  const effectiveTracks = tracks.length > 0 ? tracks : (DEFAULT_STATUTORY_TRACKS as any[]);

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
            <Link href="/registry" className="breadcrumb-link">
              HOA Charter Registry
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </li>
          <li>
            <span aria-current="page" className="breadcrumb-current">
              {charterId}
            </span>
          </li>
        </ol>
      </nav>

      {/* Association Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="hoa-profile-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Building2 className="w-6 h-6" />
              </div>
              <h1
                id="hoa-profile-heading"
                className="text-2xl font-extrabold text-text-primary m-0 font-mono"
              >
                {verifiedLocalName
                  ? `${verifiedLocalName} (${charterId})`
                  : association?.name || `Charter ${charterId}`}
              </h1>
              {verifiedLocalName ? (
                <span className="badge badge-green">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Charter Identity Verified Locally</span>
                </span>
              ) : association?.isAnonymized !== false ? (
                <span className="badge badge-purple">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Shielded Civic Charter (Default)</span>
                </span>
              ) : (
                <span className="badge badge-green">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Public Transparency Opt-In</span>
                </span>
              )}
              {association?.jurisdiction && (
                <span className="badge badge-blue">{association.jurisdiction}</span>
              )}
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-3xl">
              Public community name is shielded from automated web crawlers by default. Homeowners,
              board officers, and legal auditors can verify the community’s legal name below using
              its deterministic SHA-256 Charter Hash.
            </p>
          </div>
        </div>

        {/* Zero-Knowledge Client-Side Community Identity Verifier */}
        {association?.charterHash && (
          <div className="mt-5 p-4 rounded-xl bg-canvas-subtle border border-surface-border">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-text-primary">
                  <KeyRound className="w-4 h-4 text-brand" aria-hidden="true" />
                  <span>Verify Community Legal Name (Client-Side SHA-256 Check)</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap text-xs text-text-secondary">
                  <span>On-Chain Charter Verification Digest:</span>
                  <CopyHashBadge
                    hash={association.charterHash}
                    prefixLength={12}
                    suffixLength={8}
                  />
                </div>
              </div>

              <form
                onSubmit={handleVerifyCharterName}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 max-w-lg"
              >
                <label htmlFor="verify-charter-name-input" className="sr-only">
                  Enter exact HOA legal name to verify against Charter {charterId}
                </label>
                <input
                  id="verify-charter-name-input"
                  type="text"
                  value={verifyNameInput}
                  onChange={(e) => {
                    setVerifyNameInput(e.target.value);
                    if (verifyMismatch) setVerifyMismatch(false);
                  }}
                  placeholder={`Type exact HOA name to verify match with ${charterId}...`}
                  className="flex-1 px-3 py-2 text-xs min-h-[38px]"
                />
                <button type="submit" className="btn btn-primary text-xs py-2 px-4 min-h-[38px]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Verify Name</span>
                </button>
              </form>
            </div>

            {verifiedLocalName && (
              <div
                role="status"
                className="mt-3 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span>
                  100% Cryptographic Match: <strong>{verifiedLocalName}</strong> corresponds to
                  On-Chain Registry Charter <strong>{charterId}</strong>. (Unlocked locally in your
                  browser session only.)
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
                  The entered name does not match the SHA-256 Charter Hash for {charterId}. Check
                  your association’s exact legal name on your governing documents or association management portal.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Governing Document Hashes & Key Metrics */}
        <div className="mt-5 pt-5 border-t border-surface-border grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-xl bg-canvas-subtle border border-surface-border">
            <div className="font-bold text-text-secondary uppercase mb-1">
              Recorded Declaration of CC&amp;Rs Hash
            </div>
            <CopyHashBadge hash={association?.ccrHash || '0x'} fullWidth />
            {association?.ccrHash && association.ccrHash.length > 10 && (
              <Link
                href={`/verify-document?hash=${encodeURIComponent(association.ccrHash)}`}
                className="mt-2 inline-flex items-center gap-1 font-bold text-brand hover:underline"
              >
                <span>Verify CC&amp;R PDF</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </Link>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-canvas-subtle border border-surface-border">
            <div className="font-bold text-text-secondary uppercase mb-1">
              Recorded Association Bylaws Hash
            </div>
            <CopyHashBadge hash={association?.bylawsHash || '0x'} fullWidth />
            {association?.bylawsHash && association.bylawsHash.length > 10 && (
              <Link
                href={`/verify-document?hash=${encodeURIComponent(association.bylawsHash)}`}
                className="mt-2 inline-flex items-center gap-1 font-bold text-brand hover:underline"
              >
                <span>Verify Bylaws PDF</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </Link>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-canvas-subtle border border-surface-border flex flex-col justify-between">
            <div>
              <div className="font-bold text-text-secondary uppercase mb-1">
                Registered Voting Parcels &amp; Creator
              </div>
              <div className="text-lg font-extrabold text-text-primary">
                {(association?.totalParcels ?? 0).toLocaleString()} Parcels
              </div>
            </div>
            <div className="mt-2">
              <CopyHashBadge
                hash={association?.creator || ''}
                prefixLength={8}
                suffixLength={6}
                label="Creator"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Accessible Tablist (WCAG 2.2 AA) */}
      <div
        role="tablist"
        aria-label="Association Governance Audit Tabs"
        className="flex gap-2 border-b border-surface-border mb-6 overflow-x-auto pb-1"
      >
        {[
          {
            id: 'TRACKS',
            label: `7-Track Governance Rules (${effectiveTracks.length})`,
            icon: Scale,
          },
          {
            id: 'DOCUMENTS',
            label: `Anchored Document Proofs (${anchoredRecords.length + documents.length})`,
            icon: FileCheck2,
          },
          { id: 'REFERENDA', label: `Community Referenda (${referenda.length})`, icon: Gavel },
          {
            id: 'TIMELINE',
            label: `On-Chain Event History (${recentEvents.length})`,
            icon: ShieldCheck,
          },
        ].map((t) => {
          const Icon = t.icon;
          const isSelected = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={isSelected}
              aria-controls={`panel-${t.id}`}
              onClick={() => setActiveTab(t.id as any)}
              className={`px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-lg min-h-[44px] inline-flex items-center gap-2 transition-colors ${
                isSelected
                  ? 'bg-surface border-t-2 border-x border-t-brand border-x-surface-border text-brand font-bold shadow-xs'
                  : 'text-text-secondary hover:text-text-primary hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Panel 1: 7-Track Parameter Table */}
      {activeTab === 'TRACKS' && (
        <section
          role="tabpanel"
          id="panel-TRACKS"
          aria-labelledby="tab-TRACKS"
          className="data-table-container"
        >
          <table className="data-table" aria-label="7-Track Governance Rules">
            <thead>
              <tr>
                <th scope="col">Track ID</th>
                <th scope="col">Governance Track Name</th>
                <th scope="col">Minimum Quorum</th>
                <th scope="col">Passage Threshold</th>
                <th scope="col">Notice / Voting Period</th>
                <th scope="col">Ballot Privacy Mode</th>
              </tr>
            </thead>
            <tbody>
              {effectiveTracks.map((tr: any) => (
                <tr key={tr.trackId} className="hoverable">
                  <td className="font-mono font-extrabold text-brand">Track #{tr.trackId}</td>
                  <td className="font-bold text-text-primary">{tr.name}</td>
                  <td>
                    <span className="badge badge-amber">
                      {formatPpmPercentage(tr.minQuorumPpm)}
                    </span>
                  </td>
                  <td>
                    <span className="badge badge-blue">
                      {formatPpmPercentage(tr.minApprovalPpm)}
                    </span>
                  </td>
                  <td className="text-xs font-medium">
                    {formatBlocksDuration(tr.votingPeriodBlocks)}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        String(tr.privacyMode).toLowerCase().includes('secret')
                          ? 'badge-purple'
                          : 'badge-green'
                      }`}
                    >
                      {tr.privacyMode}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Tab Panel 2: Anchored Document Proofs */}
      {activeTab === 'DOCUMENTS' && (
        <section
          role="tabpanel"
          id="panel-DOCUMENTS"
          aria-labelledby="tab-DOCUMENTS"
          className="data-table-container"
        >
          <table className="data-table" aria-label="Anchored Association Documents">
            <thead>
              <tr>
                <th scope="col">Block</th>
                <th scope="col">Category / Type</th>
                <th scope="col">SHA-256 Document Hash</th>
                <th scope="col">Status</th>
                <th scope="col">Timestamp</th>
                <th scope="col" style={{ textAlign: 'right' }}>
                  Verify
                </th>
              </tr>
            </thead>
            <tbody>
              {anchoredRecords.length === 0 && documents.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-text-secondary">
                    {loading
                      ? 'Loading anchored document records...'
                      : 'No additional document proof records indexed yet.'}
                  </td>
                </tr>
              ) : (
                [
                  ...anchoredRecords.map((a) => ({
                    id: a.id,
                    blockNumber: a.blockNumber,
                    category: a.category,
                    hash: a.documentHash,
                    isSuperseded: a.isSuperseded,
                    timestamp: a.timestamp,
                  })),
                  ...documents.map((d) => ({
                    id: d.id,
                    blockNumber: d.blockNumber,
                    category: d.docType,
                    hash: d.contentHash,
                    isSuperseded: false,
                    timestamp: d.timestamp,
                  })),
                ].map((item) => (
                  <tr key={item.id} className="hoverable">
                    <td className="font-mono font-bold">
                      <Link
                        href={`/blocks/${item.blockNumber}`}
                        className="text-brand hover:underline"
                      >
                        #{item.blockNumber.toLocaleString()}
                      </Link>
                    </td>
                    <td>
                      <span className="badge badge-amber">{item.category}</span>
                    </td>
                    <td>
                      <CopyHashBadge hash={item.hash} prefixLength={12} suffixLength={8} />
                    </td>
                    <td>
                      {item.isSuperseded ? (
                        <span className="badge badge-slate">Superseded</span>
                      ) : (
                        <span className="badge badge-green">Active Authentic</span>
                      )}
                    </td>
                    <td className="text-xs">{new Date(item.timestamp).toLocaleString()}</td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/verify-document?hash=${encodeURIComponent(item.hash)}`}
                        className="btn btn-secondary text-xs py-1.5 px-3"
                      >
                        Verify Hash
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* Tab Panel 3: Referenda */}
      {activeTab === 'REFERENDA' && (
        <section
          role="tabpanel"
          id="panel-REFERENDA"
          aria-labelledby="tab-REFERENDA"
          className="data-table-container"
        >
          <table className="data-table" aria-label="Association Referenda">
            <thead>
              <tr>
                <th scope="col">On-Chain Docket ID</th>
                <th scope="col">Docket Classification &amp; Hash</th>
                <th scope="col">Track</th>
                <th scope="col">Status</th>
                <th scope="col">Tallies (Aye / Nay / Total)</th>
                <th scope="col" style={{ textAlign: 'right' }}>
                  Inspect
                </th>
              </tr>
            </thead>
            <tbody>
              {referenda.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-text-secondary">
                    No referenda recorded for this association yet.
                  </td>
                </tr>
              ) : (
                referenda.map((r) => (
                  <tr key={r.id} className="hoverable">
                    <td className="font-mono font-bold text-brand">
                      <Link href={`/referenda/${r.id}`} className="hover:underline">
                        {r.docketId || `AQ-REF-${String(haoId).padStart(4, '0')}-${String(r.referendumId).padStart(4, '0')}`}
                      </Link>
                    </td>
                    <td>
                      <div className="font-bold">{r.title}</div>
                      {r.docketHash && (
                        <div className="mt-1">
                          <CopyHashBadge
                            hash={r.docketHash}
                            prefixLength={8}
                            suffixLength={6}
                            label="Docket Hash"
                          />
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-purple">Track #{r.trackId}</span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          r.status.includes('PASSED')
                            ? 'badge-green'
                            : r.status.includes('FAILED')
                              ? 'badge-red'
                              : 'badge-blue'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="text-xs font-mono">
                      Aye: {r.ayesTally} • Nay: {r.naysTally} • Votes: {r.totalVotes}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <Link
                        href={`/referenda/${r.id}`}
                        className="btn btn-secondary text-xs py-1.5 px-3"
                      >
                        Inspect Tally
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* Tab Panel 4: On-Chain Event History */}
      {activeTab === 'TIMELINE' && (
        <section
          role="tabpanel"
          id="panel-TIMELINE"
          aria-labelledby="tab-TIMELINE"
          className="data-table-container"
        >
          <table className="data-table" aria-label="Association On-Chain Event History">
            <thead>
              <tr>
                <th scope="col">Block</th>
                <th scope="col">Civic Event</th>
                <th scope="col">Summary</th>
                <th scope="col">Extrinsic</th>
                <th scope="col">Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {recentEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    No state change events indexed for this association yet.
                  </td>
                </tr>
              ) : (
                recentEvents.map((ev) => {
                  const civic = translateChainAction(ev.pallet, ev.eventName, ev.description);
                  return (
                    <tr key={ev.id} className="hoverable">
                      <td className="font-mono font-bold">
                        <Link
                          href={`/blocks/${ev.blockNumber}`}
                          className="text-brand hover:underline"
                        >
                          #{ev.blockNumber.toLocaleString()}
                        </Link>
                      </td>
                      <td>
                        <span className={`badge ${civic.badgeClass}`}>{civic.civicTitle}</span>
                      </td>
                      <td className="text-xs">{ev.description}</td>
                      <td>
                        {ev.extrinsicHash ? (
                          <Link href={`/tx/${encodeURIComponent(ev.extrinsicHash)}`}>
                            <CopyHashBadge
                              hash={ev.extrinsicHash}
                              prefixLength={8}
                              suffixLength={6}
                            />
                          </Link>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="text-xs">{new Date(ev.timestamp).toLocaleString()}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

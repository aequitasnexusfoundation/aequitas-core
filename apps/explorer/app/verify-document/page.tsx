'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  FileCheck2,
  ChevronRight,
  Upload,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Lock,
  Scale,
  Building2,
  ExternalLink,
} from 'lucide-react';
import { computeSha256Hex } from '@aequitas-nexus-foundation/sdk';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';
import {
  evaluateStatutoryNoticeClock,
  type NoticeRequirementType,
  type NoticeComplianceResult,
} from '@/lib/translators/civicDecoder';
import type {
  IndexedAnchoredRecord,
  IndexedDocument,
  IndexedAssociation,
} from '@/lib/indexer/explorerGraphql';

interface DocumentVerifyApiResponse {
  found: boolean;
  queriedHash: string;
  anchoredRecords: IndexedAnchoredRecord[];
  governingDocuments: IndexedDocument[];
  association: IndexedAssociation | null;
  onChainRecord: any;
}

export default function VerifyDocumentPage() {
  const searchParams = useSearchParams();
  const initialHash = searchParams.get('hash') || '';

  const [hashInput, setHashInput] = useState(initialHash);
  const [droppedFileName, setDroppedFileName] = useState<string | null>(null);
  const [droppedFileSize, setDroppedFileSize] = useState<number | null>(null);
  const [isHashingLocal, setIsHashingLocal] = useState(false);
  const [loadingVerify, setLoadingVerify] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifyData, setVerifyData] = useState<DocumentVerifyApiResponse | null>(null);

  // Statutory Notice Compliance Clock State
  const [noticeType, setNoticeType] = useState<NoticeRequirementType>('ANNUAL_ELECTION_14D');
  const [meetingDateInput, setMeetingDateInput] = useState<string>('');
  const [customPubDateInput, setCustomPubDateInput] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const runHashVerification = async (targetHash: string) => {
    const clean = targetHash.trim();
    if (!clean) {
      setError('Provide a 32-byte SHA-256 hex digest or drop a local document file.');
      return;
    }

    setLoadingVerify(true);
    setError(null);

    try {
      const res = await fetch(`/api/explorer/verify-document?hash=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Document verification failed.');
        setVerifyData(null);
      } else {
        setVerifyData(data);
        const ts =
          data.anchoredRecords?.[0]?.timestamp ||
          data.governingDocuments?.[0]?.timestamp;
        if (ts) {
          const d = new Date(ts);
          if (!isNaN(d.getTime())) {
            setCustomPubDateInput(d.toISOString().slice(0, 16));
            // Default scheduled meeting to +15 days from publication for instant preview
            const defaultMeet = new Date(d.getTime() + 15 * 24 * 60 * 60 * 1000);
            setMeetingDateInput(defaultMeet.toISOString().slice(0, 16));
          }
        }
      }
    } catch {
      setError('Could not connect to verification service.');
    } finally {
      setLoadingVerify(false);
    }
  };

  useEffect(() => {
    if (initialHash) {
      setHashInput(initialHash);
      runHashVerification(initialHash);
    }
  }, [initialHash]);

  const handleFileSelect = async (file: File) => {
    setError(null);
    setIsHashingLocal(true);
    setDroppedFileName(file.name);
    setDroppedFileSize(file.size);

    try {
      const buffer = await file.arrayBuffer();
      const computedHex = await computeSha256Hex(buffer);
      setHashInput(computedHex);
      await runHashVerification(computedHex);
    } catch {
      setError('Failed to compute SHA-256 hash in browser via WebCrypto.');
    } finally {
      setIsHashingLocal(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runHashVerification(hashInput);
  };

  // Compute Statutory Notice Clock if both dates are available
  const noticeClockResult: NoticeComplianceResult | null = React.useMemo(() => {
    const pubSource =
      verifyData?.anchoredRecords?.[0]?.timestamp ||
      verifyData?.governingDocuments?.[0]?.timestamp ||
      customPubDateInput;
    if (!pubSource || !meetingDateInput) return null;
    return evaluateStatutoryNoticeClock(pubSource, meetingDateInput, noticeType);
  }, [verifyData, customPubDateInput, meetingDateInput, noticeType]);

  const primaryAnchor = verifyData?.anchoredRecords?.[0];
  const primaryGovDoc = verifyData?.governingDocuments?.[0];
  const isVerifiedAuthentic = Boolean(
    verifyData && (verifyData.found || verifyData.onChainRecord)
  );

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
              Document &amp; Statutory Notice Verifier
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="verify-doc-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <FileCheck2 className="w-6 h-6" />
              </div>
              <h1
                id="verify-doc-heading"
                className="text-2xl font-extrabold text-text-primary m-0"
              >
                Document SHA-256 &amp; Statutory Notice Verifier
              </h1>
              <span className="badge badge-green">
                <Lock className="w-3 h-3" aria-hidden="true" />
                <span>100% Client-Side WebCrypto</span>
              </span>
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-3xl">
              Test budgets, meeting notices, reserve studies, and recorded CC&amp;Rs for tampering.
              Your local PDF or document is hashed strictly inside your browser using{' '}
              <code className="font-mono text-brand">window.crypto.subtle</code> and compared
              against immutable on-chain proof anchors.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-8">
        {/* Left Column: Drag & Drop File Hasher + Manual Hash Input */}
        <section
          aria-labelledby="dropzone-section-heading"
          className="lg:col-span-7 card p-6"
        >
          <h2 id="dropzone-section-heading" className="text-base font-bold mb-3">
            1. Compute or Paste Document SHA-256 Fingerprint
          </h2>

          {/* Drag and Drop Area */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) handleFileSelect(file);
            }}
            className="border-2 border-dashed border-blue-300 bg-brand-light/40 hover:bg-brand-light/70 transition-colors rounded-xl p-6 text-center mb-5"
          >
            <Upload className="w-8 h-8 text-brand mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-bold text-text-primary m-0 mb-1">
              Drag &amp; drop any PDF, DOCX, or official association file here
            </p>
            <p className="text-xs text-text-secondary m-0 mb-3">
              Zero bytes leave your device. Instant SHA-256 digest computed in browser memory.
            </p>

            <input
              ref={fileInputRef}
              id="local-file-hash-input"
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelect(file);
              }}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn btn-secondary text-xs"
            >
              <span>Select Local File to Hash</span>
            </button>

            {droppedFileName && (
              <div className="mt-3 pt-3 border-t border-blue-200 text-xs text-brand font-semibold">
                Hashed Local File: <strong>{droppedFileName}</strong> (
                {droppedFileSize ? `${(droppedFileSize / 1024).toFixed(1)} KB` : '0 KB'})
              </div>
            )}
          </div>

          {/* Manual SHA-256 Hash Form */}
          <form onSubmit={handleManualSubmit}>
            <label
              htmlFor="sha256-hash-input"
              className="block text-xs font-bold uppercase text-text-secondary mb-1.5"
            >
              32-Byte SHA-256 Document Hash (0x...)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="sha256-hash-input"
                type="text"
                value={hashInput}
                onChange={(e) => setHashInput(e.target.value)}
                placeholder="0x80565d7d11cb15b8d2b9c0ab20ca9bf5fb33368adfe7e03c8a0aa9e8b2918e29"
                aria-required="true"
                className="flex-1 px-3.5 py-2.5 text-xs font-mono min-h-[42px]"
              />
              <button
                type="submit"
                disabled={loadingVerify || isHashingLocal}
                className="btn btn-primary text-xs shrink-0"
              >
                <Search className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isHashingLocal
                    ? 'Hashing...'
                    : loadingVerify
                      ? 'Checking Ledger...'
                      : 'Verify Against Chain'}
                </span>
              </button>
            </div>
          </form>

          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Verification Result Card */}
          {verifyData && (
            <div className="mt-6 pt-5 border-t border-surface-border">
              {isVerifiedAuthentic ? (
                <div className="p-5 rounded-xl bg-emerald-50 border border-emerald-300">
                  <div className="flex items-center gap-2.5 mb-3 flex-wrap">
                    <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" aria-hidden="true" />
                    <span className="badge badge-green text-sm">VERIFIED AUTHENTIC</span>
                    {primaryAnchor?.isSuperseded && (
                      <span className="badge badge-amber">Superseded by Later Amendment</span>
                    )}
                  </div>

                  <p className="text-xs text-emerald-950 font-semibold m-0 mb-4">
                    This file’s cryptographic SHA-256 fingerprint matches an immutable official
                    record anchored on the Aequitas Nexus Solochain.
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-white p-4 rounded-lg border border-emerald-200">
                    <div>
                      <span className="text-text-secondary font-semibold block">
                        Publication Block:
                      </span>
                      <Link
                        href={`/blocks/${primaryAnchor?.blockNumber || primaryGovDoc?.blockNumber || 0}`}
                        className="font-mono font-bold text-brand hover:underline"
                      >
                        Block #
                        {(
                          primaryAnchor?.blockNumber ||
                          primaryGovDoc?.blockNumber ||
                          0
                        ).toLocaleString()}
                      </Link>
                    </div>

                    <div>
                      <span className="text-text-secondary font-semibold block">
                        Immutable Block Timestamp:
                      </span>
                      <strong className="text-text-primary">
                        {new Date(
                          primaryAnchor?.timestamp ||
                            primaryGovDoc?.timestamp ||
                            Date.now()
                        ).toLocaleString()}
                      </strong>
                    </div>

                    <div>
                      <span className="text-text-secondary font-semibold block">
                        Statutory Category:
                      </span>
                      <strong className="text-text-primary">
                        {primaryGovDoc?.docType === 'ArchitecturalReview' ||
                        verifyData.onChainRecord?.storageUri?.startsWith('arc://') ||
                        primaryAnchor?.category === 'ArchitecturalReview'
                          ? 'Architectural Review (ARC) • Fla. Stat. § 720.3035'
                          : primaryAnchor?.category || primaryGovDoc?.docType || 'Official Record'}
                      </strong>
                    </div>

                    <div>
                      <span className="text-text-secondary font-semibold block">
                        Association:
                      </span>
                      {verifyData.association ? (
                        <Link
                          href={`/registry/${verifyData.association.haoId}`}
                          className="font-bold text-brand hover:underline inline-flex items-center gap-1"
                        >
                          <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {verifyData.association.name} (HOA #{verifyData.association.haoId})
                          </span>
                        </Link>
                      ) : (
                        <strong className="text-text-primary">
                          HOA #{primaryAnchor?.haoId || 1}
                        </strong>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <span className="text-text-secondary font-semibold block mb-1">
                        Submitter / Publisher Account:
                      </span>
                      <CopyHashBadge
                        hash={
                          primaryAnchor?.submitter ||
                          primaryGovDoc?.uploadedBy ||
                          'On-Chain Officer'
                        }
                        fullWidth
                      />
                    </div>

                    {primaryAnchor?.extrinsicHash && (
                      <div className="sm:col-span-2 flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-surface-border">
                        <CopyHashBadge
                          hash={primaryAnchor.extrinsicHash}
                          prefixLength={12}
                          suffixLength={8}
                          label="Extrinsic"
                        />
                        <Link
                          href={`/tx/${encodeURIComponent(primaryAnchor.extrinsicHash)}`}
                          className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1"
                        >
                          <span>Inspect Extrinsic</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-red-50 border border-red-300">
                  <div className="flex items-center gap-2.5 mb-2 flex-wrap">
                    <AlertTriangle className="w-6 h-6 text-red-700 shrink-0" aria-hidden="true" />
                    <span className="badge badge-red text-sm">
                      TAMPER DETECTED / UNRECORDED
                    </span>
                  </div>
                  <p className="text-xs text-red-900 font-semibold m-0 mb-2">
                    No official association record on the Aequitas Nexus Solochain matches SHA-256
                    digest <code className="font-mono">{verifyData.queriedHash}</code>.
                  </p>
                  <p className="text-xs text-text-secondary m-0">
                    Even a single altered byte, date modification, or re-saved PDF metadata change
                    produces a completely different SHA-256 hash.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Right Column: Statutory Notice Compliance Clock Calculator */}
        <section
          aria-labelledby="notice-clock-heading"
          className="lg:col-span-5 card p-6"
        >
          <div className="flex items-center gap-2 mb-2">
            <Scale className="w-5 h-5 text-brand" aria-hidden="true" />
            <h2 id="notice-clock-heading" className="text-base font-bold m-0">
              2. Statutory Notice Compliance Clock
            </h2>
          </div>
          <p className="text-xs text-text-secondary m-0 mb-4">
            Verify whether a meeting notice or budget packet was anchored on-chain in compliance
            with Florida Chapter 720 / Chapter 718 statutory notice lead times.
          </p>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="notice-type-select"
                className="block text-xs font-bold text-text-primary mb-1"
              >
                Statutory Notice Rule
              </label>
              <select
                id="notice-type-select"
                value={noticeType}
                onChange={(e) => setNoticeType(e.target.value as NoticeRequirementType)}
                className="w-full px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="ANNUAL_ELECTION_14D">
                  14-Day Annual / Election Notice (Fla. Stat. § 720.306(5))
                </option>
                <option value="ASSESSMENT_14D">
                  14-Day Budget / Special Assessment Notice (§ 720.303(2)(c)2)
                </option>
                <option value="BOARD_48H">
                  48-Hour Board of Directors Meeting Notice (§ 720.303(2)(c)1)
                </option>
                <option value="CUSTOM_7D">
                  7-Day Committee / Covenant Hearing Notice (§ 720.305(2))
                </option>
              </select>
            </div>

            <div>
              <label
                htmlFor="pub-timestamp-input"
                className="block text-xs font-bold text-text-primary mb-1"
              >
                On-Chain Publication Timestamp
              </label>
              <input
                id="pub-timestamp-input"
                type="datetime-local"
                value={customPubDateInput}
                onChange={(e) => setCustomPubDateInput(e.target.value)}
                className="w-full px-3 py-2 text-xs min-h-[40px]"
              />
            </div>

            <div>
              <label
                htmlFor="meeting-timestamp-input"
                className="block text-xs font-bold text-text-primary mb-1"
              >
                Scheduled Meeting Date &amp; Time
              </label>
              <input
                id="meeting-timestamp-input"
                type="datetime-local"
                value={meetingDateInput}
                onChange={(e) => setMeetingDateInput(e.target.value)}
                className="w-full px-3 py-2 text-xs min-h-[40px]"
              />
            </div>

            {noticeClockResult && (
              <div
                className={`p-4 rounded-xl border ${
                  noticeClockResult.isCompliant
                    ? 'bg-emerald-50 border-emerald-300'
                    : 'bg-amber-50 border-amber-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                  <span
                    className={`badge ${
                      noticeClockResult.isCompliant ? 'badge-green' : 'badge-amber'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {noticeClockResult.isCompliant
                        ? 'STATUTORY LEAD TIME SATISFIED'
                        : 'NOTICE WINDOW DEFICIT'}
                    </span>
                  </span>
                  <span className="text-xs font-mono font-bold text-text-secondary">
                    {noticeClockResult.statutoryCitation}
                  </span>
                </div>

                <div className="text-xs space-y-1 text-text-primary">
                  <div>
                    Required Lead Time:{' '}
                    <strong>
                      {noticeClockResult.requiredHours} hours (
                      {(noticeClockResult.requiredHours / 24).toFixed(0)} days)
                    </strong>
                  </div>
                  <div>
                    Actual On-Chain Lead Time:{' '}
                    <strong>
                      {noticeClockResult.actualHours} hours ({noticeClockResult.actualDays} days)
                    </strong>
                  </div>
                  <div>
                    Compliance Margin:{' '}
                    <strong
                      className={
                        noticeClockResult.isCompliant ? 'text-emerald-800' : 'text-amber-900'
                      }
                    >
                      {noticeClockResult.marginHours >= 0
                        ? `+${noticeClockResult.marginHours} hours ahead of statutory deadline`
                        : `${noticeClockResult.marginHours} hours short of statutory requirement`}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

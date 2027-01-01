'use client';

import React from 'react';
import Link from 'next/link';
import { ExternalLink, Lock, Scale } from 'lucide-react';
import { UniversalShield } from '@/components/brand/UniversalShield';

export function ExplorerFooter() {
  const foundationSiteUrl =
    process.env.NEXT_PUBLIC_FOUNDATION_SITE_URL || 'https://aequitasnexus.foundation';
  const governancePortalUrl = (process.env.NEXT_PUBLIC_COMMERCIAL_APP_URL || '').trim();

  return (
    <footer className="bg-surface border-t border-surface-border mt-16 py-10 px-4 sm:px-6 text-sm text-text-secondary">
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <div className="flex items-center gap-2 font-bold text-text-primary mb-2">
            <UniversalShield size={24} />
            <span>Aequitas Nexus Foundation</span>
          </div>
          <p className="text-xs leading-relaxed text-text-secondary">
            Open-access, zero-wallet civic blockchain explorer and evidentiary verification portal
            for Florida Chapter 720 (HOAs) and Chapter 718 (Condominiums) statutory compliance.
          </p>
        </div>

        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-text-primary mb-3">
            Public Verification Modules
          </h2>
          <ul className="space-y-1.5 text-xs list-none p-0 m-0">
            <li>
              <Link href="/verify-document" className="hover:text-brand hover:underline py-1 inline-block min-h-[24px]">
                SHA-256 Document &amp; Notice Clock Verifier
              </Link>
            </li>
            <li>
              <Link href="/verify-ballot" className="hover:text-brand hover:underline py-1 inline-block min-h-[24px]">
                Anonymous Secret Ballot Receipt Audit
              </Link>
            </li>
            <li>
              <Link href="/registry" className="hover:text-brand hover:underline py-1 inline-block min-h-[24px]">
                On-Chain HOA Registry &amp; Track Rules
              </Link>
            </li>
            <li>
              <Link href="/code-trust" className="hover:text-brand hover:underline py-1 inline-block min-h-[24px]">
                WASM Runtime Code-Trust &amp; Pallet Manifest
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider text-text-primary mb-3">
            Zero-Trust Guarantees
          </h2>
          <div className="space-y-2 text-xs">
            <div className="flex items-start gap-2">
              <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong>100% Client-Side File Hashing:</strong> Local PDFs and documents are hashed in-browser via WebCrypto and never uploaded.
              </span>
            </div>
            <div className="flex items-start gap-2">
              <Scale className="w-4 h-4 text-brand shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                <strong>Zero-PII Ballot Privacy:</strong> Cryptographic nullifiers prove tally inclusion without exposing homeowner identity or vote choices.
              </span>
            </div>
            <div className="pt-2 flex flex-col gap-1.5">
              <a
                href={foundationSiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-brand hover:underline min-h-[24px]"
              >
                <span>Aequitas Nexus Foundation</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              {governancePortalUrl && (
                <a
                  href={governancePortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-text-secondary hover:text-brand hover:underline min-h-[24px]"
                >
                  <span>Open Governance Portal</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto mt-8 pt-6 border-t border-surface-border flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-text-secondary">
        <span>
          © {new Date().getFullYear()} Aequitas Nexus Foundation. Powered by Substrate Solochain &amp; Subsquid.
        </span>
        <span className="font-mono">explorer.aequitasnexus.foundation</span>
      </div>
    </footer>
  );
}

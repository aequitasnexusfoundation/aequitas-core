'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldCheck,
  Blocks,
  FileCheck2,
  Vote,
  Building2,
  Gavel,
  Code2,
  Radio,
  RefreshCw,
  Menu,
  X,
} from 'lucide-react';
import { usePolkadotRpc } from '@/lib/rpc/PolkadotRpcContext';
import { UniversalSearchBar } from '@/components/search/UniversalSearchBar';

const NAV_ITEMS = [
  { href: '/', label: 'Chain Info', icon: ShieldCheck },
  { href: '/blocks', label: 'Blocks & Extrinsics', icon: Blocks },
  { href: '/verify-document', label: 'Verify Document', icon: FileCheck2 },
  { href: '/verify-ballot', label: 'Verify Ballot', icon: Vote },
  { href: '/registry', label: 'HOA Registry', icon: Building2 },
  { href: '/referenda', label: 'Referenda', icon: Gavel },
  { href: '/code-trust', label: 'Code-Trust (WASM)', icon: Code2 },
];

export function ExplorerHeader() {
  const pathname = usePathname();
  const {
    status,
    activeEndpoint,
    chainName,
    specVersion,
    bestBlock,
    finalizedBlock,
    reconnect,
  } = usePolkadotRpc();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isStatusHealthy = status === 'CONNECTED' || status === 'FALLBACK';

  return (
    <header className="sticky top-0 z-40 bg-surface border-b border-surface-border shadow-card">
      {/* Top Polkadot.js-style Telemetry Bar */}
      <div className="bg-canvas-subtle border-b border-surface-border px-4 sm:px-6 py-1.5 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 flex-wrap">
            <span
              className={`badge ${
                isStatusHealthy
                  ? 'badge-green'
                  : status === 'CONNECTING'
                    ? 'badge-amber'
                    : 'badge-red'
              }`}
              style={{ fontSize: '0.68rem', padding: '2px 8px' }}
            >
              <Radio className="w-3 h-3" aria-hidden="true" />
              <span>
                {status === 'CONNECTED'
                  ? 'RPC Live'
                  : status === 'FALLBACK'
                    ? 'Fallback RPC'
                    : status === 'CONNECTING'
                      ? 'Connecting RPC...'
                      : 'RPC Offline (Indexer Active)'}
              </span>
            </span>

            <span className="font-semibold text-text-primary">{chainName}</span>
            <span className="text-text-secondary hidden md:inline">
              • Runtime <code className="font-mono text-brand">v{specVersion}</code>
            </span>
            <span className="text-text-secondary hidden lg:inline font-mono">
              • {activeEndpoint}
            </span>
          </div>

          <div className="flex items-center gap-4">
            {bestBlock > 0 && (
              <div className="flex items-center gap-3 font-mono text-xs">
                <span className="text-text-secondary">
                  Best:{' '}
                  <Link
                    href={`/blocks/${bestBlock}`}
                    className="font-bold text-brand hover:underline"
                  >
                    #{bestBlock.toLocaleString()}
                  </Link>
                </span>
                <span className="text-text-secondary">
                  Finalized:{' '}
                  <strong className="text-emerald-700">
                    #{finalizedBlock.toLocaleString()}
                  </strong>
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={reconnect}
              aria-label="Reconnect to Substrate WebSocket Node"
              title="Reconnect RPC WebSocket"
              className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded border border-surface-border bg-surface hover:bg-canvas text-text-secondary hover:text-text-primary px-2 py-0.5 text-xs font-semibold gap-1"
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Sync</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Brand + Smart Search Row */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 min-h-[40px] focus-visible:outline-2 focus-visible:outline-brand rounded-lg"
          >
            <div className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center shadow-sm">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-base font-extrabold tracking-tight text-text-primary leading-tight">
                Aequitas Nexus <span className="text-brand">Explorer</span>
              </div>
              <div className="text-[11px] font-medium text-text-secondary leading-tight">
                Civic Solochain &amp; Statutory Audit Portal
              </div>
            </div>
          </Link>
        </div>

        {/* Sticky Smart Search on non-home pages */}
        {pathname !== '/' && (
          <div className="hidden md:block flex-1 max-w-xl">
            <UniversalSearchBar compact />
          </div>
        )}

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
          className="lg:hidden btn btn-secondary px-3 py-2"
        >
          {mobileMenuOpen ? (
            <X className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Menu className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Primary Navigation Bar */}
      <nav
        aria-label="Primary Explorer Navigation"
        className={`${
          mobileMenuOpen ? 'block' : 'hidden'
        } lg:block border-t border-surface-border bg-surface`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          {pathname !== '/' && (
            <div className="md:hidden py-3 border-b border-surface-border">
              <UniversalSearchBar compact />
            </div>
          )}
          <ul className="flex flex-col lg:flex-row lg:items-center gap-1 py-1.5 list-none m-0 p-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname === item.href || pathname?.startsWith(`${item.href}/`);

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[40px] transition-colors ${
                      isActive
                        ? 'bg-brand-light text-brand font-bold border border-blue-200'
                        : 'text-text-secondary hover:text-text-primary hover:bg-canvas-subtle'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </header>
  );
}

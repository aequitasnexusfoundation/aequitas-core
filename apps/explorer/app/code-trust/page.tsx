'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Code2,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Cpu,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { blake2AsHex } from '@polkadot/util-crypto';
import { usePolkadotRpc } from '@/lib/rpc/PolkadotRpcContext';
import { CopyHashBadge } from '@/components/ui/CopyHashBadge';

interface RuntimePalletInfo {
  index: number;
  name: string;
  callsCount: number;
  eventsCount: number;
  storageCount: number;
  isCivicPallet: boolean;
}

export default function CodeTrustPage() {
  const { api, status, specName, specVersion, nodeName, nodeVersion } = usePolkadotRpc();

  const [wasmCodeHash, setWasmCodeHash] = useState<string>('');
  const [wasmSizeBytes, setWasmSizeBytes] = useState<number>(0);
  const [pallets, setPallets] = useState<RuntimePalletInfo[]>([]);
  const [manifestData, setManifestData] = useState<any>(null);
  const [verifyingWasm, setVerifyingWasm] = useState(false);

  const inspectLiveRuntime = useCallback(async () => {
    setVerifyingWasm(true);

    // 1. Fetch official release manifest from BFF
    try {
      const res = await fetch('/api/explorer/runtime-manifest');
      if (res.ok) {
        setManifestData(await res.json());
      }
    } catch {}

    // 2. Inspect live Substrate node runtime metadata & :code storage key
    if (!api) {
      setVerifyingWasm(false);
      return;
    }

    try {
      // Extract active FRAME pallets from runtimeMetadata
      const latestMeta = api.runtimeMetadata.asLatest;
      const extractedPallets: RuntimePalletInfo[] = latestMeta.pallets.map((p, idx) => {
        const name = p.name.toString();
        const isCivicPallet = name.toLowerCase().startsWith('hao');
        return {
          index: p.index ? p.index.toNumber() : idx,
          name,
          callsCount: p.calls.isSome ? 1 : 0,
          eventsCount: p.events.isSome ? 1 : 0,
          storageCount: p.storage.isSome ? p.storage.unwrap().items.length : 0,
          isCivicPallet,
        };
      });
      setPallets(extractedPallets);

      // Query Substrate :code storage key (0x3a636f6465) and compute Blake2-256 hash
      const codeHexKey = '0x3a636f6465';
      const rawCode = await api.rpc.state.getStorage(codeHexKey);
      const hexStr = rawCode ? (rawCode as any).toHex() : '';
      if (hexStr && hexStr.length > 2) {
        const computedBlake2 = blake2AsHex(hexStr, 256);
        setWasmCodeHash(computedBlake2);
        setWasmSizeBytes(Math.floor((hexStr.length - 2) / 2));
      } else {
        setWasmCodeHash('');
        setWasmSizeBytes(0);
      }
    } catch {
      setWasmCodeHash('');
      setWasmSizeBytes(0);
    } finally {
      setVerifyingWasm(false);
    }
  }, [api]);

  useEffect(() => {
    inspectLiveRuntime();
  }, [inspectLiveRuntime]);

  const releaseEntry =
    manifestData?.releases?.find((r: any) => Number(r.specVersion) === Number(specVersion)) ||
    manifestData?.releases?.[0];

  const expectedManifestHash: string =
    typeof releaseEntry?.wasmBlake2_256 === 'string' &&
    /^0x[a-fA-F0-9]{64}$/.test(releaseEntry.wasmBlake2_256.trim())
      ? releaseEntry.wasmBlake2_256.trim().toLowerCase()
      : '';

  const normalizedLiveHash =
    wasmCodeHash && /^0x[a-fA-F0-9]{64}$/.test(wasmCodeHash.trim())
      ? wasmCodeHash.trim().toLowerCase()
      : '';

  const verificationState: 'MATCH' | 'MISMATCH' | 'PENDING' =
    verifyingWasm || !normalizedLiveHash || !expectedManifestHash
      ? 'PENDING'
      : normalizedLiveHash === expectedManifestHash
        ? 'MATCH'
        : 'MISMATCH';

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
              Code-Trust &amp; WASM Runtime Verification
            </span>
          </li>
        </ol>
      </nav>

      {/* Hero Header */}
      <section className="hero-card hero-card-glow" aria-labelledby="code-trust-heading">
        <div className="hero-card-header">
          <div>
            <div className="flex items-center gap-3 mb-2 flex-wrap">
              <div className="hero-icon-box" aria-hidden="true">
                <Code2 className="w-6 h-6" />
              </div>
              <h1 id="code-trust-heading" className="text-2xl font-extrabold text-text-primary m-0">
                Code-Trust &amp; WASM Runtime Verification
              </h1>
              {verificationState === 'MATCH' ? (
                <span className="badge badge-green">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>CODE_INTEGRITY: VERIFIED_MATCH</span>
                </span>
              ) : verificationState === 'MISMATCH' ? (
                <span className="badge badge-red">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>CODE_INTEGRITY: HASH_MISMATCH</span>
                </span>
              ) : (
                <span className="badge badge-amber">
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {verifyingWasm ? 'VERIFYING_LIVE_WASM...' : 'VERIFICATION_UNAVAILABLE'}
                  </span>
                </span>
              )}
            </div>
            <p className="text-sm text-text-secondary m-0 max-w-3xl">
              Queries the live Substrate <code className="font-mono text-brand">:code</code> storage
              key directly from the validator node, computes the live{' '}
              <code className="font-mono text-brand">Blake2-256</code> WASM binary hash in your
              browser, and verifies that the node executes authentic open-source governance pallets.
            </p>
          </div>

          <button
            type="button"
            onClick={inspectLiveRuntime}
            disabled={verifyingWasm}
            className="btn btn-secondary text-xs"
          >
            <RefreshCw
              className={`w-4 h-4 ${verifyingWasm ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{verifyingWasm ? 'Hashing :code...' : 'Re-Verify Live WASM'}</span>
          </button>
        </div>

        {/* Live WASM Blake2-256 Hash Comparison Card */}
        <div className="mt-6 pt-5 border-t border-surface-border grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div
            className={`p-4 rounded-xl border ${
              verificationState === 'MATCH'
                ? 'bg-emerald-50 border-emerald-200'
                : verificationState === 'MISMATCH'
                  ? 'bg-red-50 border-red-200'
                  : 'bg-amber-50 border-amber-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-text-primary uppercase">
                Live Node On-Chain WASM (:code) Blake2-256
              </span>
              <span
                className={`badge ${
                  verificationState === 'MATCH'
                    ? 'badge-green'
                    : verificationState === 'MISMATCH'
                      ? 'badge-red'
                      : 'badge-amber'
                }`}
              >
                {verificationState === 'MATCH'
                  ? 'Live RPC Verified'
                  : verificationState === 'MISMATCH'
                    ? 'Digest Mismatch'
                    : status === 'OFFLINE'
                      ? 'RPC Offline'
                      : 'Awaiting :code'}
              </span>
            </div>
            {normalizedLiveHash ? (
              <CopyHashBadge hash={normalizedLiveHash} fullWidth />
            ) : (
              <div className="font-mono text-xs text-text-secondary py-2">
                {verifyingWasm
                  ? 'Fetching and hashing on-chain :code WASM...'
                  : 'Unavailable — connect to live Substrate RPC to hash :code.'}
              </div>
            )}
            <div className="mt-2 text-text-secondary">
              Runtime: <strong>{specName}</strong> (Spec v{specVersion}) • Node:{' '}
              <strong>
                {nodeName} v{nodeVersion}
              </strong>
              {wasmSizeBytes > 0 && ` • Binary Size: ${(wasmSizeBytes / 1024).toFixed(1)} KB`}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-canvas-subtle border border-surface-border">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-text-secondary uppercase">
                Official Open-Source Release Manifest
              </span>
              <span className="badge badge-blue">{releaseEntry?.version || 'v1.0.0'}</span>
            </div>
            {expectedManifestHash ? (
              <CopyHashBadge hash={expectedManifestHash} fullWidth />
            ) : (
              <div className="font-mono text-xs text-amber-800 py-2">
                No valid 32-byte Blake2-256 digest published in runtime-releases.json for spec v
                {specVersion}.
              </div>
            )}
            <div className="mt-2 text-text-secondary">
              Compiler: <strong>{releaseEntry?.compiler || 'rustc wasm32-unknown-unknown'}</strong>{' '}
              • Consensus: <strong>{manifestData?.consensusEngine || 'Aura + GRANDPA'}</strong>
            </div>
          </div>
        </div>
      </section>

      {/* Verified HAO Governance Pallets */}
      {releaseEntry?.verifiedPallets && (
        <section aria-labelledby="verified-civic-pallets-heading" className="mb-8">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="w-5 h-5 text-brand" aria-hidden="true" />
            <h2 id="verified-civic-pallets-heading" className="text-lg font-bold m-0">
              Civic Governance Pallet Manifest
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {releaseEntry.verifiedPallets.map((vp: any) => (
              <div key={vp.name} className="card p-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-brand" aria-hidden="true" />
                    <span className="font-mono font-extrabold text-sm text-text-primary">
                      {vp.name}
                    </span>
                  </div>
                  <span className="badge badge-green">
                    {vp.crateName} v{vp.version}
                  </span>
                </div>
                <p className="text-xs text-text-secondary m-0">{vp.purpose}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Full Runtime Metadata Pallet Inspector */}
      <section aria-labelledby="runtime-metadata-heading">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Layers className="w-5 h-5 text-purple-700" aria-hidden="true" />
            <h2 id="runtime-metadata-heading" className="text-lg font-bold m-0">
              Live Runtime Metadata Pallet Registry ({pallets.length})
            </h2>
          </div>
          <span className="text-xs text-text-secondary">
            RPC Connection Status: <strong>{status}</strong>
          </span>
        </div>

        <div className="data-table-container">
          <table className="data-table" aria-label="Compiled Substrate Runtime Pallets">
            <thead>
              <tr>
                <th scope="col">Pallet Index</th>
                <th scope="col">Pallet Name</th>
                <th scope="col">Domain</th>
                <th scope="col">Storage Items</th>
                <th scope="col">Extrinsic Calls / Events</th>
              </tr>
            </thead>
            <tbody>
              {pallets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-center py-8 text-text-secondary">
                    Connect to the Substrate WebSocket RPC to inspect live runtime metadata pallets.
                  </td>
                </tr>
              ) : (
                pallets.map((p) => (
                  <tr key={p.name} className="hoverable">
                    <td className="font-mono font-bold">#{p.index}</td>
                    <td className="font-mono font-bold text-text-primary">{p.name}</td>
                    <td>
                      {p.isCivicPallet ? (
                        <span className="badge badge-green">HAO Civic Governance</span>
                      ) : (
                        <span className="badge badge-slate">Substrate Core FRAME</span>
                      )}
                    </td>
                    <td className="font-bold">{p.storageCount} storage maps</td>
                    <td className="text-xs text-text-secondary">
                      {p.callsCount ? 'Dispatchable Calls Active' : 'Read-Only'} •{' '}
                      {p.eventsCount ? 'Emits Events' : 'No Events'}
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

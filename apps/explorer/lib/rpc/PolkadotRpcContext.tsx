'use client';

/**
 * PolkadotRpcProvider Context for Aequitas Nexus Civic Blockchain Explorer
 *
 * Manages browser-side @polkadot/api WebSocket connections with automatic failover
 * between primary and fallback RPC endpoints, streaming real-time block headers
 * and finalized heights just like Polkadot.js Apps Chain Explorer.
 */

import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { ApiPromise, WsProvider } from '@polkadot/api';

export type RpcConnectionStatus = 'CONNECTING' | 'CONNECTED' | 'FALLBACK' | 'OFFLINE';

export interface LiveBlockSummary {
  number: number;
  hash: string;
  parentHash: string;
  stateRoot: string;
  extrinsicsRoot: string;
  extrinsicCount?: number;
  timestamp: number;
}

export interface PolkadotRpcContextValue {
  api: ApiPromise | null;
  status: RpcConnectionStatus;
  activeEndpoint: string;
  chainName: string;
  nodeName: string;
  nodeVersion: string;
  specName: string;
  specVersion: number;
  bestBlock: number;
  finalizedBlock: number;
  recentBlocks: LiveBlockSummary[];
  switchEndpoint: (customWsUrl: string) => void;
  reconnect: () => void;
}

const DEFAULT_PRIMARY_WS =
  process.env.NEXT_PUBLIC_CHAIN_RPC_WS || 'ws://127.0.0.1:9944';
const DEFAULT_FALLBACK_WS =
  process.env.NEXT_PUBLIC_CHAIN_RPC_FALLBACK_WS || 'ws://localhost:9944';
const DEFAULT_CHAIN_NAME =
  process.env.NEXT_PUBLIC_CHAIN_NAME || 'Aequitas Nexus Civic Solochain';

const PolkadotRpcContext = createContext<PolkadotRpcContextValue>({
  api: null,
  status: 'CONNECTING',
  activeEndpoint: DEFAULT_PRIMARY_WS,
  chainName: DEFAULT_CHAIN_NAME,
  nodeName: 'solochain-node',
  nodeVersion: '1.0.0',
  specName: 'solo-runtime',
  specVersion: 100,
  bestBlock: 0,
  finalizedBlock: 0,
  recentBlocks: [],
  switchEndpoint: () => {},
  reconnect: () => {},
});

export function PolkadotRpcProvider({ children }: { children: React.ReactNode }) {
  const [api, setApi] = useState<ApiPromise | null>(null);
  const [status, setStatus] = useState<RpcConnectionStatus>('CONNECTING');
  const [activeEndpoint, setActiveEndpoint] = useState<string>(DEFAULT_PRIMARY_WS);
  const [chainName, setChainName] = useState<string>(DEFAULT_CHAIN_NAME);
  const [nodeName, setNodeName] = useState<string>('Aequitas Solochain Node');
  const [nodeVersion, setNodeVersion] = useState<string>('1.0.0');
  const [specName, setSpecName] = useState<string>('hao-solochain');
  const [specVersion, setSpecVersion] = useState<number>(100);
  const [bestBlock, setBestBlock] = useState<number>(0);
  const [finalizedBlock, setFinalizedBlock] = useState<number>(0);
  const [recentBlocks, setRecentBlocks] = useState<LiveBlockSummary[]>([]);

  const unsubNewHeadsRef = useRef<(() => void) | null>(null);
  const unsubFinalizedRef = useRef<(() => void) | null>(null);
  const apiRef = useRef<ApiPromise | null>(null);
  const providerRef = useRef<WsProvider | null>(null);

  const cleanupSubscriptions = useCallback(() => {
    if (unsubNewHeadsRef.current) {
      try {
        unsubNewHeadsRef.current();
      } catch {}
      unsubNewHeadsRef.current = null;
    }
    if (unsubFinalizedRef.current) {
      try {
        unsubFinalizedRef.current();
      } catch {}
      unsubFinalizedRef.current = null;
    }
    if (apiRef.current) {
      try {
        apiRef.current.disconnect();
      } catch {}
      apiRef.current = null;
    }
    if (providerRef.current) {
      try {
        providerRef.current.disconnect();
      } catch {}
      providerRef.current = null;
    }
  }, []);

  const connectToRpc = useCallback(
    async (targetEndpoint: string, isFallbackAttempt = false) => {
      cleanupSubscriptions();
      setStatus('CONNECTING');
      setActiveEndpoint(targetEndpoint);

      try {
        const provider = new WsProvider(targetEndpoint, 2500);
        providerRef.current = provider;

        const connectPromise = ApiPromise.create({
          provider,
          noInitWarn: true,
        });
        connectPromise.catch(() => {});

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('RPC connection timeout')), 8000)
        );

        const instance = await Promise.race([connectPromise, timeoutPromise]);
        apiRef.current = instance;
        setApi(instance);
        setStatus(isFallbackAttempt ? 'FALLBACK' : 'CONNECTED');

        // Fetch static chain telemetry
        try {
          const [sysChain, sysName, sysVersion, runtimeVer] = await Promise.all([
            instance.rpc.system.chain(),
            instance.rpc.system.name(),
            instance.rpc.system.version(),
            instance.rpc.state.getRuntimeVersion(),
          ]);
          setChainName(sysChain.toString() || DEFAULT_CHAIN_NAME);
          setNodeName(sysName.toString());
          setNodeVersion(sysVersion.toString());
          setSpecName(runtimeVer.specName.toString());
          setSpecVersion(runtimeVer.specVersion.toNumber());
        } catch {}

        // Subscribe to best block headers
        const unsubHeads = await instance.rpc.chain.subscribeNewHeads(async (header) => {
          const blockNum = header.number.toNumber();
          const blockHash = header.hash.toHex();
          setBestBlock(blockNum);

          const summary: LiveBlockSummary = {
            number: blockNum,
            hash: blockHash,
            parentHash: header.parentHash.toHex(),
            stateRoot: header.stateRoot.toHex(),
            extrinsicsRoot: header.extrinsicsRoot.toHex(),
            timestamp: Date.now(),
          };

          setRecentBlocks((prev) => {
            if (prev.some((b) => b.number === blockNum)) return prev;
            return [summary, ...prev].slice(0, 20);
          });
        });
        unsubNewHeadsRef.current = unsubHeads;

        // Subscribe to finalized block headers
        const unsubFin = await instance.rpc.chain.subscribeFinalizedHeads((header) => {
          setFinalizedBlock(header.number.toNumber());
        });
        unsubFinalizedRef.current = unsubFin;
      } catch {
        cleanupSubscriptions();
        if (!isFallbackAttempt && DEFAULT_FALLBACK_WS && DEFAULT_FALLBACK_WS !== targetEndpoint) {
          connectToRpc(DEFAULT_FALLBACK_WS, true);
        } else {
          setStatus('OFFLINE');
          setApi(null);
        }
      }
    },
    [cleanupSubscriptions]
  );

  useEffect(() => {
    connectToRpc(DEFAULT_PRIMARY_WS, false);
    return () => {
      cleanupSubscriptions();
    };
  }, [connectToRpc, cleanupSubscriptions]);

  const switchEndpoint = useCallback(
    (customWsUrl: string) => {
      try {
        const parsed = new URL(customWsUrl);
        const isAllowedLocal =
          process.env.NODE_ENV !== 'production' &&
          parsed.protocol === 'ws:' &&
          (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
        const isAllowedFoundationWss =
          parsed.protocol === 'wss:' &&
          (parsed.hostname === 'rpc.aequitasnexus.foundation' ||
            parsed.hostname === 'rpc-qa.aequitasnexus.foundation');
        if (!isAllowedFoundationWss && !isAllowedLocal) return;
        connectToRpc(parsed.toString(), false);
      } catch {
        return;
      }
    },
    [connectToRpc]
  );

  const reconnect = useCallback(() => {
    connectToRpc(DEFAULT_PRIMARY_WS, false);
  }, [connectToRpc]);

  return (
    <PolkadotRpcContext.Provider
      value={{
        api,
        status,
        activeEndpoint,
        chainName,
        nodeName,
        nodeVersion,
        specName,
        specVersion,
        bestBlock,
        finalizedBlock,
        recentBlocks,
        switchEndpoint,
        reconnect,
      }}
    >
      {children}
    </PolkadotRpcContext.Provider>
  );
}

export function usePolkadotRpc(): PolkadotRpcContextValue {
  return useContext(PolkadotRpcContext);
}

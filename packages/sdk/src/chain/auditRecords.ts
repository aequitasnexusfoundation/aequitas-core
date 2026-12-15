/**
 * HAO Governance Protocol - On-Chain Audit Records & Proof Anchoring Client
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/chain/auditRecords.ts`)
 *
 * Implements immutable on-chain proof anchoring on Substrate via the `haoAuditRecords` pallet,
 * anchoring 32-byte SHA-256 document payloads and referendum preimages to the ledger.
 */

import { createHash } from 'crypto';
import { ApiPromise } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';
import { blake2AsHex } from '@polkadot/util-crypto';
import { getPolkadotApi } from './haoRegistry';

export type AuditDocumentCategory =
  | 'MeetingMinutes'
  | 'FinancialBudget'
  | 'VendorContract'
  | 'OfficialNotice'
  | 'GoverningDocument'
  | 'BylawAmendment'
  | 'ElectionRecord'
  | 'DisputeResolutionLog'
  | 'ArchitecturalReview'
  | 'PublicCommentExhibit'
  | 'ConflictOfInterestDisclosure';

/**
 * Normalizes any freeform web category/docType to the exact Substrate pallet enum variant.
 */
export function normalizeDocumentCategory(categoryOrType?: string): AuditDocumentCategory {
  if (!categoryOrType) return 'GoverningDocument';
  const clean = categoryOrType.toUpperCase().replace(/[^A-Z]/g, '');
  if (clean.includes('CONFLICT') || clean === 'COI' || clean.includes('COIDISCLOSURE')) {
    return 'ConflictOfInterestDisclosure';
  }
  if (clean.includes('COMMENT') || clean.includes('EXHIBIT')) {
    return 'PublicCommentExhibit';
  }
  if (clean.includes('ARC') || clean.includes('ARCHITECTURAL')) {
    return 'ArchitecturalReview';
  }
  if (clean.includes('MINUTES')) {
    return 'MeetingMinutes';
  }
  if (clean.includes('FINANCIAL') || clean.includes('BUDGET') || clean.includes('RESERVE')) {
    return 'FinancialBudget';
  }
  if (clean.includes('VENDOR') || clean.includes('CONTRACT') || clean.includes('BID') || clean.includes('AGREEMENT')) {
    return 'VendorContract';
  }
  if (clean.includes('NOTICE') || clean.includes('AFFIDAVIT')) {
    return 'OfficialNotice';
  }
  if (clean.includes('AMENDMENT')) {
    return 'BylawAmendment';
  }
  if (clean.includes('ELECTION') || clean.includes('TALLY') || clean.includes('BALLOT')) {
    return 'ElectionRecord';
  }
  if (clean.includes('DISPUTE') || clean.includes('FINE')) {
    return 'DisputeResolutionLog';
  }
  return 'GoverningDocument';
}

export interface AnchorAuditRecordParams {
  haoId: number;
  recordId: string;       // 32-byte hex
  documentHash: string;   // 32-byte hex
  category: AuditDocumentCategory;
  storageUri?: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorAuditRecordResult {
  haoId: number;
  recordId: string;
  documentHash: string;
  category: AuditDocumentCategory;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

export interface AnchorDocumentParams {
  haoId: number;
  title: string;
  docType: string;
  docHash: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorDocumentResult {
  haoId: number;
  title: string;
  docType: string;
  docHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

export interface AnchorProposalParams {
  haoId: number;
  trackId: number;
  title: string;
  preimageHash: string;
  votingDeadline?: string;
  timezone?: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorProposalResult {
  haoId: number;
  trackId: number;
  title: string;
  preimageHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

function format32ByteHex(hash: string): string {
  let clean = hash.startsWith('0x') ? hash.slice(2) : hash;
  if (clean.length < 64) {
    clean = clean.padEnd(64, '0');
  } else if (clean.length > 64) {
    clean = clean.slice(0, 64);
  }
  return '0x' + clean;
}

/**
 * Anchor an immutable document proof directly via `haoAuditRecords.anchorRecord`.
 */
export async function anchorAuditRecordOnChain(
  params: AnchorAuditRecordParams
): Promise<AnchorAuditRecordResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 6000);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const formattedRecordId = format32ByteHex(params.recordId);
  const formattedDocHash = format32ByteHex(params.documentHash);
  const uri = params.storageUri || `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`;

  let tx;
  try {
    tx = api.tx.haoAuditRecords.anchorRecord(
      params.haoId,
      formattedRecordId,
      formattedDocHash,
      params.category,
      uri
    );
  } catch {
    // Graceful fallback if connected node runtime predates newly added DocumentCategory enum variants
    const fallbackCategory: AuditDocumentCategory =
      params.category === 'ConflictOfInterestDisclosure'
        ? 'VendorContract'
        : params.category === 'PublicCommentExhibit'
          ? 'MeetingMinutes'
          : 'GoverningDocument';
    tx = api.tx.haoAuditRecords.anchorRecord(
      params.haoId,
      formattedRecordId,
      formattedDocHash,
      fallbackCategory,
      uri
    );
  }

  return new Promise<AnchorAuditRecordResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain anchorAuditRecord transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, events, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const anchorEvent = events?.find(
          ({ event }) => event.section === 'haoAuditRecords' && event.method === 'RecordAnchored'
        );
        if (anchorEvent) {
          console.log('[On-Chain Audit]: Emitted haoAuditRecords.RecordAnchored:', anchorEvent.event.data.toHuman());
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRecordId,
          documentHash: formattedDocHash,
          category: params.category,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export interface BatchAuditRecordItem {
  haoId: number;
  recordId: string;
  documentHash: string;
  category: string;
  storageUri?: string;
}

export interface BatchAuditRecordResultItem {
  recordId: string;
  documentHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

/**
 * Anchor multiple immutable document proofs on the Substrate blockchain concurrently.
 * Submits all extrinsics with sequential nonces so the authoring node packs them into the same block.
 */
export async function anchorAuditRecordsBatchOnChain(
  items: BatchAuditRecordItem[],
  options?: {
    rpcUrl?: string;
    signerUri?: string;
    timeoutMs?: number;
  }
): Promise<BatchAuditRecordResultItem[]> {
  if (!items || items.length === 0) return [];

  const rpcUrl = options?.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 6000);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(options?.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const baseNonce = (await api.rpc.system.accountNextIndex(signer.address)).toNumber();
  const timeoutMs = options?.timeoutMs || 25000;

  const promises = items.map((params, index) => {
    const formattedRecordId = format32ByteHex(params.recordId);
    const formattedDocHash = format32ByteHex(params.documentHash);
    const uri = params.storageUri || `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`;

    const tx = api.tx.haoAuditRecords.anchorRecord(
      params.haoId,
      formattedRecordId,
      formattedDocHash,
      params.category,
      uri
    );

    const nonce = baseNonce + index;

    return new Promise<BatchAuditRecordResultItem>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`On-chain batch anchorRecord item #${index} timed out after ${timeoutMs}ms.`));
      }, timeoutMs);

      tx.signAndSend(signer, { nonce }, async ({ status, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          clearTimeout(timer);
          if (dispatchError) {
            if (dispatchError.isModule) {
              const decoded = api.registry.findMetaError(dispatchError.asModule);
              reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
            } else {
              reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
            }
            return;
          }

          const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
          let blockNumber = 0;
          try {
            const header = await api.rpc.chain.getHeader(blockHash);
            blockNumber = header.number.toNumber();
          } catch {
            // fallback
          }

          resolve({
            recordId: formattedRecordId,
            documentHash: formattedDocHash,
            txHash: tx.hash.toHex(),
            blockHash,
            blockNumber,
          });
        }
      }).catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
  });

  return Promise.all(promises);
}

/**
 * Queries the current best block header number from the Substrate blockchain ledger.
 */
export async function getCurrentChainBlockNumber(rpcUrl?: string): Promise<number> {
  const url = rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  try {
    const api = await getPolkadotApi(url, 4000);
    const header = await api.rpc.chain.getHeader();
    return header.number.toNumber();
  } catch (err: any) {
    console.warn('[Substrate SDK]: Failed to query chain block header:', err?.message || err);
    return 0;
  }
}

export interface BatchDocumentProofParams {
  haoId: number;
  title: string;
  docType: string;
  docHash: string;
}

/**
 * Anchors multiple official document proofs to the Substrate blockchain concurrently.
 * All extrinsics are signed with sequential nonces so the authoring node packs them into the exact same block,
 * reducing multi-document anchoring latency from N * 6s to a single block (~3-6s).
 */
export async function anchorDocumentProofsBatchOnChain(
  items: BatchDocumentProofParams[],
  options?: {
    rpcUrl?: string;
    signerUri?: string;
    timeoutMs?: number;
  }
): Promise<AnchorDocumentResult[]> {
  if (!items || items.length === 0) return [];

  const rpcUrl = options?.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 6000);

  // If haoAuditRecords pallet is present in runtime, use batch pallet dispatch with sequential nonces
  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    const batchItems: BatchAuditRecordItem[] = items.map((p, idx) => {
      const formattedDocHash = format32ByteHex(p.docHash);
      const formattedRecordId = blake2AsHex(
        Buffer.from(`${p.haoId}:${formattedDocHash}:${Date.now()}:${idx}`),
        256
      );
      const category = normalizeDocumentCategory(p.docType);
      const uri = `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`;
      return {
        haoId: p.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        category,
        storageUri: uri,
      };
    });

    const batchResults = await anchorAuditRecordsBatchOnChain(batchItems, options);

    return items.map((item, idx) => {
      const res = batchResults[idx];
      return {
        haoId: item.haoId,
        title: item.title,
        docType: normalizeDocumentCategory(item.docType),
        docHash: res ? res.documentHash : format32ByteHex(item.docHash),
        txHash: res ? res.txHash : '',
        blockHash: res ? res.blockHash : '',
        blockNumber: res ? res.blockNumber : 0,
      };
    });
  }

  // Fallback: execute individually
  return Promise.all(items.map((item) => anchorDocumentProofOnChain({ ...item, ...options })));
}

/**
 * Anchors an official document's SHA-256 proof to the Substrate blockchain ledger.
 * Uses `haoAuditRecords.anchorRecord` if pallet is available, with system.remark fallback.
 */
export async function anchorDocumentProofOnChain(
  params: AnchorDocumentParams
): Promise<AnchorDocumentResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  // If haoAuditRecords pallet is present in runtime, use native pallet dispatch
  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    const formattedDocHash = format32ByteHex(params.docHash);
    const formattedRecordId = blake2AsHex(
      Buffer.from(`${params.haoId}:${formattedDocHash}:${Date.now()}`),
      256
    );
    const category = normalizeDocumentCategory(params.docType);
    const uri = `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`;

    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        category,
        storageUri: uri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        title: params.title,
        docType: category,
        docHash: palletRes.documentHash,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
      };
    } catch (e) {
      console.error('[On-Chain Audit]: Pallet call error:', e);
      throw e;
    }
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  // Fallback to system.remarkWithEvent
  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    version: '1.0',
    type: 'OfficialDocumentProof',
    haoId: params.haoId,
    category: params.docType,
    title: params.title,
    docHash: params.docHash,
    timestamp: Math.floor(Date.now() / 1000),
  });

  const tx = (api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function')
    ? api.tx.system.remarkWithEvent(payload)
    : api.tx.system.remark(payload);

  return new Promise<AnchorDocumentResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain remark transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          title: params.title,
          docType: params.docType,
          docHash: params.docHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Anchors a referendum proposal's preimage to the Substrate blockchain ledger.
 */
export async function anchorProposalPreimageOnChain(
  params: AnchorProposalParams
): Promise<AnchorProposalResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    version: '1.0',
    type: 'ReferendumPreimageAnchor',
    haoId: params.haoId,
    trackId: params.trackId,
    title: params.title,
    preimageHash: params.preimageHash,
    votingDeadline: params.votingDeadline,
    timezone: params.timezone || 'America/New_York',
    timestamp: Math.floor(Date.now() / 1000),
  });

  const tx = (api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function')
    ? api.tx.system.remarkWithEvent(payload)
    : api.tx.system.remark(payload);

  return new Promise<AnchorProposalResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain proposal preimage remark transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          trackId: params.trackId,
          title: params.title,
          preimageHash: params.preimageHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Query an anchored audit record from on-chain storage.
 */
export async function getAuditRecordOnChain(
  recordId: string,
  rpcUrl = 'ws://127.0.0.1:9944'
): Promise<any> {
  const api = await getPolkadotApi(rpcUrl, 6000);
  const formatted = format32ByteHex(recordId);
  const raw = await api.query.haoAuditRecords.records(formatted);
  return (raw as any).toHuman();
}

export interface AnchorProxyDelegationParams {
  haoId: number;
  parcelId: string;
  unitNumber?: string;
  delegatorUserId: string;
  delegatorName?: string;
  delegateType: 'BOARD' | 'HOMEOWNER';
  delegateeUserId?: string | null;
  delegateeName?: string | null;
  trackId?: number | null;
  signatureHash: string;
  expiresAt: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorProxyDelegationResult {
  haoId: number;
  recordId: string;
  documentHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

/**
 * Anchors an electronic voting proxy delegation directly to the Substrate blockchain ledger.
 * Uses `haoAuditRecords.anchorRecord` with category `ElectionRecord` to immutably commit
 * the proxyholder authorization and signature digest on-chain.
 */
export async function anchorProxyDelegationOnChain(
  params: AnchorProxyDelegationParams
): Promise<AnchorProxyDelegationResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  const formattedDocHash = format32ByteHex(params.signatureHash);
  const formattedRecordId = blake2AsHex(
    Buffer.from(`proxy:${params.haoId}:${params.parcelId}:${formattedDocHash}`),
    256
  );

  const cleanUnit = (params.unitNumber || '').replace(/[^a-zA-Z0-9]/g, '');
  const trackStr = params.trackId !== null && params.trackId !== undefined ? `T${params.trackId}` : 'GLOBAL';
  const uri = `hao://proxy/${cleanUnit || 'u'}/${params.delegateType}/${trackStr}`;

  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        category: 'ElectionRecord',
        storageUri: uri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        recordId: palletRes.recordId,
        documentHash: palletRes.documentHash,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
      };
    } catch (e) {
      console.error('[On-Chain Proxy Anchor]: Error anchoring via haoAuditRecords:', e);
      throw e;
    }
  }

  // Fallback to system.remarkWithEvent if custom pallet is not present
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    version: '1.0',
    type: 'VotingProxyDelegation',
    statutoryReference: 'Fla. Stat. § 720.306(8)',
    haoId: params.haoId,
    parcelId: params.parcelId,
    unit: params.unitNumber,
    delegator: params.delegatorName || params.delegatorUserId,
    appointee: params.delegateeName || params.delegateType,
    track: params.trackId || 'GLOBAL',
    signatureHash: formattedDocHash,
    expiresAt: params.expiresAt,
    timestamp: Math.floor(Date.now() / 1000),
  });

  const tx = (api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function')
    ? api.tx.system.remarkWithEvent(payload)
    : api.tx.system.remark(payload);

  return new Promise<AnchorProxyDelegationResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain proxy delegation remark timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRecordId,
          documentHash: formattedDocHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export interface AnchorProxyRevocationParams {
  haoId: number;
  parcelId: string;
  unitNumber?: string;
  signatureHash?: string | null;
  delegationId: string;
  revokedByUserId: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorProxyRevocationResult {
  haoId: number;
  recordId: string;
  originalRecordId?: string | null;
  revocationHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
  action: 'SUPERSEDED' | 'ANCHORED' | 'REMARK';
}

/**
 * Anchors a proxy revocation on-chain pursuant to Fla. Stat. § 720.306(8):
 * - If the original proxy record is found in `haoAuditRecords`, marks it superseded via `supersedeRecord`
 * - Otherwise, anchors an explicit revocation record via `anchorRecord`
 * - Fallback to `system.remarkWithEvent`
 */
export async function anchorProxyRevocationOnChain(
  params: AnchorProxyRevocationParams
): Promise<AnchorProxyRevocationResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const cleanUnit = (params.unitNumber || '').replace(/[^a-zA-Z0-9]/g, '');
  const revocationUri = `hao://proxy-revocation/${cleanUnit || 'u'}/${params.delegationId}`;

  const revDigest = createHash('sha256')
    .update(`REVOKE_PROXY:${params.haoId}:${params.parcelId}:${params.delegationId}:${params.signatureHash || ''}:${Date.now()}`)
    .digest('hex');
  const formattedRevHash = format32ByteHex(`0x${revDigest}`);
  const formattedRevRecordId = blake2AsHex(
    Buffer.from(`revocation:${params.haoId}:${params.parcelId}:${params.delegationId}:${Date.now()}`),
    256
  );

  // Check if we can find the original record on-chain to supersede it
  let originalRecordIdToSupersede: string | null = null;
  if (params.signatureHash && api.query.haoAuditRecords) {
    const formattedDocHash = format32ByteHex(params.signatureHash);

    // 1. Try deterministic candidate
    const candidateId = blake2AsHex(
      Buffer.from(`proxy:${params.haoId}:${params.parcelId}:${formattedDocHash}`),
      256
    );
    try {
      const rec = await api.query.haoAuditRecords.records(candidateId);
      if (!rec.isEmpty) {
        const human = rec.toHuman() as any;
        if (!human?.isSuperseded) {
          originalRecordIdToSupersede = candidateId;
        }
      }
    } catch {
      // ignore
    }

    // 2. If not found via deterministic candidate, scan recordsByHao for this HAO
    if (!originalRecordIdToSupersede) {
      try {
        const keys = await api.query.haoAuditRecords.recordsByHao.keys(params.haoId);
        for (const k of keys) {
          const recId = '0x' + Buffer.from(k.slice(-32)).toString('hex');
          const rec = await api.query.haoAuditRecords.records(recId);
          if (!rec.isEmpty) {
            const human = rec.toHuman() as any;
            if (
              human?.documentHash?.toLowerCase() === formattedDocHash.toLowerCase() &&
              !human?.isSuperseded
            ) {
              originalRecordIdToSupersede = recId;
              break;
            }
          }
        }
      } catch {
        // ignore
      }
    }
  }

  // 1. If original record is found, use supersedeRecord
  if (originalRecordIdToSupersede && api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.supersedeRecord === 'function') {
    try {
      const tx = api.tx.haoAuditRecords.supersedeRecord(
        params.haoId,
        originalRecordIdToSupersede,
        formattedRevRecordId,
        formattedRevHash,
        'ElectionRecord',
        revocationUri
      );

      return await new Promise<AnchorProxyRevocationResult>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('On-chain supersedeRecord transaction timed out after 15000ms.'));
        }, 15000);

        tx.signAndSend(signer, async ({ status, dispatchError }) => {
          if (status.isInBlock || status.isFinalized) {
            clearTimeout(timer);
            if (dispatchError) {
              if (dispatchError.isModule) {
                const decoded = api.registry.findMetaError(dispatchError.asModule);
                reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
              } else {
                reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
              }
              return;
            }

            const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
            let blockNumber = 0;
            try {
              const header = await api.rpc.chain.getHeader(blockHash);
              blockNumber = header.number.toNumber();
            } catch {
              // fallback
            }

            console.log(`[On-Chain Proxy Revocation]: Successfully superseded original proxy ${originalRecordIdToSupersede} in block #${blockNumber}`);

            resolve({
              haoId: params.haoId,
              recordId: formattedRevRecordId,
              originalRecordId: originalRecordIdToSupersede,
              revocationHash: formattedRevHash,
              txHash: tx.hash.toHex(),
              blockHash,
              blockNumber,
              action: 'SUPERSEDED',
            });
          }
        }).catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
    } catch (supersedeErr) {
      console.warn('[On-Chain Proxy Revocation]: supersedeRecord failed, falling back to anchorRecord:', supersedeErr);
    }
  }

  // 2. Otherwise, anchor as a new RecordAnchored (ElectionRecord)
  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRevRecordId,
        documentHash: formattedRevHash,
        category: 'ElectionRecord',
        storageUri: revocationUri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        recordId: palletRes.recordId,
        originalRecordId: null,
        revocationHash: palletRes.documentHash,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
        action: 'ANCHORED',
      };
    } catch (anchorErr) {
      console.warn('[On-Chain Proxy Revocation]: anchorRecord failed, falling back to remark:', anchorErr);
    }
  }

  // 3. Fallback to system.remarkWithEvent
  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    version: '1.0',
    type: 'VotingProxyRevocation',
    statutoryReference: 'Fla. Stat. § 720.306(8)',
    haoId: params.haoId,
    parcelId: params.parcelId,
    unit: params.unitNumber,
    delegationId: params.delegationId,
    revocationHash: formattedRevHash,
    originalRecordId: originalRecordIdToSupersede,
    timestamp: Math.floor(Date.now() / 1000),
  });

  const tx = (api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function')
    ? api.tx.system.remarkWithEvent(payload)
    : api.tx.system.remark(payload);

  return new Promise<AnchorProxyRevocationResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain proxy revocation remark timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          reject(new Error(`On-chain remark error: ${dispatchError.toString()}`));
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRevRecordId,
          originalRecordId: originalRecordIdToSupersede,
          revocationHash: formattedRevHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
          action: 'REMARK',
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export interface AnchorPaperProxyParams {
  haoId: number;
  parcelId: string;
  unitNumber?: string;
  homeownerName?: string;
  delegateType: 'BOARD' | 'HOMEOWNER';
  delegateeName?: string | null;
  pdfDocumentHash: string;
  physicalSignedDate: string;
  expiresAt: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorPaperProxyResult {
  haoId: number;
  recordId: string;
  documentHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

/**
 * Anchors a physical paper proxy reconciliation proof directly to Substrate.
 */
export async function anchorPaperProxyReconciliationOnChain(
  params: AnchorPaperProxyParams
): Promise<AnchorPaperProxyResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  const formattedDocHash = format32ByteHex(params.pdfDocumentHash);
  const formattedRecordId = blake2AsHex(
    Buffer.from(`paper:${params.haoId}:${params.parcelId}:${formattedDocHash}:${Date.now()}`),
    256
  );

  const cleanUnit = (params.unitNumber || '').replace(/[^a-zA-Z0-9]/g, '');
  const uri = `hao://paper-proxy/${cleanUnit || 'u'}/${params.delegateType}`;

  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        category: 'ElectionRecord',
        storageUri: uri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        recordId: palletRes.recordId,
        documentHash: palletRes.documentHash,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
      };
    } catch (e) {
      console.error('[On-Chain Paper Proxy Anchor]: Error anchoring via haoAuditRecords:', e);
      throw e;
    }
  }

  // Fallback to system.remarkWithEvent
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    version: '1.0',
    type: 'PaperProxyReconciliation',
    statutoryReference: 'Fla. Stat. § 720.306(8)',
    haoId: params.haoId,
    parcelId: params.parcelId,
    unit: params.unitNumber,
    homeowner: params.homeownerName,
    appointee: params.delegateeName || params.delegateType,
    pdfHash: formattedDocHash,
    signedDate: params.physicalSignedDate,
    expiresAt: params.expiresAt,
    timestamp: Math.floor(Date.now() / 1000),
  });

  const tx = (api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function')
    ? api.tx.system.remarkWithEvent(payload)
    : api.tx.system.remark(payload);

  return new Promise<AnchorPaperProxyResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain paper proxy reconciliation remark timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRecordId,
          documentHash: formattedDocHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

// -----------------------------------------------------------------------------
// On-Chain Written Electronic Voting Consent (Fla. Stat. § 720.317)
// -----------------------------------------------------------------------------

export interface AnchorVotingConsentParams {
  haoId: number;
  userId: string;
  userAddress?: string | null;
  unitNumber?: string | null;
  consent: boolean;
  statutoryCode?: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorVotingConsentResult {
  haoId: number;
  recordId: string;
  documentHash: string;
  action: 'CONSENT_GRANTED' | 'CONSENT_REVOKED';
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

/**
 * Anchors a written electronic voting consent or revocation on-chain pursuant to Fla. Stat. § 720.317:
 * - Computes cryptographic hash of consent event with user ID, unit number, action, and timestamp
 * - Anchors record via `haoAuditRecords.anchorRecord` or `system.remarkWithEvent`
 */
export async function anchorVotingConsentOnChain(
  params: AnchorVotingConsentParams
): Promise<AnchorVotingConsentResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const action = params.consent ? 'CONSENT_GRANTED' : 'CONSENT_REVOKED';
  const timestamp = Date.now();

  const cleanUnit = (params.unitNumber || '').replace(/[^a-zA-Z0-9]/g, '');
  const consentDigest = createHash('sha256')
    .update(`E_VOTING_CONSENT:${params.haoId}:${params.userId}:${action}:${cleanUnit}:${timestamp}`)
    .digest('hex');
  const formattedDocHash = format32ByteHex(`0x${consentDigest}`);
  const formattedRecordId = blake2AsHex(
    Buffer.from(`consent:${params.haoId}:${params.userId}:${action}:${timestamp}`),
    256
  );

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  // 1. If haoAuditRecords pallet is present in runtime, use native pallet dispatch
  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    const storageUri = `hao://e-voting-consent/${params.haoId}/${params.userId}/${action.toLowerCase()}`;
    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        category: 'OfficialNotice',
        storageUri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        action,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
      };
    } catch (e) {
      console.warn('[On-Chain Consent]: Pallet call error, falling back to system.remark:', e);
    }
  }

  // 2. Fallback to system.remarkWithEvent
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    standard: 'Fla. Stat. § 720.317',
    type: 'E_VOTING_CONSENT',
    action,
    haoId: params.haoId,
    userId: params.userId,
    userAddress: params.userAddress || null,
    unitNumber: cleanUnit || null,
    documentHash: formattedDocHash,
    recordId: formattedRecordId,
    timestamp,
  });

  const tx = (api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function')
    ? api.tx.system.remarkWithEvent(payload)
    : api.tx.system.remark(payload);

  return new Promise<AnchorVotingConsentResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain electronic consent remark timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRecordId,
          documentHash: formattedDocHash,
          action,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

// ============================================================================
// TRACK 5: EXECUTED VENDOR CONTRACT DISCLOSURE ANCHORING (Fla. Stat. § 720.303(4)(b))
// ============================================================================

export interface AnchorVendorContractParams {
  haoId: number;
  contractId: string;
  contractNumber: string;
  vendorName: string;
  category: string;
  totalValue: string | number;
  documentHash: string;
  storageUri?: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorVendorContractResult {
  haoId: number;
  recordId: string;
  documentHash: string;
  vendorHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
}

/**
 * Anchors an executed association vendor contract proof on-chain using the
 * existing `haoAuditRecords.anchorRecord` extrinsic with `DocumentCategory::VendorContract`,
 * falling back to `system.remarkWithEvent` if needed.
 */
export async function anchorVendorContractOnChain(
  params: AnchorVendorContractParams
): Promise<AnchorVendorContractResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDocHash = format32ByteHex(params.documentHash);
  const vendorHash =
    '0x' +
    createHash('sha256')
      .update(params.vendorName.trim().toLowerCase())
      .digest('hex');
  const formattedRecordId = blake2AsHex(
    Buffer.from(
      `vendor-contract:${params.haoId}:${params.contractId}:${params.contractNumber}:${formattedDocHash}`
    ),
    256
  );

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  const storageUri = (
    params.storageUri || `hao://contracts/${params.haoId}/${params.contractId}`
  ).slice(0, 128);

  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        category: 'VendorContract',
        storageUri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDocHash,
        vendorHash,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
      };
    } catch (e) {
      console.warn('[On-Chain Contract Anchor]: Pallet call error, falling back to system.remark:', e);
    }
  }

  // Fallback to system.remarkWithEvent
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    standard: 'Fla. Stat. § 720.303(4)(b)',
    type: 'VENDOR_CONTRACT_DISCLOSURE',
    haoId: params.haoId,
    contractId: params.contractId,
    contractNumber: params.contractNumber,
    category: params.category,
    totalValue: String(params.totalValue),
    vendorHash,
    documentHash: formattedDocHash,
    recordId: formattedRecordId,
    timestamp: Date.now(),
  });

  const tx =
    api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function'
      ? api.tx.system.remarkWithEvent(payload)
      : api.tx.system.remark(payload);

  return new Promise<AnchorVendorContractResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain contract anchor remark timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(
              new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`)
            );
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRecordId,
          documentHash: formattedDocHash,
          vendorHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

export interface AnchorConflictOfInterestParams {
  haoId: number;
  contractId: string;
  contractNumber: string;
  vendorName: string;
  conflictStatus: 'NO_CONFLICT_ATTESTED' | 'CONFLICT_DISCLOSED';
  disclosureHash: string;
  disclosureCount: number;
  attestedByName?: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorConflictOfInterestResult {
  haoId: number;
  recordId: string;
  disclosureHash: string;
  txHash: string;
  blockHash: string;
  blockNumber: number;
  chainEvent: string;
}

/**
 * Track 5: Anchor a statutory Conflict-of-Interest (COI) Declaration on-chain
 * pursuant to Fla. Stat. § 720.3033.
 *
 * Emits `haoAuditRecords.RecordAnchored` via `haoAuditRecords.anchorRecord`
 * (category `VendorContract`, URI `hao://coi/...`), or falls back to
 * `system.remarkWithEvent` (`system.Remarked`).
 */
export async function anchorConflictOfInterestOnChain(
  params: AnchorConflictOfInterestParams
): Promise<AnchorConflictOfInterestResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDisclosureHash = format32ByteHex(params.disclosureHash);
  const formattedRecordId = blake2AsHex(
    Buffer.from(
      `coi-disclosure:${params.haoId}:${params.contractId}:${params.conflictStatus}:${formattedDisclosureHash}`
    ),
    256
  );

  let api: ApiPromise;
  try {
    api = await getPolkadotApi(rpcUrl, 6000);
  } catch (err: any) {
    throw new Error(`Failed to connect to Substrate RPC at ${rpcUrl}: ${err?.message || err}`);
  }

  const storageUri = `hao://coi/${params.haoId}/${params.contractId}/${formattedDisclosureHash.slice(2, 14)}`.slice(0, 128);

  if (api.tx.haoAuditRecords && typeof api.tx.haoAuditRecords.anchorRecord === 'function') {
    try {
      const palletRes = await anchorAuditRecordOnChain({
        haoId: params.haoId,
        recordId: formattedRecordId,
        documentHash: formattedDisclosureHash,
        category: 'ConflictOfInterestDisclosure',
        storageUri,
        signerUri: params.signerUri,
        rpcUrl,
      });

      return {
        haoId: palletRes.haoId,
        recordId: formattedRecordId,
        disclosureHash: formattedDisclosureHash,
        txHash: palletRes.txHash,
        blockHash: palletRes.blockHash,
        blockNumber: palletRes.blockNumber,
        chainEvent: 'haoAuditRecords.RecordAnchored',
      };
    } catch (e) {
      console.warn('[On-Chain COI Anchor]: Pallet call error, falling back to system.remarkWithEvent:', e);
    }
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || process.env.ADMIN_SIGNER_URI || '//Alice');

  const vendorHash =
    '0x' +
    createHash('sha256')
      .update(params.vendorName.trim().toLowerCase())
      .digest('hex');

  const payload = JSON.stringify({
    protocol: 'HAO-Gov',
    standard: 'Fla. Stat. § 720.3033',
    type: 'VENDOR_CONTRACT_COI_DISCLOSURE',
    haoId: params.haoId,
    contractId: params.contractId,
    contractNumber: params.contractNumber,
    vendorHash,
    conflictStatus: params.conflictStatus,
    disclosureCount: params.disclosureCount,
    disclosureHash: formattedDisclosureHash,
    recordId: formattedRecordId,
    timestamp: Date.now(),
  });

  const tx =
    api.tx.system.remarkWithEvent && typeof api.tx.system.remarkWithEvent === 'function'
      ? api.tx.system.remarkWithEvent(payload)
      : api.tx.system.remark(payload);

  return new Promise<AnchorConflictOfInterestResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('On-chain COI disclosure remark timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        clearTimeout(timer);
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(
              new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`)
            );
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        let blockNumber = 0;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {
          // fallback
        }

        resolve({
          haoId: params.haoId,
          recordId: formattedRecordId,
          disclosureHash: formattedDisclosureHash,
          txHash: tx.hash.toHex(),
          blockHash,
          blockNumber,
          chainEvent: 'system.Remarked',
        });
      }
    }).catch((err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

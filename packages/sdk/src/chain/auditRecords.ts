/**
 * HAO Governance Protocol - On-Chain Audit Records & Proof Anchoring Client
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/chain/auditRecords.ts`)
 *
 * Implements immutable zero-PII on-chain proof anchoring on Substrate strictly via
 * the `haoAuditRecords` pallet (fail-closed; zero plaintext PII remark fallbacks,
 * zero `//Alice` default signers, strict 32-byte hex validation).
 */

import { createHash } from 'crypto';
import { Keyring } from '@polkadot/keyring';
import { blake2AsHex } from '@polkadot/util-crypto';
import { getPolkadotApi, requireSignerUri, validate32ByteHex } from './haoRegistry';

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
  recordId: string; // 32-byte hex
  documentHash: string; // 32-byte hex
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

/**
 * Anchor an immutable document proof directly via `haoAuditRecords.anchorRecord`.
 */
export async function anchorAuditRecordOnChain(
  params: AnchorAuditRecordParams
): Promise<AnchorAuditRecordResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 25000);

  if (!api.tx.haoAuditRecords || typeof api.tx.haoAuditRecords.anchorRecord !== 'function') {
    throw new Error('On-chain pallet haoAuditRecords.anchorRecord is unavailable on target runtime.');
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const formattedRecordId = validate32ByteHex(params.recordId, 'recordId');
  const formattedDocHash = validate32ByteHex(params.documentHash, 'documentHash');
  const uri = (params.storageUri || `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`).slice(0, 128);

  const tx = api.tx.haoAuditRecords.anchorRecord(
    params.haoId,
    formattedRecordId,
    formattedDocHash,
    params.category,
    uri
  );

  return new Promise<AnchorAuditRecordResult>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    const cleanup = () => {
      clearTimeout(timer);
      if (unsub) {
        try {
          unsub();
        } catch {}
        unsub = undefined;
      }
      keyring.removePair(signer.address);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('On-chain anchorAuditRecord transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, async ({ status, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        cleanup();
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
        } catch {}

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
    })
      .then((u) => {
        unsub = u;
      })
      .catch((err) => {
        cleanup();
        reject(err);
      });
  });
}

export interface BatchAuditRecordItem {
  haoId: number;
  recordId: string;
  documentHash: string;
  category: AuditDocumentCategory | string;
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
 * Anchor multiple immutable document proofs concurrently with sequential nonces.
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
  const api = await getPolkadotApi(rpcUrl, 25000);

  if (!api.tx.haoAuditRecords || typeof api.tx.haoAuditRecords.anchorRecord !== 'function') {
    throw new Error('On-chain pallet haoAuditRecords.anchorRecord is unavailable on target runtime.');
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(options?.signerUri));

  try {
    const baseNonce = (await api.rpc.system.accountNextIndex(signer.address)).toNumber();
    const timeoutMs = options?.timeoutMs || 25000;

    const promises = items.map((params, index) => {
      const formattedRecordId = validate32ByteHex(params.recordId, `recordId[${index}]`);
      const formattedDocHash = validate32ByteHex(params.documentHash, `documentHash[${index}]`);
      const uri = (params.storageUri || `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`).slice(
        0,
        128
      );

      const tx = api.tx.haoAuditRecords.anchorRecord(
        params.haoId,
        formattedRecordId,
        formattedDocHash,
        params.category,
        uri
      );
      const nonce = baseNonce + index;

      return new Promise<BatchAuditRecordResultItem>((resolve, reject) => {
        let unsub: (() => void) | undefined;
        const cleanup = () => {
          clearTimeout(timer);
          if (unsub) {
            try {
              unsub();
            } catch {}
            unsub = undefined;
          }
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(
            new Error(`On-chain batch anchorRecord item #${index} timed out after ${timeoutMs}ms.`)
          );
        }, timeoutMs);

        tx.signAndSend(signer, { nonce }, async ({ status, dispatchError }) => {
          if (status.isInBlock || status.isFinalized) {
            cleanup();
            if (dispatchError) {
              if (dispatchError.isModule) {
                const decoded = api.registry.findMetaError(dispatchError.asModule);
                reject(
                  new Error(
                    `On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`
                  )
                );
              } else {
                reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
              }
              return;
            }

            const blockHash = status.isInBlock
              ? status.asInBlock.toHex()
              : status.asFinalized.toHex();
            let blockNumber = 0;
            try {
              const header = await api.rpc.chain.getHeader(blockHash);
              blockNumber = header.number.toNumber();
            } catch {}

            resolve({
              recordId: formattedRecordId,
              documentHash: formattedDocHash,
              txHash: tx.hash.toHex(),
              blockHash,
              blockNumber,
            });
          }
        })
          .then((u) => {
            unsub = u;
          })
          .catch((err) => {
            cleanup();
            reject(err);
          });
      });
    });

    return await Promise.all(promises);
  } finally {
    keyring.removePair(signer.address);
  }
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
 * Anchors multiple official document proofs concurrently via `haoAuditRecords`.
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

  const batchItems: BatchAuditRecordItem[] = items.map((p, idx) => {
    const formattedDocHash = validate32ByteHex(p.docHash, `docHash[${idx}]`);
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
      docHash: res ? res.documentHash : validate32ByteHex(item.docHash, 'docHash'),
      txHash: res ? res.txHash : '',
      blockHash: res ? res.blockHash : '',
      blockNumber: res ? res.blockNumber : 0,
    };
  });
}

/**
 * Anchors an official document's SHA-256 proof strictly via `haoAuditRecords.anchorRecord`.
 */
export async function anchorDocumentProofOnChain(
  params: AnchorDocumentParams
): Promise<AnchorDocumentResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDocHash = validate32ByteHex(params.docHash, 'docHash');
  const formattedRecordId = blake2AsHex(
    Buffer.from(`${params.haoId}:${formattedDocHash}:${Date.now()}`),
    256
  );
  const category = normalizeDocumentCategory(params.docType);
  const uri = `ipfs://bafybeic${formattedDocHash.slice(2, 34)}`;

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
}

/**
 * Anchors a referendum proposal preimage digest via `haoAuditRecords.anchorRecord` (zero PII).
 */
export async function anchorProposalPreimageOnChain(
  params: AnchorProposalParams
): Promise<AnchorProposalResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedPreimage = validate32ByteHex(params.preimageHash, 'preimageHash');
  const recordId = blake2AsHex(
    Buffer.from(`preimage:${params.haoId}:${params.trackId}:${formattedPreimage}:${Date.now()}`),
    256
  );

  const palletRes = await anchorAuditRecordOnChain({
    haoId: params.haoId,
    recordId,
    documentHash: formattedPreimage,
    category: 'OfficialNotice',
    storageUri: `hao://referenda/${params.haoId}/track-${params.trackId}`,
    signerUri: params.signerUri,
    rpcUrl,
  });

  return {
    haoId: params.haoId,
    trackId: params.trackId,
    title: params.title,
    preimageHash: formattedPreimage,
    txHash: palletRes.txHash,
    blockHash: palletRes.blockHash,
    blockNumber: palletRes.blockNumber,
  };
}

/**
 * Query an anchored audit record from on-chain storage.
 */
export async function getAuditRecordOnChain(
  recordId: string,
  rpcUrl = 'ws://127.0.0.1:9944'
): Promise<any> {
  const api = await getPolkadotApi(rpcUrl, 6000);
  const formatted = validate32ByteHex(recordId, 'recordId');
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
 * Anchors an electronic voting proxy delegation strictly via `haoAuditRecords.anchorRecord`
 * (zero PII: never writes homeowner names or unit numbers to public chain remarks).
 */
export async function anchorProxyDelegationOnChain(
  params: AnchorProxyDelegationParams
): Promise<AnchorProxyDelegationResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDocHash = validate32ByteHex(params.signatureHash, 'signatureHash');
  const formattedRecordId = blake2AsHex(
    Buffer.from(`proxy:${params.haoId}:${params.parcelId}:${formattedDocHash}`),
    256
  );
  const trackStr =
    params.trackId !== null && params.trackId !== undefined ? `T${params.trackId}` : 'GLOBAL';
  const uri = `hao://proxy/${params.haoId}/${params.delegateType}/${trackStr}`.slice(0, 128);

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
}

export interface AnchorProxyRevocationParams {
  haoId: number;
  parcelId: string;
  unitNumber?: string;
  signatureHash?: string | null;
  originalRecordId?: string | null;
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
  action: 'SUPERSEDED' | 'ANCHORED';
}

/**
 * Anchors a proxy revocation strictly via `haoAuditRecords` (`supersedeRecord` if the
 * deterministic original record exists, otherwise `anchorRecord`). Zero PII, zero unbounded scans.
 */
export async function anchorProxyRevocationOnChain(
  params: AnchorProxyRevocationParams
): Promise<AnchorProxyRevocationResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 25000);

  if (!api.tx.haoAuditRecords || typeof api.tx.haoAuditRecords.anchorRecord !== 'function') {
    throw new Error('On-chain pallet haoAuditRecords is unavailable on target runtime.');
  }

  const revocationUri = `hao://proxy-revocation/${params.haoId}/${params.delegationId}`.slice(0, 128);
  const revDigest = createHash('sha256')
    .update(
      `REVOKE_PROXY:${params.haoId}:${params.parcelId}:${params.delegationId}:${params.signatureHash || ''}:${Date.now()}`
    )
    .digest('hex');
  const formattedRevHash = `0x${revDigest}`;
  const formattedRevRecordId = blake2AsHex(
    Buffer.from(`revocation:${params.haoId}:${params.parcelId}:${params.delegationId}:${Date.now()}`),
    256
  );

  // Deterministic lookup only (no unbounded recordsByHao.keys() scan)
  let originalRecordIdToSupersede: string | null = null;
  const candidateId = params.originalRecordId
    ? validate32ByteHex(params.originalRecordId, 'originalRecordId')
    : params.signatureHash
      ? blake2AsHex(
          Buffer.from(
            `proxy:${params.haoId}:${params.parcelId}:${validate32ByteHex(params.signatureHash, 'signatureHash')}`
          ),
          256
        )
      : null;

  if (candidateId && api.query.haoAuditRecords) {
    try {
      const rec = await api.query.haoAuditRecords.records(candidateId);
      if (!rec.isEmpty) {
        const human = rec.toHuman() as any;
        if (!human?.isSuperseded) {
          originalRecordIdToSupersede = candidateId;
        }
      }
    } catch {}
  }

  if (
    originalRecordIdToSupersede &&
    typeof api.tx.haoAuditRecords.supersedeRecord === 'function'
  ) {
    const keyring = new Keyring({ type: 'sr25519' });
    const signer = keyring.addFromUri(requireSignerUri(params.signerUri));
    const tx = api.tx.haoAuditRecords.supersedeRecord(
      params.haoId,
      originalRecordIdToSupersede,
      formattedRevRecordId,
      formattedRevHash,
      'ElectionRecord',
      revocationUri
    );

    return new Promise<AnchorProxyRevocationResult>((resolve, reject) => {
      let unsub: (() => void) | undefined;
      const cleanup = () => {
        clearTimeout(timer);
        if (unsub) {
          try {
            unsub();
          } catch {}
          unsub = undefined;
        }
        keyring.removePair(signer.address);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('On-chain supersedeRecord transaction timed out after 15000ms.'));
      }, 15000);

      tx.signAndSend(signer, async ({ status, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          cleanup();
          if (dispatchError) {
            if (dispatchError.isModule) {
              const decoded = api.registry.findMetaError(dispatchError.asModule);
              reject(
                new Error(
                  `On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`
                )
              );
            } else {
              reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
            }
            return;
          }

          const blockHash = status.isInBlock
            ? status.asInBlock.toHex()
            : status.asFinalized.toHex();
          let blockNumber = 0;
          try {
            const header = await api.rpc.chain.getHeader(blockHash);
            blockNumber = header.number.toNumber();
          } catch {}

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
      })
        .then((u) => {
          unsub = u;
        })
        .catch((err) => {
          cleanup();
          reject(err);
        });
    });
  }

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
 * Anchors a physical paper proxy reconciliation proof strictly via `haoAuditRecords` (zero PII).
 */
export async function anchorPaperProxyReconciliationOnChain(
  params: AnchorPaperProxyParams
): Promise<AnchorPaperProxyResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDocHash = validate32ByteHex(params.pdfDocumentHash, 'pdfDocumentHash');
  const formattedRecordId = blake2AsHex(
    Buffer.from(`paper:${params.haoId}:${params.parcelId}:${formattedDocHash}:${Date.now()}`),
    256
  );
  const uri = `hao://paper-proxy/${params.haoId}/${params.delegateType}`.slice(0, 128);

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
}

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
 * Anchors written electronic voting consent/revocation (Fla. Stat. § 720.317)
 * strictly via `haoAuditRecords` using hashed identifiers (zero PII on-chain).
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
  const formattedDocHash = `0x${consentDigest}`;
  const formattedRecordId = blake2AsHex(
    Buffer.from(`consent:${params.haoId}:${params.userId}:${action}:${timestamp}`),
    256
  );
  const storageUri = `hao://e-voting-consent/${params.haoId}/${action.toLowerCase()}`.slice(0, 128);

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
}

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
 * Anchors an executed association vendor contract proof strictly via `haoAuditRecords`.
 */
export async function anchorVendorContractOnChain(
  params: AnchorVendorContractParams
): Promise<AnchorVendorContractResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDocHash = validate32ByteHex(params.documentHash, 'documentHash');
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
  const storageUri = (
    params.storageUri || `hao://contracts/${params.haoId}/${params.contractId}`
  ).slice(0, 128);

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
 * Track 5: Anchor a statutory Conflict-of-Interest (COI) Declaration strictly via `haoAuditRecords`.
 */
export async function anchorConflictOfInterestOnChain(
  params: AnchorConflictOfInterestParams
): Promise<AnchorConflictOfInterestResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const formattedDisclosureHash = validate32ByteHex(params.disclosureHash, 'disclosureHash');
  const formattedRecordId = blake2AsHex(
    Buffer.from(
      `coi-disclosure:${params.haoId}:${params.contractId}:${params.conflictStatus}:${formattedDisclosureHash}`
    ),
    256
  );
  const storageUri =
    `hao://coi/${params.haoId}/${params.contractId}/${formattedDisclosureHash.slice(2, 14)}`.slice(
      0,
      128
    );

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
}

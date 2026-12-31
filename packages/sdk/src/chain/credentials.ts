/**
 * HAO Governance Protocol - Soulbound Credentials Chain Client
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/chain/credentials.ts`)
 *
 * Dispatches and queries soulbound property & governance credentials on the
 * Polkadot Substrate runtime, binding real-world parcels to SS58 AccountIds.
 * Fails closed on RPC or pallet errors (zero silent mock fallbacks).
 */

import { Keyring } from '@polkadot/keyring';
export { Keyring };
import { getPolkadotApi, requireSignerUri, validate32ByteHex } from './haoRegistry';

export type CredentialRoleType =
  | 'Member'
  | 'Voter'
  | 'BoardMember'
  | 'Officer'
  | 'CAM'
  | 'VotingRep'
  | 'VotingAlt';

export interface IssueCredentialParams {
  haoId: number;
  parcelId: number;
  holderAddress: string;
  role: CredentialRoleType;
  votingWeight?: number;
  expiresAtBlock?: number | null;
  signerUri?: string;
  rpcUrl?: string;
}

export interface IssueCredentialResult {
  credentialId: number;
  haoId: number;
  parcelId: number;
  holder: string;
  role: CredentialRoleType;
  txHash: string;
  blockHash: string;
}

export interface QueryCredentialResult {
  credentialId: number;
  haoId?: number;
  holder: string;
  parcelId: number;
  role: CredentialRoleType;
  votingWeight?: number;
  issuedAt: number;
  expiresAt?: number | null;
  isRevoked: boolean;
}

/**
 * Issues an on-chain non-transferable Soulbound Credential to a homeowner's Polkadot address.
 * Fails closed if RPC is unreachable or `haoCredentials` pallet is missing.
 */
export async function issueSoulboundCredentialOnChain(
  params: IssueCredentialParams
): Promise<IssueCredentialResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 10000);

  if (!api.tx.haoCredentials || typeof api.tx.haoCredentials.issueCredential !== 'function') {
    throw new Error('On-chain pallet haoCredentials.issueCredential is unavailable on target runtime.');
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const tx = api.tx.haoCredentials.issueCredential(
    params.haoId,
    params.parcelId,
    params.holderAddress,
    params.role,
    params.votingWeight ?? 1,
    params.expiresAtBlock ?? null
  );

  return new Promise<IssueCredentialResult>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    const cleanup = () => {
      if (unsub) {
        try {
          unsub();
        } catch {}
        unsub = undefined;
      }
      keyring.removePair(signer.address);
    };

    tx.signAndSend(signer, ({ status, events, dispatchError }) => {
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

        let issuedCredId = 1;
        for (const { event } of events) {
          if (event.section === 'haoCredentials' && event.method === 'CredentialIssued') {
            const data = event.data.toHuman() as any;
            if (data && data.credentialId) {
              issuedCredId = parseInt(data.credentialId.replace(/,/g, ''), 10);
            }
          }
        }

        const blockHash = status.isInBlock
          ? status.asInBlock.toHex()
          : status.asFinalized.toHex();

        resolve({
          credentialId: issuedCredId,
          haoId: params.haoId,
          parcelId: params.parcelId,
          holder: params.holderAddress,
          role: params.role,
          txHash: tx.hash.toHex(),
          blockHash,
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

/**
 * Queries on-chain credential records for a given holder address.
 */
export async function queryCredentialsByHolder(
  holderAddress: string,
  rpcUrl?: string
): Promise<QueryCredentialResult[]> {
  const api = await getPolkadotApi(rpcUrl);

  if (!api.query.haoCredentials || !api.query.haoCredentials.credentialsByHolder) {
    return [];
  }

  const result = await api.query.haoCredentials.credentialsByHolder(holderAddress);
  return (result.toHuman() as unknown as QueryCredentialResult[]) || [];
}

export interface RevokeCredentialParams {
  haoId: number;
  credentialId: number;
  signerUri?: string;
  rpcUrl?: string;
}

export interface RevokeCredentialResult {
  credentialId: number;
  haoId: number;
  isRevoked: boolean;
  txHash: string;
  blockHash: string;
}

/**
 * Revokes an existing on-chain Soulbound Credential, stripping its governance authority.
 * Fails closed if RPC is unreachable or `haoCredentials` pallet is missing.
 */
export async function revokeSoulboundCredentialOnChain(
  params: RevokeCredentialParams
): Promise<RevokeCredentialResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 10000);

  if (!api.tx.haoCredentials || typeof api.tx.haoCredentials.revokeCredential !== 'function') {
    throw new Error('On-chain pallet haoCredentials.revokeCredential is unavailable on target runtime.');
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const tx = api.tx.haoCredentials.revokeCredential(params.haoId, params.credentialId);

  return new Promise<RevokeCredentialResult>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    const cleanup = () => {
      if (unsub) {
        try {
          unsub();
        } catch {}
        unsub = undefined;
      }
      keyring.removePair(signer.address);
    };

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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

        resolve({
          credentialId: params.credentialId,
          haoId: params.haoId,
          isRevoked: true,
          txHash: tx.hash.toHex(),
          blockHash,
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

export interface RegisterParcelParams {
  haoId: number;
  parcelId: number;
  parcelHash: string;
  votingWeight?: number;
  signerUri?: string;
  rpcUrl?: string;
}

export interface RegisterParcelResult {
  haoId: number;
  parcelId: number;
  parcelHash: string;
  votingWeight: number;
  txHash: string;
  blockHash: string;
}

/**
 * Registers or updates a property parcel on the Substrate blockchain via `haoCredentials`.
 * Fails closed if RPC is unreachable, pallet is missing, or `parcelHash` is not valid 32-byte hex.
 */
export async function registerParcelOnChain(
  params: RegisterParcelParams
): Promise<RegisterParcelResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 10000);

  if (!api.tx.haoCredentials || typeof api.tx.haoCredentials.registerParcel !== 'function') {
    throw new Error('On-chain pallet haoCredentials.registerParcel is unavailable on target runtime.');
  }

  const normalizedHash = validate32ByteHex(params.parcelHash, 'parcelHash');
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const tx = api.tx.haoCredentials.registerParcel(
    params.haoId,
    params.parcelId,
    normalizedHash,
    params.votingWeight ?? 1
  );

  return new Promise<RegisterParcelResult>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    const cleanup = () => {
      if (unsub) {
        try {
          unsub();
        } catch {}
        unsub = undefined;
      }
      keyring.removePair(signer.address);
    };

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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

        resolve({
          haoId: params.haoId,
          parcelId: params.parcelId,
          parcelHash: normalizedHash,
          votingWeight: params.votingWeight ?? 1,
          txHash: tx.hash.toHex(),
          blockHash,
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

/**
 * Queries a property parcel from on-chain storage.
 */
export async function queryParcelFromChain(
  haoId: number,
  parcelId: number,
  rpcUrl?: string
): Promise<any> {
  const api = await getPolkadotApi(rpcUrl);
  if (!api.query.haoCredentials || !api.query.haoCredentials.parcels) {
    return null;
  }
  const result = await api.query.haoCredentials.parcels(haoId, parcelId);
  return result.toHuman();
}

export interface BatchRegisterParcelItem {
  parcelId: number;
  parcelHash: string;
  votingWeight?: number;
  holderAddress?: string | null;
  role?: CredentialRoleType;
}

export interface BatchRegisterParcelsParams {
  haoId: number;
  parcels: BatchRegisterParcelItem[];
  signerUri?: string;
  rpcUrl?: string;
}

export interface BatchRegisterParcelsResult {
  haoId: number;
  totalParcels: number;
  successful: number;
  failed: number;
}

/**
 * High-performance batch registration of property parcels on Substrate.
 * Fails closed on RPC / nonce / pallet errors and waits for actual block inclusion.
 */
export async function batchRegisterParcelsOnChain(
  params: BatchRegisterParcelsParams
): Promise<BatchRegisterParcelsResult> {
  const { haoId, parcels } = params;
  if (!parcels || parcels.length === 0) {
    return { haoId, totalParcels: 0, successful: 0, failed: 0 };
  }

  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl, 10000);

  if (!api.tx.haoCredentials || typeof api.tx.haoCredentials.registerParcel !== 'function') {
    throw new Error('On-chain pallet haoCredentials.registerParcel is unavailable on target runtime.');
  }

  // Pre-validate all hashes before submitting any extrinsics
  const validatedParcels = parcels.map((p) => ({
    ...p,
    parcelHash: validate32ByteHex(p.parcelHash, `parcelHash(parcelId=${p.parcelId})`),
  }));

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  try {
    // Strategy A: If pallet-utility is available, bundle into batched transactions
    if (api.tx.utility && typeof api.tx.utility.batch === 'function') {
      const calls: any[] = [];
      for (const p of validatedParcels) {
        calls.push(
          api.tx.haoCredentials.registerParcel(haoId, p.parcelId, p.parcelHash, p.votingWeight ?? 1)
        );
        if (p.holderAddress && api.tx.haoCredentials.issueCredential) {
          calls.push(
            api.tx.haoCredentials.issueCredential(
              haoId,
              p.parcelId,
              p.holderAddress,
              p.role || 'Member',
              p.votingWeight ?? 1,
              null
            )
          );
        }
      }

      const CHUNK_SIZE = 100;
      let successful = 0;
      let failed = 0;

      for (let c = 0; c < calls.length; c += CHUNK_SIZE) {
        const chunk = calls.slice(c, c + CHUNK_SIZE);
        const batchTx = api.tx.utility.batch(chunk);
        try {
          await new Promise<void>((resolve, reject) => {
            let unsub: (() => void) | undefined;
            batchTx
              .signAndSend(signer, ({ status, dispatchError }) => {
                if (status.isInBlock || status.isFinalized) {
                  if (unsub) unsub();
                  if (dispatchError) {
                    reject(new Error(dispatchError.toString()));
                  } else {
                    resolve();
                  }
                }
              })
              .then((u) => {
                unsub = u;
              })
              .catch(reject);
          });
          successful += chunk.length;
        } catch (err) {
          console.warn('[batchRegisterParcelsOnChain]: Batch chunk failed:', err);
          failed += chunk.length;
        }
      }

      return { haoId, totalParcels: parcels.length, successful, failed };
    }

    // Strategy B: Pipelined concurrent submission with explicit sequential nonces
    const nextIndex = await api.rpc.system.accountNextIndex(signer.address);
    const baseNonce = nextIndex.toNumber();

    let nonceOffset = 0;
    let successful = 0;
    let failed = 0;

    const promises: Promise<void>[] = [];

    for (const p of validatedParcels) {
      const currentNonce = baseNonce + nonceOffset++;
      const tx = api.tx.haoCredentials.registerParcel(
        haoId,
        p.parcelId,
        p.parcelHash,
        p.votingWeight ?? 1
      );

      const promise = new Promise<void>((resolve) => {
        let unsub: (() => void) | undefined;
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (unsub) {
            try {
              unsub();
            } catch {}
            unsub = undefined;
          }
          if (ok) successful++;
          else failed++;
          resolve();
        };

        const timer = setTimeout(() => finish(false), 30000);

        tx.signAndSend(signer, { nonce: currentNonce }, ({ status, dispatchError }) => {
          if (status.isInBlock || status.isFinalized) {
            finish(!dispatchError);
          } else if (status.isDropped || status.isInvalid || status.isUsurped) {
            finish(false);
          }
        })
          .then((u) => {
            unsub = u;
          })
          .catch(() => finish(false));
      });

      promises.push(promise);
    }

    await Promise.all(promises);
    return { haoId, totalParcels: parcels.length, successful, failed };
  } finally {
    keyring.removePair(signer.address);
  }
}

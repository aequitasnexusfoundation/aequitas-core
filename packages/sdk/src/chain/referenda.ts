/**
 * HAO Governance Protocol - Referenda Pallet SDK Implementation
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/chain/referenda.ts`)
 *
 * Compatible with runtime `spec_version: 105` / `transaction_version: 2`.
 * Fails closed on missing signers or malformed 32-byte hashes and unsubscribes all RPC listeners.
 */

import { Keyring } from '@polkadot/keyring';
import { getPolkadotApi, requireSignerUri, validate32ByteHex } from './haoRegistry';

export interface CreateReferendumParams {
  haoId: number;
  trackId: number;
  title: string;
  preimageHash: string;
  votingDurationBlocks?: number;
  signerUri?: string;
  rpcUrl?: string;
}

export interface CreateReferendumResult {
  referendumId: number;
  blockHash: string;
  blockNumber: number | null;
  txHash: string;
  votingEndsAt: number;
  submitter: string;
}

export interface CastPublicVoteParams {
  referendumId: number;
  vote: boolean;
  signerUri: string;
  rpcUrl?: string;
}

export interface CastPublicVoteForParams {
  referendumId: number;
  voterAddress: string;
  vote: boolean;
  signerUri?: string;
  rpcUrl?: string;
}

export interface CastSecretBallotParams {
  referendumId: number;
  nullifier: string;   // 32-byte hex
  commitment: string;  // 32-byte hex
  signerUri?: string;
  rpcUrl?: string;
}

export interface CertifyReferendumParams {
  referendumId: number;
  ayes: number;
  nays: number;
  abstain: number;
  passed: boolean;
  signerUri?: string;
  rpcUrl?: string;
}

export interface SetTrackConfigParams {
  haoId: number;
  trackId: number;
  name: string;
  minQuorumPpm: number;
  minApprovalPpm: number;
  votingPeriodBlocks: number;
  privacyMode: 'Pseudonymous' | 'PublicSigned' | 'SecretBallot' | 'EncryptedHash';
  signerUri?: string;
  rpcUrl?: string;
}

export interface AnchorDelegateInstructionParams {
  masterReferendumId: number;
  subHaoId: number;
  instructionManifestHash: string; // 32-byte hex
  turnoutCount: number;
  totalEligible: number;
  signerUri?: string;
  rpcUrl?: string;
}

export interface CommitDelegateBallotParams {
  masterReferendumId: number;
  subHaoId: number;
  delegateBallotHash: string; // 32-byte hex
  votingWeight: number;
  isCompliant: boolean;
  signerUri?: string;
  rpcUrl?: string;
}

/**
 * Submits `haoReferenda.createReferendum` extrinsic to the Substrate runtime node.
 */
export async function createReferendumOnChain(
  params: CreateReferendumParams
): Promise<CreateReferendumResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));
  const formattedPreimage = validate32ByteHex(params.preimageHash, 'preimageHash');

  const tx = api.tx.haoReferenda.createReferendum(
    params.haoId,
    params.trackId,
    params.title,
    formattedPreimage,
    params.votingDurationBlocks ?? null
  );

  return new Promise<CreateReferendumResult>((resolve, reject) => {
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
      reject(new Error('On-chain createReferendum transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, ({ status, events, dispatchError }) => {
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

        let refId = 1;
        let votingEndsAt = 0;
        for (const { event } of events) {
          if (event.section === 'haoReferenda' && event.method === 'ReferendumCreated') {
            const data = event.data.toHuman() as any;
            if (data && data.referendumId) {
              refId = parseInt(data.referendumId.replace(/,/g, ''), 10);
            }
            if (data && data.votingEndsAt) {
              votingEndsAt = parseInt(data.votingEndsAt.replace(/,/g, ''), 10);
            }
          }
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        api.rpc.chain
          .getHeader(blockHash)
          .then((header) => header.number.toNumber())
          .catch(() => null)
          .then((blockNumber) => {
            resolve({
              referendumId: refId,
              blockHash,
              blockNumber,
              txHash: tx.hash.toHex(),
              votingEndsAt,
              submitter: signer.address,
            });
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
 * Cast a standard public vote directly from the voter's own account (`spec_version >= 105`).
 * Voting weight is derived strictly on-chain from `HaoCredentials` and `Parcels`.
 */
export async function castPublicVoteOnChain(
  params: CastPublicVoteParams
): Promise<{ txHash: string; blockHash: string }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri, []));

  const tx = api.tx.haoReferenda.castPublicVote(params.referendumId, params.vote);

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain castPublicVote transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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
        resolve({
          txHash: tx.hash.toHex(),
          blockHash: status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex(),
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
 * Gasless sponsored public vote cast on behalf of `voterAddress` by `sys_hao_admin` / `HaoRelayer`.
 */
export async function castPublicVoteForOnChain(
  params: CastPublicVoteForParams
): Promise<{ txHash: string; blockHash: string }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const tx = api.tx.haoReferenda.castPublicVoteFor(
    params.referendumId,
    params.voterAddress,
    params.vote
  );

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain castPublicVoteFor transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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
        resolve({
          txHash: tx.hash.toHex(),
          blockHash: status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex(),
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
 * Cast a secret ballot commitment and nullifier on-chain (authorized relayer / `sys_hao_admin`).
 */
export async function castSecretBallotOnChain(
  params: CastSecretBallotParams
): Promise<{ txHash: string; blockHash: string; blockNumber?: number }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const formattedNullifier = validate32ByteHex(params.nullifier, 'nullifier');
  const formattedCommitment = validate32ByteHex(params.commitment, 'commitment');

  const tx = api.tx.haoReferenda.castSecretBallot(
    params.referendumId,
    formattedNullifier,
    formattedCommitment
  );

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain castSecretBallot transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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
        api.rpc.chain
          .getHeader(blockHash)
          .then((header) => {
            resolve({
              txHash: tx.hash.toHex(),
              blockHash,
              blockNumber: header.number.toNumber(),
            });
          })
          .catch(() => {
            resolve({ txHash: tx.hash.toHex(), blockHash });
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
 * Certify the final result of a closed/expired referendum on-chain.
 */
export async function certifyReferendumOnChain(
  params: CertifyReferendumParams
): Promise<{ txHash: string; blockHash: string; blockNumber?: number }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const tx = api.tx.haoReferenda.certifyReferendum(
    params.referendumId,
    Math.max(0, Math.round(params.ayes)),
    Math.max(0, Math.round(params.nays)),
    Math.max(0, Math.round(params.abstain)),
    Boolean(params.passed)
  );

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain certifyReferendum transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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
        api.rpc.chain
          .getHeader(blockHash)
          .then((header) => {
            resolve({
              txHash: tx.hash.toHex(),
              blockHash,
              blockNumber: header.number.toNumber(),
            });
          })
          .catch(() => {
            resolve({ txHash: tx.hash.toHex(), blockHash });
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
 * Query referendum status and details from chain storage.
 */
export async function getReferendumOnChain(
  referendumId: number,
  rpcUrl = 'ws://127.0.0.1:9944'
): Promise<any> {
  const api = await getPolkadotApi(rpcUrl);
  const raw = await api.query.haoReferenda.referenda(referendumId);
  return (raw as any).toHuman();
}

/**
 * Sets a single governance track configuration on-chain.
 */
export async function setTrackConfigOnChain(
  params: SetTrackConfigParams
): Promise<{ txHash: string; blockHash: string }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const tx = api.tx.haoReferenda.setTrackConfig(
    params.haoId,
    params.trackId,
    params.name,
    params.minQuorumPpm,
    params.minApprovalPpm,
    params.votingPeriodBlocks,
    params.privacyMode
  );

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain setTrackConfig transaction timed out after 15000ms.'));
    }, 15000);

    tx.signAndSend(signer, ({ status, dispatchError }) => {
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
        resolve({
          txHash: tx.hash.toHex(),
          blockHash: status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex(),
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

export interface BatchSetTrackConfigsParams {
  haoId: number;
  tracks: Array<{
    trackId: number;
    name: string;
    minQuorumPpm: number;
    minApprovalPpm: number;
    votingPeriodBlocks: number;
    privacyMode: 'Pseudonymous' | 'PublicSigned' | 'SecretBallot' | 'EncryptedHash';
  }>;
  signerUri?: string;
  rpcUrl?: string;
}

/**
 * Batches multiple track configurations into Substrate block extrinsics using pipelined nonces.
 */
export async function batchSetTrackConfigsOnChain(params: BatchSetTrackConfigsParams): Promise<{
  txHash: string;
  blockHash: string;
  count: number;
}> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  try {
    let nextNonce = (await api.rpc.system.accountNextIndex(signer.address)).toNumber();
    const promises: Promise<{ txHash: string; blockHash: string }>[] = [];

    for (const t of params.tracks) {
      const nonce = nextNonce++;
      const tx = api.tx.haoReferenda.setTrackConfig(
        params.haoId,
        t.trackId,
        t.name,
        t.minQuorumPpm,
        t.minApprovalPpm,
        t.votingPeriodBlocks,
        t.privacyMode
      );

      promises.push(
        new Promise((resolve, reject) => {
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
              new Error(`On-chain setTrackConfig for track ${t.trackId} timed out after 20000ms.`)
            );
          }, 20000);

          tx.signAndSend(signer, { nonce }, ({ status, dispatchError }) => {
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
              resolve({
                txHash: tx.hash.toHex(),
                blockHash: status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex(),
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
        })
      );
    }

    const results = await Promise.all(promises);
    const lastResult = results[results.length - 1] || { txHash: '0x', blockHash: '0x' };

    return {
      txHash: lastResult.txHash,
      blockHash: lastResult.blockHash,
      count: results.length,
    };
  } finally {
    keyring.removePair(signer.address);
  }
}

/**
 * Query a specific governance track configuration from chain storage.
 */
export async function queryTrackConfigFromChain(
  haoId: number,
  trackId: number,
  rpcUrl = 'ws://127.0.0.1:9944'
): Promise<any> {
  const api = await getPolkadotApi(rpcUrl);
  const raw = await api.query.haoReferenda.trackConfigs(haoId, trackId);
  return (raw as any).toHuman();
}

/**
 * Queries all governance tracks (1 through 7) registered for an association on-chain.
 */
export async function queryAllTrackConfigsFromChain(
  haoId: number,
  rpcUrl = 'ws://127.0.0.1:9944'
): Promise<any[]> {
  const api = await getPolkadotApi(rpcUrl);
  const tracks: any[] = [];
  for (let trackId = 1; trackId <= 7; trackId++) {
    const raw = await api.query.haoReferenda.trackConfigs(haoId, trackId);
    if ((raw as any).isSome) {
      tracks.push({
        trackId,
        ...(raw.toHuman() as any),
      });
    }
  }
  return tracks;
}

/**
 * Anchors a certified Sub-HOA homeowner instruction manifest on-chain (Spec 50, call_index 30).
 */
export async function anchorDelegateInstructionOnChain(
  params: AnchorDelegateInstructionParams
): Promise<{ txHash: string; blockHash: string; blockNumber: number | null }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));
  const manifestHex = validate32ByteHex(params.instructionManifestHash, 'instructionManifestHash');

  const tx = api.tx.haoReferenda.anchorDelegateInstruction(
    params.masterReferendumId,
    params.subHaoId,
    manifestHex,
    params.turnoutCount,
    params.totalEligible
  );

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain anchorDelegateInstruction transaction timed out after 15000ms.'));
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
        let blockNumber: number | null = null;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {}
        resolve({ txHash: tx.hash.toHex(), blockHash, blockNumber });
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
 * Commits a Sub-HOA representative's weighted delegate ballot on-chain (Spec 50, call_index 31).
 */
export async function commitDelegateBallotOnChain(
  params: CommitDelegateBallotParams
): Promise<{ txHash: string; blockHash: string; blockNumber: number | null }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));
  const ballotHex = validate32ByteHex(params.delegateBallotHash, 'delegateBallotHash');

  const tx = api.tx.haoReferenda.commitDelegateBallot(
    params.masterReferendumId,
    params.subHaoId,
    ballotHex,
    params.votingWeight,
    params.isCompliant
  );

  return new Promise((resolve, reject) => {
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
      reject(new Error('On-chain commitDelegateBallot transaction timed out after 15000ms.'));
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
        let blockNumber: number | null = null;
        try {
          const header = await api.rpc.chain.getHeader(blockHash);
          blockNumber = header.number.toNumber();
        } catch {}
        resolve({ txHash: tx.hash.toHex(), blockHash, blockNumber });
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
 * Queries a Sub-HOA anchored instruction manifest from chain storage.
 */
export async function getSubHoaInstructionFromChain(
  masterReferendumId: number,
  subHaoId: number,
  rpcUrl = process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944'
): Promise<any | null> {
  const api = await getPolkadotApi(rpcUrl);
  const raw = await api.query.haoReferenda.subHoaInstructionRegistry(masterReferendumId, subHaoId);
  return (raw as any).isSome ? (raw as any).toHuman() : null;
}

/**
 * Queries a Sub-HOA committed delegate ballot from chain storage.
 */
export async function getMasterDelegateBallotFromChain(
  masterReferendumId: number,
  subHaoId: number,
  rpcUrl = process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944'
): Promise<any | null> {
  const api = await getPolkadotApi(rpcUrl);
  const raw = await api.query.haoReferenda.masterDelegateBallots(masterReferendumId, subHaoId);
  return (raw as any).isSome ? (raw as any).toHuman() : null;
}

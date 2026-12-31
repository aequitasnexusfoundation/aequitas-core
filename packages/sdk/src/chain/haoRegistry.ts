import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

export interface RegisterHaoParams {
  name: string;
  jurisdictionTag: 'FloridaCh720' | 'FloridaCh718' | 'GenericUS';
  bylawsHash: string;
  ccrHash: string;
  totalParcels: number;
  sysHaoAdmin?: string;
  signerUri?: string;
  rpcUrl?: string;
}

export interface RegisterHaoResult {
  haoId: number;
  blockHash: string;
  txHash: string;
  creator: string;
  sysHaoAdmin?: string;
}

/**
 * Strictly validates a 32-byte hex digest (64 hex chars, optional 0x prefix).
 * Fails closed instead of silently truncating or zero-padding malformed hashes.
 */
export function validate32ByteHex(hash: string, fieldName = 'hash'): string {
  const clean = (hash || '').trim();
  const match = clean.match(/^(?:0x)?([a-fA-F0-9]{64})$/);
  if (!match) {
    throw new Error(
      `Invalid 32-byte hex value for ${fieldName}: expected 64 hex characters (optional 0x prefix).`
    );
  }
  return `0x${match[1].toLowerCase()}`;
}

/**
 * Resolves a Substrate signer URI fail-closed. Never defaults to `//Alice`.
 */
export function requireSignerUri(
  explicitUri?: string,
  envVarNames: string[] = ['RELAYER_SIGNER_URI', 'ADMIN_SIGNER_URI']
): string {
  if (explicitUri && explicitUri.trim().length > 0) {
    return explicitUri.trim();
  }
  for (const name of envVarNames) {
    const val = process.env[name]?.trim();
    if (val && val.length > 0) {
      return val;
    }
  }
  throw new Error(
    `Missing Substrate signer URI. Pass signerUri explicitly or set one of: ${envVarNames.join(', ')}.`
  );
}

const apiPool = new Map<string, Promise<ApiPromise>>();

export async function getPolkadotApi(
  rpcUrl = process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944',
  timeoutMs = 25000
): Promise<ApiPromise> {
  const existing = apiPool.get(rpcUrl);
  if (existing) {
    try {
      const resolved = await existing;
      if (resolved.isConnected) {
        return resolved;
      }
    } catch {
      // fall through and reconnect
    }
    apiPool.delete(rpcUrl);
  }

  const provider = new WsProvider(rpcUrl);
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const connectPromise = ApiPromise.create({ provider, noInitWarn: true }).then((api) => {
    settled = true;
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    return api;
  });

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timer = undefined;
      if (!settled) {
        settled = true;
        provider.disconnect().catch(() => {});
        reject(new Error(`Connection to Substrate RPC (${rpcUrl}) timed out after ${timeoutMs}ms.`));
      }
    }, timeoutMs);
  });

  const guarded = Promise.race([connectPromise, timeoutPromise])
    .finally(() => {
      settled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
    })
    .catch((err) => {
      apiPool.delete(rpcUrl);
      throw err;
    });

  // Prevent unhandled rejection if connectPromise rejects after timeoutPromise already won the race
  connectPromise.catch(() => {});

  apiPool.set(rpcUrl, guarded);
  return guarded;
}

/**
 * Submits `haoRegistry.registerAssociation` extrinsic to the Substrate runtime node.
 */
export async function registerHaoOnChain(params: RegisterHaoParams): Promise<RegisterHaoResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const formattedBylaws = validate32ByteHex(params.bylawsHash, 'bylawsHash');
  const formattedCcr = validate32ByteHex(params.ccrHash, 'ccrHash');
  const adminAddress = params.sysHaoAdmin?.trim() || null;

  const tx = api.tx.haoRegistry.registerAssociation(
    params.name,
    params.jurisdictionTag,
    formattedBylaws,
    formattedCcr,
    params.totalParcels,
    adminAddress
  );

  return new Promise<RegisterHaoResult>((resolve, reject) => {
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
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        let registeredHaoId = 1;
        let eventAdmin = adminAddress || signer.address;
        for (const { event } of events) {
          if (event.section === 'haoRegistry' && event.method === 'AssociationRegistered') {
            const data = event.data.toHuman() as any;
            if (data && data.haoId) {
              registeredHaoId = parseInt(data.haoId.replace(/,/g, ''), 10);
            }
            if (data && (data.sysHaoAdmin || data.sys_hao_admin)) {
              eventAdmin = data.sysHaoAdmin || data.sys_hao_admin;
            }
          }
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        resolve({
          haoId: registeredHaoId,
          blockHash,
          txHash: tx.hash.toHex(),
          creator: signer.address,
          sysHaoAdmin: eventAdmin,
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

export interface UpdateHaoParams {
  haoId: number;
  name?: string;
  jurisdictionTag?: 'FloridaCh720' | 'FloridaCh718' | 'GenericUS';
  bylawsHash?: string;
  ccrHash?: string;
  totalParcels?: number;
  signerUri?: string;
  rpcUrl?: string;
}

export interface UpdateHaoResult {
  haoId: number;
  blockHash: string;
  txHash: string;
  updatedBy: string;
  sysHaoAdmin?: string;
}

/**
 * Submits `haoRegistry.updateAssociation` extrinsic (spec_version >= 105; admin rotation
 * uses dedicated 2-step `proposeSysHaoAdminOnChain` / `acceptSysHaoAdminOnChain`).
 */
export async function updateHaoOnChain(params: UpdateHaoParams): Promise<UpdateHaoResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  if (!api.tx.haoRegistry || typeof api.tx.haoRegistry.updateAssociation !== 'function') {
    throw new Error('On-chain pallet haoRegistry does not support updateAssociation extrinsic.');
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));

  const formattedBylaws =
    params.bylawsHash && params.bylawsHash.trim() !== ''
      ? validate32ByteHex(params.bylawsHash, 'bylawsHash')
      : null;
  const formattedCcr =
    params.ccrHash && params.ccrHash.trim() !== ''
      ? validate32ByteHex(params.ccrHash, 'ccrHash')
      : null;
  const formattedName = params.name && params.name.trim() !== '' ? params.name.trim() : null;
  const formattedParcels =
    params.totalParcels && Number(params.totalParcels) > 0 ? Number(params.totalParcels) : null;

  const tx = api.tx.haoRegistry.updateAssociation(
    params.haoId,
    formattedName,
    params.jurisdictionTag ?? null,
    formattedBylaws,
    formattedCcr,
    formattedParcels
  );

  return new Promise<UpdateHaoResult>((resolve, reject) => {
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
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        let updatedAdmin: string | undefined;
        for (const { event } of events) {
          if (event.section === 'haoRegistry' && event.method === 'AssociationUpdated') {
            const data = event.data.toHuman() as any;
            if (data && (data.sysHaoAdmin || data.sys_hao_admin)) {
              updatedAdmin = data.sysHaoAdmin || data.sys_hao_admin;
            }
          }
        }

        const blockHash = status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex();
        resolve({
          haoId: params.haoId,
          blockHash,
          txHash: tx.hash.toHex(),
          updatedBy: signer.address,
          sysHaoAdmin: updatedAdmin,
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
 * Step 1 of 2-step `sys_hao_admin` transfer (`haoRegistry.proposeSysHaoAdmin`).
 */
export async function proposeSysHaoAdminOnChain(params: {
  haoId: number;
  newAdmin: string;
  signerUri?: string;
  rpcUrl?: string;
}): Promise<{ txHash: string; blockHash: string }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri));
  const tx = api.tx.haoRegistry.proposeSysHaoAdmin(params.haoId, params.newAdmin);

  return new Promise((resolve, reject) => {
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
          reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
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
 * Step 2 of 2-step `sys_hao_admin` transfer (`haoRegistry.acceptSysHaoAdmin`).
 */
export async function acceptSysHaoAdminOnChain(params: {
  haoId: number;
  signerUri: string;
  rpcUrl?: string;
}): Promise<{ txHash: string; blockHash: string }> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);
  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(requireSignerUri(params.signerUri, []));
  const tx = api.tx.haoRegistry.acceptSysHaoAdmin(params.haoId);

  return new Promise((resolve, reject) => {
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
          reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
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
 * Queries on-chain association information by ID.
 */
export async function queryHaoFromChain(haoId: number, rpcUrl?: string): Promise<unknown> {
  const api = await getPolkadotApi(rpcUrl);
  const res = await api.query.haoRegistry.associations(haoId);
  return res.toHuman();
}

/**
 * Queries next HAO ID from chain.
 */
export async function queryNextHaoId(rpcUrl?: string): Promise<number> {
  const api = await getPolkadotApi(rpcUrl);
  const res = await api.query.haoRegistry.nextHaoId();
  const raw = res.toHuman() as string;
  return raw ? parseInt(raw.replace(/,/g, ''), 10) : 1;
}

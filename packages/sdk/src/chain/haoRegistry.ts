import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

export const DEFAULT_SYS_HAO_ADMIN = '5F3QVbS78a4aTYLiRAD8N3czjqVoNyV42L19CXyhqUMCh4Ch';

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

/** Formats a 32-byte hex string (with 0x prefix and padded if necessary) */
function format32ByteHex(hash: string): string {
  let clean = hash.startsWith('0x') ? hash.slice(2) : hash;
  if (clean.length < 64) {
    clean = clean.padEnd(64, '0');
  } else if (clean.length > 64) {
    clean = clean.slice(0, 64);
  }
  return '0x' + clean;
}

let cachedApi: ApiPromise | null = null;
let cachedRpcUrl: string | null = null;

export async function getPolkadotApi(
  rpcUrl = process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944',
  timeoutMs = 25000
): Promise<ApiPromise> {
  if (cachedApi && cachedRpcUrl === rpcUrl && cachedApi.isConnected) {
    return cachedApi;
  }
  const provider = new WsProvider(rpcUrl);
  const connectPromise = ApiPromise.create({ provider, noInitWarn: true });
  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(
      () => reject(new Error(`Connection to Substrate RPC (${rpcUrl}) timed out after ${timeoutMs}ms.`)),
      timeoutMs
    )
  );

  cachedApi = await Promise.race([connectPromise, timeoutPromise]);
  cachedRpcUrl = rpcUrl;
  return cachedApi;
}

/**
 * Submits `haoRegistry.registerAssociation` extrinsic to the Polkadot runtime node.
 */
export async function registerHaoOnChain(params: RegisterHaoParams): Promise<RegisterHaoResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || '//Alice');

  const formattedBylaws = format32ByteHex(params.bylawsHash);
  const formattedCcr = format32ByteHex(params.ccrHash);
  const adminAddress = params.sysHaoAdmin || DEFAULT_SYS_HAO_ADMIN;

  const tx = api.tx.haoRegistry.registerAssociation(
    params.name,
    params.jurisdictionTag,
    formattedBylaws,
    formattedCcr,
    params.totalParcels,
    adminAddress
  );

  return new Promise<RegisterHaoResult>((resolve, reject) => {
    tx.signAndSend(signer, ({ status, events, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        // Look for AssociationRegistered event
        let registeredHaoId = 1;
        let eventAdmin = adminAddress;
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
    }).catch(reject);
  });
}

export interface UpdateHaoParams {
  haoId: number;
  name?: string;
  jurisdictionTag?: 'FloridaCh720' | 'FloridaCh718' | 'GenericUS';
  bylawsHash?: string;
  ccrHash?: string;
  totalParcels?: number;
  sysHaoAdmin?: string;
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
 * Submits `haoRegistry.updateAssociation` extrinsic to the Polkadot runtime node.
 */
export async function updateHaoOnChain(params: UpdateHaoParams): Promise<UpdateHaoResult> {
  const rpcUrl = params.rpcUrl || process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
  const api = await getPolkadotApi(rpcUrl);

  if (!api.tx.haoRegistry || typeof api.tx.haoRegistry.updateAssociation !== 'function') {
    throw new Error('On-chain pallet haoRegistry does not support updateAssociation extrinsic. Please rebuild and restart the node.');
  }

  const keyring = new Keyring({ type: 'sr25519' });
  const signer = keyring.addFromUri(params.signerUri || '//Alice');

  const formattedBylaws = params.bylawsHash && params.bylawsHash.trim() !== '' ? format32ByteHex(params.bylawsHash) : null;
  const formattedCcr = params.ccrHash && params.ccrHash.trim() !== '' ? format32ByteHex(params.ccrHash) : null;
  const formattedName = params.name && params.name.trim() !== '' ? params.name.trim() : null;
  const formattedParcels = params.totalParcels && Number(params.totalParcels) > 0 ? Number(params.totalParcels) : null;
  const newAdmin = params.sysHaoAdmin && params.sysHaoAdmin.trim() !== '' ? params.sysHaoAdmin.trim() : null;

  const tx = api.tx.haoRegistry.updateAssociation(
    params.haoId,
    formattedName,
    params.jurisdictionTag ?? null,
    formattedBylaws,
    formattedCcr,
    formattedParcels,
    newAdmin
  );

  return new Promise<UpdateHaoResult>((resolve, reject) => {
    tx.signAndSend(signer, ({ status, events, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(new Error(`On-chain error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
          } else {
            reject(new Error(`On-chain dispatch error: ${dispatchError.toString()}`));
          }
          return;
        }

        let updatedAdmin = newAdmin || undefined;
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
    }).catch(reject);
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

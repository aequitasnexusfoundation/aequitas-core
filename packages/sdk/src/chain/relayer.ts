/**
 * HAO Governance Protocol - Gas Relayer & Transaction Sponsorship Engine
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/chain/relayer.ts`)
 *
 * Implements gas-sponsorship, meta-transaction dispatch, and custodial signing
 * with fail-closed signer resolution and proper RPC subscription cleanup.
 */

import { ApiPromise } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';
import type { SubmittableExtrinsic } from '@polkadot/api/types';
import { getPolkadotApi, requireSignerUri } from './haoRegistry';

export interface RelayerExecutionResult {
  txHash: string;
  blockHash: string;
  senderAddress: string;
  events: Array<{ section: string; method: string; data: unknown }>;
}

export interface SponsorEdParams {
  recipientAddress: string;
  amountUnits?: bigint;
  signerUri?: string;
  rpcUrl?: string;
}

/**
 * Executes an extrinsic sponsored directly by the platform relayer.
 * Fails closed if no signer URI is provided via parameter or `RELAYER_SIGNER_URI`.
 */
export async function executeSponsoredExtrinsic(
  extrinsicFactory: (api: ApiPromise) => SubmittableExtrinsic<'promise'>,
  signerUri?: string,
  rpcUrl?: string
): Promise<RelayerExecutionResult> {
  const resolvedUri = requireSignerUri(signerUri, ['RELAYER_SIGNER_URI']);
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519', ss58Format: 42 });
  const relayerSigner = keyring.addFromUri(resolvedUri);
  const senderAddress = relayerSigner.address;

  const extrinsic = extrinsicFactory(api);

  return new Promise<RelayerExecutionResult>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    const cleanup = () => {
      if (unsub) {
        try {
          unsub();
        } catch {}
        unsub = undefined;
      }
      keyring.removePair(senderAddress);
    };

    extrinsic
      .signAndSend(relayerSigner, ({ status, events, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          cleanup();
          if (dispatchError) {
            if (dispatchError.isModule) {
              const decoded = api.registry.findMetaError(dispatchError.asModule);
              reject(
                new Error(
                  `[Relayer Error]: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`
                )
              );
            } else {
              reject(new Error(`[Relayer Dispatch Error]: ${dispatchError.toString()}`));
            }
            return;
          }

          const blockHash = status.isInBlock
            ? status.asInBlock.toHex()
            : status.asFinalized.toHex();

          const formattedEvents = events.map(({ event }: any) => ({
            section: event.section,
            method: event.method,
            data: event.data.toHuman(),
          }));

          resolve({
            txHash: extrinsic.hash.toHex(),
            blockHash,
            senderAddress,
            events: formattedEvents,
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
 * Signs and submits an extrinsic using a custodial user's decrypted mnemonic.
 * Removes the keypair from the in-memory Keyring immediately after submission.
 *
 * @deprecated Prefer sponsored `castPublicVoteFor` or a hardware/KMS `Signer` interface
 * to avoid holding plaintext mnemonics as immutable JS strings in V8 heap memory.
 */
export async function executeCustodialExtrinsic(
  decryptedMnemonic: string,
  extrinsicFactory: (api: ApiPromise) => SubmittableExtrinsic<'promise'>,
  rpcUrl?: string
): Promise<RelayerExecutionResult> {
  if (!decryptedMnemonic || !decryptedMnemonic.trim()) {
    throw new Error('[Custodial Error]: decryptedMnemonic is required.');
  }
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519', ss58Format: 42 });
  const custodialSigner = keyring.addFromUri(decryptedMnemonic);
  const senderAddress = custodialSigner.address;

  const extrinsic = extrinsicFactory(api);

  return new Promise<RelayerExecutionResult>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    const cleanup = () => {
      if (unsub) {
        try {
          unsub();
        } catch {}
        unsub = undefined;
      }
      keyring.removePair(senderAddress);
    };

    extrinsic
      .signAndSend(custodialSigner, ({ status, events, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          cleanup();
          if (dispatchError) {
            if (dispatchError.isModule) {
              const decoded = api.registry.findMetaError(dispatchError.asModule);
              reject(
                new Error(
                  `[Custodial Extrinsic Error]: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`
                )
              );
            } else {
              reject(new Error(`[Custodial Dispatch Error]: ${dispatchError.toString()}`));
            }
            return;
          }

          const blockHash = status.isInBlock
            ? status.asInBlock.toHex()
            : status.asFinalized.toHex();

          const formattedEvents = events.map(({ event }: any) => ({
            section: event.section,
            method: event.method,
            data: event.data.toHuman(),
          }));

          resolve({
            txHash: extrinsic.hash.toHex(),
            blockHash,
            senderAddress,
            events: formattedEvents,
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
 * Sponsors Existential Deposit (ED) from Relayer to a newly provisioned custodial account.
 */
export async function sponsorExistentialDeposit(
  params: SponsorEdParams
): Promise<RelayerExecutionResult> {
  const amount = params.amountUnits || BigInt(1_000_000_000_000); // 1 Unit
  return executeSponsoredExtrinsic(
    (api) => api.tx.balances.transferKeepAlive(params.recipientAddress, amount),
    params.signerUri,
    params.rpcUrl
  );
}

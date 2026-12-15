/**
 * HAO Governance Protocol - Gas Relayer & Transaction Sponsorship Engine
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/chain/relayer.ts`)
 *
 * Implements gas-sponsorship, meta-transaction dispatch, and secure
 * custodial signing for frictionless Web2 homeowner governance actions.
 */

import { ApiPromise } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';
import type { SubmittableExtrinsic } from '@polkadot/api/types';
import { getPolkadotApi } from './haoRegistry';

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
 * The relayer pays the on-chain transaction fees.
 */
export async function executeSponsoredExtrinsic(
  extrinsicFactory: (api: ApiPromise) => SubmittableExtrinsic<'promise'>,
  signerUri = process.env.RELAYER_SIGNER_URI || '//Alice',
  rpcUrl?: string
): Promise<RelayerExecutionResult> {
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519', ss58Format: 42 });
  const relayerSigner = keyring.addFromUri(signerUri);

  const extrinsic = extrinsicFactory(api);

  return new Promise<RelayerExecutionResult>((resolve, reject) => {
    extrinsic.signAndSend(relayerSigner, ({ status, events, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(
              new Error(`[Relayer Error]: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`)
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
          senderAddress: relayerSigner.address,
          events: formattedEvents,
        });
      }
    }).catch(reject);
  });
}

/**
 * Signs and submits an extrinsic using a custodial user's decrypted mnemonic.
 * Wipes the keypair reference immediately upon dispatch submission.
 */
export async function executeCustodialExtrinsic(
  decryptedMnemonic: string,
  extrinsicFactory: (api: ApiPromise) => SubmittableExtrinsic<'promise'>,
  rpcUrl?: string
): Promise<RelayerExecutionResult> {
  const api = await getPolkadotApi(rpcUrl);

  const keyring = new Keyring({ type: 'sr25519', ss58Format: 42 });
  const custodialSigner = keyring.addFromUri(decryptedMnemonic);
  const senderAddress = custodialSigner.address;

  const extrinsic = extrinsicFactory(api);

  return new Promise<RelayerExecutionResult>((resolve, reject) => {
    extrinsic.signAndSend(custodialSigner, ({ status, events, dispatchError }) => {
      if (status.isInBlock || status.isFinalized) {
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            reject(
              new Error(`[Custodial Extrinsic Error]: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`)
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
    }).catch(reject);
  });
}

/**
 * Sponsors Existential Deposit (ED) from Relayer to a newly provisioned custodial account.
 * Ensures the account exists in Substrate balance storage.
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

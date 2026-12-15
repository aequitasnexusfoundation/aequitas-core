/**
 * Aequitas Nexus Foundation Protocol SDK - Pure Substrate Crypto Utilities
 * Package: @aequitas-nexus-foundation/sdk (`packages/sdk/src/crypto/substrate.ts`)
 *
 * Stateless, protocol-level Substrate/Polkadot sr25519 keypair generation
 * and Sign-In With Substrate (SIWS) signature verification.
 * Contains zero custodial storage or commercial vault dependencies.
 */

import { Keyring } from '@polkadot/keyring';
import {
  cryptoWaitReady,
  mnemonicGenerate,
  signatureVerify,
} from '@polkadot/util-crypto';
import { u8aToHex } from '@polkadot/util';

/**
 * Initializes the Substrate WASM crypto engine if not ready.
 */
export async function ensureCryptoReady(): Promise<void> {
  const ready = await cryptoWaitReady();
  if (!ready) {
    throw new Error('[Crypto Error]: Failed to initialize Substrate WASM crypto engine.');
  }
}

/**
 * Generates a fresh Substrate sr25519 keypair and derives its SS58 address and public key.
 */
export async function generateSubstrateKeypair(
  wordCount: 12 | 24 = 12,
  ss58Format = 42
): Promise<{ address: string; publicKeyHex: string; mnemonic: string }> {
  await ensureCryptoReady();

  const mnemonic = mnemonicGenerate(wordCount);
  const keyring = new Keyring({ type: 'sr25519', ss58Format });
  const pair = keyring.addFromUri(mnemonic);

  return {
    address: pair.address,
    publicKeyHex: u8aToHex(pair.publicKey),
    mnemonic,
  };
}

/**
 * Cryptographically verifies a Substrate wallet signature (SIWS / non-custodial signing).
 * Supports sr25519, ed25519, and ecdsa keypairs.
 *
 * @param message The exact plaintext challenge message signed by the wallet
 * @param signatureHex 0x-prefixed hex string of the signature
 * @param address The claimed SS58 Substrate address
 */
export async function verifySubstrateWalletSignature(
  message: string,
  signatureHex: string,
  address: string
): Promise<boolean> {
  await ensureCryptoReady();

  try {
    const result = signatureVerify(message, signatureHex, address);
    return result.isValid;
  } catch {
    return false;
  }
}

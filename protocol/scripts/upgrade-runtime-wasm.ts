import * as fs from 'fs';
import * as path from 'path';
import { Keyring, blake2AsHex, getPolkadotApi } from '../../packages/sdk/src';

async function upgradeRuntime() {
  const args = process.argv.slice(2);
  const useRelease =
    args.includes('--release') ||
    (process.env.BUILD_PROFILE || '').toLowerCase() === 'release';
  const forceUnsafeSetCode = args.includes('--force-unsafe-set-code');
  const profileDir = useRelease ? 'release' : 'debug';

  const rpcArg = args.find((a) => a.startsWith('--rpc='))?.slice('--rpc='.length);
  const rpcUrl = rpcArg || process.env.RPC_URL || 'ws://127.0.0.1:9944';

  const wasmArg = args.find((a) => a.startsWith('--wasm='))?.slice('--wasm='.length);
  const wbuildDir = path.resolve(
    __dirname,
    `../target/${profileDir}/wbuild/solochain-template-runtime`
  );
  const compressedPath = path.join(wbuildDir, 'solochain_template_runtime.compact.compressed.wasm');
  const rawPath = path.join(wbuildDir, 'solochain_template_runtime.wasm');

  const wasmPath = wasmArg
    ? path.resolve(wasmArg)
    : fs.existsSync(compressedPath)
      ? compressedPath
      : rawPath;

  if (!fs.existsSync(wasmPath)) {
    throw new Error(
      `WASM file not found at ${wasmPath}. Build it first with:\n  cargo build --manifest-path protocol/Cargo.toml ${useRelease ? '--release ' : ''}-p solochain-template-runtime`
    );
  }

  const sudoUri = process.env.SUDO_URI?.trim();
  if (!sudoUri) {
    throw new Error(
      'SUDO_URI environment variable is required (refusing to fall back to //Alice).'
    );
  }

  const wasmBytes = fs.readFileSync(wasmPath);
  const wasmHex = '0x' + wasmBytes.toString('hex');
  const wasmBlake2 = blake2AsHex(wasmBytes, 256);
  console.log(`Loaded ${profileDir} runtime WASM: ${wasmPath} (${wasmBytes.length} bytes)`);
  console.log(`WASM Blake2-256 : ${wasmBlake2}`);
  console.log(`Target RPC      : ${rpcUrl}`);

  const api = await getPolkadotApi(rpcUrl, 20000);
  const currentSpec = api.runtimeVersion.specVersion.toNumber();
  const currentTxVer = api.runtimeVersion.transactionVersion.toNumber();
  console.log(`Current on-chain spec_version: ${currentSpec}, transaction_version: ${currentTxVer}`);

  const keyring = new Keyring({ type: 'sr25519' });
  const sudoAccount = keyring.addFromUri(sudoUri);

  // Use safe `system.setCode` by default (enforces spec_name & spec_version monotonicity checks).
  const setCodeCall = forceUnsafeSetCode
    ? api.tx.system.setCodeWithoutChecks(wasmHex)
    : api.tx.system.setCode(wasmHex);

  // Use standard weighted `sudo.sudo` (never zero-weight sudoUncheckedWeight).
  const sudoCall = api.tx.sudo.sudo(setCodeCall);

  console.log(
    `Submitting forkless runtime upgrade via Sudo (${sudoAccount.address}, setCode${forceUnsafeSetCode ? 'WithoutChecks [UNSAFE]' : ''})...`
  );

  await new Promise<void>((resolve, reject) => {
    let unsub: (() => void) | undefined;
    sudoCall
      .signAndSend(sudoAccount, ({ status, dispatchError }) => {
        if (status.isFinalized) {
          if (unsub) unsub();
          if (dispatchError) {
            if (dispatchError.isModule) {
              const decoded = api.registry.findMetaError(dispatchError.asModule);
              reject(new Error(`${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`));
            } else {
              reject(new Error(dispatchError.toString()));
            }
            return;
          }
          console.log(
            `✓ On-chain runtime WASM upgrade FINALIZED in block ${status.asFinalized.toHex()}`
          );
          console.log(`  Update runtime-releases.json wasmBlake2_256 to: ${wasmBlake2}`);
          resolve();
        }
      })
      .then((u) => {
        unsub = u;
      })
      .catch(reject);
  });

  keyring.removePair(sudoAccount.address);
  await api.disconnect();
}

upgradeRuntime()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Upgrade error:', err);
    process.exit(1);
  });

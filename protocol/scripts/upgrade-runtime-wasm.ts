import * as fs from 'fs';
import * as path from 'path';
import { Keyring } from '@polkadot/keyring';
import { getPolkadotApi } from '../../packages/sdk/src/chain/haoRegistry';

async function upgradeRuntime() {
  const args = process.argv.slice(2);
  const useRelease =
    args.includes('--release') ||
    (process.env.BUILD_PROFILE || '').toLowerCase() === 'release';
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

  const sudoUri = process.env.SUDO_URI || '//Alice';

  const wasmBytes = fs.readFileSync(wasmPath);
  const wasmHex = '0x' + wasmBytes.toString('hex');
  console.log(`Loaded ${profileDir} runtime WASM: ${wasmPath} (${wasmBytes.length} bytes)`);
  console.log(`Target RPC: ${rpcUrl}`);

  const api = await getPolkadotApi(rpcUrl, 20000);
  const currentSpec = api.runtimeVersion.specVersion.toNumber();
  console.log(`Current on-chain spec_version: ${currentSpec}`);

  const keyring = new Keyring({ type: 'sr25519' });
  const sudoAccount = keyring.addFromUri(sudoUri);

  const setCodeCall = api.tx.system.setCodeWithoutChecks
    ? api.tx.system.setCodeWithoutChecks(wasmHex)
    : api.tx.system.setCode(wasmHex);

  const sudoCall = api.tx.sudo.sudoUncheckedWeight
    ? api.tx.sudo.sudoUncheckedWeight(setCodeCall, { refTime: 0, proofSize: 0 })
    : api.tx.sudo.sudo(setCodeCall);

  console.log(`Submitting forkless runtime upgrade via Sudo (${sudoAccount.address})...`);
  await new Promise<void>((resolve, reject) => {
    sudoCall
      .signAndSend(sudoAccount, ({ status, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          if (dispatchError) {
            reject(new Error(dispatchError.toString()));
            return;
          }
          console.log(
            `✓ On-chain runtime WASM upgraded in block ${
              status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex()
            }`
          );
          resolve();
        }
      })
      .catch(reject);
  });

  await api.disconnect();
}

upgradeRuntime()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Upgrade error:', err);
    process.exit(1);
  });

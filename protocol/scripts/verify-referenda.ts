import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

async function main() {
  console.log('Connecting to Substrate node on ws://127.0.0.1:9944...');
  const provider = new WsProvider('ws://127.0.0.1:9944');
  const api = await ApiPromise.create({ provider });

  console.log('--- Connected ---');
  console.log('Genesis Hash:', api.genesisHash.toHex());
  console.log('Spec Name:', api.runtimeVersion.specName.toString());
  console.log('Spec Version:', api.runtimeVersion.specVersion.toNumber());

  const pallets = Object.keys(api.tx);
  console.log('Runtime Pallets on api.tx:', pallets);

  if (!api.tx.haoReferenda) {
    console.error('FAILED: haoReferenda not found on api.tx!');
    process.exit(1);
  }

  console.log('SUCCESS: haoReferenda is present in Runtime!');
  console.log('Extrinsics in haoReferenda:', Object.keys(api.tx.haoReferenda));
  console.log('Storage in haoReferenda:', Object.keys(api.query.haoReferenda));

  const keyring = new Keyring({ type: 'sr25519' });
  const alice = keyring.addFromUri('//Alice');

  console.log('\nSubmitting test createReferendum transaction from Alice...');
  const preimageHash = '0x' + 'aa'.repeat(32);
  const tx = api.tx.haoReferenda.createReferendum(
    1, // hao_id
    1, // track_id
    'Annual Assessment Budget 2027', // title
    preimageHash, // preimage_hash
    14400 // voting_duration_blocks
  );

  await new Promise<void>((resolve, reject) => {
    tx.signAndSend(alice, ({ status, events, dispatchError }) => {
      console.log('Tx status:', status.type);
      if (status.isInBlock || status.isFinalized) {
        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            console.error(`Dispatch Error: ${decoded.section}.${decoded.name} - ${decoded.docs.join(' ')}`);
            reject(new Error(decoded.name));
          } else {
            console.error('Dispatch Error:', dispatchError.toString());
            reject(new Error(dispatchError.toString()));
          }
          return;
        }

        console.log('Transaction included in block:', status.isInBlock ? status.asInBlock.toHex() : status.asFinalized.toHex());
        for (const { event } of events) {
          console.log(`Event: ${event.section}.${event.method}`, event.data.toHuman());
        }
        resolve();
      }
    }).catch(reject);
  });

  // Query on-chain storage for referendum #1
  const ref1 = await api.query.haoReferenda.referenda(1);
  console.log('\nQueried Referendum #1 on-chain storage:');
  console.log(JSON.stringify(ref1.toHuman(), null, 2));

  await api.disconnect();
  console.log('\nVerification completed successfully!');
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

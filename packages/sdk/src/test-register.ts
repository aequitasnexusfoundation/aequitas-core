import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

async function main() {
  console.log('Connecting to Substrate node on ws://127.0.0.1:9944...');
  const provider = new WsProvider('ws://127.0.0.1:9944');
  const api = await ApiPromise.create({ provider });

  console.log('Genesis Hash:', api.genesisHash.toHex());
  console.log('Runtime Version:', api.runtimeVersion.specName.toString(), api.runtimeVersion.specVersion.toNumber());

  // Check if haoRegistry exists on api.tx and api.query
  if (!api.tx.haoRegistry) {
    console.error('haoRegistry pallet not found on api.tx! Pallets:', Object.keys(api.tx));
    process.exit(1);
  }

  console.log('HaoRegistry extrinsics:', Object.keys(api.tx.haoRegistry));
  console.log('HaoRegistry storage queries:', Object.keys(api.query.haoRegistry));

  const keyring = new Keyring({ type: 'sr25519' });
  const alice = keyring.addFromUri('//Alice');

  console.log('Submitting registerAssociation transaction from Alice:', alice.address);

  // Example parameters:
  // name: "Whispering Pines HOA"
  // jurisdiction: FloridaCh720
  // bylaws_hash: 32 bytes (hex)
  // ccr_hash: 32 bytes (hex)
  // total_parcels: 120
  const bylawsHash = '0x' + '11'.repeat(32);
  const ccrHash = '0x' + '22'.repeat(32);

  const tx = api.tx.haoRegistry.registerAssociation(
    'Whispering Pines HOA',
    'FloridaCh720',
    bylawsHash,
    ccrHash,
    120
  );

  await new Promise<void>((resolve, reject) => {
    tx.signAndSend(alice, ({ status, events, dispatchError }) => {
      console.log('Transaction status:', status.type);

      if (status.isInBlock) {
        console.log('Transaction included in block:', status.asInBlock.toHex());
      }

      if (status.isFinalized) {
        console.log('Transaction finalized at blockHash:', status.asFinalized.toHex());

        if (dispatchError) {
          if (dispatchError.isModule) {
            const decoded = api.registry.findMetaError(dispatchError.asModule);
            console.error(`Dispatch error: ${decoded.section}.${decoded.name}: ${decoded.docs.join(' ')}`);
          } else {
            console.error('Dispatch error:', dispatchError.toString());
          }
          reject(dispatchError);
        } else {
          // Log events
          for (const { event } of events) {
            console.log(`Event: ${event.section}.${event.method}::`, event.data.toHuman());
          }
          resolve();
        }
      }
    }).catch(reject);
  });

  // Query storage
  const nextId = await api.query.haoRegistry.nextHaoId();
  console.log('Next HAO ID from storage:', nextId.toHuman());

  const assoc1 = await api.query.haoRegistry.associations(1);
  console.log('Association 1 info from storage:', assoc1.toHuman());

  await api.disconnect();
  console.log('Test completed successfully!');
}

main().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});

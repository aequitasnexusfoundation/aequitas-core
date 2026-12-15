// @ts-nocheck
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

  if (!api.tx.haoAuditRecords) {
    console.error('FAILED: haoAuditRecords not found on api.tx!');
    console.log('Available modules:', Object.keys(api.tx));
    await api.disconnect();
    process.exit(1);
  }

  console.log('SUCCESS: haoAuditRecords is present in Runtime!');
  console.log('Extrinsics in haoAuditRecords:', Object.keys(api.tx.haoAuditRecords));
  console.log('Storage in haoAuditRecords:', Object.keys(api.query.haoAuditRecords));

  const keyring = new Keyring({ type: 'sr25519' });
  const alice = keyring.addFromUri('//Alice');

  console.log('\nSubmitting test anchorRecord transaction from Alice...');
  const recordId = '0x' + 'aa'.repeat(32);
  const docHash = '0x' + '11'.repeat(32);
  const storageUri = 'ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi';
  
  const tx = api.tx.haoAuditRecords.anchorRecord(
    1, // hao_id
    recordId, // record_id (32 bytes)
    docHash, // document_hash (32 bytes)
    'MeetingMinutes', // category enum
    storageUri // storage_uri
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

  // Query on-chain storage
  const total = await api.query.haoAuditRecords.totalRecords();
  console.log('\nQueried totalRecords:', total.toHuman());

  const record = await api.query.haoAuditRecords.records(recordId);
  console.log('Queried Record on-chain storage:');
  console.log(JSON.stringify(record.toHuman(), null, 2));

  await api.disconnect();
  console.log('\nVerification completed successfully!');
  process.exit(0);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});

// @ts-nocheck
import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

async function main() {
  const provider = new WsProvider('ws://127.0.0.1:9944');
  const api = await ApiPromise.create({ provider });

  const keyring = new Keyring({ type: 'sr25519' });
  const alice = keyring.addFromUri('//Alice');

  const testNullifier = '0x' + '77'.repeat(32);
  const testCommitment = '0x' + '88'.repeat(32);

  console.log('Casting secret ballot for Referendum #1...');
  console.log('Nullifier:', testNullifier);
  console.log('Commitment:', testCommitment);

  const tx = api.tx.haoReferenda.castSecretBallot(1, testNullifier, testCommitment);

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
  const isNullifierSpent = await api.query.haoReferenda.nullifiers(testNullifier);
  console.log('\nQueried haoReferenda.nullifiers:', isNullifierSpent.toHuman());

  const commitment = await api.query.haoReferenda.ballotCommitments(testCommitment);
  console.log('Queried haoReferenda.ballotCommitments:', commitment.toHuman());

  await api.disconnect();
  console.log('\nTest completed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

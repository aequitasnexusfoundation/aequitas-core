// @ts-nocheck
import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

async function main() {
  const provider = new WsProvider('ws://127.0.0.1:9944');
  const api = await ApiPromise.create({ provider });

  const keyring = new Keyring({ type: 'sr25519' });
  const alice = keyring.addFromUri('//Alice');

  const userNullifier = '0x4d1cb150393310089327726c3562b51b872a7318a8248a8b68718f55f39ed34a';
  const userCommitment = '0x30b2c1b35162ffe618c3ce8977e12efd20f64a5cee331004d8f36ea682ccd287';

  console.log('--- Submitting User Ballot Directly on Chain for Referendum #1 ---');
  console.log('Nullifier:', userNullifier);
  console.log('Commitment:', userCommitment);

  const tx = api.tx.haoReferenda.castSecretBallot(1, userNullifier, userCommitment);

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

  const isSpent = await api.query.haoReferenda.nullifiers(userNullifier);
  console.log('\nQueried haoReferenda.nullifiers for userNullifier:', isSpent.toHuman());

  const commitment = await api.query.haoReferenda.ballotCommitments(userCommitment);
  console.log('Queried haoReferenda.ballotCommitments for userCommitment:', commitment.toHuman());

  await api.disconnect();
  console.log('\nSuccess!');
  process.exit(0);
}

main().catch(err => {
  console.error('FAILED:', err);
  process.exit(1);
});

// @ts-nocheck
import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';

async function main() {
  const provider = new WsProvider('ws://127.0.0.1:9944');
  const api = await ApiPromise.create({ provider });

  const nextId = await api.query.haoReferenda.nextReferendumId();
  console.log('Next Referendum ID:', nextId.toHuman());

  const ref1 = await api.query.haoReferenda.referenda(1);
  console.log('Referendum #1:', ref1.toHuman());

  if (!ref1.isSome) {
    console.log('Referendum #1 does not exist yet! Creating Referendum #1...');
    const keyring = new Keyring({ type: 'sr25519' });
    const alice = keyring.addFromUri('//Alice');
    const preimageHash = '0x' + 'aa'.repeat(32);
    const tx = api.tx.haoReferenda.createReferendum(
      1, // hao_id
      1, // track_id
      'Annual Assessment Budget 2027', // title
      preimageHash, // preimage_hash
      14400 // voting_duration_blocks
    );

    await new Promise<void>((resolve, reject) => {
      tx.signAndSend(alice, ({ status, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          if (dispatchError) {
            reject(new Error(dispatchError.toString()));
          } else {
            console.log('Referendum #1 created successfully on-chain!');
            resolve();
          }
        }
      }).catch(reject);
    });

    const createdRef1 = await api.query.haoReferenda.referenda(1);
    console.log('Created Referendum #1 details:', createdRef1.toHuman());
  }

  await api.disconnect();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

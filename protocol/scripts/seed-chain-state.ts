// @ts-nocheck
import { ApiPromise, WsProvider } from '@polkadot/api';
import { Keyring } from '@polkadot/keyring';
import { createHash } from 'crypto';

const RPC_URL = process.env.POLKADOT_RPC_URL || 'ws://127.0.0.1:9944';
const DEFAULT_SYS_ADMIN = '5F3QVbS78a4aTYLiRAD8N3czjqVoNyV42L19CXyhqUMCh4Ch';

function format32ByteHex(str: string): string {
  const hash = createHash('sha256').update(str).digest('hex');
  return '0x' + hash;
}

function hexToBytes32(hexStr: string): Uint8Array {
  const clean = hexStr.replace(/^0x/, '').padEnd(64, '0').slice(0, 64);
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16) || 0;
  }
  return bytes;
}

async function main() {
  console.log('=============================================================');
  console.log('   HAO GOV: SUBSTRATE ON-CHAIN STATE SEEDER');
  console.log('=============================================================');
  console.log(`Connecting to Substrate node at ${RPC_URL}...`);

  const provider = new WsProvider(RPC_URL);
  const api = await ApiPromise.create({ provider });

  const keyring = new Keyring({ type: 'sr25519' });
  const alice = keyring.addFromUri('//Alice');

  console.log(`Connected! Node chain: ${await api.rpc.system.chain()}`);

  // 1. Check or Register HAO #1: 703 Fairways HOA
  const nextHaoIdCodec = await api.query.haoRegistry.nextHaoId();
  const nextHaoId = parseInt(nextHaoIdCodec.toString(), 10) || 1;
  console.log(`Current NextHaoId: ${nextHaoId}`);

  let targetHaoId = 1;
  const existingHao1 = await api.query.haoRegistry.associations(1);

  if (existingHao1.isSome) {
    const data = existingHao1.toHuman() as any;
    console.log(`✅ HAO #1 already exists on-chain: "${data.name}"`);
    targetHaoId = 1;
  } else {
    console.log('Registering HAO #1 (703 Fairways HOA) in haoRegistry...');
    const bylawsHash = format32ByteHex('703 Fairways HOA:Bylaws:Recorded');
    const ccrHash = format32ByteHex('703 Fairways HOA:CCR:Articles');

    const regTx = api.tx.haoRegistry.registerAssociation(
      '703 Fairways HOA',
      'FloridaCh720',
      bylawsHash,
      ccrHash,
      24, // totalParcels
      DEFAULT_SYS_ADMIN
    );

    await new Promise<void>((resolve, reject) => {
      regTx.signAndSend(alice, ({ status, dispatchError }) => {
        if (status.isInBlock || status.isFinalized) {
          if (dispatchError) {
            reject(new Error(dispatchError.toString()));
          } else {
            console.log('✅ HAO #1 registered successfully on-chain!');
            resolve();
          }
        }
      }).catch(reject);
    });
  }

  // 2. Register Parcels on haoCredentials (if pallet exists)
  if (api.tx.haoCredentials && typeof api.tx.haoCredentials.registerParcel === 'function') {
    console.log('\nSeeding initial parcel registry on haoCredentials...');
    const lots = [
      { unit: 101, folio: 'PB-00101-703', weight: 1 },
      { unit: 102, folio: 'PB-00102-703', weight: 1 },
      { unit: 103, folio: 'PB-00103-703', weight: 1 },
      { unit: 104, folio: 'PB-00104-703', weight: 1 },
      { unit: 105, folio: 'PB-00105-703', weight: 1 },
    ];

    for (const lot of lots) {
      try {
        const hashHex = format32ByteHex(`703:${lot.folio}:${lot.unit}`);
        const hashBytes = hexToBytes32(hashHex);

        const parcelTx = api.tx.haoCredentials.registerParcel(
          targetHaoId,
          lot.unit,
          hashBytes,
          lot.weight
        );

        await new Promise<void>((resolve, reject) => {
          parcelTx.signAndSend(alice, ({ status, dispatchError }) => {
            if (status.isInBlock || status.isFinalized) {
              if (dispatchError) {
                // If already registered, don't fail
                console.log(`  - Lot ${lot.unit} already registered or errored: ${dispatchError}`);
                resolve();
              } else {
                console.log(`  ✅ Registered Unit ${lot.unit} (Folio ${lot.folio})`);
                resolve();
              }
            }
          }).catch((err) => {
            console.log(`  - Lot ${lot.unit} skipped: ${err.message}`);
            resolve();
          });
        });
      } catch (err: any) {
        console.log(`  - Lot ${lot.unit} register err: ${err.message}`);
      }
    }
  }

  // 3. Check or Create Referendum #1 on haoReferenda
  if (api.tx.haoReferenda && typeof api.tx.haoReferenda.createReferendum === 'function') {
    console.log('\nChecking haoReferenda for initial referendum...');
    const ref1 = await api.query.haoReferenda.referenda(1);
    if (ref1.isSome) {
      console.log('✅ Referendum #1 already exists on-chain:', ref1.toHuman());
    } else {
      console.log('Creating Referendum #1 on haoReferenda...');
      const preimageHash = format32ByteHex('Preimage:Annual Assessment Budget 2027');
      const refTx = api.tx.haoReferenda.createReferendum(
        targetHaoId, // hao_id
        1, // track_id (Statutory budget/assessments)
        'Annual Assessment Budget 2027',
        preimageHash,
        14400 // ~24 hour voting duration blocks
      );

      await new Promise<void>((resolve, reject) => {
        refTx.signAndSend(alice, ({ status, dispatchError }) => {
          if (status.isInBlock || status.isFinalized) {
            if (dispatchError) {
              reject(new Error(dispatchError.toString()));
            } else {
              console.log('✅ Referendum #1 created successfully on-chain!');
              resolve();
            }
          }
        }).catch(reject);
      });
    }
  }

  // 4. Print Summary
  console.log('\n=============================================================');
  console.log('   CHAIN STATE SUMMARY (Available in Polkadot JS Apps UI)');
  console.log('=============================================================');
  const finalNextHao = await api.query.haoRegistry.nextHaoId();
  console.log(`  • haoRegistry.nextHaoId: ${finalNextHao.toHuman()}`);

  const hao1Details = await api.query.haoRegistry.associations(1);
  if (hao1Details.isSome) {
    console.log('  • haoRegistry.associations(1):', JSON.stringify(hao1Details.toHuman(), null, 2));
  }

  if (api.query.haoReferenda && api.query.haoReferenda.nextReferendumId) {
    const nextRef = await api.query.haoReferenda.nextReferendumId();
    console.log(`  • haoReferenda.nextReferendumId: ${nextRef.toHuman()}`);
  }

  console.log('\nChain state seeded successfully. Disconnecting cleanly...');
  await api.disconnect();
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed to seed chain state:', err);
  process.exit(1);
});

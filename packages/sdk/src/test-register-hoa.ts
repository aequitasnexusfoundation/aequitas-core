import { registerHaoOnChain, queryHaoFromChain, queryNextHaoId } from './index';

async function run() {
  console.log('Registering Magnolia Ridge Community on Polkadot blockchain...');
  const result = await registerHaoOnChain({
    name: 'Magnolia Ridge Community',
    jurisdictionTag: 'FloridaCh720',
    bylawsHash: '0x' + 'aa'.repeat(32),
    ccrHash: '0x' + 'bb'.repeat(32),
    totalParcels: 250,
  });
  console.log('Registration Success! On-Chain Result:', result);

  const nextId = await queryNextHaoId();
  console.log('Next HAO ID on chain:', nextId);

  const fetched = await queryHaoFromChain(result.haoId);
  console.log('Queried on-chain record for HAO #' + result.haoId + ':', fetched);
  process.exit(0);
}

run().catch((err) => {
  console.error('Registration failed:', err);
  process.exit(1);
});

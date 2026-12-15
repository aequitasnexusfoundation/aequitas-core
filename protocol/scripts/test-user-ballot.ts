// @ts-nocheck
import { castSecretBallotOnChain } from '@aequitas-nexus-foundation/sdk';

async function main() {
  const nullifier = '0x4d1cb150393310089327726c3562b51b872a7318a8248a8b68718f55f39ed34a';
  const commitment = '0x30b2c1b35162ffe618c3ce8977e12efd20f64a5cee331004d8f36ea682ccd287';
  
  console.log('Testing castSecretBallotOnChain with user payload...');
  try {
    const res = await castSecretBallotOnChain({
      referendumId: 1,
      nullifier,
      commitment,
    });
    console.log('castSecretBallotOnChain SUCCESS:', res);
  } catch (err) {
    console.error('castSecretBallotOnChain CAUGHT ERROR:', err);
  }
  process.exit(0);
}

main().catch(err => {
  console.error('FATAL:', err);
  process.exit(1);
});

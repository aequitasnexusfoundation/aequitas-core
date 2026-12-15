/**
 * Automated Test: Leadership Appointments & Soulbound Role Credentials
 * Location: packages/sdk/src/crypto/test-leadership-credentials.ts
 */

import {
  issueSoulboundCredentialOnChain,
  revokeSoulboundCredentialOnChain,
  queryCredentialsByHolder,
  type CredentialRoleType,
} from '../chain/credentials';
import { generateSubstrateKeypair } from './substrate';

async function runLeadershipTests() {
  console.log('--- TEST 1: Provision Polkadot Accounts for CAM and Board Member ---');
  const camWallet = await generateSubstrateKeypair();
  const boardWallet = await generateSubstrateKeypair();


  console.log(`CAM Manager SS58 Address:   ${camWallet.address}`);
  console.log(`Board Member SS58 Address:  ${boardWallet.address}`);

  if (!camWallet.address.startsWith('5') || !boardWallet.address.startsWith('5')) {
    throw new Error('Generated invalid Substrate SS58 addresses.');
  }
  console.log('✓ Accounts successfully generated.\n');

  console.log('--- TEST 2: Issue On-Chain Soulbound Credential for CAM ---');
  const camResult = await issueSoulboundCredentialOnChain({
    haoId: 1,
    parcelId: 0, // 0 represents the corporate management entity
    holderAddress: camWallet.address,
    role: 'CAM',
    expiresAtBlock: null,
  });

  console.log('CAM Credential Issued:');
  console.log(`- Credential ID: ${camResult.credentialId}`);
  console.log(`- Role:          ${camResult.role}`);
  console.log(`- Holder:        ${camResult.holder}`);
  console.log(`- Tx Hash:       ${camResult.txHash}`);
  console.log(`- Block Hash:    ${camResult.blockHash}`);

  if (camResult.role !== 'CAM' || camResult.holder !== camWallet.address) {
    throw new Error('CAM credential properties mismatch.');
  }
  console.log('✓ CAM Soulbound Credential issued.\n');

  console.log('--- TEST 3: Issue On-Chain Soulbound Credential for Board Member ---');
  const boardResult = await issueSoulboundCredentialOnChain({
    haoId: 1,
    parcelId: 42, // Board member represents parcel 42
    holderAddress: boardWallet.address,
    role: 'BoardMember',
    expiresAtBlock: null,
  });

  console.log('Board Credential Issued:');
  console.log(`- Credential ID: ${boardResult.credentialId}`);
  console.log(`- Role:          ${boardResult.role}`);
  console.log(`- Holder:        ${boardResult.holder}`);
  console.log(`- Tx Hash:       ${boardResult.txHash}`);

  if (boardResult.role !== 'BoardMember') {
    throw new Error('Board credential role mismatch.');
  }
  console.log('✓ Board Member Soulbound Credential issued.\n');

  console.log('--- TEST 4: Revoke Soulbound Credential on Departure/Recall ---');
  const revokeResult = await revokeSoulboundCredentialOnChain({
    haoId: 1,
    credentialId: camResult.credentialId,
  });

  console.log('CAM Credential Revocation Result:');
  console.log(`- Credential ID: ${revokeResult.credentialId}`);
  console.log(`- Is Revoked:    ${revokeResult.isRevoked}`);
  console.log(`- Tx Hash:       ${revokeResult.txHash}`);

  if (!revokeResult.isRevoked) {
    throw new Error('Credential revocation failed.');
  }
  console.log('✓ Soulbound Credential successfully revoked on-chain.\n');

  console.log('ALL 4 LEADERSHIP TESTS PASSED!');
  process.exit(0);
}

runLeadershipTests().catch((err) => {
  console.error('Leadership credential test failure:', err);
  process.exit(1);
});

// @ts-nocheck
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const receipts = await prisma.ballotReceipt.findMany();
  console.log('Ballot Receipts Count:', receipts.length);
  console.log('Ballot Receipts in DB:', JSON.stringify(receipts, null, 2));

  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, walletAddress: true, role: true }
  });
  console.log('Users in DB:', JSON.stringify(users, null, 2));

  process.exit(0);
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});

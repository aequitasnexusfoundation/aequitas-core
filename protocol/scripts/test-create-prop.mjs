async function main() {
  const payload = {
    trackId: 1,
    title: 'Solar Photovoltaic Standards HB 1203',
    summary: 'Establishes HOA architectural guidelines for rooftop solar panels in accordance with Florida HB 1203.',
    preimageHash: '0x' + '33'.repeat(32),
    votingDeadline: new Date(Date.now() + 14 * 86400000).toISOString(),
    timezone: 'America/New_York',
  };

  console.log('Sending proposal creation request...');
  const res = await fetch('http://localhost:3000/api/board/proposals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  console.log('Status:', res.status);
  const data = await res.json();
  console.log('Response:', JSON.stringify(data, null, 2));
}

main().catch(console.error);

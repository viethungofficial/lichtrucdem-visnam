const apiKey = 'AIzaSyAhuF_XAHPpnVrgnXsQdCtnXz1LMUV47vA';
const databaseUrl = 'https://ky-thuat-02-default-rtdb.asia-southeast1.firebasedatabase.app';

async function main() {
  console.log('Authenticating with Firebase...');
  const authRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true })
  });
  const authData = await authRes.json();
  const idToken = authData.idToken;

  console.log('Fetching last 10 webhook logs...');
  const logRes = await fetch(`${databaseUrl}/coinSystem/zalo_webhook_test_log.json?auth=${idToken}&orderBy="$key"&limitToLast=10`);
  const logs = await logRes.json();
  console.log('--- Webhook Logs ---');
  if (!logs) {
    console.log('No logs found.');
    return;
  }
  
  // Sort logs by key
  const sorted = Object.entries(logs).sort((a, b) => a[0].localeCompare(b[0]));
  
  for (const [key, val] of sorted) {
    console.log(`\nKey: ${key} | Time: ${new Date(val.timestamp).toLocaleString('vi-VN')}`);
    console.log('App ID:', val.body?.app_id);
    console.log('OA ID:', val.body?.oa_id);
    console.log('Event Name:', val.body?.event_name);
    console.log('Sender:', val.body?.sender);
    console.log('Recipient:', val.body?.recipient);
    console.log('Message Text:', val.body?.message?.text);
    console.log('Full Body:', JSON.stringify(val.body, null, 2));
    console.log('-------------------------------');
  }
}

main().catch(console.error);

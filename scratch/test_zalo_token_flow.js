const apiKey = 'AIzaSyAhuF_XAHPpnVrgnXsQdCtnXz1LMUV47vA';
const databaseUrl = 'https://ky-thuat-02-default-rtdb.asia-southeast1.firebasedatabase.app';
const appId = '141348044944811898';
const secretKey = 'uGBG0bC8Q6qBVNOBeFgU';

async function getFirebaseIdToken() {
  const authRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true })
  });
  if (!authRes.ok) {
    const err = await authRes.text();
    throw new Error(`Firebase Auth failed: ${err}`);
  }
  const authData = await authRes.json();
  return authData.idToken;
}

async function getZaloAccessToken() {
  const now = Date.now();
  const idToken = await getFirebaseIdToken();
  
  const configRes = await fetch(`${databaseUrl}/coinSystem/zalo_config.json?auth=${idToken}`);
  if (!configRes.ok) {
    const err = await configRes.text();
    throw new Error(`Failed to read Zalo config from Firebase: ${err}`);
  }
  const config = await configRes.json();
  
  if (!config || !config.refresh_token) {
    throw new Error('Zalo config is empty or missing refresh_token in Firebase Database.');
  }

  // Check if access token is expired (older than 24h)
  const isExpired = !config.access_token || !config.updated_at || (now - config.updated_at > 24 * 3600 * 1000);
  
  console.log('Current Zalo Config:');
  console.log('- access_token:', config.access_token ? (config.access_token.substring(0, 15) + '...') : 'missing');
  console.log('- refresh_token:', config.refresh_token ? (config.refresh_token.substring(0, 15) + '...') : 'missing');
  console.log('- updated_at:', config.updated_at ? new Date(config.updated_at).toLocaleString('vi-VN') : 'missing');
  console.log('- isExpired (local check):', isExpired);

  if (!isExpired) {
    return config.access_token;
  }

  console.log('Zalo Access Token is expired or missing. Refreshing token via Zalo OAuth API...');
  
  const tokenParams = new URLSearchParams();
  tokenParams.append('refresh_token', config.refresh_token);
  tokenParams.append('app_id', appId);
  tokenParams.append('grant_type', 'refresh_token');

  const zaloRes = await fetch('https://oauth.zaloapp.com/v4/access_token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'secret_key': secretKey
    },
    body: tokenParams.toString()
  });

  const data = await zaloRes.json();
  if (data.error) {
    console.error('Zalo OAuth API Response error details:', data);
    throw new Error(`Zalo OAuth Error: ${data.error} - ${data.error_description || ''}`);
  }

  const newAccessToken = data.access_token;
  const newRefreshToken = data.refresh_token;

  if (!newAccessToken || !newRefreshToken) {
    throw new Error(`Unexpected token response from Zalo OA: ${JSON.stringify(data)}`);
  }

  console.log('Saving refreshed tokens to Firebase...');
  const updateRes = await fetch(`${databaseUrl}/coinSystem/zalo_config.json?auth=${idToken}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      refresh_token: newRefreshToken,
      access_token: newAccessToken,
      updated_at: now
    })
  });

  if (!updateRes.ok) {
    const err = await updateRes.text();
    throw new Error(`Failed to save updated Zalo tokens to Firebase: ${err}`);
  }

  console.log('Tokens refreshed and updated successfully!');
  return newAccessToken;
}

async function testOaDetails(accessToken) {
  console.log('Testing access token validity by fetching Zalo OA Info...');
  const res = await fetch('https://openapi.zalo.me/v3.0/oa/info', {
    headers: { access_token: accessToken }
  });
  
  const data = await res.json();
  console.log('Zalo OA Info response:', JSON.stringify(data, null, 2));
}

async function run() {
  try {
    const token = await getZaloAccessToken();
    console.log('Got access token:', token.substring(0, 15) + '...');
    await testOaDetails(token);
    console.log('Diagnostic test completed successfully.');
  } catch (err) {
    console.error('DIAGNOSTIC TEST FAILED:', err.message);
  }
}

run();

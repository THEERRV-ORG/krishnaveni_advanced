import 'dotenv/config';
import http from 'node:http';
import crypto from 'node:crypto';

// One-time setup: the clinic's Google account signs in and allows the site to manage calendar events.
// Prints a refresh token to put in .env as GOOGLE_REFRESH_TOKEN. Run it on your own computer:
//   npx tsx scripts/google-calendar-auth.ts
// It needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env (an OAuth client of type "Desktop app").

const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;
if (!clientId || !clientSecret) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env first.');
  process.exit(1);
}

const PORT = 53682;
const redirectUri = `http://127.0.0.1:${PORT}/callback`;
const state = crypto.randomBytes(16).toString('hex');

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: 'code',
  scope: 'https://www.googleapis.com/auth/calendar.events',
  access_type: 'offline',
  prompt: 'consent', // makes Google always return a refresh token
  state,
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', redirectUri);
  if (url.pathname !== '/callback') {
    res.writeHead(404).end();
    return;
  }
  const code = url.searchParams.get('code');
  if (url.searchParams.get('state') !== state || !code) {
    res.writeHead(400).end('Sign-in did not complete. Close this tab and run the script again.');
    console.error('Sign-in did not complete:', url.searchParams.get('error') ?? 'state mismatch');
    server.close();
    process.exit(1);
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: 'authorization_code' }),
  });
  const tokens = (await tokenRes.json()) as { refresh_token?: string; error?: string };
  if (!tokenRes.ok || !tokens.refresh_token) {
    res.writeHead(500).end('Google did not return a refresh token. See the terminal.');
    console.error('No refresh token received:', tokens.error ?? tokenRes.status);
    server.close();
    process.exit(1);
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' }).end('Done. You can close this tab and go back to the terminal.');
  console.log('\nAdd this line to .env (and to your hosting settings). Keep it secret:\n');
  console.log(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}\n`);
  server.close();
  process.exit(0);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Open this address in a browser and sign in with the clinic\'s Google account:\n');
  console.log(authUrl + '\n');
  console.log('Waiting for Google...');
});

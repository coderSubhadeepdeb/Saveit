// Storage keys
const SPOTIFY_TOKEN_KEY = 'local:spotify_tokens';
const GOOGLE_TOKEN_KEY = 'local:google_tokens';
const CLIENT_IDS_KEY = 'local:client_ids';

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // timestamp in ms
}

export interface ClientIds {
  spotifyClientId: string;
  googleClientId: string;
}

// Default Client IDs (Placeholders - User can update them in the popup settings or here)
const DEFAULT_SPOTIFY_CLIENT_ID = 'YOUR_SPOTIFY_CLIENT_ID';
const DEFAULT_GOOGLE_CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';

// Helpers to get client IDs from storage or fallback to defaults
export async function getClientIds(): Promise<ClientIds> {
  const stored = await browser.storage.local.get(CLIENT_IDS_KEY);
  const ids = (stored[CLIENT_IDS_KEY] as ClientIds | undefined) || { spotifyClientId: '', googleClientId: '' };
  return {
    spotifyClientId: ids.spotifyClientId || DEFAULT_SPOTIFY_CLIENT_ID,
    googleClientId: ids.googleClientId || DEFAULT_GOOGLE_CLIENT_ID,
  };
}

export async function saveClientIds(ids: ClientIds): Promise<void> {
  await browser.storage.local.set({ [CLIENT_IDS_KEY]: ids });
}

// Generate secure random string for PKCE code verifier
function generateCodeVerifier(): string {
  const array = new Uint32Array(56);
  crypto.getRandomValues(array);
  return Array.from(array, dec => ('0' + dec.toString(16)).substr(-2)).join('');
}

// Generate SHA-256 base64url challenge from verifier
async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Spotify Auth Flow (OAuth 2.0 PKCE)
 */
export async function loginSpotify(): Promise<OAuthTokens> {
  const { spotifyClientId } = await getClientIds();
  if (spotifyClientId === DEFAULT_SPOTIFY_CLIENT_ID) {
    throw new Error('Please configure your Spotify Client ID in settings.');
  }

  const redirectUri = browser.identity.getRedirectURL();
  const state = Math.random().toString(36).substring(2, 15);
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = await generateCodeChallenge(codeVerifier);

  const scope = 'playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private';
  const authUrl = `https://accounts.spotify.com/authorize?` + 
    `client_id=${encodeURIComponent(spotifyClientId)}` +
    `&response_type=code` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&scope=${encodeURIComponent(scope)}` +
    `&state=${encodeURIComponent(state)}` +
    `&code_challenge_method=S256` +
    `&code_challenge=${encodeURIComponent(codeChallenge)}`;

  // Run the auth flow
  const responseUrl = await browser.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true,
  });

  if (!responseUrl) {
    throw new Error('Spotify login was cancelled or failed.');
  }

  const url = new URL(responseUrl);
  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');

  if (returnedState !== state) {
    throw new Error('Spotify OAuth security check failed (state mismatch).');
  }

  if (!code) {
    throw new Error('No authorization code returned from Spotify.');
  }

  // Exchange auth code for token
  const tokenUrl = 'https://accounts.spotify.com/api/token';
  const body = new URLSearchParams({
    client_id: spotifyClientId,
    grant_type: 'authorization_code',
    code: code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorDetails = await response.text();
    throw new Error(`Failed to exchange token with Spotify: ${errorDetails}`);
  }

  const data = await response.json();
  const tokens: OAuthTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };

  await browser.storage.local.set({ [SPOTIFY_TOKEN_KEY]: tokens });
  return tokens;
}

export async function getSpotifyToken(): Promise<string | null> {
  const stored = await browser.storage.local.get(SPOTIFY_TOKEN_KEY);
  const tokens = stored[SPOTIFY_TOKEN_KEY] as OAuthTokens | undefined;
  if (!tokens) return null;

  // If token is expired or expires in next 60 seconds, refresh it
  if (Date.now() + 60000 >= tokens.expiresAt) {
    if (tokens.refreshToken) {
      try {
        return await refreshSpotifyToken(tokens.refreshToken);
      } catch (err) {
        console.error('Failed to refresh Spotify token:', err);
        // Clear tokens on error so user can re-authenticate
        await browser.storage.local.remove(SPOTIFY_TOKEN_KEY);
        return null;
      }
    }
    return null;
  }

  return tokens.accessToken;
}

async function refreshSpotifyToken(refreshToken: string): Promise<string> {
  const { spotifyClientId } = await getClientIds();
  const tokenUrl = 'https://accounts.spotify.com/api/token';
  const body = new URLSearchParams({
    client_id: spotifyClientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const response = await fetch(tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error('Spotify refresh token request failed.');
  }

  const data = await response.json();
  const updatedTokens: OAuthTokens = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken, // Spotify might not return a new refresh token
    expiresAt: Date.now() + data.expires_in * 1000,
  };

  await browser.storage.local.set({ [SPOTIFY_TOKEN_KEY]: updatedTokens });
  return updatedTokens.accessToken;
}

export async function logoutSpotify(): Promise<void> {
  await browser.storage.local.remove(SPOTIFY_TOKEN_KEY);
}

/**
 * Google Auth Flow (OAuth 2.0 Implicit Grant / Token Flow for client-only)
 */
export async function loginGoogle(): Promise<OAuthTokens> {
  const { googleClientId } = await getClientIds();
  if (googleClientId === DEFAULT_GOOGLE_CLIENT_ID) {
    throw new Error('Please configure your Google Client ID in settings.');
  }

  const redirectUri = browser.identity.getRedirectURL();
  const state = Math.random().toString(36).substring(2, 15);
  const scope = 'https://www.googleapis.com/auth/youtube';

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` +
    `client_id=${encodeURIComponent(googleClientId)}` +
    `&redirect_uri=${encodeURIComponent(redirectUri)}` +
    `&response_type=token` +
    `&scope=${encodeURIComponent(scope)}` +
    `&state=${encodeURIComponent(state)}` +
    `&prompt=consent`;

  const responseUrl = await browser.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true,
  });

  if (!responseUrl) {
    throw new Error('Google login was cancelled or failed.');
  }

  // Response contains tokens in hash fragment: #access_token=...&expires_in=...
  const url = new URL(responseUrl.replace('#', '?')); // replace # with ? so searchParams can read it
  const accessToken = url.searchParams.get('access_token');
  const expiresIn = url.searchParams.get('expires_in');
  const returnedState = url.searchParams.get('state');

  if (returnedState !== state) {
    throw new Error('Google OAuth security check failed (state mismatch).');
  }

  if (!accessToken) {
    throw new Error('No access token returned from Google.');
  }

  const tokens: OAuthTokens = {
    accessToken: accessToken,
    expiresAt: Date.now() + (parseInt(expiresIn || '3600') * 1000),
  };

  await browser.storage.local.set({ [GOOGLE_TOKEN_KEY]: tokens });
  return tokens;
}

export async function getGoogleToken(): Promise<string | null> {
  const stored = await browser.storage.local.get(GOOGLE_TOKEN_KEY);
  const tokens = stored[GOOGLE_TOKEN_KEY] as OAuthTokens | undefined;
  if (!tokens) return null;

  // Google implicit grant doesn't give a refresh token.
  // If expired, user will have to re-authenticate (which is silent if they are already logged in).
  if (Date.now() >= tokens.expiresAt) {
    await browser.storage.local.remove(GOOGLE_TOKEN_KEY);
    return null;
  }

  return tokens.accessToken;
}

export async function logoutGoogle(): Promise<void> {
  await browser.storage.local.remove(GOOGLE_TOKEN_KEY);
}

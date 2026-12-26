import { OAuth2Client } from 'google-auth-library';
import { problem } from './errors.js';

export const driveScope = 'https://www.googleapis.com/auth/drive.file';

function classify(error) {
  const status = error?.response?.status ?? error?.status;
  const reason = error?.response?.data?.error;
  if (reason === 'invalid_grant') return problem('DRIVE_RECONNECT', error);
  if (status === 429) return problem('PROVIDER_LIMIT', error);
  return problem('PROVIDER_DOWN', error);
}

export function googleOAuth({ clientId, clientSecret, redirectUri, endpoints }) {
  const create = () =>
    new OAuth2Client({
      clientId,
      clientSecret,
      redirectUri,
      endpoints,
      transporterOptions: { timeout: 15000 },
    });
  return {
    async begin(state) {
      const client = create();
      const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
      const url = client.generateAuthUrl({
        access_type: 'offline',
        // Tanpa consent, Google tidak selalu mengirim refresh token pada koneksi ulang.
        prompt: 'consent select_account',
        scope: [driveScope],
        include_granted_scopes: false,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      });
      return { url, codeVerifier };
    },
    async exchange(code, codeVerifier) {
      let tokens;
      try {
        ({ tokens } = await create().getToken({ code, codeVerifier }));
      } catch (error) {
        const failure = classify(error);
        // Kode yang kedaluwarsa atau sudah dipakai bukan berarti koneksi lama putus.
        throw failure.data === 'DRIVE_RECONNECT' ? problem('OAUTH_STATE', error) : failure;
      }
      if (!tokens.scope?.split(' ').includes(driveScope)) throw problem('DRIVE_SCOPE');
      return {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        expiresAt: tokens.expiry_date ?? Date.now() + 3000_000,
      };
    },
    async refresh(refreshToken) {
      const client = create();
      client.setCredentials({ refresh_token: refreshToken });
      try {
        const { credentials } = await client.refreshAccessToken();
        return {
          accessToken: credentials.access_token,
          expiresAt: credentials.expiry_date ?? Date.now() + 3000_000,
          refreshToken: credentials.refresh_token,
        };
      } catch (error) {
        throw classify(error);
      }
    },
  };
}

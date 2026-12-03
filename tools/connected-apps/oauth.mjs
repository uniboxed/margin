import { createHash, randomBytes } from 'node:crypto';
import { scopesFor } from './providers.mjs';

export const services = ['outlook', 'teams', 'gmail'];
export const randomKey = () => randomBytes(32).toString('base64url');

export class ConnectionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function oauthConfig(provider, env, origin, channelsEnabled) {
  const scope = scopesFor(provider, channelsEnabled).join(' ');
  if (provider === 'gmail') {
    const clientId = env.MARGIN_GOOGLE_CLIENT_ID?.trim();
    const clientSecret = env.MARGIN_GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) return null;
    return {
      clientId, clientSecret, scope, redirect: new URL('/', origin).href,
      authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      options: { access_type: 'offline', prompt: 'consent select_account' }
    };
  }

  const clientId = env.MARGIN_MICROSOFT_CLIENT_ID?.trim();
  const tenant = env.MARGIN_MICROSOFT_TENANT?.trim().toLowerCase() || 'common';
  if (!clientId || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(tenant)) return null;
  if (provider === 'teams' && tenant === 'consumers') return null;

  const accountTenant = provider === 'teams' && tenant === 'common' ? 'organizations' : tenant;
  const authority = `https://login.microsoftonline.com/${accountTenant}/oauth2/v2.0`;
  return {
    clientId, scope, redirect: `http://localhost:${new URL(origin).port}/`,
    authorize: `${authority}/authorize`, token: `${authority}/token`,
    options: { response_mode: 'query', prompt: 'select_account' }
  };
}

export function createAttempt(config) {
  const state = randomKey();
  const verifier = randomKey();
  const url = new URL(config.authorize);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirect,
    response_type: 'code',
    scope: config.scope,
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    ...config.options
  }).toString();
  return { state, verifier, url: url.href };
}

export const reconnectMessage = 'This connection expired. Connect the account again.';

export async function requestToken(config, fetchImpl, grant) {
  const refresh = 'refresh_token' in grant;
  const body = new URLSearchParams({
    client_id: config.clientId,
    grant_type: refresh ? 'refresh_token' : 'authorization_code',
    ...grant
  });
  if (config.clientSecret) body.set('client_secret', config.clientSecret);
  if (!config.clientSecret) body.set('scope', config.scope);
  if (!refresh) body.set('redirect_uri', config.redirect);

  let response;
  try {
    response = await fetchImpl(config.token, {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(15_000),
      headers: { accept: 'application/json' }
    });
  } catch {
    throw new ConnectionError(502, 'Could not reach the account provider. Try again.');
  }

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (refresh && ['invalid_grant', 'interaction_required', 'consent_required', 'login_required']
      .includes(result?.error)) {
      throw new ConnectionError(401, reconnectMessage);
    }
    throw new ConnectionError(502, refresh
      ? 'Could not renew the account connection. Try again.'
      : 'The provider could not complete sign-in. Check the app registration and permissions.');
  }
  if (typeof result?.access_token !== 'string' || !result.access_token) {
    throw new ConnectionError(502, 'The provider returned an incomplete account connection.');
  }
  const seconds = Number(result.expires_in);
  return {
    accessToken: result.access_token,
    refreshToken: typeof result.refresh_token === 'string' && result.refresh_token
      ? result.refresh_token : grant.refresh_token ?? null,
    expiresAt: Date.now() + (Number.isFinite(seconds) && seconds >= 0 ? seconds : 3_600) * 1_000
  };
}

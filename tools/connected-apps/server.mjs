import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import {
  ConnectionError, createAttempt, oauthConfig, randomKey, reconnectMessage, requestToken, services
} from './oauth.mjs';
import { baseSections, ProviderError, readAccount, readProviderData } from './providers.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);
const cookieName = 'margin_connected_session';
const signInLifetime = 10 * 60 * 1_000;

function headers(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:",
    "connect-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'"
  ].join('; '));
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readAction(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new ConnectionError(415, 'This request requires JSON.');
  }
  if (Number(req.headers['content-length']) > 1_024) {
    throw new ConnectionError(413, 'The request is too large.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_024) throw new ConnectionError(413, 'The request is too large.');
    chunks.push(chunk);
  }
  let provider;
  try {
    provider = JSON.parse(Buffer.concat(chunks).toString('utf8'))?.provider;
  } catch {
    throw new ConnectionError(400, 'This request contains invalid JSON.');
  }
  if (!services.includes(provider)) throw new ConnectionError(400, 'Choose a service.');
  return provider;
}

function sessionKey(req) {
  const cookie = (req.headers.cookie ?? '').split(';').map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  return cookie?.slice(cookieName.length + 1);
}

export async function startPrototype({ env = process.env, fetchImpl = fetch } = {}) {
  const port = Number(env.MARGIN_CONNECTED_PORT ?? 4317);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error('MARGIN_CONNECTED_PORT must be a port number from 0 to 65535.');
  }
  const channelsEnabled = env.MARGIN_TEAMS_CHANNELS === '1';
  const sessions = new Map();
  const attempts = new Map();
  let origin;
  let publicHost;
  let microsoftHost;
  let configs;

  function cancelAttempt(session, provider) {
    attempts.delete(session.pending.get(provider));
    session.pending.delete(provider);
  }

  function clearExpiredAttempts() {
    for (const attempt of attempts.values()) {
      if (Date.now() >= attempt.expiresAt) cancelAttempt(attempt.session, attempt.provider);
    }
  }

  function ensureSession(req, res) {
    if (sessions.has(sessionKey(req))) return;
    clearExpiredAttempts();
    if (sessions.size >= 64) {
      const empty = [...sessions].find(([, session]) =>
        session.connections.size === 0 && session.pending.size === 0);
      if (!empty) throw new ConnectionError(503, 'Too many dashboards are connected.');
      sessions.delete(empty[0]);
    }
    const key = randomKey();
    sessions.set(key, { connections: new Map(), pending: new Map() });
    res.setHeader('Set-Cookie', `${cookieName}=${key}; Path=/; HttpOnly; SameSite=Lax`);
  }

  function redirectToDashboard(res, provider, error) {
    const destination = new URL('/', origin);
    if (provider) destination.searchParams.set('connection', provider);
    if (error) destination.searchParams.set('error', error);
    res.writeHead(303, { Location: destination.href });
    res.end();
  }

  async function completeSignIn(res, url, host) {
    const states = url.searchParams.getAll('state');
    const attempt = states.length === 1 ? attempts.get(states[0]) : null;
    if (!attempt || new URL(attempt.config.redirect).host !== host) {
      return redirectToDashboard(res, null, 'This sign-in link is invalid or has already been used.');
    }

    const { session, provider, state, verifier, config, expiresAt } = attempt;
    attempts.delete(state);
    try {
      const codes = url.searchParams.getAll('code');
      if (Date.now() >= expiresAt) {
        throw new ConnectionError(400, 'This sign-in link expired. Start again from the dashboard.');
      }
      if (url.searchParams.has('error')) {
        throw new ConnectionError(400, 'The provider did not grant access. Check consent and try again.');
      }
      if (codes.length !== 1 || !codes[0]) {
        throw new ConnectionError(400, 'The provider did not return a sign-in code. Try again.');
      }
      const token = await requestToken(config, fetchImpl, { code: codes[0], code_verifier: verifier });
      const account = await readAccount(provider, token.accessToken, { fetchImpl });
      if (session.pending.get(provider) !== state) {
        throw new ConnectionError(409, 'This connection was replaced. Use the latest sign-in tab.');
      }
      session.connections.set(provider, { ...token, account, refreshing: null });
      return redirectToDashboard(res, provider);
    } catch (error) {
      const message = error instanceof ConnectionError || error instanceof ProviderError
        ? error.message : 'Could not complete the account connection. Try again.';
      return redirectToDashboard(res, provider, message);
    } finally {
      if (session.pending.get(provider) === state) session.pending.delete(provider);
    }
  }

  async function renew(session, provider, connection) {
    if (!connection.refreshToken) {
      if (session.connections.get(provider) === connection) session.connections.delete(provider);
      throw new ConnectionError(401, reconnectMessage);
    }
    connection.refreshing ??= requestToken(configs.get(provider), fetchImpl, {
      refresh_token: connection.refreshToken
    }).then((token) => {
      Object.assign(connection, token);
    }).catch((error) => {
      if (error.status === 401 && session.connections.get(provider) === connection) {
        session.connections.delete(provider);
      }
      throw error;
    }).finally(() => {
      connection.refreshing = null;
    });
    await connection.refreshing;
  }

  async function loadData(session, url) {
    const { provider, section, container, page, id } = Object.fromEntries(url.searchParams);
    if (!services.includes(provider)) throw new ConnectionError(400, 'Choose a service.');
    const connection = session.connections.get(provider);
    if (!connection) throw new ConnectionError(401, 'Connect this account to load its data.');

    function checkConnection() {
      if (session.connections.get(provider) !== connection) {
        throw new ConnectionError(409, 'The account connection changed. Reload to continue.');
      }
    }

    function readData() {
      checkConnection();
      return readProviderData({ provider, section, container, page, id }, connection.accessToken, {
        fetchImpl, channelsEnabled
      });
    }

    if (connection.refreshing) await connection.refreshing;
    else if (connection.refreshToken && connection.expiresAt - Date.now() < 30_000) {
      await renew(session, provider, connection);
    }

    const usedToken = connection.accessToken;
    let result;
    try {
      result = await readData();
    } catch (error) {
      if (!(error instanceof ProviderError) || error.status !== 401) throw error;
      checkConnection();
      if (usedToken === connection.accessToken) await renew(session, provider, connection);
      try {
        result = await readData();
      } catch (retryError) {
        if (!(retryError instanceof ProviderError) || retryError.status !== 401) throw retryError;
        checkConnection();
        session.connections.delete(provider);
        throw new ConnectionError(401, reconnectMessage);
      }
    }
    checkConnection();
    return result;
  }

  async function serve(req, res) {
    headers(res);
    const host = req.headers.host;
    if (host !== publicHost && host !== microsoftHost) {
      return json(res, 403, { error: 'Open the dashboard at its local address.' });
    }
    if (!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\')) {
      return json(res, 400, { error: 'Invalid request URL.' });
    }
    const url = new URL(req.url, origin);
    const { pathname } = url;

    const callback = url.searchParams.has('state') || url.searchParams.has('code')
      || (host === microsoftHost && url.searchParams.has('error'));
    if (req.method === 'GET' && pathname === '/' && callback) {
      return completeSignIn(res, url, host);
    }
    if (host !== publicHost) return redirectToDashboard(res);

    if (req.method === 'GET' && assets.has(pathname)) {
      const [file, type] = assets.get(pathname);
      const body = await readFile(new URL(`./public/${file}`, import.meta.url));
      if (pathname === '/') ensureSession(req, res);
      res.writeHead(200, { 'Content-Type': type });
      return res.end(body);
    }

    if (!pathname.startsWith('/api/')) return json(res, 404, { error: 'Page not found.' });
    const fetchSite = req.headers['sec-fetch-site'];
    if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') {
      return json(res, 403, { error: 'Open this request from the dashboard.' });
    }
    const session = sessions.get(sessionKey(req));
    if (!session) return json(res, 403, { error: 'Open the dashboard to start a local session.' });

    if (req.method === 'GET' && pathname === '/api/status') {
      const statuses = services.map((provider) => {
        const connection = session.connections.get(provider);
        return [provider, {
          configured: Boolean(configs.get(provider)),
          connected: Boolean(connection),
          account: connection?.account ?? null,
          sections: baseSections(provider, channelsEnabled)
        }];
      });
      return json(res, 200, { services: Object.fromEntries(statuses) });
    }
    if (req.method === 'GET' && pathname === '/api/data') {
      return json(res, 200, await loadData(session, url));
    }

    if (req.method === 'POST' && (pathname === '/api/connect' || pathname === '/api/disconnect')) {
      if (req.headers.origin !== origin || req.headers['x-margin-request'] !== '1') {
        return json(res, 403, { error: 'Open this request from the dashboard.' });
      }
      const provider = await readAction(req);
      clearExpiredAttempts();
      cancelAttempt(session, provider);

      if (pathname === '/api/disconnect') {
        session.connections.delete(provider);
        return json(res, 200, { connected: false });
      }

      const config = configs.get(provider);
      if (!config) return json(res, 503, { error: 'Configure this provider before connecting.' });
      const attempt = createAttempt(config);
      session.pending.set(provider, attempt.state);
      attempts.set(attempt.state, {
        ...attempt, session, provider, config, expiresAt: Date.now() + signInLifetime
      });
      return json(res, 200, { url: attempt.url });
    }

    return json(res, 404, { error: 'Request not found.' });
  }

  const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000 }, (req, res) => {
    serve(req, res).catch((error) => {
      if (res.headersSent || res.destroyed) {
        res.destroy();
      } else if (error instanceof ConnectionError || error instanceof ProviderError) {
        json(res, error.status, { error: error.message });
      } else {
        json(res, 500, { error: 'The dashboard could not complete this request.' });
      }
    });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const boundPort = server.address().port;
  origin = `http://127.0.0.1:${boundPort}`;
  publicHost = new URL(origin).host;
  microsoftHost = `localhost:${boundPort}`;
  configs = new Map(services.map((provider) => [
    provider, oauthConfig(provider, env, origin, channelsEnabled)
  ]));

  return {
    origin,
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    })
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { origin } = await startPrototype();
    console.log(`Connected Apps is running at ${origin}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

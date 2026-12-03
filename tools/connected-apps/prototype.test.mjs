import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { request } from 'node:http';
import { test } from 'node:test';
import { startPrototype } from './server.mjs';

const env = {
  MARGIN_CONNECTED_PORT: '0',
  MARGIN_MICROSOFT_CLIENT_ID: '982efad5-56af-4f55-90bf-a470d8059393',
  MARGIN_GOOGLE_CLIENT_ID: '123456-prototype.apps.googleusercontent.com',
  MARGIN_GOOGLE_CLIENT_SECRET: 'mock-desktop-secret',
};

const accounts = {
  outlook: 'outlook@example.test',
  teams: 'teams@example.test',
  gmail: 'gmail@example.test',
};
const date = '2026-12-02T19:33:00Z';
const outlook = {
  id: 'm1', subject: 'Project forecast', bodyPreview: 'Forecast preview',
  from: { emailAddress: { name: 'Jane Chen', address: 'jane@example.test' } },
  receivedDateTime: date, body: { contentType: 'text', content: 'The December forecast is ready.' },
};
const chat = { id: 'chat-1', topic: 'Planning group', chatType: 'group', lastUpdatedDateTime: date };
const chatMessage = {
  id: 'reply-1', body: { contentType: 'text', content: 'The kickoff is on Friday.' },
  from: { user: { displayName: 'Avery Roe' } }, createdDateTime: date,
};
const event = {
  id: 'meeting-1', subject: 'Quarterly review', bodyPreview: 'Quarterly updates',
  start: { dateTime: '2026-12-04T15:30:00', timeZone: 'UTC' },
  body: { contentType: 'text', content: 'Bring the December forecast.' },
};
const gmail = {
  id: 'gmail-1', snippet: 'Gmail snippet', internalDate: String(Date.parse(date)),
  payload: {
    mimeType: 'text/plain',
    headers: [{ name: 'Subject', value: 'Welcome note' }, { name: 'From', value: 'Taylor Fox <taylor@example.test>' }],
    body: { data: Buffer.from('Welcome to the project.').toString('base64url') },
  },
};

function fixture() {
  const auth = new Map();
  const exchanges = [];
  const reads = [];
  const rejectAccess = new Set();
  const rejectRefresh = new Set();
  let serial = 0;

  function callback(authorizationUrl, provider) {
    const authorization = new URL(authorizationUrl);
    const destination = new URL(authorization.searchParams.get('redirect_uri'));
    const code = `mock-code-${++serial}`;
    auth.set(code, { provider, authorization });
    destination.searchParams.set('state', authorization.searchParams.get('state'));
    destination.searchParams.set('code', code);
    return destination;
  }

  function fetchImpl(input, options = {}) {
    const url = new URL(input instanceof Request ? input.url : input);
    const host = url.hostname;
    const form = new URLSearchParams(options.body);
    const json = (body, status) => Response.json(body, { status });
    if (host === 'login.microsoftonline.com' || host === 'oauth2.googleapis.com') {
      assert.equal(options.method, 'POST');
      const grant = form.get('grant_type');
      let provider;
      if (grant === 'authorization_code') {
        const pending = auth.get(form.get('code'));
        assert.ok(pending, 'only callbacks minted by the test can reach the token endpoint');
        provider = pending.provider;
        assert.equal(form.get('redirect_uri'), pending.authorization.searchParams.get('redirect_uri'));
        assert.equal(form.get('client_id'), pending.authorization.searchParams.get('client_id'));
        assert.equal(pending.authorization.searchParams.get('code_challenge_method'), 'S256');
        assert.equal(
          createHash('sha256').update(form.get('code_verifier')).digest('base64url'),
          pending.authorization.searchParams.get('code_challenge'),
        );
      } else {
        assert.equal(grant, 'refresh_token');
        provider = /^(.+)-mock-refresh$/.exec(form.get('refresh_token'))?.[1];
        assert.ok(Object.hasOwn(accounts, provider));
      }
      assert.equal(host === 'oauth2.googleapis.com', provider === 'gmail');
      if (provider === 'gmail') assert.equal(form.get('client_secret'), env.MARGIN_GOOGLE_CLIENT_SECRET);
      else assert.equal(form.has('client_secret'), false);
      exchanges.push({ provider, grant });
      if (grant === 'refresh_token' && rejectRefresh.has(provider)) return json({ error: 'invalid_grant' }, 400);
      return json({
        token_type: 'Bearer', expires_in: 3600,
        access_token: `${provider}-mock-${grant === 'refresh_token' ? 'renewed' : 'access'}`,
        refresh_token: `${provider}-mock-refresh`,
      });
    }

    const bearer = new Headers(options.headers).get('authorization');
    const token = /^Bearer (.+)-mock-(access|renewed)$/.exec(bearer);
    assert.ok(token, 'only the server sends provider bearer credentials');
    const [, provider, kind] = token;
    const path = url.pathname;
    reads.push({ provider, path, kind });
    if (rejectAccess.has(provider) && kind === 'access') return json({ error: 'invalid_token' }, 401);
    if (host === 'graph.microsoft.com') {
      assert.ok(provider === 'outlook' || provider === 'teams');
      if (path === '/v1.0/me') return json({ mail: accounts[provider] });
      if (path === '/v1.0/me/messages') {
        assert.equal(provider, 'outlook');
        if (url.searchParams.get('$skiptoken') === 'next-outlook') {
          return json({ value: [{ ...outlook, id: 'm2', subject: 'Older forecast' }] });
        }
        return json({
          value: [outlook],
          '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/messages?$skiptoken=next-outlook',
        });
      }
      if (path === '/v1.0/me/messages/m1') return json(outlook);
      if (path === '/v1.0/me/calendarView') {
        assert.equal(provider, 'outlook');
        assert.ok(Date.parse(url.searchParams.get('endDateTime')) > Date.parse(url.searchParams.get('startDateTime')));
        return json({ value: [event] });
      }
      if (path === '/v1.0/me/events/meeting-1') return json(event);
      if (path === '/v1.0/me/chats') {
        assert.equal(provider, 'teams');
        return json({ value: [chat] });
      }
      if (path === '/v1.0/chats/chat-1/messages') return json({ value: [chatMessage] });
      if (path === '/v1.0/chats/chat-1/messages/reply-1') return json(chatMessage);
      if (path === '/v1.0/me/joinedTeams') return json({ value: [{ id: 'team-1', displayName: 'Product team' }] });
      if (path === '/v1.0/teams/team-1/channels') return json({ value: [{ id: 'channel-1', displayName: 'Launches' }] });
      if (path === '/v1.0/teams/team-1/channels/channel-1/messages') {
        return json({ value: [{ ...chatMessage, id: 'post-1', subject: 'Release update' }] });
      }
      if (path === '/v1.0/teams/team-1/channels/channel-1/messages/post-1/replies') return json({ value: [chatMessage] });
    }
    if (host === 'gmail.googleapis.com') {
      assert.equal(provider, 'gmail');
      if (path === '/gmail/v1/users/me/profile') return json({ emailAddress: accounts.gmail });
      if (path === '/gmail/v1/users/me/messages') return json({ messages: [{ id: gmail.id }] });
      if (path === '/gmail/v1/users/me/messages/gmail-1') return json(gmail);
    }
    assert.fail(`unexpected mocked endpoint ${host}${path}`);
  }

  return { callback, fetchImpl, exchanges, reads, rejectAccess, rejectRefresh };
}

async function startFixture(t, envOverrides) {
  const mock = fixture();
  const app = await startPrototype({ env: { ...env, ...envOverrides }, fetchImpl: mock.fetchImpl });
  t.after(app.close);
  return { ...app, mock };
}

async function client(origin) {
  const dashboard = await fetch(origin);
  assert.equal(dashboard.status, 200);
  await dashboard.arrayBuffer();
  const setCookie = dashboard.headers.get('set-cookie');
  assert.match(setCookie, /;\s*HttpOnly(?:;|$)/i);
  assert.match(setCookie, /;\s*SameSite=Lax(?:;|$)/i);
  const cookie = setCookie.split(';')[0];

  const get = (path) => fetch(origin + path, { headers: { cookie } });
  const post = (path, provider, headers) => fetch(origin + path, {
    method: 'POST',
    headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Margin-Request': '1', ...headers },
    body: JSON.stringify({ provider }),
  });
  async function data(provider, section, args) {
    const query = new URLSearchParams({ provider, section, ...args });
    return get(`/api/data?${query}`);
  }
  return { get, post, data };
}

function visitCallback(origin, callback) {
  return new Promise((resolve, reject) => {
    const call = request(origin + callback.pathname + callback.search, { headers: { host: callback.host } }, (response) => {
      response.resume();
      response.once('end', () => resolve({ status: response.statusCode, location: response.headers.location }));
      response.once('error', reject);
    });
    call.once('error', reject);
    call.end();
  });
}

async function authorize(origin, browser, mock, provider, { channels = false } = {}) {
  const start = await browser.post('/api/connect', provider);
  assert.equal(start.status, 200);
  const { url } = await start.json();
  const consent = new URL(url);
  const scopes = consent.searchParams.get('scope').split(' ');
  if (provider === 'gmail') {
    assert.equal(consent.hostname, 'accounts.google.com');
    assert.ok(scopes.includes('https://www.googleapis.com/auth/gmail.readonly'));
    assert.equal(consent.searchParams.get('access_type'), 'offline');
  } else {
    assert.match(consent.pathname, provider === 'teams' ? /^\/organizations\// : /^\/common\//);
    assert.ok(scopes.includes('offline_access'));
    assert.ok(scopes.some((scope) => scope.endsWith(provider === 'teams' ? 'Chat.Read' : 'Mail.Read')));
    assert.equal(scopes.some((scope) => scope.endsWith('ChannelMessage.Read.All')), channels);
  }
  const callback = mock.callback(url, provider);
  const finish = await visitCallback(origin, callback);
  assert.ok([302, 303].includes(finish.status));
  const returned = new URL(finish.location, origin);
  assert.equal(returned.origin, origin);
  assert.equal(returned.searchParams.get('connection'), provider);
  assert.equal(returned.searchParams.has('error'), false);
  return callback;
}

test('keeps three read-only connections and reads paged mail, bodies and a chat', async (t) => {
  const { origin, mock } = await startFixture(t);
  const browser = await client(origin);
  const separateBrowser = await client(origin);
  const before = await (await browser.get('/api/status')).json();
  for (const provider of Object.keys(accounts)) {
    assert.equal(before.services[provider].configured, true);
    assert.equal(before.services[provider].connected, false);
    await authorize(origin, browser, mock, provider);
  }

  const statusResponse = await browser.get('/api/status');
  assert.equal(statusResponse.headers.get('cache-control'), 'no-store');
  const statusSource = await statusResponse.text();
  assert.doesNotMatch(statusSource, /mock-(access|renewed|refresh)|mock-desktop-secret/);
  const status = JSON.parse(statusSource);
  const separateStatus = await (await separateBrowser.get('/api/status')).json();
  for (const [provider, account] of Object.entries(accounts)) {
    assert.equal(status.services[provider].connected, true);
    assert.equal(status.services[provider].account, account);
    assert.equal(separateStatus.services[provider].connected, false);
  }

  const mail = await (await browser.data('outlook', 'mail')).json();
  assert.equal(mail.items[0].title, outlook.subject);
  assert.ok(mail.nextPage);
  const olderResponse = await browser.data('outlook', 'mail', { page: mail.nextPage });
  const older = await olderResponse.json();
  assert.equal(olderResponse.status, 200, older.error);
  assert.equal(older.items[0].title, 'Older forecast');
  assert.equal(older.nextPage, null);
  const wrongView = await browser.data('outlook', 'calendar', { page: mail.nextPage });
  assert.equal(wrongView.status, 400);
  const outlookDetails = await (await browser.data('outlook', 'mail', { id: mail.items[0].id })).json();
  assert.equal(outlookDetails.item.body, outlook.body.content);

  const calendar = await (await browser.data('outlook', 'calendar')).json();
  assert.equal(calendar.items[0].title, event.subject);
  const eventDetails = await (await browser.data('outlook', 'calendar', { id: calendar.items[0].id })).json();
  assert.equal(eventDetails.item.body, event.body.content);

  const chats = await (await browser.data('teams', 'chats')).json();
  assert.equal(chats.items[0].title, chat.topic);
  const { section, container } = chats.items[0].target;
  const messages = await (await browser.data('teams', section, { container })).json();
  assert.equal(messages.items[0].id, chatMessage.id);
  assert.match(JSON.stringify(messages), /The kickoff is on Friday/);
  assert.equal((await browser.data('teams', 'channels')).status, 400);

  const gmailList = await (await browser.data('gmail', 'mail')).json();
  assert.equal(gmailList.items[0].title, 'Welcome note');
  const gmailDetails = await (await browser.data('gmail', 'mail', { id: gmailList.items[0].id })).json();
  assert.equal(gmailDetails.item.body, 'Welcome to the project.');

  const disconnect = await browser.post('/api/disconnect', 'teams');
  assert.ok(disconnect.ok);
  const after = await (await browser.get('/api/status')).json();
  assert.equal(after.services.teams.connected, false);
  assert.equal(after.services.outlook.connected, true);
  assert.equal(after.services.gmail.connected, true);
});

test('can read Teams channel threads when channel access is enabled', async (t) => {
  const { origin, mock } = await startFixture(t, { MARGIN_TEAMS_CHANNELS: '1' });
  const browser = await client(origin);
  await authorize(origin, browser, mock, 'teams', { channels: true });
  const status = await (await browser.get('/api/status')).json();
  assert.deepEqual(status.services.teams.sections, ['chats', 'channels']);

  const teams = await (await browser.data('teams', 'channels')).json();
  assert.equal(teams.items[0].title, 'Product team');
  async function drill(item) {
    const { section, container } = item.target;
    const response = await browser.data('teams', section, { container });
    assert.equal(response.status, 200);
    return (await response.json()).items;
  }
  const channels = await drill(teams.items[0]);
  assert.equal(channels[0].title, 'Launches');
  const threads = await drill(channels[0]);
  assert.equal(threads[0].title, 'Release update');
  const replies = await drill(threads[0]);
  assert.match(JSON.stringify(replies), /The kickoff is on Friday/);
});

test('uses single-use, dashboard-bound consent and requires the dashboard origin for changes', async (t) => {
  const { origin, mock } = await startFixture(t);
  const browser = await client(origin);
  const first = await authorize(origin, browser, mock, 'outlook');
  const exchanges = mock.exchanges.length;
  await visitCallback(origin, first);
  assert.equal(mock.exchanges.length, exchanges, 'a callback cannot exchange its code twice');

  const abandoned = await browser.post('/api/connect', 'outlook');
  const { url } = await abandoned.json();
  const replaced = mock.callback(url, 'outlook');
  await authorize(origin, browser, mock, 'outlook');
  await visitCallback(origin, replaced);
  assert.equal(mock.exchanges.length, exchanges + 1, 'a superseded sign-in cannot exchange its code');

  const denied = await browser.post('/api/disconnect', 'outlook', { origin: 'https://external.example.test' });
  assert.equal(denied.status, 403);
  const missingHeader = await browser.post('/api/disconnect', 'outlook', { 'X-Margin-Request': '' });
  assert.equal(missingHeader.status, 403);
  const foreignHost = await visitCallback(origin, new URL('http://external.example.test/api/status'));
  assert.equal(foreignHost.status, 403);
  const status = await (await browser.get('/api/status')).json();
  assert.equal(status.services.outlook.connected, true);
});

test('renews an expired provider credential and requires consent again when renewal fails', async (t) => {
  const { origin, mock } = await startFixture(t);
  const browser = await client(origin);
  await authorize(origin, browser, mock, 'outlook');

  mock.rejectAccess.add('outlook');
  const renewed = await Promise.all([browser.data('outlook', 'mail'), browser.data('outlook', 'mail')]);
  for (const response of renewed) {
    assert.equal(response.status, 200);
    assert.equal((await response.json()).items[0].title, outlook.subject);
  }
  assert.equal(mock.exchanges.filter(({ grant }) => grant === 'refresh_token').length, 1);
  assert.ok(mock.reads.some(({ provider, kind }) => provider === 'outlook' && kind === 'renewed'));

  mock.rejectAccess.delete('outlook');
  await authorize(origin, browser, mock, 'outlook');
  mock.rejectAccess.add('outlook');
  mock.rejectRefresh.add('outlook');
  const denied = await browser.data('outlook', 'mail');
  assert.equal(denied.status, 401);
  const status = await (await browser.get('/api/status')).json();
  assert.equal(status.services.outlook.connected, false);
});

test('the browser dashboard can read the three services after sign-in tabs close', { timeout: 30_000 }, async (t) => {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('/opt/pw-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '/opt/pw-browsers';
  }
  const { chromium } = await import('playwright');
  if (!existsSync(chromium.executablePath())) {
    t.skip('the preinstalled Chromium executable is unavailable');
    return;
  }
  const { origin, mock } = await startFixture(t);
  const browser = await chromium.launch({ channel: 'chromium' });
  t.after(() => browser.close());
  const context = await browser.newContext();
  for (const glob of ['https://login.microsoftonline.com/**', 'https://accounts.google.com/**']) {
    await context.route(glob, async (route) => {
      const url = new URL(route.request().url());
      const provider = url.hostname === 'accounts.google.com' ? 'gmail'
        : url.pathname.startsWith('/organizations/') ? 'teams' : 'outlook';
      const callback = mock.callback(url, provider);
      await route.fulfill({ status: 302, headers: { location: callback.href } });
    });
  }

  const dashboard = await context.newPage();
  await dashboard.goto(origin);
  const service = (page, name) => page.getByRole('navigation', { name: 'Accounts' }).getByRole('button', { name, exact: true });
  for (const provider of ['Outlook', 'Teams', 'Gmail']) {
    const signIn = await context.newPage();
    await signIn.goto(origin);
    await service(signIn, provider).click();
    await Promise.all([
      signIn.waitForURL((url) => url.origin === origin && url.searchParams.get('connection') === provider.toLowerCase(), { waitUntil: 'commit' }),
      signIn.getByRole('button', { name: `Connect ${provider}`, exact: true }).click(),
    ]);
    await signIn.close();
  }
  assert.deepEqual(context.pages(), [dashboard]);

  await dashboard.reload();
  for (const [provider, subject] of [['Outlook', outlook.subject], ['Teams', chat.topic], ['Gmail', 'Welcome note']]) {
    await service(dashboard, provider).click();
    await dashboard.getByRole('button', { name: /^(load|refresh) data$/i }).click();
    await dashboard.getByText(subject, { exact: true }).waitFor();
  }
  await dashboard.getByRole('button', { name: 'Welcome note', exact: true }).click();
  await dashboard.getByText('Welcome to the project.', { exact: true }).waitFor();

  await service(dashboard, 'Outlook').click();
  await dashboard.getByRole('button', { name: /^(load|refresh) data$/i }).click();
  await dashboard.getByRole('button', { name: 'Load more', exact: true }).click();
  await dashboard.getByText('Older forecast', { exact: true }).waitFor();

  await service(dashboard, 'Teams').click();
  await dashboard.getByRole('button', { name: /^(load|refresh) data$/i }).click();
  await dashboard.getByRole('button', { name: chat.topic, exact: true }).click();
  await dashboard.getByText(chatMessage.body.content, { exact: true }).waitFor();
  const browserStorage = await dashboard.evaluate(() => JSON.stringify({
    cookies: document.cookie,
    local: Object.entries(localStorage),
    session: Object.entries(sessionStorage),
  }));
  assert.doesNotMatch(browserStorage, /mock-(access|renewed|refresh)|mock-desktop-secret/);
});

const services = {
  outlook: {
    name: 'Outlook', mark: 'O', description: 'Your mail and calendar',
  },
  teams: {
    name: 'Teams', mark: 'T', description: 'Your chats and channel conversations',
  },
  gmail: {
    name: 'Gmail', mark: 'G', description: 'Your mailbox',
  },
};

const sections = {
  mail: 'Mail',
  calendar: 'Calendar',
  chats: 'Chats',
  channels: 'Channels',
  'chat-messages': 'Messages',
  'team-channels': 'Channels',
  'channel-messages': 'Posts',
  'channel-replies': 'Replies',
};

const dataDescriptions = {
  mail: 'Load the latest messages you can read in this mailbox.',
  calendar: 'Browse events from the last 30 days through the next 90 days.',
  chats: 'Browse your chats and open a conversation to read its messages.',
  channels: 'Browse your teams and open a channel to read its posts.',
};

const nodes = {
  nav: document.querySelector('#service-nav'),
  count: document.querySelector('#connected-count'),
  icon: document.querySelector('#service-icon'),
  heading: document.querySelector('#service-heading'),
  caption: document.querySelector('#service-caption'),
  actions: document.querySelector('#service-actions'),
  sections: document.querySelector('#sections'),
  body: document.querySelector('#workspace-body'),
  notice: document.querySelector('#notice'),
  panel: document.querySelector('.service-panel'),
};

const query = new URLSearchParams(location.search);
const returnedProvider = query.get('connection');
const callbackError = query.get('error');
const knownProvider = (value) => Object.hasOwn(services, value);
const state = {
  provider: knownProvider(returnedProvider) ? returnedProvider : 'outlook',
  status: null,
  statusError: '',
  mutation: null,
  views: [],
  detail: null,
};

let statusRequest;
let dataRequest;
let detailRequest;
const statusChannel = typeof BroadcastChannel === 'function'
  ? new BroadcastChannel('margin-connected-apps-status')
  : null;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label, className, activate) {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', activate);
  return node;
}

function status() {
  return state.status?.[state.provider];
}

function view() {
  return state.views.at(-1);
}

function newView(section, container = null, title = sections[section], sourceId = null) {
  return { section, container, title, sourceId, items: [], nextPage: null, loaded: false, loading: false, error: '' };
}

function ensureView() {
  if (!state.views.length) {
    const section = status()?.sections?.[0];
    if (section) state.views = [newView(section)];
  }
}

function releaseRequests() {
  dataRequest?.abort();
  detailRequest?.abort();
  dataRequest = null;
  detailRequest = null;
  state.detail = null;
  if (view()) view().loading = false;
}

function notice(message, error = false) {
  const text = element('span', '', message);
  const close = button('×', 'icon-button', () => {
    nodes.notice.hidden = true;
    document.querySelector('[aria-current="true"].account-button')?.focus();
  });
  close.setAttribute('aria-label', 'Dismiss message');
  nodes.notice.classList.toggle('is-error', error);
  nodes.notice.replaceChildren(text, close);
  nodes.notice.hidden = false;
}

async function json(path, options) {
  const response = await fetch(path, options);
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'The app could not complete this request. Try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function mutate(path, provider) {
  return json(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Margin-Request': '1' },
    body: JSON.stringify({ provider }),
  });
}

async function fetchStatus(quiet = false) {
  if (quiet && state.mutation) return;
  quiet = quiet && Boolean(state.status);
  statusRequest?.abort();
  const controller = new AbortController();
  statusRequest = controller;
  let updateView = !quiet;
  let updateNav = false;
  if (!quiet) {
    state.statusError = '';
    render();
  }
  try {
    const result = await json('/api/status', { signal: controller.signal });
    if (statusRequest !== controller) return;
    const previous = status();
    updateNav = JSON.stringify(state.status) !== JSON.stringify(result.services);
    state.status = result.services;
    state.statusError = '';
    if (previous?.connected !== status()?.connected || previous?.account !== status()?.account) {
      releaseRequests();
      state.views = [];
    }
    updateView ||= JSON.stringify(previous) !== JSON.stringify(status());
    ensureView();
  } catch (error) {
    if (statusRequest !== controller || error.name === 'AbortError') return;
    if (!quiet) state.statusError = error.message;
  } finally {
    if (statusRequest === controller) {
      statusRequest = null;
      if (updateView) render();
      else if (updateNav) renderNav();
    }
  }
}

function beginMutation(action) {
  statusRequest?.abort();
  statusRequest = null;
  state.mutation = action;
  render();
}

async function connect() {
  const provider = state.provider;
  if (state.mutation) return;
  beginMutation('connect');
  try {
    const { url } = await mutate('/api/connect', provider);
    const target = new URL(url);
    if (target.protocol !== 'https:' || !['login.microsoftonline.com', 'accounts.google.com'].includes(target.hostname)) {
      throw new Error('The provider sent an unexpected sign-in address.');
    }
    location.assign(target.href);
  } catch (error) {
    notice(error.message, true);
    state.mutation = null;
    render();
    nodes.body.querySelector('.empty-action')?.focus();
  }
}

async function disconnect() {
  const provider = state.provider;
  if (state.mutation) return;
  releaseRequests();
  beginMutation('disconnect');
  try {
    await mutate('/api/disconnect', provider);
    state.status[provider] = { ...state.status[provider], connected: false, account: null };
    state.views = [];
    statusChannel?.postMessage('status changed');
    notice(`${services[provider].name} disconnected.`);
  } catch (error) {
    notice(error.message, true);
  } finally {
    state.mutation = null;
    render();
    (nodes.body.querySelector('.empty-action') || nodes.actions.querySelector('button'))?.focus();
  }
}

function selectProvider(provider) {
  if (state.provider === provider || state.mutation) return;
  releaseRequests();
  state.provider = provider;
  state.views = [];
  ensureView();
  nodes.notice.hidden = true;
  render();
  nodes.nav.querySelector('[aria-current="true"]')?.focus();
}

function currentParams(currentView) {
  const values = new URLSearchParams({ provider: state.provider, section: currentView.section });
  if (currentView.container !== null) values.set('container', currentView.container);
  return values;
}

async function loadData(append = false) {
  const currentView = view();
  if (!currentView || (append && (!currentView.nextPage || currentView.loading))) return;

  releaseRequests();
  const controller = new AbortController();
  dataRequest = controller;
  currentView.loading = true;
  currentView.error = '';
  if (!append) {
    currentView.items = [];
    currentView.loaded = false;
    currentView.nextPage = null;
  }
  const values = currentParams(currentView);
  if (append) values.set('page', currentView.nextPage);
  renderData();
  try {
    const { items, nextPage } = await json(`/api/data?${values}`, { signal: controller.signal });
    if (dataRequest !== controller) return;
    const ids = new Set(currentView.items.map((item) => item.id));
    for (const item of items) {
      if (ids.has(item.id)) continue;
      currentView.items.push(item);
      ids.add(item.id);
    }
    currentView.nextPage = nextPage;
    currentView.loaded = true;
  } catch (error) {
    if (dataRequest !== controller || error.name === 'AbortError') return;
    currentView.error = error.message;
    if (error.status === 401) void fetchStatus();
  } finally {
    if (dataRequest === controller) {
      dataRequest = null;
      currentView.loading = false;
      renderData();
      const focusTarget = append
        ? nodes.body.querySelector('.load-more, .list-footer')
        : nodes.body.querySelector('.empty-action, .data-list, .list-footer');
      focusTarget?.focus({ preventScroll: true });
    }
  }
}

function selectSection(section) {
  if (state.views.length === 1 && section === view()?.section && !state.detail) return;
  releaseRequests();
  state.views = [newView(section)];
  renderSections();
  nodes.sections.querySelector('[aria-current="true"]')?.focus();
  void loadData();
}

function openTarget(item) {
  releaseRequests();
  state.views.push(newView(item.target.section, item.target.container, item.title, item.id));
  void loadData();
}

function backOneView() {
  const previous = view();
  releaseRequests();
  state.views.pop();
  renderData();
  [...nodes.body.querySelectorAll('.row-main[data-id]')]
    .find((row) => row.dataset.id === previous.sourceId)?.focus();
}

async function openDetail(item) {
  detailRequest?.abort();
  const controller = new AbortController();
  detailRequest = controller;
  state.detail = { originId: item.id, row: item, item: null, error: '' };
  renderData();
  nodes.body.querySelector('.back-bar button')?.focus();

  const values = currentParams(view());
  values.set('id', item.id);
  try {
    const result = await json(`/api/data?${values}`, { signal: controller.signal });
    if (detailRequest !== controller) return;
    state.detail.item = result.item;
  } catch (error) {
    if (detailRequest !== controller || error.name === 'AbortError') return;
    state.detail.error = error.message;
    if (error.status === 401) void fetchStatus();
  } finally {
    if (detailRequest === controller) {
      detailRequest = null;
      const backHadFocus = document.activeElement === nodes.body.querySelector('.back-bar button');
      renderData();
      if (backHadFocus) nodes.body.querySelector('.back-bar button')?.focus({ preventScroll: true });
    }
  }
}

function closeDetail() {
  const { originId } = state.detail;
  detailRequest?.abort();
  detailRequest = null;
  state.detail = null;
  renderData();
  [...nodes.body.querySelectorAll('.row-main[data-id]')]
    .find((row) => row.dataset.id === originId)?.focus();
}

function render() {
  renderNav();
  renderIdentity();
  renderSections();
  renderData();
}

function renderNav() {
  const active = state.status ? Object.values(state.status).filter((account) => account.connected).length : null;
  nodes.count.textContent = active === null ? '' : `${active} of 3 connected`;
  nodes.nav.replaceChildren(...Object.entries(services).map(([id, service]) => {
    const account = state.status?.[id];
    const subtitle = account?.connected ? 'Connected' : account?.configured ? 'Connect' : 'Set up';
    const tab = button('', 'account-button', () => selectProvider(id));
    tab.setAttribute('aria-label', service.name);
    tab.setAttribute('aria-disabled', String(Boolean(state.mutation)));
    if (state.provider === id) tab.setAttribute('aria-current', 'true');

    const icon = element('span', 'service-icon', service.mark);
    icon.dataset.provider = id;
    icon.setAttribute('aria-hidden', 'true');
    const copy = element('span', 'account-copy');
    const stateText = element('span', 'account-state', account ? subtitle : 'Checking…');
    stateText.id = `account-state-${id}`;
    tab.setAttribute('aria-describedby', stateText.id);
    copy.append(element('span', 'account-name', service.name), stateText);
    const dot = element('span', `account-dot${account?.connected ? ' is-connected' : ''}`);
    dot.setAttribute('aria-hidden', 'true');
    tab.append(icon, copy, dot);
    return tab;
  }));
}

function renderIdentity() {
  const service = services[state.provider];
  const account = status();
  nodes.icon.dataset.provider = state.provider;
  nodes.icon.textContent = service.mark;
  nodes.heading.textContent = service.name;
  nodes.caption.textContent = account?.connected ? (account.account || 'Account connected') : service.description;
  nodes.panel.setAttribute('aria-busy', String(!state.status && !state.statusError));
}

function renderSections() {
  const types = status()?.connected ? status()?.sections : [];
  nodes.sections.hidden = !types || types.length < 2;
  nodes.sections.replaceChildren(...(types || []).map((id) => {
    const control = button(sections[id] || id, 'section-button', () => selectSection(id));
    control.disabled = state.mutation === 'disconnect';
    if (state.views[0]?.section === id) control.setAttribute('aria-current', 'true');
    return control;
  }));
}

function renderActions() {
  const account = status();
  if (!account?.connected) {
    nodes.actions.replaceChildren();
    return;
  }
  const previousFocus = document.activeElement.dataset.action;
  const currentView = view();
  const disconnectButton = button(state.mutation === 'disconnect' ? 'Disconnecting…' : 'Disconnect', 'button button-secondary', disconnect);
  disconnectButton.dataset.action = 'disconnect';
  disconnectButton.disabled = state.mutation !== null;
  const actions = [disconnectButton];
  if (currentView?.loaded || currentView?.loading || currentView?.error) {
    const refresh = button('Refresh data', 'button', () => loadData());
    refresh.dataset.action = 'refresh';
    refresh.disabled = currentView.loading || state.mutation !== null;
    actions.unshift(refresh);
  }
  nodes.actions.replaceChildren(...actions);
  actions.find((action) => action.dataset.action === previousFocus)?.focus({ preventScroll: true });
}

function emptyState(symbol, title, text, action) {
  const wrapper = element('div', 'empty-state');
  const content = element('div', 'empty-content');
  const icon = element('span', 'empty-symbol', symbol);
  icon.setAttribute('aria-hidden', 'true');
  content.append(icon, element('h3', '', title));
  if (text) content.append(element('p', '', text));
  if (action) {
    action.classList.add('empty-action');
    content.append(action);
  }
  wrapper.append(content);
  return wrapper;
}

function setupGuide() {
  const gmail = state.provider === 'gmail';
  const guide = element('details', 'setup-guide');
  guide.append(element('summary', '', 'Provider setup'));
  const configuration = gmail
    ? 'Create a Google Desktop app OAuth client, enable the Gmail API, and restart with MARGIN_GOOGLE_CLIENT_ID and MARGIN_GOOGLE_CLIENT_SECRET.'
    : 'Register a Microsoft Entra public client for mobile and desktop, add http://localhost as its redirect URI, and restart with MARGIN_MICROSOFT_CLIENT_ID.';
  guide.append(element('p', '', configuration));
  const link = element('a', '', gmail ? 'Google desktop OAuth setup' : 'Microsoft desktop registration');
  link.href = gmail
    ? 'https://developers.google.com/identity/protocols/oauth2/native-app'
    : 'https://learn.microsoft.com/en-us/entra/identity-platform/scenario-desktop-app-registration';
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  guide.append(link);
  return guide;
}

function backBar(label, context, goBack) {
  const bar = element('div', 'back-bar');
  const control = button(`←  ${label}`, 'link-button', goBack);
  control.setAttribute('aria-label', label);
  bar.append(control);
  if (context) bar.append(element('span', '', context));
  return bar;
}

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const calendarDayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const timeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

function dateNode(value, long = false) {
  if (!value) return null;
  const allDay = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const format = allDay ? calendarDayFormat : long ? timeFormat : dayFormat;
  const node = element('time', long ? '' : 'row-date', format.format(date));
  node.dateTime = value;
  return node;
}

function secondaryAction(section) {
  return {
    'channel-replies': 'View replies',
    'chat-messages': 'View messages',
    'team-channels': 'View channels',
    'channel-messages': 'View posts',
  }[section] || 'View items';
}

function dataRow(item) {
  const row = element('li', 'data-row');
  const title = item.title || '(Untitled)';
  let main;
  if (item.hasDetails) main = button('', 'row-main', () => openDetail(item));
  else if (item.target) main = button('', 'row-main', () => openTarget(item));
  else main = element('div', 'row-main');
  if (main.tagName === 'BUTTON') main.setAttribute('aria-label', title);
  main.dataset.id = item.id;
  const titleLine = element('span', 'row-title-line');
  titleLine.append(element('span', 'row-title', title));
  const date = dateNode(item.date);
  if (date) titleLine.append(date);
  main.append(titleLine);
  if (item.subtitle) main.append(element('span', 'row-meta', item.subtitle));
  if (item.preview) main.append(element('span', 'row-preview', item.preview));
  row.append(main);
  if (item.target && item.hasDetails) {
    const action = button(secondaryAction(item.target.section), 'link-button row-extra', () => openTarget(item));
    action.setAttribute('aria-label', `${action.textContent} for ${title}`);
    row.append(action);
  }
  return row;
}

function renderList(currentView) {
  const list = element('div', 'list-content');
  if (currentView.items.length) {
    const rows = element('ul', 'data-list');
    rows.tabIndex = -1;
    rows.setAttribute('aria-label', sections[currentView.section] || 'Results');
    rows.append(...currentView.items.map(dataRow));
    list.append(rows);
  } else if (!currentView.loading && !currentView.nextPage) {
    list.append(emptyState('○', 'Nothing to show', 'This view has no results.'));
  }

  if (currentView.items.length || currentView.nextPage || currentView.error) {
    const footer = element('div', 'list-footer');
    footer.tabIndex = -1;
    const count = currentView.items.length;
    const summary = element('span', '', `${count} ${count === 1 ? 'result' : 'results'} loaded`);
    summary.setAttribute('role', 'status');
    footer.append(summary);
    if (currentView.nextPage) {
      const next = button(currentView.loading ? 'Loading…' : 'Load more', 'button button-secondary load-more', () => loadData(true));
      next.disabled = currentView.loading;
      footer.append(next);
    }
    if (currentView.error) {
      const error = element('p', 'list-error', currentView.error);
      error.setAttribute('role', 'alert');
      footer.append(error);
    }
    list.append(footer);
  }
  return list;
}

function makeWebLink(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return null;
    const link = element('a', 'detail-link', `Open in ${services[state.provider].name} ↗`);
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch {
    return null;
  }
}

function renderDetail() {
  const { item, row, error } = state.detail;
  const bar = backBar('Back to results', '', closeDetail);
  if (error) return [bar, emptyState('!', 'Couldn’t open this result', error, button('Retry', 'button', () => openDetail(row)))];
  if (!item) return [bar, emptyState('…', 'Opening result', '')];

  const article = element('article', 'detail-content');
  article.append(element('h3', '', item.title || row.title || '(Untitled)'));
  const meta = element('div', 'detail-meta');
  if (item.subtitle || row.subtitle) meta.append(element('span', '', item.subtitle || row.subtitle));
  const date = dateNode(item.date || row.date, true);
  if (date) meta.append(date);
  if (meta.childElementCount) article.append(meta);
  const body = item.body || item.preview || row.preview;
  if (body) article.append(element('p', 'detail-body', body));
  const link = makeWebLink(item.webUrl || row.webUrl);
  if (link) article.append(link);
  return [bar, article];
}

function renderData() {
  renderActions();
  const provider = services[state.provider];
  const account = status();
  if (!state.status) {
    nodes.body.replaceChildren(state.statusError
      ? emptyState('!', 'Couldn’t open the workspace', state.statusError, button('Retry', 'button', () => fetchStatus()))
      : emptyState('…', 'Checking accounts', ''));
    return;
  }
  if (!account?.configured) {
    const setup = emptyState('↗', `Set up ${provider.name}`, 'Add your OAuth client credentials to start connecting this account.');
    setup.querySelector('.empty-content').append(setupGuide());
    nodes.body.replaceChildren(setup);
    return;
  }
  if (!account.connected) {
    const control = button(state.mutation === 'connect' ? 'Opening sign-in…' : `Connect ${provider.name}`, 'button', connect);
    control.disabled = state.mutation !== null;
    nodes.body.replaceChildren(emptyState('↗', `Connect ${provider.name}`, 'Sign in and grant the app read-only access.', control));
    return;
  }
  if (state.detail) {
    nodes.body.replaceChildren(...renderDetail());
    return;
  }

  const currentView = view();
  if (!currentView) {
    nodes.body.replaceChildren(emptyState('○', 'Account connected', ''));
    return;
  }
  const elements = [];
  if (state.views.length > 1) {
    const parentView = state.views.at(-2);
    elements.push(backBar(`Back to ${sections[parentView.section] || 'results'}`, currentView.title, backOneView));
  }
  if (currentView.loaded) {
    elements.push(renderList(currentView));
  } else if (currentView.loading) {
    elements.push(emptyState('…', 'Loading data', ''));
  } else if (currentView.error) {
    elements.push(emptyState('!', 'Couldn’t load data', currentView.error, button('Retry', 'button', () => loadData())));
  } else {
    elements.push(emptyState('↓', 'Ready to load', dataDescriptions[currentView.section], button('Load data', 'button', () => loadData())));
  }
  nodes.body.replaceChildren(...elements);
}

if (query.has('connection') || query.has('error')) {
  history.replaceState(null, '', location.pathname);
  if (callbackError) notice(callbackError, true);
  else if (knownProvider(returnedProvider)) {
    statusChannel?.postMessage('status changed');
    notice(`${services[returnedProvider].name} connected. You can load your data now.`);
  }
}

void fetchStatus();

statusChannel?.addEventListener('message', (event) => {
  if (event.data === 'status changed') void fetchStatus(true);
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void fetchStatus(true);
});

window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  if (state.mutation === 'connect') {
    state.mutation = null;
    render();
  }
  void fetchStatus(true);
});

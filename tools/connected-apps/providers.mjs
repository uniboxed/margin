import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const graphOrigin = 'https://graph.microsoft.com';
const gmailOrigin = 'https://gmail.googleapis.com';
const gmailMessages = '/gmail/v1/users/me/messages';
const outlookHosts = new Set(['outlook.office.com', 'outlook.office365.com', 'outlook.live.com', 'outlook.cloud.microsoft']);
const teamsHosts = new Set(['teams.microsoft.com', 'teams.cloud.microsoft']);
const outlookMailFields = 'id,subject,from,receivedDateTime,bodyPreview,webLink';
const outlookEventFields = 'id,subject,start,location,organizer,bodyPreview,webLink,isAllDay';
const graphText = { Prefer: 'outlook.body-content-type="text"' };
const pageKey = randomBytes(32);
const maxBody = 120_000;

export class ProviderError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
  }
}

export function baseSections(provider, channelsEnabled = false) {
  if (provider === 'outlook') return ['mail', 'calendar'];
  if (provider === 'teams') return channelsEnabled ? ['chats', 'channels'] : ['chats'];
  if (provider === 'gmail') return ['mail'];
  throw new ProviderError(400, 'Choose a supported service.');
}

export function scopesFor(provider, channelsEnabled = false) {
  if (provider === 'gmail') return ['https://www.googleapis.com/auth/gmail.readonly'];
  const profile = `${graphOrigin}/User.Read`;
  if (provider === 'outlook') {
    return ['offline_access', profile, `${graphOrigin}/Mail.Read`, `${graphOrigin}/Calendars.Read`];
  }
  if (provider === 'teams') {
    const scopes = ['offline_access', profile, `${graphOrigin}/Chat.Read`];
    if (channelsEnabled) {
      scopes.push(`${graphOrigin}/Team.ReadBasic.All`, `${graphOrigin}/Channel.ReadBasic.All`, `${graphOrigin}/ChannelMessage.Read.All`);
    }
    return scopes;
  }
  throw new ProviderError(400, 'Choose a supported service.');
}

function httpError(status) {
  switch (status) {
    case 401: return new ProviderError(401, 'Your connection has expired. Connect this account again.');
    case 403: return new ProviderError(403, 'Your account does not have permission to read this data. Check the consent and organization settings for this connection.');
    case 404: return new ProviderError(404, 'This item or service is unavailable for the connected account.');
    case 429: return new ProviderError(429, 'The service is receiving too many requests. Try again in a moment.');
    default: return new ProviderError(502, 'The service could not complete the request. Try again in a moment.');
  }
}

async function getJson(url, accessToken, fetchImpl, headers) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json', ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ProviderError(502, 'The service could not be reached. Check your connection and try again.');
  }
  if (!response.ok) throw httpError(response.status);
  try {
    const value = await response.json();
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // The provider response may be incomplete or unavailable.
  }
  throw new ProviderError(502, 'The service returned an unreadable response.');
}

function requestUrl(origin, path, query) {
  const url = new URL(path, origin);
  url.search = new URLSearchParams(query).toString();
  return url;
}

function apiRead(origin, path, query, accessToken, fetchImpl, headers) {
  return getJson(requestUrl(origin, path, query), accessToken, fetchImpl, headers);
}

function listOf(value) {
  return Array.isArray(value) ? value : [];
}

function text(value, limit = 400) {
  return typeof value === 'string' ? value.slice(0, limit).trim() : '';
}

export async function readAccount(provider, accessToken, { fetchImpl = fetch } = {}) {
  if (provider === 'gmail') {
    const profile = await apiRead(gmailOrigin, '/gmail/v1/users/me/profile', undefined, accessToken, fetchImpl);
    return text(profile.emailAddress) || null;
  }
  if (provider === 'outlook' || provider === 'teams') {
    const profile = await apiRead(graphOrigin, '/v1.0/me', {
      $select: 'mail,userPrincipalName,displayName',
    }, accessToken, fetchImpl);
    return text(profile.mail) || text(profile.userPrincipalName) || text(profile.displayName) || null;
  }
  throw new ProviderError(400, 'Choose a supported service.');
}

function safeWebUrl(value, allowedHosts) {
  if (typeof value !== 'string' || value.length > 4_096) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && allowedHosts.has(url.hostname)) {
      return url.href;
    }
  } catch {
    // Some API rows have no link to the provider's web app.
  }
}

function validId(value, maxLength = 512) {
  return typeof value === 'string' && value.length <= maxLength && /^[\w+=:@.-]+$/.test(value)
    && value !== '.' && value !== '..';
}

function validOutlookId(value) {
  return validId(value) || (typeof value === 'string' && /^[A-Za-z\d_+/-]{1,2048}={0,2}$/.test(value));
}

function pathId(value, isValid = validId) {
  if (!isValid(value)) throw new ProviderError(400, 'This item identifier is invalid.');
  return encodeURIComponent(value);
}

function target(section, ...ids) {
  return { section, container: Buffer.from(JSON.stringify(ids)).toString('base64url') };
}

function containerIds(container, count) {
  if (typeof container === 'string' && /^[\w-]{1,2200}$/.test(container)) {
    try {
      const ids = JSON.parse(Buffer.from(container, 'base64url').toString());
      if (Array.isArray(ids) && ids.length === count && ids.every((id) => validId(id))) return ids;
    } catch {
      // Invalid selection.
    }
  }
  throw new ProviderError(400, 'This conversation could not be identified. Open it again from the list.');
}

function signPage(encodedUrl) {
  return createHmac('sha256', pageKey).update(encodedUrl).digest('base64url');
}

function graphPageUrl(value, path) {
  if (typeof value !== 'string' || value.length > 7_000) return null;
  try {
    const url = new URL(value);
    if (url.origin !== graphOrigin || url.username || url.password || url.hash) return null;
    const actual = decodeURIComponent(url.pathname);
    const expected = decodeURIComponent(path);
    if (actual === expected) return url;
    if (expected === '/v1.0/me/chats' && actual === '/v1.0/chats') return url;
    if (expected.startsWith('/v1.0/me/')) {
      const match = /^\/v1\.0\/users\/([^/]+)(\/.*)$/.exec(actual);
      if (match && validId(match[1]) && match[2] === expected.slice('/v1.0/me'.length)) return url;
    }
  } catch {
    // An unrecognized continuation is never requested.
  }
  return null;
}

function encodePage(nextLink, path) {
  const url = graphPageUrl(nextLink, path);
  if (!url) return null;
  const encodedUrl = Buffer.from(url.href).toString('base64url');
  return `${encodedUrl}.${signPage(encodedUrl)}`;
}

function decodePage(page, path) {
  const match = typeof page === 'string' && /^([\w-]{1,10000})\.([\w-]{43})$/.exec(page);
  if (match && timingSafeEqual(Buffer.from(match[2]), Buffer.from(signPage(match[1])))) {
    const url = graphPageUrl(Buffer.from(match[1], 'base64url').toString(), path);
    if (url) return url;
  }
  throw new ProviderError(400, 'This page expired or belongs to a different list. Refresh the list to continue.');
}

async function graphList(path, query, page, accessToken, fetchImpl, map, isValidId = validId) {
  const url = page ? decodePage(page, path) : requestUrl(graphOrigin, path, query);
  const result = await getJson(url, accessToken, fetchImpl);
  return {
    items: listOf(result.value).filter((row) => isValidId(row?.id)).map((row) => map(row)),
    nextPage: encodePage(result['@odata.nextLink'], path),
  };
}

const htmlEntities = {
  amp: '&', apos: "'", bull: '•', copy: '©', gt: '>', hellip: '…', laquo: '«', ldquo: '“',
  lsquo: '‘', lt: '<', mdash: '—', nbsp: ' ', ndash: '–', quot: '"', raquo: '»', rdquo: '”',
  reg: '®', rsquo: '’', trade: '™',
};

function decodeEntities(value) {
  return value.replace(/&(#x[0-9a-f]{1,8}|#[0-9]{1,8}|[a-z][a-z0-9]{1,14});/gi, (entity, code) => {
    if (!code.startsWith('#')) return Object.hasOwn(htmlEntities, code) ? htmlEntities[code] : entity;
    const point = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : entity;
  });
}

function htmlText(value) {
  const markup = text(value, maxBody * 4);
  const plain = markup
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<(head|script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<(?:br\b[^>]*|\/(?:p|div|tr|li|h[1-6])\s*)>/gi, '\n')
    .replace(/<[^<>]*>/g, '');
  return text(decodeEntities(plain).replace(/[ \t\f]+/g, ' ').replace(/\n{3,}/g, '\n\n'), maxBody);
}

function graphBody(body) {
  return body?.contentType?.toLowerCase() === 'html' ? htmlText(body.content) : text(body?.content, maxBody);
}

function validDate(value) {
  return typeof value === 'string' && value.length <= 48 && Number.isFinite(Date.parse(value)) ? value : undefined;
}

function outlookMessage(row, detail = false) {
  return {
    id: row.id,
    title: text(row.subject) || '(No subject)',
    subtitle: text(row.from?.emailAddress?.name) || text(row.from?.emailAddress?.address),
    preview: text(row.bodyPreview),
    date: validDate(row.receivedDateTime),
    webUrl: safeWebUrl(row.webLink, outlookHosts),
    hasDetails: true,
    ...(detail ? { body: graphBody(row.body) || text(row.bodyPreview) } : {}),
  };
}

function outlookEvent(row, detail = false) {
  const start = text(row.start?.dateTime, 48);
  const utcStart = /(?:Z|[+-]\d{2}:\d{2})$/i.test(start) ? start : `${start}Z`;
  return {
    id: row.id,
    title: text(row.subject) || '(Untitled event)',
    subtitle: text(row.location?.displayName) || text(row.organizer?.emailAddress?.name),
    preview: text(row.bodyPreview),
    date: validDate(row.isAllDay ? start.slice(0, 10) : utcStart),
    webUrl: safeWebUrl(row.webLink, outlookHosts),
    hasDetails: true,
    ...(detail ? { body: graphBody(row.body) || text(row.bodyPreview) } : {}),
  };
}

async function outlookData({ section, id, page }, accessToken, fetchImpl) {
  if (section === 'mail') {
    if (id) {
      const row = await apiRead(graphOrigin, `/v1.0/me/messages/${pathId(id, validOutlookId)}`, {
        $select: `${outlookMailFields},body`,
      }, accessToken, fetchImpl, graphText);
      return { item: outlookMessage(row, true) };
    }
    return graphList('/v1.0/me/messages', {
      $top: '25', $select: outlookMailFields, $orderby: 'receivedDateTime desc',
    }, page, accessToken, fetchImpl, outlookMessage, validOutlookId);
  }
  if (section === 'calendar') {
    if (id) {
      const row = await apiRead(graphOrigin, `/v1.0/me/events/${pathId(id, validOutlookId)}`, {
        $select: `${outlookEventFields},body`,
      }, accessToken, fetchImpl, graphText);
      return { item: outlookEvent(row, true) };
    }
    const now = Date.now();
    const day = 86_400_000;
    return graphList('/v1.0/me/calendarView', {
      $top: '25', $select: outlookEventFields, $orderby: 'start/dateTime',
      startDateTime: new Date(now - 30 * day).toISOString(), endDateTime: new Date(now + 90 * day).toISOString(),
    }, page, accessToken, fetchImpl, outlookEvent, validOutlookId);
  }
  throw new ProviderError(400, 'This Outlook view is unavailable.');
}

function gmailHeader(part, name) {
  return listOf(part?.headers).find((header) => header?.name?.toLowerCase() === name)?.value;
}

function gmailMessage(row) {
  const timestamp = Number(row.internalDate);
  const date = new Date(timestamp);
  return {
    id: row.id,
    title: text(gmailHeader(row.payload, 'subject')) || '(No subject)',
    subtitle: text(gmailHeader(row.payload, 'from')),
    preview: text(decodeEntities(text(row.snippet))),
    date: row.internalDate && Number.isFinite(date.getTime()) ? date.toISOString() : undefined,
    hasDetails: true,
  };
}

function gmailParts(part, depth = 0) {
  if (!part || depth > 12 || part.filename || /^\s*attachment\b/i.test(gmailHeader(part, 'content-disposition') || '')) return [];
  const mime = part.mimeType?.toLowerCase();
  if (mime === 'text/plain' || mime === 'text/html') return [part];
  if (!mime?.startsWith('multipart/')) return [];
  return listOf(part.parts).flatMap((child) => gmailParts(child, depth + 1));
}

function decodeGmailPart(part, data) {
  if (typeof data !== 'string' || !data) return '';
  const bytes = Buffer.from(data.slice(0, maxBody * 6), 'base64url');
  const charset = /\bcharset\s*=\s*"?([\w.-]+)/i.exec(gmailHeader(part, 'content-type') || '')?.[1];
  let decoded;
  try {
    decoded = new TextDecoder(charset || 'utf-8').decode(bytes);
  } catch {
    decoded = bytes.toString('utf8');
  }
  return part.mimeType?.toLowerCase() === 'text/html' ? htmlText(decoded) : text(decoded, maxBody);
}

async function gmailMessageBody(row, accessToken, fetchImpl) {
  const parts = gmailParts(row.payload);
  const types = ['text/plain', 'text/html'];
  for (const mimeType of types) {
    const part = parts.find((candidate) => candidate.mimeType.toLowerCase() === mimeType && (candidate.body?.data || candidate.body?.attachmentId));
    if (!part) continue;
    const attachmentId = part.body.attachmentId;
    let data = part.body.data;
    if (!data && validId(attachmentId, 4_096) && validId(row.id) && Number(part.body.size) <= 1_200_000) {
      const attachment = await apiRead(gmailOrigin, `${gmailMessages}/${pathId(row.id)}/attachments/${encodeURIComponent(attachmentId)}`,
        undefined, accessToken, fetchImpl);
      data = attachment.data;
    }
    const body = decodeGmailPart(part, data);
    if (body) return body;
  }
  return '';
}

async function gmailData({ section, id, page }, accessToken, fetchImpl) {
  if (section !== 'mail') throw new ProviderError(400, 'This Gmail view is unavailable.');
  if (id) {
    const row = await apiRead(gmailOrigin, `${gmailMessages}/${pathId(id)}`, { format: 'full' }, accessToken, fetchImpl);
    const item = gmailMessage(row);
    return { item: { ...item, body: await gmailMessageBody(row, accessToken, fetchImpl) || item.preview } };
  }
  if (page && (typeof page !== 'string' || page.length > 2_000)) throw new ProviderError(400, 'This page is invalid.');
  const query = { maxResults: '12', includeSpamTrash: 'true' };
  if (page) query.pageToken = page;
  const result = await apiRead(gmailOrigin, gmailMessages, query, accessToken, fetchImpl);
  const rows = listOf(result.messages).slice(0, 12).filter((row) => validId(row?.id));
  const items = await Promise.all(rows.map(async ({ id: messageId }) => {
    try {
      const row = await apiRead(gmailOrigin, `${gmailMessages}/${pathId(messageId)}`, {
        format: 'full', fields: 'id,internalDate,snippet,payload(headers)',
      }, accessToken, fetchImpl);
      return gmailMessage(row);
    } catch (error) {
      if (error instanceof ProviderError && error.status === 404) return null;
      throw error;
    }
  }));
  return { items: items.filter(Boolean), nextPage: typeof result.nextPageToken === 'string' ? result.nextPageToken : null };
}

function listChat(row) {
  const names = listOf(row.members).map((member) => text(member?.displayName)).filter(Boolean);
  const labels = { oneOnOne: 'One-to-one chat', group: 'Group chat', meeting: 'Meeting chat' };
  const label = Object.hasOwn(labels, row.chatType) ? labels[row.chatType] : 'Chat';
  return {
    id: row.id,
    title: text(row.topic) || text(names.join(', ')) || label,
    subtitle: label,
    preview: row.lastMessagePreview?.isDeleted ? 'Message deleted' : text(graphBody(row.lastMessagePreview?.body)),
    date: validDate(row.lastMessagePreview?.createdDateTime || row.lastUpdatedDateTime),
    target: target('chat-messages', row.id),
  };
}

function teamsMessage(row, detail = false) {
  const name = text(row.from?.user?.displayName) || text(row.from?.application?.displayName) || text(row.from?.device?.displayName);
  const body = row.deletedDateTime ? 'Message deleted' : graphBody(row.body);
  return {
    id: row.id,
    title: text(row.subject) || name || 'Teams message',
    subtitle: row.subject ? name : undefined,
    preview: text(body),
    date: validDate(row.createdDateTime),
    webUrl: safeWebUrl(row.webUrl, teamsHosts),
    hasDetails: true,
    ...(detail ? { body } : {}),
  };
}

async function teamsMessages(path, query, { id, page }, accessToken, fetchImpl, replyTarget) {
  function map(row, detail) {
    const item = teamsMessage(row, detail);
    if (replyTarget) item.target = replyTarget(row.id);
    return item;
  }
  if (id) {
    const row = await apiRead(graphOrigin, `${path}/${pathId(id)}`, undefined, accessToken, fetchImpl);
    return { item: map(row, true) };
  }
  return graphList(path, query, page, accessToken, fetchImpl, map);
}

async function teamsData(request, accessToken, fetchImpl, channelsEnabled) {
  const { section, container, page, id } = request;
  if (section === 'chats' && !id) {
    return graphList('/v1.0/me/chats', {
      $top: '25', $expand: 'members,lastMessagePreview', $orderby: 'lastMessagePreview/createdDateTime desc',
    }, page, accessToken, fetchImpl, listChat);
  }
  if (section === 'chat-messages') {
    const [chat] = containerIds(container, 1);
    return teamsMessages(`/v1.0/chats/${pathId(chat)}/messages`, {
      $top: '25', $orderby: 'createdDateTime desc',
    }, request, accessToken, fetchImpl);
  }
  if (!channelsEnabled) throw new ProviderError(400, 'This Teams view is unavailable.');
  if (section === 'channels' && !id) {
    return graphList('/v1.0/me/joinedTeams', undefined, page, accessToken, fetchImpl, (row) => ({
      id: row.id, title: text(row.displayName) || 'Team', preview: text(row.description), target: target('team-channels', row.id),
    }));
  }
  if (section === 'team-channels' && !id) {
    const [team] = containerIds(container, 1);
    return graphList(`/v1.0/teams/${pathId(team)}/channels`, {
      $select: 'id,displayName,description,membershipType',
    }, page, accessToken, fetchImpl, (row) => ({
      id: row.id, title: text(row.displayName) || 'Channel', subtitle: text(row.membershipType),
      preview: text(row.description), target: target('channel-messages', team, row.id),
    }));
  }
  if (section === 'channel-messages') {
    const [team, channel] = containerIds(container, 2);
    return teamsMessages(`/v1.0/teams/${pathId(team)}/channels/${pathId(channel)}/messages`, {
      $top: '25',
    }, request, accessToken, fetchImpl, (post) => target('channel-replies', team, channel, post));
  }
  if (section === 'channel-replies') {
    const [team, channel, post] = containerIds(container, 3);
    return teamsMessages(`/v1.0/teams/${pathId(team)}/channels/${pathId(channel)}/messages/${pathId(post)}/replies`, {
      $top: '25',
    }, request, accessToken, fetchImpl);
  }
  throw new ProviderError(400, 'This Teams view is unavailable.');
}

export async function readProviderData(request, accessToken, { fetchImpl = fetch, channelsEnabled = false } = {}) {
  const { provider, id, page } = request;
  if (id && page) throw new ProviderError(400, 'Open a single item or a page of results.');
  if (provider === 'outlook') return outlookData(request, accessToken, fetchImpl);
  if (provider === 'teams') return teamsData(request, accessToken, fetchImpl, channelsEnabled);
  if (provider === 'gmail') return gmailData(request, accessToken, fetchImpl);
  throw new ProviderError(400, 'Choose a supported service.');
}

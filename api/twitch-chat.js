const { createHash, createHmac } = require('node:crypto');
const { equal } = require('../lib/ritual.cjs');
const { transact } = require('../lib/ritual-store.cjs');
const { dayFormat, record } = require('../lib/activity.cjs');
const { sendMessage } = require('../lib/messages.cjs');
const { isOperator } = require('./ritual.js').operatorAccess;

const origin = 'https://mohdera.vercel.app';
const path = '/api/twitch-chat';
const clientId = 'lrdupdjq3yt9y1utr5nycgs02hvdjd';
const topic = 'channel.chat.message';
const callback = origin + path;
const greeting = 'Cheguei, oQuasi! Manda uma mensagem normal no chat pra eu testar se tô ouvindo daí.';

function webhookKey() {
  return createHmac('sha256', process.env.MOHDERA_RITUAL_SECRET).update('mohdera-twitch-eventsub-v1').digest('hex');
}

async function connections() {
  const { get } = await import('@vercel/blob');
  const [bot, channel] = await Promise.all(['bot', 'channel'].map(async role => {
    const blob = await get('twitch/connections/' + role + '.json', { access: 'private', useCache: false });
    if (blob?.statusCode === 200) return new Response(blob.stream).json();
  }));
  if (!bot || !channel) throw new Error('As duas contas precisam autorizar o aplicativo.');
  return { user_id: bot.userId, broadcaster_user_id: channel.userId };
}

async function token() {
  const response = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId, client_secret: process.env.TWITCH_CLIENT_SECRET,
      grant_type: 'client_credentials' }),
    signal: AbortSignal.timeout(5000),
  });
  const accessToken = response.ok && (await response.json()).access_token;
  if (!accessToken) throw new Error('A Twitch recusou a credencial do aplicativo.');
  return accessToken;
}

async function helix(route, accessToken, body) {
  return fetch('https://api.twitch.tv/helix/' + route, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + accessToken, 'Client-Id': clientId, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  });
}

async function subscribe(accessToken, condition) {
  let after;
  do {
    const query = new URLSearchParams({ type: topic });
    if (after) query.set('after', after);
    const existing = await helix('eventsub/subscriptions?' + query, accessToken);
    if (!existing.ok) throw new Error('Não consegui consultar as inscrições da Twitch (HTTP ' + existing.status + ').');
    const result = await existing.json();
    const match = result.data.some(item => item.transport.callback === callback &&
      item.condition.user_id === condition.user_id && item.condition.broadcaster_user_id === condition.broadcaster_user_id &&
      ['enabled', 'webhook_callback_verification_pending'].includes(item.status));
    if (match) return;
    after = result.pagination?.cursor;
  } while (after);
  const response = await helix('eventsub/subscriptions', accessToken, {
    type: topic, version: '1', condition,
    transport: { method: 'webhook', callback, secret: webhookKey() },
  });
  if (!response.ok) throw new Error('A Twitch recusou a inscrição de chat (HTTP ' + response.status + ').');
}

async function say(accessToken, condition, text, reply, pilotId) {
  const entry = { platform: 'twitch', source: 'twitch-pilot', action: 'envio solicitado', pilotId, text };
  await record(entry);
  const response = await helix('chat/messages', accessToken, {
    broadcaster_id: condition.broadcaster_user_id, sender_id: condition.user_id, message: text,
    ...(reply ? { reply_parent_message_id: reply } : {}),
  });
  const result = response.ok ? (await response.json()).data?.[0] : null;
  if (!result?.is_sent) {
    await record({ ...entry, action: 'publicação não confirmada' });
    throw new Error('A Twitch não confirmou a mensagem (HTTP ' + response.status + ').');
  }
  await record({ ...entry, action: 'mensagem publicada', messageId: result.message_id });
}

function pilot(update) {
  return transact((state, now) => {
    const saved = state.twitchPilot;
    const current = saved && (saved.until === undefined || saved.until > now) ? saved : null;
    const next = update(current, now);
    return next === undefined ? { data: current } :
      { changes: true, state: { ...state, twitchPilot: next }, data: next };
  });
}

async function relayToDiscord(message, receivedAt, current) {
  const env = {
    DISCORD_TOKEN: process.env.DISCORD_ACTIVITY_TOKEN,
    DISCORD_CHANNEL_ID: process.env.DISCORD_ACTIVITY_CHANNEL_ID,
  };
  if (!env.DISCORD_TOKEN || !env.DISCORD_CHANNEL_ID) throw new Error('Destino Discord indisponível.');
  const author = /^[a-z0-9_]{1,25}$/i.test(message.chatter_user_login ?? '') ? message.chatter_user_login : 'participante';
  const body = message.message.text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 500);
  if (!body) return;
  const text = '[Twitch] ' + author + ': ' + body.replace(/[\\`*_~|<>\[\]]/g, '\\$&');
  const delivery = createHash('sha256').update('twitch-discord:' + message.message_id).digest('hex').slice(0, 24);
  const messageId = await sendMessage({ platform: 'discord', text, nonce: delivery }, env);
  const at = new Date(receivedAt);
  const id = at.getTime() + '-twitch-' + delivery;
  const { put } = await import('@vercel/blob');
  await put('activity/' + dayFormat.format(at) + '/' + id + '.json', JSON.stringify({
    id, at: at.toISOString(), platform: 'discord', source: 'twitch-relay', action: 'mensagem da Twitch encaminhada',
    pilotId: current.id, author, messageId, twitchMessageId: message.message_id,
  }), { access: 'private', contentType: 'application/json', allowOverwrite: true });
}

async function event(req, res) {
  const header = key => req.headers['twitch-eventsub-message-' + key];
  const id = header('id'), timestamp = header('timestamp'), signature = header('signature');
  if (!id || !timestamp || !signature || !Number.isFinite(Date.parse(timestamp)) ||
      Math.abs(Date.now() - Date.parse(timestamp)) > 600_000) return res.status(403).end();
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 65_536) return res.status(413).end();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const expected = 'sha256=' + createHmac('sha256', webhookKey()).update(id).update(timestamp).update(bytes).digest('hex');
  if (!equal(expected, signature)) return res.status(403).end();
  let data;
  try { data = JSON.parse(bytes); } catch { return res.status(400).end(); }
  if (data.subscription?.type !== topic) return res.status(204).end();
  if (header('type') === 'webhook_callback_verification') {
    if (typeof data.challenge !== 'string') return res.status(400).end();
    res.setHeader('Content-Type', 'text/plain');
    return res.status(200).end(data.challenge);
  }
  const message = data.event;
  if (header('type') !== 'notification' || !message?.message_id ||
      typeof message.message?.text !== 'string') {
    return res.status(204).end();
  }
  const currentSession = (await pilot(() => undefined)).data;
  const receivedAt = Date.parse(timestamp);
  const condition = currentSession?.condition;
  if (!condition || message.broadcaster_user_id !== condition.broadcaster_user_id ||
      data.subscription.condition?.user_id !== condition.user_id ||
      message.chatter_user_id === condition.user_id || receivedAt < currentSession.startedAt) {
    return res.status(204).end();
  }
  await relayToDiscord(message, receivedAt, currentSession);
  if (message.chatter_user_id !== condition.broadcaster_user_id) return res.status(204).end();
  const reservation = await pilot(current => {
    if (current?.id !== currentSession.id || current.used || receivedAt > current.startedAt + 600_000) return;
    return { ...current, used: true, messageId: message.message_id };
  });
  if (!reservation.changes) return res.status(204).end();
  const current = reservation.data;
  const { waitUntil } = await import('@vercel/functions');
  waitUntil((async () => {
    await record({ platform: 'twitch', source: 'twitch-pilot', action: 'mensagem recebida',
      pilotId: current.id, author: 'oQuasi', text: message.message.text, messageId: message.message_id });
    const accessToken = await token();
    if ((await pilot(() => undefined)).data?.id !== current.id) return;
    await say(accessToken, current.condition, 'Ouvi daqui, oQuasi! O chat chegou no meu monitor de tubo.', message.message_id, current.id);
  })().catch(() => console.error('O teste da Twitch não concluiu a resposta.')));
  return res.status(204).end();
}

function page(res, status, message) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  const forms = status === 200 ? '<form method="post" action="?action=start"><button>Ligar Mohdera no chat</button></form>' +
    '<form method="post" action="?action=stop"><button>Desligar Mohdera</button></form>' : '';
  return res.status(status).end('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Teste Twitch · Mohdera</title><main><h1>Teste Twitch · Mohdera</h1><p>' +
    message + '</p>' + forms + '<p><a href="/oquasi">Terminal oQuasi</a> · <a href="/api/twitch-chat">Atualizar</a> · <a href="https://www.twitch.tv/oquasi/chat">Ver chat</a></p></main></html>');
}

module.exports = async function twitchChat(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const secret = process.env.MOHDERA_RITUAL_SECRET;
  if (!secret || !process.env.TWITCH_CLIENT_SECRET) return res.status(503).end();
  const action = new URL(req.url, origin).searchParams.get('action');
  if (req.method === 'POST' && !action) {
    try { return await event(req, res); } catch { return res.status(503).end(); }
  }
  if (!isOperator(req, secret)) return page(res, 403, 'Entre no terminal oQuasi com o GitHub.');
  if (req.method === 'POST' && req.headers.origin !== origin) return res.status(403).end();
  try {
    if (req.method === 'GET') {
      const current = (await pilot(() => undefined)).data;
      return page(res, 200, current ? (current.used ? 'Mohdera ligado. O chat da Twitch está sendo encaminhado ao #geral do Discord.' :
        'Mohdera ligado. O chat da Twitch está sendo encaminhado ao #geral do Discord.') :
        'Ao ligar, as mensagens da Twitch passam a ser encaminhadas ao #geral do Discord até você desligar o Mohdera.');
    }
    if (req.method !== 'POST') return res.status(405).end();
    if (action === 'stop') {
      await pilot(() => null);
      return page(res, 200, 'Mohdera desligado. O encaminhamento ao Discord foi interrompido.');
    }
    if (action !== 'start') return res.status(404).end();
    if ((await pilot(() => undefined)).data) return page(res, 200, 'O Mohdera já está ligado.');
    const condition = await connections();
    const accessToken = await token();
    await subscribe(accessToken, condition);
    const next = await pilot((current, now) => current ? undefined :
      { id: require('node:crypto').randomUUID(), condition, startedAt: now, used: false });
    if (!next.changes) return page(res, 200, 'O Mohdera já está ligado.');
    try { await say(accessToken, condition, greeting, null, next.data.id); }
    catch (error) { await pilot(active => active?.id === next.data.id ? null : undefined); throw error; }
    return page(res, 200, 'Mohdera ligado. Saudação enviada e encaminhamento ao #geral ativado.');
  } catch (error) {
    console.error('O teste de chat da Twitch não concluiu.');
    const message = typeof error.message === 'string' && /^(As duas contas|Não consegui consultar|A Twitch)/.test(error.message) ?
      error.message : 'Não foi possível concluir o teste agora.';
    return page(res, 502, message);
  }
};

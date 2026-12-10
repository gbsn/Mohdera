const { createHash, createHmac } = require('node:crypto');
const { equal, sessionActive } = require('../lib/ritual.cjs');
const { transact } = require('../lib/ritual-store.cjs');
const { record, saveEvent } = require('../lib/activity.cjs');
const { connections: storedConnections, saveConnection } = require('../lib/twitch-connections.cjs');
const { generate, discordSince } = require('../lib/twitch-brain.cjs');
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

async function connections() {
  const stored = await storedConnections();
  if (stored) return stored;

  // Recover account metadata from Twitch when the old store is unavailable.
  const accessToken = await token();
  const usersResponse = await helix('users?login=mohdera&login=oquasi', accessToken);
  if (!usersResponse.ok) throw new Error('Não foi possível conferir as contas na Twitch.');
  const { data: users } = await usersResponse.json();
  const bot = users.find(user => user.login === 'mohdera');
  const channel = users.find(user => user.login === 'oquasi');
  if (!bot || !channel) throw new Error('As contas do Mohdera e do oQuasi não foram encontradas.');

  const query = new URLSearchParams([['user_id', bot.id], ['user_id', channel.id]]);
  const response = await helix('authorization/users?' + query, accessToken);
  if (!response.ok) throw new Error('A Twitch não confirmou as permissões existentes (HTTP ' + response.status + ').');
  const { data } = await response.json();
  const authorized = (user, scopes) => {
    const grant = data.find(row => row.user_id === user.id && row.has_authorized);
    return scopes.every(scope => grant?.scopes?.includes(scope));
  };
  const missing = [];
  if (!authorized(bot, ['user:read:chat', 'user:write:chat', 'user:bot'])) missing.push('@Mohdera');
  if (!authorized(channel, ['channel:bot'])) missing.push('@oQuasi');
  if (missing.length) {
    const error = new Error('Reconecte ' + missing.join(' e ') + ' na página Twitch do Mohdera.');
    error.code = 'TWITCH_REAUTH_REQUIRED';
    throw error;
  }
  const recoveredAt = new Date().toISOString();
  await Promise.all([
    saveConnection('bot', { userId: bot.id, login: bot.login, recoveredAt }),
    saveConnection('channel', { userId: channel.id, login: channel.login, recoveredAt }),
  ]);
  return { user_id: bot.id, broadcaster_user_id: channel.id };
}

async function subscribe(accessToken, condition, subscriptionType = topic) {
  let after;
  do {
    const query = new URLSearchParams({ type: subscriptionType });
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
    type: subscriptionType, version: '1', condition,
    transport: { method: 'webhook', callback, secret: webhookKey() },
  });
  if (!response.ok) throw new Error('A Twitch recusou a inscrição de chat (HTTP ' + response.status + ').');
}

async function currentStream(accessToken, broadcasterId) {
  const response = await helix('streams?' + new URLSearchParams({ user_id: broadcasterId }), accessToken);
  if (!response.ok) throw new Error('Não foi possível confirmar a transmissão na Twitch.');
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error('Resposta inválida ao consultar a transmissão.');
  const stream = data.find(row => row.user_id === broadcasterId && row.type === 'live');
  return stream?.id ?? null;
}

async function closeBroadcast(sessionId, streamId, reason) {
  return transact((state, now) => {
    const session = state.discordSession;
    if (session?.id !== sessionId || session.twitch?.streamId !== streamId) return {};
    const event = { id: String(now) + '-' + require('node:crypto').randomUUID(), at: new Date(now).toISOString(),
      platform: 'mohdera', source: 'session', sessionId, action: reason };
    return { changes: true, state: { ...state, discordSession: null, outbox: [...state.outbox, event] } };
  });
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
  return result.message_id;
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
  await saveEvent({
    id, at: at.toISOString(), platform: 'discord', source: 'twitch-relay', action: 'mensagem da Twitch encaminhada',
    pilotId: current.id, author, messageId, twitchMessageId: message.message_id,
  });
}

const brainLength = 5 * 60_000;
const discordEpoch = 1420070400000n;

function remember(current, incoming, now, mode) {
  const brain = current?.brain;
  if (!brain || brain.until <= now || (incoming && brain.history.some(x => x.id === incoming.id))) return;
  const history = incoming ? [...brain.history, incoming].slice(-12) : brain.history;
  const eligible = brain.count < 12 && (mode === 'idle' ? now - brain.lastSpoken >= 90_000 && now - brain.lastInput >= 90_000 :
    now - brain.lastSpoken >= 15_000);
  if (!incoming && !eligible) return;
  return { ...current, brain: { ...brain, history, lastInput: incoming ? now : brain.lastInput,
    ...(eligible ? { count: brain.count + 1, lastSpoken: now, turn: brain.count + 1,
      turnInput: incoming?.id ?? 'idle' } : {}) } };
}

async function engage(sessionId, incoming, mode, accessToken) {
  const reservation = await pilot((current, now) => current?.id === sessionId ? remember(current, incoming, now, mode) : undefined);
  const current = reservation.data;
  if (!reservation.changes) return;
  const brain = current.brain;
  const allowed = brain.turn && brain.turnInput === (incoming?.id ?? 'idle');
  if (!allowed) return;
  const text = await generate(brain.history, mode);
  if (!text) return;
  const live = (await pilot(() => undefined)).data;
  if (live?.id !== sessionId || live.brain?.until <= Date.now() || live.brain?.turn !== brain.turn) return;
  const tokenValue = accessToken ?? await token();
  if (mode === 'idle') await say(tokenValue, current.condition, '...', null, current.id);
  await say(tokenValue, current.condition, text, incoming?.platform === 'twitch' ? incoming.id : null, current.id);
}

async function discordWorker(session, accessToken) {
  const deadline = session.brain.until - 15_000;
  let cursor = ((BigInt(session.brain.startedAt) - discordEpoch) << 22n).toString();
  while (Date.now() < deadline) {
    const live = (await pilot(() => undefined)).data;
    if (live?.id !== session.id || live.brain?.until !== session.brain.until) return;
    try {
      const rows = await discordSince(cursor);
      for (const row of rows) {
        if (Date.now() >= deadline) return;
        if (row.author?.bot || row.webhook_id || !row.content?.trim()) { cursor = row.id; continue; }
        if ((await pilot(() => undefined)).data?.id !== session.id) return;
        const author = (row.author.global_name || row.author.username || 'participante').replace(/[\r\n]/g, ' ').slice(0, 40);
        const text = row.content.trim().replace(/[\r\n]/g, ' ').slice(0, 370);
        await say(accessToken, session.condition, '[Discord] ' + author + ': ' + text, null, session.id);
        cursor = row.id;
        if (session.brain.ai) await engage(session.id, { id: row.id, platform: 'discord', author, text }, 'chat', accessToken);
      }
      if (session.brain.ai && !rows.length) await engage(session.id, null, 'idle', accessToken);
    } catch (error) {
      console.error('O piloto da conversa encontrou um erro no ciclo do Discord.');
      await pilot((current, now) => current?.id === session.id && current.brain ?
        { ...current, brain: { ...current.brain, lastError: now } } : undefined);
    }
    await new Promise(resolve => setTimeout(resolve, 4500));
  }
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
  if (![topic, 'stream.offline'].includes(data.subscription?.type)) return res.status(204).end();
  if (header('type') === 'webhook_callback_verification') {
    if (typeof data.challenge !== 'string') return res.status(400).end();
    res.setHeader('Content-Type', 'text/plain');
    return res.status(200).end(data.challenge);
  }
  if (data.subscription.type === 'stream.offline') {
    if (header('type') !== 'notification') return res.status(204).end();
    const { data: active } = await transact(state => ({ data: state.discordSession }));
    if (!active?.twitch?.streamId || data.event?.broadcaster_user_id !== active.twitch.condition.broadcaster_user_id ||
        Date.parse(timestamp) < active.twitch.startedAt) return res.status(204).end();
    const stream = await currentStream(await token(), active.twitch.condition.broadcaster_user_id);
    if (stream !== active.twitch.streamId) {
      await closeBroadcast(active.id, active.twitch.streamId, 'Sessão encerrada pelo fim da transmissão na Twitch.');
    }
    return res.status(204).end();
  }
  const message = data.event;
  if (header('type') !== 'notification' || !message?.message_id ||
      typeof message.message?.text !== 'string') {
    return res.status(204).end();
  }
  const receivedAt = Date.parse(timestamp);
  const live = await transact((state, now) => {
    const session = state.discordSession;
    if (session?.scope !== 'live' || !sessionActive(session, now) || !session.twitch ||
        receivedAt < session.twitch.startedAt || message.broadcaster_user_id !== session.twitch.condition.broadcaster_user_id ||
        data.subscription.condition?.user_id !== session.twitch.condition.user_id) return {};
    const { twitch } = session;
    const dataForRelay = { id: session.id, condition: twitch.condition, startedAt: twitch.startedAt };
    if (message.chatter_user_id === twitch.condition.user_id || twitch.messages.some(row => row.id === message.message_id)) {
      return { data: dataForRelay };
    }
    const row = { id: message.message_id, at: receivedAt, author: message.chatter_user_login ?? 'participante',
      text: message.message.text.slice(0, 500) };
    return { data: dataForRelay, changes: true, state: { ...state,
      discordSession: { ...session, twitch: { ...twitch, messages: [...twitch.messages, row].slice(-100) } } } };
  });
  if (live.data) {
    if (message.chatter_user_id !== live.data.condition.user_id || !/^\[Discord\] /.test(message.message.text)) {
      await relayToDiscord(message, receivedAt, live.data);
    }
    return res.status(204).end();
  }
  const currentSession = (await pilot(() => undefined)).data;
  const condition = currentSession?.condition;
  if (!condition || message.broadcaster_user_id !== condition.broadcaster_user_id ||
      data.subscription.condition?.user_id !== condition.user_id ||
      receivedAt < currentSession.startedAt) {
    return res.status(204).end();
  }
  // Mensagens publicadas pelo próprio bot já chegam pelo EventSub para o Discord.
  if (message.chatter_user_id === condition.user_id && /^\[Discord\] /.test(message.message.text)) return res.status(204).end();
  await relayToDiscord(message, receivedAt, currentSession);
  if (currentSession.brain?.ai && currentSession.brain.until > Date.now() && message.chatter_user_id !== condition.user_id) {
    const { waitUntil } = await import('@vercel/functions');
    const incoming = { id: message.message_id, platform: 'twitch',
      author: message.chatter_user_login ?? 'participante', text: message.message.text.slice(0, 440) };
    waitUntil(engage(currentSession.id, incoming, 'chat').catch(() => console.error('A IA da Twitch não respondeu.')));
    return res.status(204).end();
  }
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
    '<form method="post" action="?action=bridge"><button>Testar Discord → Twitch por 5 minutos</button></form>' +
    '<form method="post" action="?action=brain"><button>Ativar conversa com IA por 5 minutos</button></form>' +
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
      if (current?.brain?.until > Date.now()) return page(res, 200, current.brain.lastError ?
        'Teste ativo. O acompanhamento do Discord encontrou um erro durante esta sessão.' :
        current.brain.ai ? 'Conversa com IA ativa. A Twitch e o #geral participam.' : 'Teste Discord → Twitch ativo.');
      return page(res, 200, current ? (current.used ? 'Mohdera ligado. O chat da Twitch está sendo encaminhado ao #geral do Discord.' :
        'Mohdera ligado. O chat da Twitch está sendo encaminhado ao #geral do Discord.') :
        'Ao ligar, as mensagens da Twitch passam a ser encaminhadas ao #geral do Discord até você desligar o Mohdera.');
    }
    if (req.method !== 'POST') return res.status(405).end();
    if (action === 'stop') {
      await pilot(() => null);
      return page(res, 200, 'Mohdera desligado. O encaminhamento ao Discord foi interrompido.');
    }
    if (action === 'brain' || action === 'bridge') {
      const ai = action === 'brain';
      const current = (await pilot(() => undefined)).data;
      if (!current) return page(res, 200, 'Ligue o Mohdera antes de iniciar a conversa.');
      if (current.brain?.until > Date.now()) return page(res, 200, 'Já existe uma conversa com IA ativa.');
      const opening = ai ? await generate([], 'hello') : 'Abri a ponte de teste por cinco minutos. Podem mandar uma mensagem pelo #geral do Discord.';
      if (!opening) return page(res, 502, 'A IA não gerou uma saudação.');
      const accessToken = await token();
      const reserved = await pilot((live, now) => live?.id === current.id && !(live.brain?.until > now) ?
        { ...live, used: true, brain: { ai, startedAt: now, until: now + brainLength, lastInput: now,
          lastSpoken: now - 15_000, count: 0, history: [] } } : undefined);
      if (!reserved.changes) return page(res, 200, 'A sessão mudou. Atualize o painel.');
      try {
        await record({ platform: 'mohdera', source: 'session', action: ai ? 'conversa iniciada' : 'teste Discord → Twitch iniciado',
          identity: ai ? 'GPT-5 mini via Vercel AI Gateway' : 'Mohdera', authorizedBy: 'oQuasi', pilotId: current.id });
        await say(accessToken, current.condition, opening, null, current.id);
      }
      catch (error) {
        await pilot(live => live?.id === current.id ? { ...live, brain: null } : undefined);
        throw error;
      }
      const { waitUntil } = await import('@vercel/functions');
      waitUntil(discordWorker(reserved.data, accessToken).catch(() => console.error('A leitura do Discord foi interrompida.')));
      return page(res, 200, ai ? 'A IA se apresentou no chat. A conversa está ligada por cinco minutos.' : 'Ponte ativa por cinco minutos. Envie uma mensagem no #geral do Discord.');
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
    const message = typeof error.message === 'string' && /^(As duas contas|Não consegui consultar|A Twitch|IA )/.test(error.message) ?
      error.message : 'Não foi possível concluir o teste agora.';
    return page(res, 502, message);
  }
};

module.exports.liveAccess = { connections, token, subscribe, say, currentStream, closeBroadcast };

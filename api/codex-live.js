const { record } = require('../lib/activity.cjs');
const { sessionActive, validCodexSignature } = require('../lib/ritual.cjs');
const { transact } = require('../lib/ritual-store.cjs');
const { sendMessage } = require('../lib/messages.cjs');
const { discordSince } = require('../lib/twitch-brain.cjs');
const access = require('./twitch-chat.js').liveAccess;

const uuid = /^[a-f0-9-]{36}$/;
const snowflake = /^\d{17,20}$/;
const epoch = 1420070400000n;
const operations = new Set(['start', 'status', 'read', 'speak', 'relay', 'stop']);

function createHandler({ store = transact, services = access, readDiscord = discordSince, log = record,
  send = sendMessage, env = process.env } = {}) {
  const snapshot = id => store((state, now) => {
    const session = state.discordSession;
    return { data: session?.id === id && session.scope === 'live' && sessionActive(session, now) ? session : null };
  });

  return async function codexLive(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).end();
    const { action, sessionId, nonce, at, platform = '', text = '', messageId = '', cursor = '', signature } = req.body ?? {};
    if (!operations.has(action) || typeof sessionId !== 'string' || !uuid.test(sessionId) ||
        typeof nonce !== 'string' || !uuid.test(nonce) || !Number.isSafeInteger(at) ||
        Math.abs(Date.now() - at) > 60_000 || ![platform, text, messageId, cursor].every(x => typeof x === 'string') ||
        text.length > 450 || messageId.length > 48 || (cursor && !snowflake.test(cursor))) {
      return res.status(400).json({ message: 'Pedido inválido.' });
    }
    if (action === 'speak' && (!['discord', 'twitch'].includes(platform) || !text.trim()) ||
        action === 'relay' && !snowflake.test(messageId)) return res.status(400).json({ message: 'Destino, texto ou referência inválidos.' });
    if (!validCodexSignature(env.MOHDERA_CODEX_TEST_PUBLIC_KEY,
        ['mohdera-live-v1', action, sessionId, nonce, at, platform, text, messageId, cursor], signature)) {
      return res.status(403).json({ message: 'Assinatura inválida.' });
    }

    try {
      const result = await store((state, now) => {
        const session = state.discordSession;
        if (session?.id !== sessionId || session.scope !== 'live' || !sessionActive(session, now)) return { status: 403 };
        if (action === 'read' || action === 'status') return { status: 200, data: session };
        const used = (session.liveUsed ?? []).filter(item => typeof item === 'object' && now - item.at <= 120_000);
        if (used.some(item => item.nonce === nonce)) return { status: 409 };
        if (used.length >= 60 && action !== 'stop') return { status: 429 };
        const update = { ...session, liveUsed: [...used, { nonce, at }] };
        return { status: 200, data: update, changes: true,
          state: { ...state, discordSession: action === 'stop' ? null : update } };
      });
      if (result.status !== 200) return res.status(result.status).json({ message: 'Sessão indisponível ou pedido repetido.' });
      if (action === 'stop') {
        await log({ platform: 'mohdera', source: 'session', sessionId, action: 'Sessão da live encerrada pelo Codex.' });
        return res.status(200).json({ stopped: true });
      }
      const session = result.data;
      if (action === 'status') {
        if (!session.twitch?.streamId) {
          return res.status(200).json({ stage: 'awaiting_start', nextAction: 'start', expiresAt: session.expiresAt });
        }
        const token = await services.token();
        const streamId = await services.currentStream(token, session.twitch.condition.broadcaster_user_id);
        if (streamId !== session.twitch.streamId || !(await snapshot(sessionId)).data) {
          return res.status(403).json({ stage: 'ended', message: 'A transmissão ou a sessão autorizada terminou.' });
        }
        const discordChannel = env.DISCORD_ACTIVITY_CHANNEL_ID;
        const discordReady = Boolean(env.DISCORD_ACTIVITY_TOKEN && discordChannel);
        return res.status(200).json({
          stage: 'connected', streamId,
          destinations: {
            twitch: { url: 'https://www.twitch.tv/popout/oquasi/chat', actions: ['read', 'speak', 'reply'] },
            discord: discordReady
              ? { url: 'https://discord.com/channels/1422226157503516814/' + discordChannel, actions: ['read', 'speak', 'relay'] }
              : { actions: [], state: 'unconfigured' },
          },
        });
      }
      if (action === 'start') {
        const condition = session.twitch?.condition ?? await services.connections();
        const accessToken = await services.token();
        const streamId = await services.currentStream(accessToken, condition.broadcaster_user_id);
        if (session.twitch?.streamId && streamId !== session.twitch.streamId) {
          await services.closeBroadcast(sessionId, session.twitch.streamId, 'Sessão encerrada pelo fim da transmissão na Twitch.');
          return res.status(403).json({ message: 'A transmissão autorizada terminou.' });
        }
        if (!streamId) return res.status(409).json({ message: 'Aguardando o canal oQuasi entrar ao vivo.' });
        if (session.twitch?.streamId) return res.status(200).json({ startedAt: session.twitch.startedAt, streamId, expiresAt: null });
        await services.subscribe(accessToken, condition);
        await services.subscribe(accessToken, { broadcaster_user_id: condition.broadcaster_user_id }, 'stream.offline');
        const prepared = await store((state, now) => {
          const active = state.discordSession;
          if (active?.id !== sessionId || !sessionActive(active, now)) return { status: 403 };
          if (active.twitch?.streamId) return active.twitch.streamId === streamId ?
            { status: 200, data: active.twitch.startedAt } : { status: 409 };
          return { status: 200, data: now, changes: true, state: { ...state, twitchPilot: null,
            discordSession: { ...active, expiresAt: null, twitch: { condition, streamId, startedAt: now, messages: [] } } } };
        });
        return res.status(prepared.status).json({ startedAt: prepared.data, streamId, expiresAt: null });
      }
      if (!session.twitch?.streamId) return res.status(409).json({ message: 'Inicie a conexão da sessão com a live no ar.' });
      const accessToken = await services.token();
      const stream = await services.currentStream(accessToken, session.twitch.condition.broadcaster_user_id);
      if (stream !== session.twitch.streamId) {
        await services.closeBroadcast(sessionId, session.twitch.streamId, 'Sessão encerrada pelo fim da transmissão na Twitch.');
        return res.status(403).json({ message: 'A transmissão autorizada terminou.' });
      }
      const since = ((BigInt(session.twitch.startedAt) - epoch) << 22n).toString();
      const after = cursor && BigInt(cursor) > BigInt(since) ? cursor : since;
      const discordRows = async () => (await readDiscord(after))
        .filter(row => !row.author?.bot && !row.webhook_id && typeof row.content === 'string' && row.content.trim() &&
          snowflake.test(row.id) && BigInt(row.id) > BigInt(since))
        .map(row => ({ id: row.id, author: row.author.global_name || row.author.username || 'participante',
          text: row.content.trim().slice(0, 500) }));
      if (action === 'read') {
        const discord = await discordRows();
        if (!(await snapshot(sessionId)).data) return res.status(403).end();
        return res.status(200).json({ discord, twitch: session.twitch.messages, expiresAt: session.expiresAt });
      }
      let output = text.trim();
      const condition = session.twitch.condition;
      if (action === 'relay') {
        // Read starting immediately before the selected message, including in a busy channel.
        const previous = (BigInt(messageId) - 1n).toString();
        if (BigInt(messageId) <= BigInt(since)) return res.status(404).end();
        const row = (await readDiscord(previous)).find(item => item.id === messageId && !item.author?.bot &&
          !item.webhook_id && typeof item.content === 'string' && item.content.trim());
        if (!row) return res.status(404).end();
        const author = (row.author.global_name || row.author.username || 'participante').replace(/[\r\n]/g, ' ').slice(0, 40);
        output = '[Discord] ' + author + ': ' + row.content.trim().replace(/[\r\n]/g, ' ').slice(0, 370);
      }
      if (action === 'relay' || platform === 'twitch') {
        const reply = action === 'speak' && messageId ? session.twitch.messages.find(row => row.id === messageId)?.id : undefined;
        if (action === 'speak' && messageId && !reply) return res.status(404).end();
        if (!(await snapshot(sessionId)).data) return res.status(403).end();
        const published = await services.say(accessToken, condition, output, reply, sessionId);
        return res.status(200).json({ published });
      }
      const settings = { DISCORD_TOKEN: env.DISCORD_ACTIVITY_TOKEN, DISCORD_CHANNEL_ID: env.DISCORD_ACTIVITY_CHANNEL_ID };
      if (!settings.DISCORD_TOKEN || !settings.DISCORD_CHANNEL_ID) return res.status(503).end();
      const entry = { platform: 'discord', source: 'ia', sessionId, text: output };
      await log({ ...entry, action: 'envio solicitado' });
      if (!(await snapshot(sessionId)).data) return res.status(403).end();
      const published = await send({ platform: 'discord', text: output, nonce: nonce.replace(/-/g, '').slice(0, 24) }, settings);
      await log({ ...entry, action: 'mensagem publicada', messageId: published });
      return res.status(200).json({ published });
    } catch (error) {
      if (error.code === 'TWITCH_REAUTH_REQUIRED') {
        return res.status(409).json({ message: error.message, next: '/api/twitch-oauth' });
      }
      console.error('Operação da live indisponível', {
        action, type: error.name, code: error.code,
        detail: String(error.message ?? '').replace(/https?:\S+|[A-Za-z0-9_-]{24,}/g, '[redigido]').slice(0, 150),
      });
      return res.status(503).json({ message: 'A operação não foi confirmada.' });
    }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;

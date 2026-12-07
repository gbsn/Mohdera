const { record } = require('../lib/activity.cjs');
const { validCodexSignature } = require('../lib/ritual.cjs');
const { transact } = require('../lib/ritual-store.cjs');
const { sendMessage } = require('../lib/messages.cjs');
const { discordSince } = require('../lib/twitch-brain.cjs');
const access = require('./twitch-chat.js').liveAccess;

const uuid = /^[a-f0-9-]{36}$/;
const snowflake = /^\d{17,20}$/;
const epoch = 1420070400000n;
const operations = new Set(['start', 'read', 'speak', 'relay', 'stop']);

function createHandler({ store = transact, services = access, readDiscord = discordSince, log = record,
  send = sendMessage, env = process.env } = {}) {
  const snapshot = id => store((state, now) => {
    const session = state.discordSession;
    return { data: session?.id === id && session.scope === 'live' && session.expiresAt > now ? session : null };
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
        if (session?.id !== sessionId || session.scope !== 'live' || session.expiresAt <= now) return { status: 403 };
        if (action === 'read') return { status: 200, data: session };
        const used = session.liveUsed ?? [];
        if (used.includes(nonce)) return { status: 409 };
        if (used.length >= 60 && action !== 'stop') return { status: 429 };
        const update = { ...session, liveUsed: [...used, nonce] };
        return { status: 200, data: update, changes: true,
          state: { ...state, discordSession: action === 'stop' ? null : update } };
      });
      if (result.status !== 200) return res.status(result.status).json({ message: 'Sessão indisponível ou pedido repetido.' });
      if (action === 'stop') {
        await log({ platform: 'mohdera', source: 'session', sessionId, action: 'Sessão da live encerrada pelo Codex.' });
        return res.status(200).json({ stopped: true });
      }
      const session = result.data;
      if (action === 'start') {
        if (session.twitch) return res.status(200).json({ startedAt: session.twitch.startedAt, expiresAt: session.expiresAt });
        const condition = await services.connections();
        await services.subscribe(await services.token(), condition);
        const prepared = await store((state, now) => {
          const active = state.discordSession;
          if (active?.id !== sessionId || active.expiresAt <= now) return { status: 403 };
          if (active.twitch) return { status: 200, data: active.twitch.startedAt };
          return { status: 200, data: now, changes: true, state: { ...state,
            discordSession: { ...active, twitch: { condition, startedAt: now, messages: [] } } } };
        });
        return res.status(prepared.status).json({ startedAt: prepared.data, expiresAt: session.expiresAt });
      }
      if (!session.twitch) return res.status(409).json({ message: 'Inicie a conexão da sessão.' });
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
        const token = await services.token();
        if (!(await snapshot(sessionId)).data) return res.status(403).end();
        const published = await services.say(token, condition, output, reply, sessionId);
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
    } catch {
      return res.status(503).json({ message: 'A operação não foi confirmada.' });
    }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;

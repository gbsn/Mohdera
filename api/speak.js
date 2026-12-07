const { createHash } = require('node:crypto');
const { record } = require('../lib/activity.cjs');
const { sendMessage } = require('../lib/messages.cjs');
const { validCodexSignature } = require('../lib/ritual.cjs');
const { transact } = require('../lib/ritual-store.cjs');

function reserve(sessionId, nonce, at, storage = transact) {
  return storage((state, now) => {
    const session = state.discordSession;
    if (!session || session.scope === 'live' || session.id !== sessionId || session.expiresAt <= now || Math.abs(now - at) > 60_000) {
      return { status: 403 };
    }
    if (session.used.includes(nonce)) return { status: 409 };
    if (session.used.length >= 30) return { status: 429 };
    return {
      status: 200, changes: true,
      state: { ...state, discordSession: { ...session, used: [...session.used, nonce] } },
    };
  });
}

function createHandler(log = record, send = sendMessage, env = process.env, claim = reserve) {
  return async function speak(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).end();

    const { platform, text: input, sessionId, nonce, at, signature } = req.body ?? {};
    if (typeof sessionId !== 'string' || !/^[a-f0-9-]{36}$/.test(sessionId) ||
        typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce) || !Number.isSafeInteger(at) ||
        Math.abs(Date.now() - at) > 60_000) {
      return res.status(401).json({ error: 'Sessão assinada e solicitação recente são obrigatórias.' });
    }
    const text = typeof input === 'string' ? input.trim() : '';
    if (platform !== 'discord' || !text || text.length > 450) {
      return res.status(400).json({ error: 'Informe Discord e texto de até 450 caracteres.' });
    }
    const signed = ['mohdera-discord-speak-v1', sessionId, nonce, at, platform, text];
    if (!validCodexSignature(env.MOHDERA_CODEX_TEST_PUBLIC_KEY, signed, signature)) {
      return res.status(403).json({ error: 'Assinatura do Codex não confirmada.' });
    }
    const credentials = {
      DISCORD_TOKEN: env.DISCORD_ACTIVITY_TOKEN,
      DISCORD_CHANNEL_ID: env.DISCORD_ACTIVITY_CHANNEL_ID,
    };
    if (!credentials.DISCORD_TOKEN || !credentials.DISCORD_CHANNEL_ID) {
      return res.status(503).json({ error: 'O destino ainda não foi conectado.' });
    }

    const operation = createHash('sha256').update(sessionId + ':' + nonce).digest('hex').slice(0, 24);
    const entry = { platform, source: 'ia', sessionId, text, operation };
    try {
      const allowed = await claim(sessionId, nonce, at);
      if (allowed.status !== 200) return res.status(allowed.status).json({ error: 'Envio indisponível para este pedido ou sessão.' });
      await log({ ...entry, action: 'envio solicitado' });
    } catch {
      return res.status(503).json({ error: 'Histórico indisponível. A mensagem não foi enviada.' });
    }

    let messageId;
    try {
      messageId = await send({ platform, text, nonce: operation }, credentials);
    } catch {
      try { await log({ ...entry, action: 'publicação não confirmada' }); } catch {}
      return res.status(502).json({ error: 'O Discord não confirmou a publicação.' });
    }
    try {
      await log({ ...entry, action: 'mensagem publicada', messageId });
    } catch {
      return res.status(200).json({ messageId, logged: false });
    }
    return res.status(200).json({ messageId, logged: true });
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
module.exports.reserve = reserve;

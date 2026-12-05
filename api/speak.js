const { randomUUID } = require('node:crypto');
const { authorized, record } = require('../lib/activity.cjs');
const { sendMessage } = require('../lib/messages.cjs');

function createHandler(log = record, send = sendMessage, env = process.env) {
  return async function speak(req, res) {
    if (req.method !== 'POST') return res.status(405).end();
    if (!authorized(req, env.MOHDERA_SPEAK_KEY)) return res.status(401).end();
    const { platform, text: input, interrupt = false } = req.body ?? {};
    const text = typeof input === 'string' ? input.trim() : '';
    if (!['discord','twitch'].includes(platform) || !text || text.length > 450 ||
        typeof interrupt !== 'boolean' || (interrupt && platform !== 'twitch')) {
      return res.status(400).json({ error: 'Informe plataforma e texto de até 450 caracteres.' });
    }

    const needed = platform === 'discord'
      ? ['DISCORD_CHANNEL_ID','DISCORD_TOKEN']
      : ['TWITCH_CLIENT_ID','TWITCH_CHAT_TOKEN','TWITCH_BROADCASTER_ID','TWITCH_BOT_ID'];
    if (needed.some(name => !env[name])) {
      return res.status(503).json({ error: 'O destino ainda não foi conectado.' });
    }

    const nonce = randomUUID().slice(0, 24);
    const entry = { platform, source: 'ia', text, operation: nonce };
    try {
      await log({ ...entry, action: 'envio solicitado' });
    } catch {
      return res.status(503).json({ error: 'Histórico indisponível. A mensagem não foi enviada.' });
    }

    let messageId;
    try {
      messageId = await send({ platform, text, interrupt, nonce }, env);
    } catch {
      try { await log({ ...entry, action: 'publicação não confirmada' }); } catch {}
      return res.status(502).json({ error: 'A plataforma não confirmou a publicação.' });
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

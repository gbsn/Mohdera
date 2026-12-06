const { createHash } = require('node:crypto');
const { sendMessage } = require('./messages.cjs');

async function notifyDiscord(events, env = process.env, send = sendMessage) {
  const credentials = {
    DISCORD_TOKEN: env.DISCORD_ACTIVITY_TOKEN,
    DISCORD_CHANNEL_ID: env.DISCORD_ACTIVITY_CHANNEL_ID,
  };
  if (!credentials.DISCORD_TOKEN || !credentials.DISCORD_CHANNEL_ID) return;
  for (const event of events) {
    if (event.source !== 'ritual' && event.source !== 'session') continue;
    const nonce = createHash('sha256').update(event.id).digest('hex').slice(0, 24);
    try {
      await send({ platform: 'discord', text: event.action, nonce, interrupt: false }, credentials);
    } catch {
      console.error('Não foi possível enviar um aviso de atividade ao Discord');
    }
  }
}

module.exports = { notifyDiscord };

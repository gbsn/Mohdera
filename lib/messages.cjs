async function sendDiscord(text, nonce, env, request) {
  const response = await request('https://discord.com/api/v10/channels/' + env.DISCORD_CHANNEL_ID + '/messages', {
    method: 'POST',
    headers: { Authorization: 'Bot ' + env.DISCORD_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: text, allowed_mentions: { parse: [] }, nonce, enforce_nonce: true }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Discord HTTP ' + response.status);
  return (await response.json()).id;
}

async function sendTwitch(text, env, request) {
  const response = await request('https://api.twitch.tv/helix/chat/messages', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.TWITCH_CHAT_TOKEN,
      'Client-Id': env.TWITCH_CLIENT_ID,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      broadcaster_id: env.TWITCH_BROADCASTER_ID, sender_id: env.TWITCH_BOT_ID, message: text,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Twitch HTTP ' + response.status);
  const entry = (await response.json()).data?.[0];
  if (!entry?.is_sent) throw new Error('A Twitch não publicou a mensagem');
  return entry.message_id;
}

async function sendMessage({ platform, text, interrupt, nonce }, env = process.env, request = fetch) {
  if (platform === 'discord') return sendDiscord(text, nonce, env, request);
  if (interrupt) {
    await sendTwitch('...', env, request);
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return sendTwitch(text, env, request);
}

module.exports = { sendMessage };

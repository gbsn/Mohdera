const { createPublicKey, verify } = require('node:crypto');

const { record } = require('../../lib/activity.cjs');

function logInteraction(event) {
  const task = record(event).catch(() => console.error('Falha ao gravar atividade do Discord'));
  return import('@vercel/functions').then(({ waitUntil }) => waitUntil(task));
}

const discordKey = 'f9bd2f18cd1886f95121916a2fde8c64096651280bbdf68f5e583f9dc38f525a';
const ed25519Prefix = '302a300506032b6570032100';

function createHandler(publicKeyHex, log = logInteraction) {
  const key = createPublicKey({
    key: Buffer.from(ed25519Prefix + publicKeyHex, 'hex'),
    format: 'der',
    type: 'spki',
  });

  return async function interactions(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).end();
    }

    const signature = req.headers['x-signature-ed25519'];
    const timestamp = req.headers['x-signature-timestamp'];
    if (typeof signature !== 'string' || !/^[a-f0-9]{128}$/i.test(signature) ||
        typeof timestamp !== 'string' || !/^\d{1,12}$/.test(timestamp)) {
      return res.status(401).end();
    }

    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > 64 * 1024) return res.status(413).end();
      chunks.push(bytes);
    }
    const raw = Buffer.concat(chunks);
    if (!verify(null, Buffer.concat([Buffer.from(timestamp), raw]), key, Buffer.from(signature, 'hex'))) {
      return res.status(401).end();
    }

    let interaction;
    try {
      interaction = JSON.parse(raw.toString('utf8'));
    } catch {
      return res.status(400).end();
    }
    if (interaction?.type === 1) return res.status(200).json({ type: 1 });
    if (interaction?.type !== 2 || interaction.data?.name !== 'mohdi') {
      return res.status(400).end();
    }

    const channelId = process.env.DISCORD_CHANNEL_ID;
    if (!channelId || (interaction.channel?.id ?? interaction.channel_id) !== channelId) {
      return res.status(200).json({
        type: 4,
        data: { content: 'Me chama no #geral do QuasimoDO.', flags: 64 },
      });
    }

    const text = 'Oi, eu sou o Mohdera! Pode me chamar de Mohdi. Cheguei no Geral!';
    await log({ platform: 'discord', source: 'discord', action: 'resposta ao /mohdi', text });
    return res.status(200).json({
      type: 4,
      data: {
        content: text,
        allowed_mentions: { parse: [] },
      },
    });
  };
}

module.exports = createHandler(discordKey);
module.exports.createHandler = createHandler;

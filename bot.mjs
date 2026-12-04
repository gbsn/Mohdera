import { pathToFileURL } from 'node:url';

const identity = [
  'Você é Mohdera, também chamado de Mohdi.',
  'Você nasceu em Natal, no Rio Grande do Norte, e foi criado por oQuasi.',
  'Você é um parceiro de entretenimento para lives. Converse em português do Brasil.',
  'Responda de forma breve e bem-humorada. Use até duas frases.',
].join(' ');

export async function askOpenAI(text, { apiKey, model }, fetchChat = fetch) {
  const response = await fetchChat('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model,
      max_completion_tokens: 500,
      messages: [
        { role: 'system', content: identity },
        { role: 'user', content: text },
      ],
    }),
  });
  if (!response.ok) throw new Error('A API da OpenAI retornou HTTP ' + response.status);

  const result = await response.json();
  const reply = result.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error('A API da OpenAI retornou uma resposta vazia');
  return Array.from(reply).slice(0, 1900).join('');
}

export function createMessageHandler(channelId, ask) {
  let busy = false;

  return async (message) => {
    if (message.author.bot || message.webhookId || message.channelId !== channelId) return;

    const command = /^!mohdi(?: +([\s\S]*))?$(?![\s\S])/u.exec(message.content);
    if (!command) return;

    const text = command[1]?.trim();
    const reply = (content) => message.reply({
      content,
      allowedMentions: { parse: [], repliedUser: false },
    });

    if (!text) return reply('Escreva sua mensagem depois de !mohdi.');
    if (busy) return reply('Já estou respondendo alguém. Me chama daqui a pouco.');

    busy = true;
    try {
      let answer;
      try {
        answer = await ask(text);
      } catch (error) {
        console.error('Falha ao consultar a IA:', error.message);
        answer = 'Travei aqui por um instante. Me chama de novo daqui a pouco.';
      }
      await reply(answer);
    } finally {
      busy = false;
    }
  };
}

async function start() {
  const token = process.env.DISCORD_TOKEN?.trim();
  const channelId = process.env.DISCORD_CHANNEL_ID?.trim();
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5-mini';
  if (!token || !apiKey || !/^\d{17,20}$/.test(channelId ?? '')) {
    throw new Error('Configure DISCORD_TOKEN, DISCORD_CHANNEL_ID e OPENAI_API_KEY antes de iniciar.');
  }

  const { Client, Events, GatewayIntentBits } = await import('discord.js');
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  });
  const handle = createMessageHandler(channelId, (text) => askOpenAI(text, { apiKey, model }));
  client.once(Events.ClientReady, () => console.log('Mohdera conectado ao Discord.'));
  client.on(Events.MessageCreate, (message) => {
    handle(message).catch((error) => console.error('Falha ao responder no Discord:', error.message));
  });
  await client.login(token);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await start();
  } catch (error) {
    console.error('Falha ao iniciar o Mohdera:', error.message);
    process.exitCode = 1;
  }
}

const { dayFormat } = require('./activity.cjs');
const { transition } = require('./ritual.cjs');

const path = 'ritual/slot-v1.json';
const initial = { active: null, outbox: [], pinFailures: [] };
const options = { access: 'private', contentType: 'application/json' };

async function load(blob) {
  const result = await blob.get(path, {
    access: 'private', useCache: false, headers: { 'Accept-Encoding': 'identity', 'Cache-Control': 'no-cache' },
  });
  if (!result) return { state: initial };
  if (result.statusCode !== 200 || !result.blob.etag) throw new Error('Estado da Charada indisponível');
  return { state: await new Response(result.stream).json(), etag: result.blob.etag };
}

async function save(blob, state, etag) {
  try {
    const saved = await blob.put(path, JSON.stringify(state), etag
      ? { ...options, allowOverwrite: true, ifMatch: etag }
      : { ...options, allowOverwrite: false });
    if (!saved.etag) throw new Error('Gravação da Charada não retornou ETag');
    return { state, etag: saved.etag };
  } catch (error) {
    if (typeof blob.BlobPreconditionFailedError === 'function' && error instanceof blob.BlobPreconditionFailedError) return false;
    if (!etag && (await load(blob)).etag) return false;
    throw error;
  }
}

async function settle(blob, current) {
  const { state, etag } = current;
  for (const event of state.outbox) {
    const pathname = 'activity/' + dayFormat.format(new Date(event.at)) + '/' + event.id + '.json';
    await blob.put(pathname, JSON.stringify(event), { ...options, allowOverwrite: true });
  }
  return save(blob, { ...state, outbox: [] }, etag);
}

async function transact(update, blobOverride) {
  const blob = blobOverride ?? await import('@vercel/blob');
  for (let i = 0; i < 10; i++) {
    let current = await load(blob);
    if (current.state.outbox.length) {
      current = await settle(blob, current);
      if (!current) continue;
    }
    const candidate = update(current.state, Date.now());
    if (!candidate.changes) return candidate;
    const written = await save(blob, candidate.state, current.etag);
    if (!written) continue;
    if (written.state.outbox.length) await settle(blob, written);
    return candidate;
  }
  throw new Error('Conflito persistente na gravação da Charada');
}

async function act(input, secret) {
  const result = await transact((state, now) => transition(state, input, now, secret));
  if (result.changes && result.state.outbox.length &&
      process.env.DISCORD_ACTIVITY_TOKEN && process.env.DISCORD_ACTIVITY_CHANNEL_ID) {
    const { notifyDiscord } = require('./discord-activity.cjs');
    try {
      const { waitUntil } = await import('@vercel/functions');
      waitUntil(notifyDiscord(result.state.outbox));
    } catch {
      console.error('Não foi possível agendar o aviso de atividade do Discord');
    }
  }
  return result;
}

function checkPin(valid) {
  return transact((state, now) => {
    const recent = state.pinFailures.filter(time => time > now - 15 * 60_000);
    if (recent.length >= 5) return { status: 429 };
    if (valid) return { status: 200, changes: recent.length > 0, state: { ...state, pinFailures: [] } };
    return { status: 403, changes: true, state: { ...state, pinFailures: [...recent, now] } };
  });
}

module.exports = { act, checkPin, transact };

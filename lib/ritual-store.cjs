const { saveEvent } = require('./activity.cjs');
const { database, schema } = require('./supabase.cjs');
const { transition } = require('./ritual.cjs');

async function transact(update) {
  const db = await database().connect();
  try {
    await db.query('begin');
    const table = schema + '.ritual_state';
    const { rows: [row] } = await db.query('select state from ' + table + ' where singleton for update');
    if (!row) throw new Error('Estado da Charada ausente');
    const candidate = update(row.state, Date.now());
    if (candidate.changes) {
      for (const event of candidate.state.outbox) await saveEvent(event, db);
      await db.query('update ' + table + ' set state = $1 where singleton',
        [{ ...candidate.state, outbox: [] }]);
    }
    await db.query('commit');
    return candidate;
  } catch (error) {
    try { await db.query('rollback'); } catch {}
    throw error;
  } finally {
    db.release();
  }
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

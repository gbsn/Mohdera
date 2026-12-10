const { randomUUID, timingSafeEqual } = require('node:crypto');
const { database, schema } = require('./supabase.cjs');

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

function authorized(req, secret) {
  const header = req.headers.authorization;
  if (!secret || typeof header !== 'string') return false;
  const actual = Buffer.from(header);
  const expected = Buffer.from('Bearer ' + secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function saveEvent(row, db = database()) {
  await db.query(
    `insert into ${schema}.activity (day, id, entry) values ($1, $2, $3)
     on conflict (day, id) do nothing`,
    [dayFormat.format(new Date(row.at)), row.id, row]);
  return row;
}

async function record(event) {
  const now = new Date();
  return saveEvent({ ...event, id: String(now.getTime()) + '-' + randomUUID(), at: now.toISOString() });
}

async function readDay(day, after, before) {
  const direction = after ? 'asc' : 'desc';
  const { rows } = await database().query(
    `select entry from ${schema}.activity where day = $1
     and ($2::text is null or id > $2) and ($3::text is null or id < $3)
     order by id ${direction} limit 41`, [day, after || null, before || null]);
  const selected = rows.slice(0, 40).map(row => row.entry);
  if (after) selected.reverse();
  return { rows: selected, more: rows.length > selected.length };
}

module.exports = { authorized, dayFormat, readDay, record, saveEvent };

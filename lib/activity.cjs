const { randomUUID, timingSafeEqual } = require('node:crypto');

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

async function record(event) {
  const { put } = await import('@vercel/blob');
  const now = new Date();
  const id = String(now.getTime()) + '-' + randomUUID();
  const row = { ...event, id, at: now.toISOString() };
  await put('activity/' + dayFormat.format(now) + '/' + id + '.json', JSON.stringify(row), {
    access: 'private', contentType: 'application/json',
  });
  return row;
}

async function readDay(day, after, before) {
  const { list, get } = await import('@vercel/blob');
  const prefix = 'activity/' + day + '/';
  const candidates = [];
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    for (const { pathname } of page.blobs) {
      const id = pathname.slice(prefix.length, -5);
      if ((!after || id > after) && (!before || id < before)) candidates.push({ id, pathname });
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  candidates.sort((a, b) => a.id < b.id ? 1 : -1);
  // Incremental reads catch up from the oldest unseen event to avoid gaps in a burst.
  const selected = after ? candidates.slice(-40) : candidates.slice(0, 40);
  const rows = await Promise.all(selected.map(async ({ pathname }) => {
    const result = await get(pathname, { access: 'private' });
    if (result?.statusCode !== 200) throw new Error('Registro indisponível');
    return new Response(result.stream).json();
  }));
  return { rows, more: candidates.length > selected.length };
}

module.exports = { authorized, dayFormat, readDay, record };

const { authorized, dayFormat, readDay } = require('../lib/activity.cjs');

module.exports = async function activity(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).end();
  if (!authorized(req, process.env.MOHDERA_ACTIVITY_KEY)) return res.status(401).end();
  const params = new URL(req.url, 'http://localhost').searchParams;
  const day = params.get('date') || dayFormat.format(new Date());
  const after = params.get('after');
  const before = params.get('before');
  const id = /^\d{13}-(?:[a-f\d-]{36}|twitch-[a-f\d]{24})$/;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (after && !id.test(after)) ||
      (before && !id.test(before)) || (after && before)) return res.status(400).end();
  try {
    return res.status(200).json({ date: day, ...await readDay(day, after, before) });
  } catch {
    return res.status(503).json({ error: 'Histórico indisponível no momento.' });
  }
};

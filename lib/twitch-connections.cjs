const { database, schema } = require('./supabase.cjs');

async function saveConnection(role, connection) {
  await database().query(
    `insert into ${schema}.twitch_connections (role, account) values ($1, $2)
     on conflict (role) do update set account = excluded.account`, [role, connection]);
}

async function connections() {
  const { rows } = await database().query(`select role, account from ${schema}.twitch_connections`);
  const accounts = Object.fromEntries(rows.map(row => [row.role, row.account.userId]));
  if (!accounts.bot || !accounts.channel) return null;
  return { user_id: accounts.bot, broadcaster_user_id: accounts.channel };
}

module.exports = { connections, saveConnection };

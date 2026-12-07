const { randomBytes } = require('node:crypto');
const { equal } = require('../lib/ritual.cjs');
const { cookie, readCookie, isOperator } = require('./ritual.js').operatorAccess;

const origin = 'https://mohdera.vercel.app';
const path = '/api/twitch-oauth';
const callback = origin + path;
const clientId = 'lrdupdjq3yt9y1utr5nycgs02hvdjd';
const stateCookie = '__Host-mohdera-twitch-oauth';
const accounts = {
  bot: { login: 'mohdera', label: '@Mohdera', scopes: ['user:read:chat', 'user:write:chat', 'user:bot'] },
  channel: { login: 'oquasi', label: '@oQuasi', scopes: ['channel:bot'] },
};

function page(res, status, message, form = '') {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.status(status).end(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Twitch · Mohdera</title><main><h1>Twitch · Mohdera</h1><p>${message}</p>${form}<p><a href="${path}">Voltar à conexão</a> · <a href="/oquasi">Terminal oQuasi</a></p></main></html>`);
}

module.exports = async function twitchOAuth(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  const env = process.env;
  const secret = env.MOHDERA_RITUAL_SECRET;
  if (!secret || !env.TWITCH_CLIENT_SECRET) return page(res, 503, 'A conexão com a Twitch ainda está em configuração.');
  const params = new URL(req.url, origin).searchParams;
  if (!isOperator(req, secret)) return page(res, 403, 'Entre pelo terminal oQuasi com o seu GitHub e volte a esta página.');
  if (req.method === 'GET' && params.get('check') === 'app') {
    try {
      const response = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({ client_id: clientId, client_secret: env.TWITCH_CLIENT_SECRET, grant_type: 'client_credentials' }),
        signal: AbortSignal.timeout(6000),
      });
      if (response.ok) return page(res, 200, 'A Twitch aceitou a credencial do aplicativo.');
      return page(res, 502, 'A Twitch recusou a credencial do aplicativo (HTTP ' + response.status + ').');
    } catch {
      return page(res, 503, 'A Twitch não respondeu ao teste da credencial.');
    }
  }
  if (req.method === 'POST') {
    const role = params.get('role');
    if (req.headers.origin !== origin || !Object.hasOwn(accounts, role)) return page(res, 403, 'Pedido de autorização inválido.');
    const state = randomBytes(24).toString('base64url');
    cookie(res, stateCookie, { state, role }, 300, secret);
    const query = new URLSearchParams({ client_id: clientId, redirect_uri: callback,
      response_type: 'code', force_verify: 'true', state, scope: accounts[role].scopes.join(' ') });
    res.setHeader('Location', 'https://id.twitch.tv/oauth2/authorize?' + query);
    return res.status(303).end();
  }
  if (req.method !== 'GET') return res.status(405).end();
  if (!params.has('code') && !params.has('error')) {
    return page(res, 200, 'Autorize uma conta por vez. Confira a conta na tela da Twitch antes de aprovar.', 
      '<form method="post" action="?role=channel"><button>Conectar @oQuasi</button></form>' +
      '<form method="post" action="?role=bot"><button>Conectar @Mohdera</button></form>');
  }
  const saved = readCookie(req, stateCookie, secret);
  cookie(res, stateCookie, {}, 0, secret);
  if (!saved || !Object.hasOwn(accounts, saved.role) || !equal(saved.state, params.get('state'))) {
    return page(res, 403, 'A autorização expirou ou não pertence a esta janela. Comece novamente.');
  }
  if (params.has('error')) return page(res, 403, 'A Twitch não concedeu a autorização.');
  const account = accounts[saved.role];
  try {
    const tokenResponse = await fetch('https://id.twitch.tv/oauth2/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: clientId, client_secret: env.TWITCH_CLIENT_SECRET,
        code: params.get('code'), grant_type: 'authorization_code', redirect_uri: callback }),
      signal: AbortSignal.timeout(6000),
    });
    if (!tokenResponse.ok) return page(res, 502, 'A Twitch não confirmou o código. Inicie novamente a conexão.');
    const token = (await tokenResponse.json()).access_token;
    if (!token) return page(res, 502, 'A Twitch não retornou uma credencial válida.');
    const response = await fetch('https://id.twitch.tv/oauth2/validate', {
      headers: { Authorization: 'OAuth ' + token }, signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return page(res, 502, 'Não foi possível validar a conta na Twitch.');
    const verified = await response.json();
    if (verified.client_id !== clientId || verified.login?.toLowerCase() !== account.login ||
        !/^\d+$/.test(verified.user_id) || !Array.isArray(verified.scopes) ||
        !account.scopes.every(scope => verified.scopes.includes(scope))) {
      return page(res, 403, 'Use a conta ' + account.label + ' e conceda as permissões solicitadas.');
    }
    const blob = await import('@vercel/blob');
    await blob.put('twitch/connections/' + saved.role + '.json', JSON.stringify({
      userId: verified.user_id, login: account.login, authorizedAt: new Date().toISOString(),
    }), { access: 'private', contentType: 'application/json', allowOverwrite: true });
    return page(res, 200, account.label + ' concedeu as permissões ao Mohdera.');
  } catch {
    return page(res, 503, 'A conexão não pôde ser registrada. Tente novamente.');
  }
};

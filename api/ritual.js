const { randomBytes, createHash } = require('node:crypto');
const { digest, equal, validCodexSignature } = require('../lib/ritual.cjs');
const { act, checkPin } = require('../lib/ritual-store.cjs');

const origin = 'https://mohdera.vercel.app';
const callback = origin + '/api/ritual?action=callback';
const ownerId = 8389736;
const oauthCookie = '__Host-mohdera-oauth';
const operatorCookie = '__Host-mohdera-operator';

function cookie(res, name, data, ttl, secret) {
  const payload = Buffer.from(JSON.stringify({ ...data, expires: Date.now() + ttl * 1000 })).toString('base64url');
  const value = payload + '.' + digest(secret, name, payload);
  res.appendHeader('Set-Cookie', name + '=' + value + '; Max-Age=' + ttl + '; Path=/; Secure; HttpOnly; SameSite=Lax');
}

function readCookie(req, name, secret) {
  const raw = (req.headers.cookie ?? '').split(/;\s*/).find(part => part.startsWith(name + '='));
  if (!raw) return;
  const [payload, signature] = raw.slice(name.length + 1).split('.');
  if (!equal(signature, digest(secret, name, payload))) return;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data.expires > Date.now()) return data;
  } catch {}
}

function redirect(res, location) {
  res.setHeader('Location', location);
  return res.status(303).end();
}

function authorize(res, clientId, secret) {
  const state = randomBytes(24).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const params = new URLSearchParams({
    client_id: clientId, redirect_uri: callback, state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  cookie(res, oauthCookie, { state, verifier }, 300, secret);
  return redirect(res, 'https://github.com/login/oauth/authorize?' + params);
}

async function confirmGitHub(req, res, params, env, secret) {
  const saved = readCookie(req, oauthCookie, secret);
  cookie(res, oauthCookie, {}, 0, secret);
  const code = params.get('code');
  if (!saved || !code || !equal(saved.state, params.get('state'))) return res.status(403).end();
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.MOHDERA_GITHUB_CLIENT_ID, client_secret: env.MOHDERA_GITHUB_CLIENT_SECRET,
      code, redirect_uri: callback, code_verifier: saved.verifier,
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!tokenResponse.ok) return res.status(403).end();
  const { access_token } = await tokenResponse.json();
  if (!access_token) return res.status(403).end();
  const response = await fetch('https://api.github.com/user', {
    headers: { Authorization: 'Bearer ' + access_token, Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok || (await response.json()).id !== ownerId) return res.status(403).end();
  cookie(res, operatorCookie, { id: ownerId, pin: false }, 300, secret);
  return redirect(res, '/oquasi');
}

const publicActions = new Set(['open', 'answer']);
const operatorActions = new Set(['pin', 'approve', 'reject', 'revoke-discord']);
const loginActions = new Set(['login', 'callback']);

module.exports = async function ritual(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const params = new URL(req.url, origin).searchParams;
  const action = params.get('action');
  const env = process.env;
  const secret = env.MOHDERA_RITUAL_SECRET;
  const oauthReady = Boolean(env.MOHDERA_GITHUB_CLIENT_ID && env.MOHDERA_GITHUB_CLIENT_SECRET && env.MOHDERA_PIN_DIGEST);

  if (!secret || (loginActions.has(action) && !oauthReady)) {
    return res.status(503).json({ message: 'A autorização do operador ainda está em configuração.' });
  }

  try {
    if (req.method === 'GET' && action === 'login') return authorize(res, env.MOHDERA_GITHUB_CLIENT_ID, secret);
    if (req.method === 'GET' && action === 'callback') return await confirmGitHub(req, res, params, env, secret);

    const operator = readCookie(req, operatorCookie, secret);
    if (req.method === 'GET' && action === 'operator') {
      if (!operator?.pin) return res.status(200).json({ github: !!operator, pin: false, oauthReady });
      const result = await act({ action: 'peek' }, secret);
      return res.status(200).json({ github: true, pin: true, oauthReady, ...result.data });
    }
    if (req.method !== 'POST') return res.status(405).end();
    if (!publicActions.has(action) && !operatorActions.has(action)) return res.status(404).end();
    if (operatorActions.has(action) && (req.headers.origin !== origin || operator?.id !== ownerId)) {
      return res.status(403).json({ message: 'Entre pela página do oQuasi.' });
    }

    const { reference, code, signature, discordOpen } = req.body ?? {};
    if (action === 'pin') {
      if (operator.pin) return res.status(200).json({ message: 'Acesso confirmado.' });
      const valid = typeof code === 'string' && /^\d{6}$/.test(code) &&
        equal(digest(secret, 'pin', code), env.MOHDERA_PIN_DIGEST);
      const result = await checkPin(valid);
      if (result.status !== 200) return res.status(result.status).json({ message: 'PIN inválido ou aguarde para tentar de novo.' });
      await act({ action: 'started' }, secret);
      cookie(res, operatorCookie, { id: ownerId, pin: true }, 900, secret);
      return res.status(200).json({ message: 'Acesso confirmado.' });
    }

    if (operatorActions.has(action) && !operator?.pin) {
      return res.status(403).json({ message: 'Confirme o PIN antes de autorizar.' });
    }
    if (!['open','revoke-discord'].includes(action) && (typeof reference !== 'string' || !/^\d{4}-[A-F0-9]{6}$/.test(reference))) {
      return res.status(400).json({ message: 'Informe a referência do pedido.' });
    }
    if (['approve', 'answer'].includes(action) && (typeof code !== 'string' || !/^\d{6}$/.test(code))) {
      return res.status(400).json({ message: 'O código precisa ter seis dígitos.' });
    }
    let codexVerified = false;
    if (action === 'answer' && signature !== undefined) {
      codexVerified = validCodexSignature(env.MOHDERA_CODEX_TEST_PUBLIC_KEY, ['mohdera-codex-test-v1', reference, code], signature);
      if (!codexVerified) return res.status(403).json({ message: 'Identidade de teste do Codex não confirmada.' });
    }
    let signedOpening;
    if (action === 'open' && discordOpen !== undefined) {
      const { nonce, at, scope, signature: proof } = discordOpen ?? {};
      if (typeof nonce !== 'string' || !/^[a-f0-9-]{36}$/.test(nonce) || !Number.isSafeInteger(at) ||
          Math.abs(Date.now() - at) > 60_000 ||
          (scope !== undefined && scope !== 'live') ||
          !validCodexSignature(env.MOHDERA_CODEX_TEST_PUBLIC_KEY,
            [scope === 'live' ? 'mohdera-live-open-v1' : 'mohdera-discord-open-v1', nonce, at], proof)) {
        return res.status(403).json({ message: 'Pedido do Discord sem assinatura válida.' });
      }
      signedOpening = { nonce, at, ...(scope === 'live' && { scope }) };
    }
    const result = await act({ action, reference, code, codexVerified, discordOpen: signedOpening }, secret);
    return res.status(result.status).json(result.data);
  } catch (error) {
    console.error('A operação do ritual não concluiu', { action, errorType: error?.constructor?.name, detail: String(error?.message ?? '').replace(/https?:\S+|[A-Za-z0-9_-]{24,}/g, '[redigido]').slice(0, 180) });
    return res.status(503).json({ message: 'Não foi possível confirmar esta etapa. Tente novamente.' });
  }
};

module.exports.operatorAccess = {
  cookie,
  readCookie,
  isOperator: (req, secret) => readCookie(req, operatorCookie, secret)?.id === ownerId,
};

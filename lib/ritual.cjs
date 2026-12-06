const { randomBytes, randomUUID, createHmac, timingSafeEqual, createPublicKey, verify } = require('node:crypto');

const clock = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const messages = {
  requested: 'Uma nova entidade solicita vestir o Mohdera!',
  started: 'oQuasi iniciou a autorização de um novo cérebro para o Mohdera.',
  approved: 'A Charada foi dada...',
  solved: 'A Charada foi resolvida. A ante-sala está aberta.',
  expired: 'O pedido expirou.',
  rejected: 'O pedido foi recusado.',
  locked: 'O pedido atingiu o limite de tentativas.',
};

function digest(secret, purpose, value) {
  return createHmac('sha256', secret).update(JSON.stringify([purpose, value])).digest('hex');
}

function equal(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function validCodexProof(publicKey, reference, code, signature) {
  if (typeof publicKey !== 'string' || !publicKey ||
      typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ed25519') return false;
    const challenge = JSON.stringify(['mohdera-codex-test-v1', reference, code]);
    return verify(null, Buffer.from(challenge), key, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

function transition(state, input, now, secret) {
  let active = state.active;
  let outcome = state.outcome;
  const events = [];
  function log(type, reference) {
    events.push({
      id: String(now) + '-' + randomUUID(), at: new Date(now).toISOString(),
      platform: 'mohdera', source: 'ritual', action: messages[type], text: reference,
    });
  }
  if (active && active.expiresAt <= now) {
    log('expired', active.reference);
    active = null;
  }

  const finish = (status, data) => ({
    state: { ...state, active, outcome, outbox: [...state.outbox, ...events] },
    changes: active !== state.active || events.length > 0,
    status, data,
  });

  if (input.action === 'open') {
    if (active) return finish(409, { message: 'Há uma Charada em andamento.' });
    const reference = clock.format(now).replace(':', '') + '-' + randomBytes(3).toString('hex').toUpperCase();
    active = { reference, expiresAt: now + 10 * 60_000, status: 'pending', attempts: 0 };
    log('requested', reference);
    return finish(201, { message: 'Leve a referência ao oQuasi.', reference, expiresAt: active.expiresAt });
  }
  if (input.action === 'peek') {
    const request = active && { reference: active.reference, expiresAt: active.expiresAt, status: active.status };
    return finish(200, { request, outcome });
  }
  if (input.action === 'started') {
    log('started', active?.reference);
    return finish(200, { message: 'Acesso confirmado.' });
  }
  if (!active || input.reference !== active.reference) {
    return finish(404, { message: 'Pedido indisponível. Confira a referência ou abra outro pedido.' });
  }
  if (input.action === 'reject') {
    log('rejected', active.reference);
    outcome = { reference: active.reference, status: active.status === 'approved' ? 'aborted' : 'rejected', at: now };
    active = null;
    return finish(200, { message: 'Pedido recusado.', outcome });
  }
  if (input.action === 'approve') {
    if (active.status !== 'pending') return finish(409, { message: 'A Charada já foi dada.' });
    active = {
      ...active, status: 'approved', expiresAt: now + 3 * 60_000,
      code: digest(secret, 'charada', [active.reference, input.code]),
    };
    log('approved', active.reference);
    return finish(200, { message: messages.approved, expiresAt: active.expiresAt });
  }
  if (active.status !== 'approved') return finish(409, { message: 'A Charada ainda não foi dada.' });
  if (!equal(active.code, digest(secret, 'charada', [active.reference, input.code]))) {
    const attempts = active.attempts + 1;
    if (attempts >= 3) {
      log('locked', active.reference);
      active = null;
    } else {
      active = { ...active, attempts };
    }
    return finish(403, { message: attempts >= 3 ? messages.locked : 'Resposta incorreta.' });
  }
  log('solved', active.reference);
  outcome = { reference: active.reference, status: 'solved', at: now };
  let session;
  if (input.codexVerified === true) {
    session = { id: randomUUID(), identity: 'Codex', authorizedBy: 'oQuasi', mode: 'test' };
    events.push({
      id: String(now) + '-' + randomUUID(), at: new Date(now).toISOString(),
      platform: 'mohdera', source: 'session', sessionId: session.id, sequence: 0,
      action: 'Sessão de teste iniciada · IA: Codex · Autorizado por: oQuasi',
    });
  }
  active = null;
  return finish(200, {
    message: messages.solved, anteroom: true,
    ...(session && { session }),
    instructions: 'O teste da Charada termina aqui. A abertura de sessão e a publicação no chat ainda aguardam integração.',
  });
}

module.exports = { digest, equal, transition, validCodexProof };

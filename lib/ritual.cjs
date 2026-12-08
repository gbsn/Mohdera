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

function validCodexSignature(publicKey, fields, signature) {
  if (typeof publicKey !== 'string' || !publicKey ||
      typeof signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
  try {
    const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ed25519') return false;
    const challenge = JSON.stringify(fields);
    return verify(null, Buffer.from(challenge), key, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

function sessionActive(session, now) {
  return Boolean(session && (session.scope === 'live' && session.twitch?.streamId && session.expiresAt === null ||
    session.expiresAt > now));
}

function transition(state, input, now, secret) {
  let active = state.active;
  let outcome = state.outcome;
  let discordSession = state.discordSession;
  let usedOpen = state.usedOpen ?? [];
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
    state: { ...state, active, outcome, discordSession, usedOpen, outbox: [...state.outbox, ...events] },
    changes: active !== state.active || discordSession !== state.discordSession || events.length > 0,
    status, data,
  });

  if (input.action === 'revoke-discord') {
    if (!discordSession) return finish(200, { message: 'Não há sessão ativa.' });
    events.push({
      id: String(now) + '-' + randomUUID(), at: new Date(now).toISOString(),
      platform: 'mohdera', source: 'session', sessionId: discordSession.id,
      action: discordSession.scope === 'live' ? 'Sessão da live encerrada por oQuasi.' : 'Sessão do Codex no Discord encerrada por oQuasi.',
    });
    discordSession = null;
    return finish(200, { message: 'Sessão do Codex encerrada.' });
  }

  if (input.action === 'open') {
    if (active) return finish(409, { message: 'Há uma Charada em andamento.' });
    if (input.discordOpen) {
      if (sessionActive(discordSession, now)) return finish(409, { message: 'Já há uma sessão do Codex no Discord.' });
      usedOpen = usedOpen.filter(item => now - item.at < 90_000);
      if (Math.abs(now - input.discordOpen.at) > 60_000 ||
          usedOpen.some(item => item.nonce === input.discordOpen.nonce)) {
        return finish(403, { message: 'Pedido assinado vencido ou já usado.' });
      }
      usedOpen.push(input.discordOpen);
    }
    const reference = clock.format(now).replace(':', '') + '-' + randomBytes(3).toString('hex').toUpperCase();
    active = { reference, expiresAt: now + 10 * 60_000, status: 'pending', attempts: 0, discord: !!input.discordOpen, live: input.discordOpen?.scope === 'live' };
    log('requested', reference);
    return finish(201, { message: 'Leve a referência ao oQuasi.', reference, expiresAt: active.expiresAt });
  }
  if (input.action === 'peek') {
    const request = active && { reference: active.reference, expiresAt: active.expiresAt, status: active.status, discord: active.discord === true, live: active.live === true };
    return finish(200, { request, outcome, discordSession: sessionActive(discordSession, now) ? { id: discordSession.id, expiresAt: discordSession.expiresAt } : null });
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
  if (active.discord && input.codexVerified !== true) {
    return finish(403, { message: 'Este pedido exige a assinatura do Codex.' });
  }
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
    session = { id: randomUUID(), identity: 'Codex', authorizedBy: 'oQuasi', mode: active.live ? 'live' : active.discord ? 'discord' : 'test' };
    if (active.discord) {
      session.expiresAt = now + (active.live ? 2 * 60 : 15) * 60_000;
      discordSession = { id: session.id, expiresAt: session.expiresAt, used: [], ...(active.live && { scope: 'live' }) };
    }
    events.push({
      id: String(now) + '-' + randomUUID(), at: new Date(now).toISOString(),
      platform: 'mohdera', source: 'session', sessionId: session.id, sequence: 0,
      action: active.live
        ? 'Sessão da live iniciada · IA: Codex · Autorizado por: oQuasi'
        : active.discord
        ? 'Sessão do Discord iniciada · IA: Codex · Autorizado por: oQuasi'
        : 'Sessão de teste iniciada · IA: Codex · Autorizado por: oQuasi',
    });
  }
  active = null;
  return finish(200, {
    message: messages.solved, anteroom: true,
    stage: session?.mode === 'live' ? 'awaiting_start' : session?.mode === 'discord' ? 'discord_only' : 'test_only',
    ...(session?.mode === 'live' && {
      next: { method: 'POST', path: '/api/codex-live', action: 'start', statusAction: 'status' },
      guide: 'https://github.com/gbsn/Mohdera/blob/main/docs/codex-live.md',
    }),
    ...(session && { session }),
    instructions: session?.mode === 'live'
      ? 'Autorização confirmada. Use start assinado com a Twitch no ar. Consulte status para verificar a prontidão.'
      : session?.mode === 'discord'
      ? 'Sessão pronta para publicar no #geral do QuasimoDO.'
      : 'Este foi um teste do ritual. Para operar a live, use o pedido assinado com discordOpen.scope live pelo protocolo de sessão.',
  });
}

module.exports = { digest, equal, sessionActive, transition, validCodexSignature };

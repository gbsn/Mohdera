const $ = id => document.getElementById(id);
const statusLine = $('status');
const answer = $('answer');
const approve = $('approve');

async function api(action, data) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
  try {
    const response = await fetch('/api/ritual?action=' + action, options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Não foi possível concluir.');
    return result;
  } catch (error) {
    statusLine.textContent = error.message;
  }
}

function bind(form, action, done) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button[type=submit]') ?? form.querySelector('button');
    button.disabled = true;
    const result = await api(action, Object.fromEntries(new FormData(form)));
    button.disabled = false;
    if (result) {
      statusLine.textContent = result.message;
      done?.(result);
    }
  });
}

function connectCopy(field, button, pattern, label) {
  const sync = () => { button.disabled = !pattern.test(field.value); };
  field.addEventListener('input', sync);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      statusLine.textContent = label + ': copiado.';
    } catch {
      field.focus();
      field.select();
      statusLine.textContent = 'Pressione Ctrl+C para copiar.';
    }
  });
  return sync;
}

if (answer) {
  const stage = $('vestir-ritual');
  const knock = $('open');
  const reference = answer.elements.reference;
  const code = answer.elements.code;
  const showAnswer = $('show-answer');
  const again = $('restart');
  const syncCopy = connectCopy(reference, $('copy-reference'),
    /^\d{4}-[A-F0-9]{6}$/, 'Referência');
  let requestTimer;
  const savedRequest = 'mohdera-vestir-request';

  function remember(request) {
    try {
      if (request) sessionStorage.setItem(savedRequest, JSON.stringify(request));
      else sessionStorage.removeItem(savedRequest);
    } catch {}
  }

  function showThreshold(request) {
    remember(request);
    stage.dataset.scene = 'threshold';
    $('entrance').hidden = true;
    $('threshold').hidden = false;
    reference.value = request.reference;
    syncCopy();
    $('threshold-title').focus({ preventScroll: true });
    clearTimeout(requestTimer);
    requestTimer = setTimeout(() => {
      statusLine.textContent = 'O prazo inicial terminou. Consulte o oQuasi ou volte à porta.';
    }, Math.max(0, request.expiresAt - Date.now()));
  }

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  setTimeout(() => { knock.hidden = false; }, motion.matches ? 0 : 6000);

  try {
    const previous = JSON.parse(sessionStorage.getItem(savedRequest));
    if (previous && typeof previous.reference === 'string' && Number.isFinite(previous.expiresAt)
        && previous.expiresAt + 3 * 60_000 > Date.now()) showThreshold(previous);
    else remember();
  } catch {}

  knock.addEventListener('click', async () => {
    knock.disabled = true;
    const result = await api('open', {});
    knock.disabled = false;
    if (result) {
      statusLine.textContent = '';
      showThreshold(result);
    }
  });
  showAnswer.addEventListener('click', () => {
    showAnswer.hidden = true;
    $('answer-step').hidden = false;
    code.disabled = false;
    code.focus({ preventScroll: true });
  });
  again.addEventListener('click', () => { remember(); location.reload(); });
  bind(answer, 'answer', result => {
    if (!result.anteroom) return;
    clearTimeout(requestTimer);
    remember();
    answer.reset();
    syncCopy();
    statusLine.textContent = '';
    $('threshold').hidden = true;
    $('anteroom').hidden = false;
    stage.dataset.scene = 'control';
    $('room-title').focus({ preventScroll: true });
  });
}

if (approve) {
  const pin = $('pin');
  const terminal = approve.closest('.terminal');
  const title = $('operator-title');
  const code = approve.elements.code;
  const syncCopy = connectCopy(code, $('copy-code'), /^\d{6}$/, 'Código da Charada');
  const reject = $('reject');
  const endDiscordSession = $('end-discord-session');
  const recordLink = terminal.querySelector('.terminal-return');
  let polling;
  let operatorReady = false;
  let revision = 0;
  const viewedResult = 'mohdera-operator-viewed-result';
  const watchingKey = 'mohdera-operator-watching';
  const readState = key => {
    try { return sessionStorage.getItem(key); } catch { return null; }
  };
  const writeState = (key, value) => {
    try {
      if (value) sessionStorage.setItem(key, value);
      else sessionStorage.removeItem(key);
    } catch {}
  };
  let trackedReference = readState(watchingKey);
  let seenReference = readState(viewedResult);

  function renderRequest(request) {
    const approved = request?.status === 'approved';
    const wasApproved = terminal.hasAttribute('data-approved');
    if (approved) {
      trackedReference = request.reference;
      writeState(watchingKey, trackedReference);
    }
    terminal.toggleAttribute('data-approved', approved);
    title.textContent = approved ? 'Entrada Autorizada!' : 'Seja Bem Vindo oQuasi!';
    $('pending-reference').hidden = approved;
    $('approved-reference').hidden = !approved;
    $('abort-label').hidden = !approved;
    $('current-request').hidden = !approved;
    recordLink.textContent = approved ? 'Acessar Registro' : 'Ver registro';
    reject.textContent = approved ? 'Abortar' : 'Recusar';
    approve.hidden = !request;
    const scope = $('discord-scope');
    scope.textContent = request?.live
      ? 'Autoriza o Codex a ler e publicar no chat do oQuasi na Twitch e no #geral do QuasimoDO durante esta transmissão, até ela terminar ou você encerrar a sessão. O Codex pode levar conversas entre os chats.'
      : 'Autoriza o Codex a publicar no #geral do QuasimoDO por até 15 minutos.';
    scope.hidden = !request?.discord || approved;
    if (!request || approve.elements.reference.value !== request.reference) code.value = '';
    if (request) {
      approve.elements.reference.value = request.reference;
      $('authorized-number').textContent = request.reference;
      $('current-number').textContent = request.reference;
    }
    code.readOnly = approved;
    approve.querySelector('button[type=submit]').hidden = approved;
    syncCopy();
    return wasApproved && !request;
  }

  function schedulePoll() {
    clearTimeout(polling);
    if (operatorReady && $('operator-result').hidden) polling = setTimeout(operator, 5000);
  }

  function showOutcome({ reference, status: result }) {
    const panel = $('operator-result');
    const content = $('operator-content');
    const headline = $('result-title');
    const solved = result === 'solved';
    clearTimeout(polling);
    revision++;
    renderRequest(null);
    content.hidden = true;
    panel.dataset.result = result;
    panel.hidden = false;
    if (result === 'rejected') {
      const marker = document.createElement('span');
      marker.className = 'rejected-marker';
      marker.textContent = 'RECUSADO!';
      headline.replaceChildren(marker, ' Mohdera não terá um novo Cerebro.');
    } else {
      headline.textContent = solved
        ? 'O Mohdera tem um novo Cerebro!'
        : 'ABORTADO! Mohdera não terá um novo Cerebro.';
    }
    headline.focus();
    setTimeout(() => {
      seenReference = reference;
      writeState(viewedResult, reference);
      if (trackedReference === reference) {
        trackedReference = null;
        writeState(watchingKey, null);
      }
      panel.hidden = true;
      headline.textContent = '';
      content.hidden = false;
      operator();
    }, solved ? 15000 : 3000);
  }

  async function operator() {
    const current = ++revision;
    const result = await api('operator');
    if (current !== revision) return;
    if (!result) { schedulePoll(); return; }
    operatorReady = Boolean(result.pin);
    endDiscordSession.hidden = !result.discordSession;
    const outcome = result.outcome;
    const recent = Number.isFinite(outcome?.at) && Date.now() - outcome.at < 5 * 60_000;
    if (result.pin && outcome && ['aborted', 'rejected', 'solved'].includes(outcome.status)
        && outcome.reference !== seenReference
        && (outcome.reference === trackedReference || (!result.request && recent))) {
      showOutcome(outcome);
      return;
    }
    const login = $('login');
    const showLogin = !result.github && result.oauthReady;
    if (showLogin && login.hidden) {
      login.style.setProperty('--elapsed', (document.timeline.currentTime ?? 0) + 'ms');
    }
    login.hidden = !showLogin;
    pin.hidden = !result.github || result.pin;
    const closed = renderRequest(result.request);
    statusLine.textContent = !result.oauthReady ? 'O login do GitHub ainda está em configuração.'
      : result.request?.status === 'approved' ? ''
      : result.request ? 'Pedido ' + result.request.reference + ' · aguardando oQuasi'
      : closed && result.pin ? 'Pedido encerrado.'
      : result.pin ? 'Nenhum pedido aberto.' : result.github ? 'Confirme seu PIN.' : '';
    schedulePoll();
  }

  pin.elements.code.required = true;
  code.required = true;
  bind(pin, 'pin', () => { pin.reset(); operator(); });
  bind(approve, 'approve', () => {
    revision++;
    renderRequest({ reference: approve.elements.reference.value, status: 'approved' });
    statusLine.textContent = '';
    title.setAttribute('tabindex', '-1');
    title.focus();
    schedulePoll();
  });
  reject.addEventListener('click', async () => {
    revision++;
    clearTimeout(polling);
    reject.disabled = true;
    const reference = approve.elements.reference.value;
    const result = await api('reject', { reference });
    reject.disabled = false;
    if (result?.outcome?.reference === reference && ['aborted', 'rejected'].includes(result.outcome.status)) {
      showOutcome(result.outcome);
    } else if (result) operator();
    else schedulePoll();
  });
  endDiscordSession.addEventListener('click', async () => {
    revision++;
    clearTimeout(polling);
    endDiscordSession.disabled = true;
    const result = await api('revoke-discord', {});
    endDiscordSession.disabled = false;
    if (result) operator();
    else schedulePoll();
  });
  operator();
}

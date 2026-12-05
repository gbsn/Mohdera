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
    const button = form.querySelector('button');
    button.disabled = true;
    const result = await api(action, Object.fromEntries(new FormData(form)));
    button.disabled = false;
    if (result) {
      statusLine.textContent = result.message;
      done?.(result);
    }
  });
}

if (answer) {
  $('open').addEventListener('click', async () => {
    $('open').disabled = true;
    const result = await api('open', {});
    $('open').disabled = false;
    if (result) {
      answer.elements.reference.value = result.reference;
      statusLine.textContent = result.message + ' ' + result.reference;
    }
  });
  bind(answer, 'answer', () => {
    $('anteroom').hidden = false;
    answer.reset();
  });
}

if (approve) {
  const pin = $('pin');
  const refresh = $('refresh');
  async function operator() {
    const result = await api('operator');
    if (!result) return;
    $('login').hidden = result.github || !result.oauthReady;
    pin.hidden = !result.github || result.pin;
    refresh.hidden = !result.pin;
    approve.hidden = !result.request;
    if (result.request) {
      approve.elements.reference.value = result.request.reference;
      approve.elements.code.disabled = result.request.status !== 'pending';
      approve.querySelector('button').hidden = result.request.status !== 'pending';
    }
    statusLine.textContent = !result.oauthReady ? 'O login do GitHub ainda está em configuração.'
      : result.request ? 'Pedido ' + result.request.reference + ' · ' +
        (result.request.status === 'pending' ? 'aguardando oQuasi' : 'Charada dada')
      : result.pin ? 'Nenhum pedido aberto.' : result.github ? 'Confirme seu PIN.' : 'Entre com GitHub.';
  }
  pin.elements.code.required = true;
  approve.elements.code.required = true;
  bind(pin, 'pin', () => { pin.reset(); operator(); });
  bind(approve, 'approve', () => { approve.elements.code.value = ''; operator(); });
  $('reject').addEventListener('click', async () => {
    const result = await api('reject', { reference: approve.elements.reference.value });
    if (result) operator();
  });
  refresh.addEventListener('click', operator);
  operator();
}

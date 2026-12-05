const form = document.querySelector('#filters');
const date = document.querySelector('#date');
const key = document.querySelector('#key');
const statusLine = document.querySelector('#status');
const events = document.querySelector('#events');
const older = document.querySelector('#older');
const zone = 'America/Sao_Paulo';
const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit' });
const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, timeStyle:'medium' });
date.value = day.format(new Date());

let session;
let timer;
let controller;
let latest;
let earliest;

function entry(row) {
  const item = document.createElement('li');
  const time = document.createElement('time');
  time.dateTime = row.at;
  time.textContent = clock.format(new Date(row.at));
  const detail = document.createElement('span');
  detail.textContent = ({ discord: 'Discord', twitch: 'Twitch', mohdera: 'Mohdera' }[row.platform] ?? row.platform) + ' · ' + row.action;
  item.append(time, detail);
  if (row.text) {
    const message = document.createElement('div');
    message.textContent = row.text;
    item.append(message);
  }
  return item;
}

async function load(mode) {
  if (!session || controller) return;
  const current = session;
  const request = new AbortController();
  controller = request;
  try {
    const params = new URLSearchParams({ date: current.date });
    if (mode === 'new' && latest) params.set('after', latest);
    if (mode === 'old' && earliest) params.set('before', earliest);
    const response = await fetch('/api/activity?' + params, {
      headers: { Authorization: 'Bearer ' + current.key }, signal: request.signal,
    });
    if (session !== current) return;
    if (response.status === 401) {
      session = undefined;
      statusLine.textContent = 'Chave de leitura inválida ou acesso ainda não configurado.';
      return;
    }
    if (!response.ok) throw new Error('Histórico indisponível');
    const {rows, more} = await response.json();
    if (session !== current) return;
    if (rows.length) {
      const items = rows.map(entry);
      if (mode === 'old') events.append(...items);
      else events.prepend(...items);
      if (mode !== 'old') latest = rows[0].id;
      if (mode === 'old' || !earliest) earliest = rows.at(-1).id;
    }
    if (mode === 'old' || mode === 'start') older.hidden = !more;
    statusLine.textContent = !events.childElementCount ? 'Nenhuma ação registrada nesta data.'
      : current.date === day.format(new Date()) ? 'Atualização automática a cada 5 segundos.' : 'Histórico de ' + current.date + '.';
  } catch (error) {
    if (!request.signal.aborted && session === current) {
      statusLine.textContent = 'Não foi possível atualizar o registro.';
    }
  } finally {
    if (controller === request) controller = undefined;
    if (session === current && current.date === day.format(new Date())) {
      clearTimeout(timer);
      timer = setTimeout(() => load('new'), 5000);
    }
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(timer);
  controller?.abort();
  controller = undefined;
  session = { date: date.value, key: key.value };
  latest = earliest = undefined;
  events.replaceChildren();
  older.hidden = true;
  statusLine.textContent = 'Carregando…';
  load('start');
});
older.addEventListener('click', () => load('old'));

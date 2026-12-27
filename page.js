import { claimPage, confirmPage } from './pages.js';
import { confirmDelivery, load, reset, view } from './store.js';
const q = new URLSearchParams(location.search).get('i'), page = document.body.dataset.page, main = document.querySelector('main');
function put(html) { const d = new DOMParser().parseFromString(html, 'text/html'); document.body.className = d.body.className; document.title = d.title; main.className = d.querySelector('main').className; main.replaceChildren(...d.querySelector('main').childNodes); }
function buyer(error) {
  const s = load(), v = view(s, q); put(confirmPage({ org: s.org, inv: { ...v.inv, buyer_name: v.buyer.name }, confirmation: v.confirmation, today: v.today, error }));
  if (v.confirmation) { const a = document.createElement('a'); a.className = 'btn'; a.href = `app.html#/invoice/${q}`; a.textContent = 'See what the supplier sees'; main.append(a); return; }
  main.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const d = { ...Object.fromEntries(new FormData(e.target)), result: e.submitter?.value || 'ok' }; try { confirmDelivery(load(), q, d); buyer(); scrollTo(0, 0); } catch (x) { buyer(x.message); } });
}
try {
  if (page === 'buyer') buyer();
  if (page === 'pack') { const s = load(), v = view(s, q); put(claimPage(v, s.org, v.today)); main.querySelector('#print').onclick = () => print(); main.querySelector('.noprint a').href = `app.html#/invoice/${q}`; }
  if (page === 'message') { const v = view(load(), q), m = v.messages.at(-1); main.querySelector('.quote').textContent = m.body; const a = main.querySelector('#go'); if (m.stage === 'confirm') a.href = v.link; else { a.href = `app.html#/invoice/${q}`; a.textContent = 'Back to the invoice'; } }
} catch { main.className = 'slip'; main.innerHTML = '<h1>This sample has restarted</h1><p>The sample starts fresh each day.</p><a class="btn" href="app.html">Open the sample</a>'; }
document.querySelector('#reset')?.addEventListener('click', () => { reset(); location.href = 'app.html'; });

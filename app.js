import './store.js';
const $ = (s, r = document) => r.querySelector(s);
const main = $('#main');
let me = null;

// Builds DOM nodes. Text always goes in as text, so user data can never become markup.
function h(tag, attrs = {}, ...kids) {
  const [t, ...cls] = tag.split('.'); const el = document.createElement(t || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}
async function api(method, url, data) {
  const raw = data instanceof Blob;
  const r = await fetch(url, { method, headers: data ? { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } : {}, body: data ? (raw ? data : JSON.stringify(data)) : undefined }).catch(() => { throw new Error('No connection. Check your internet and try again.'); });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401 && me) { me = null; location.hash = '#/login'; } throw new Error(out.error || 'Something went wrong'); }
  return out;
}
const rupees = (p) => '₹' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(p / 100);
const nice = (d) => d ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')) : '';
const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
let toastTimer;
function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 4500); }

const field = (label, name, a = {}, hint) => h('label', {}, label, hint && h('span.muted', {}, hint), h(a.rows ? 'textarea' : 'input', { name, ...a }));
const pick = (label, name, opts, value, hint) => h('label', {}, label, hint && h('span.muted', {}, hint), h('select', { name }, opts.map(([v, t]) => h('option', { value: v, selected: v === value }, t))));
const tick = (label, name, on) => h('label.check', {}, h('input', { type: 'checkbox', name, checked: !!on }), h('span', {}, label));
function form(kids, submit, fn, extra) {
  const err = h('p.error', { role: 'alert', hidden: true }), btn = h('button.btn', { type: 'submit' }, submit);
  return h('form', { onsubmit: async (e) => {
    e.preventDefault(); err.hidden = true; btn.disabled = true;
    const d = Object.fromEntries(new FormData(e.target)); for (const c of e.target.querySelectorAll('[type=checkbox]')) d[c.name] = c.checked;
    try { await fn(d, e.target); } catch (x) { err.textContent = x.message; err.hidden = false; } finally { btn.disabled = false; }
  } }, kids, err, h('div.row', {}, btn, extra));
}
const act = (label, fn, cls = 'btn.ghost') => h('button.' + cls, { type: 'button', onclick: async (e) => { e.target.disabled = true; try { await fn(); } catch (x) { toast(x.message); } finally { e.target.disabled = false; } } }, label);

// ---- views
async function authView(mode) {
  const up = mode === 'signup', invite = up && (await api('GET', '/api/signup')).invite;
  return h('div.narrow', {}, h('div.sheet', {}, h('h1', {}, up ? 'Create your pilot account' : 'Log in'),
    form([invite && field('Invite code', 'code', { required: true, autocomplete: 'off' }), up && field('Business name', 'org', { required: true, autocomplete: 'organization' }), field('Email', 'email', { type: 'email', required: true, autocomplete: 'email' }), field('Password', 'password', { type: 'password', required: true, minlength: up ? 10 : null, autocomplete: up ? 'new-password' : 'current-password' }, up && 'At least 10 characters')],
      up ? 'Create account' : 'Log in', async (d) => { await api('POST', up ? '/api/signup' : '/api/login', d); me = await api('GET', '/api/me'); location.hash = up ? '#/settings' : '#/'; if (!up) render(); })),
    h('p', {}, up ? 'Already have an account? ' : 'New here? ', h('a', { href: up ? '#/login' : '#/signup' }, up ? 'Log in' : 'Create a pilot account')));
}
const statusTag = (i) => i.outstanding <= 0 ? h('span.tag.g', {}, 'Paid') : i.state === 'not_delivered' ? h('span.tag', {}, 'Not delivered') : i.state === 'disputed' ? h('span.tag.p', {}, 'Problem open') : i.late > 0 ? h('span.tag.p', {}, `${days(i.late)} late`) : h('span.tag.y', {}, i.late === 0 ? 'Due today' : `Due in ${days(-i.late)}`);

async function today() {
  const list = await api('GET', '/api/invoices');
  if (!list.length) return h('div.sheet', {}, h('h1', {}, 'Add your first invoice'), h('p', {}, 'Start with one that was delivered recently. You will get a confirmation link to send to the buyer.'), h('div.row', {}, h('a.btn', { href: '#/new' }, 'Add an invoice'), h('a.btn.ghost', { href: '#/import' }, 'Import a CSV')));
  const open = list.filter((i) => i.outstanding > 0), sum = (l) => l.reduce((s, i) => s + i.outstanding, 0);
  const todo = open.filter((i) => i.next.kind !== 'wait').sort((a, b) => (b.next.urgent ? 1 : 0) - (a.next.urgent ? 1 : 0) || b.outstanding - a.outstanding);
  const quiet = open.length - todo.length;
  return [h('div.row.between', {}, h('h1', {}, 'Today'), h('a.btn', { href: '#/new' }, 'Add an invoice')),
    h('div.totals', {}, h('div', {}, 'To be received', h('b', {}, rupees(sum(open)))), h('div.late', {}, 'Overdue', h('b', {}, rupees(sum(open.filter((i) => i.late > 0))))), h('div', {}, 'Delivery not confirmed', h('b', {}, rupees(sum(open.filter((i) => i.confirmed !== 'ok')))))),
    h('h2', {}, todo.length ? `${todo.length} to do` : 'Nothing to do today'),
    h('ul.tasks', {}, todo.map((i) => h('li', {}, h('a' + (i.next.urgent ? '.urgent' : i.next.stage === 'confirm' ? '.ask' : ''), { href: `#/invoice/${i.id}` }, h('span', {}, h('strong', {}, i.next.label), `${i.buyer}, invoice ${i.number}`, i.late > 0 ? `, ${days(i.late)} late` : ''), h('span.n', {}, rupees(i.outstanding)))))),
    quiet > 0 && h('p.muted', {}, `${quiet} other open invoice${quiet > 1 ? 's need' : ' needs'} nothing today.`)];
}
async function invoices() {
  const list = await api('GET', '/api/invoices');
  const body = h('tbody'); const q = h('input', { type: 'search', 'aria-label': 'Search invoices', placeholder: 'Search buyer or number', oninput: fill });
  function fill() { const s = q.value.toLowerCase(), l = list.filter((i) => (i.buyer + ' ' + i.number).toLowerCase().includes(s)); body.replaceChildren(...(l.length ? l.map((i) => h('tr', {}, h('td', {}, h('a', { href: `#/invoice/${i.id}` }, i.number)), h('td', {}, i.buyer), h('td.n', {}, rupees(i.outstanding)), h('td', {}, statusTag(i)), h('td', {}, i.confirmed === 'ok' ? h('span.tag.g', {}, 'Confirmed') : i.confirmed ? h('span.tag.p', {}, 'Problem') : 'Not yet'))) : [h('tr', {}, h('td', { colspan: 5 }, 'No invoices found'))])); }
  fill();
  return [h('div.row.between', {}, h('h1', {}, 'Invoices'), h('div.row', {}, h('a.btn.ghost', { href: '#/import' }, 'Import CSV'), h('a.btn', { href: '#/new' }, 'Add an invoice'))), h('div.sheet', {}, q, h('div.scroll', {}, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Invoice'), h('th', {}, 'Buyer'), h('th.n', {}, 'Outstanding'), h('th', {}, 'Payment'), h('th', {}, 'Delivery'))), body)))];
}
async function invoiceForm(id) {
  const [buyers, v] = await Promise.all([api('GET', '/api/buyers'), id ? api('GET', `/api/invoices/${id}`) : null]);
  const i = v?.inv || {}; const wrap = h('div.sheet');
  const newBuyer = h('fieldset', { hidden: buyers.length > 0 || !!id, disabled: buyers.length > 0 || !!id }, h('legend', {}, 'New buyer'), h('div.grid2', {}, field('Buyer name', 'b_name', { required: true }), field('WhatsApp number', 'b_phone', { inputmode: 'tel' })));
  const sel = pick('Buyer', 'buyer_id', [...buyers.map((b) => [b.id, b.name]), ...(id ? [] : [['', 'Add a new buyer']])], i.buyer_id || buyers[0]?.id || '');
  $('select', sel).addEventListener('change', (e) => { newBuyer.hidden = newBuyer.disabled = e.target.value !== ''; });
  const f = form([sel, newBuyer, h('div.grid2', {}, field('Invoice number', 'number', { required: true, value: i.number }), field('Total amount in rupees', 'amount', { required: true, inputmode: 'decimal', value: i.amount ? i.amount / 100 : '' }, 'Including GST'), field('Invoice date', 'invoice_date', { type: 'date', max: me.today, value: i.invoice_date }), field('Delivery date', 'delivery_date', { type: 'date', max: me.today, value: i.delivery_date }, 'Leave blank if not delivered yet')),
    field('Goods or service', 'description', { value: i.description, maxlength: 300 }, 'The buyer sees this on the confirmation page'), field('Agreed credit days', 'agreed_days', { type: 'number', min: 0, max: 365, value: i.agreed_days }, 'Leave blank if you never agreed any'), tick('These terms are in writing, for example on a purchase order', 'terms_in_writing', i.terms_in_writing)],
    id ? 'Save changes' : 'Add invoice', async (d) => {
      if (!d.buyer_id) d.buyer_id = (await api('POST', '/api/buyers', { name: d.b_name, phone: d.b_phone })).id;
      const r = await api(id ? 'PUT' : 'POST', id ? `/api/invoices/${id}` : '/api/invoices', d); location.hash = `#/invoice/${id || r.id}`;
    }, h('a', { href: id ? `#/invoice/${id}` : '#/invoices' }, 'Cancel'));
  const set = (n, x) => { if (x !== null && x !== undefined) f.elements[n].value = x; };
  if (!id && me.ai) wrap.append(h('label', {}, 'Fill this in from a photo or PDF', h('span.muted', {}, `${me.ai.notice} Check every field before you save.`), h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,application/pdf', onchange: async (e) => {
    const file = e.target.files[0]; if (!file) return; e.target.disabled = true; toast('Reading the invoice. This can take a minute.');
    try {
      const r = await api('POST', '/api/ai/invoice', file); const known = buyers.find((b) => b.name.toLowerCase() === (r.buyer_name || '').toLowerCase());
      const s = $('select', sel); s.value = known ? known.id : ''; s.dispatchEvent(new Event('change')); if (!known) { set('b_name', r.buyer_name); set('b_phone', r.buyer_phone); }
      set('number', r.number); set('amount', r.amount_rupees); set('invoice_date', r.invoice_date); set('delivery_date', r.delivery_date); set('description', r.description); set('agreed_days', r.agreed_days);
      toast(r.unsure.length ? `Please check: ${r.unsure.join(', ').replaceAll('_', ' ')}` : 'Filled in. Please check every field.');
    } catch (x) { toast(x.message); } finally { e.target.disabled = false; }
  } })));
  wrap.append(f); return [h('h1', {}, id ? `Edit invoice ${i.number}` : 'Add an invoice'), wrap];
}
function composer(v, stage, reload) {
  const box = h('textarea', { rows: 8, 'aria-label': 'Message' }); let asked = 0; const st = h('select', { 'aria-label': 'Type of message', onchange: load }, [['confirm', 'Ask to confirm delivery'], ['heads_up', 'Friendly heads-up'], ['nudge', 'Gentle reminder'], ['firm', 'Ask for a payment date'], ['formal', 'Formal reminder']].map(([k, t]) => h('option', { value: k, selected: k === stage }, t)));
  async function load() { const mine = ++asked; try { const r = await api('GET', `/api/invoices/${v.inv.id}/draft/${st.value}`); if (mine === asked) box.value = r.body; } catch (x) { toast(x.message); } }
  load();
  return [st, box, h('div.row', {}, act(v.buyer.phone ? 'Open in WhatsApp' : 'See the WhatsApp message', async () => {
    const w = window.open('', '_blank'); try { const r = await api('POST', `/api/invoices/${v.inv.id}/messages`, { stage: st.value, body: box.value }); if (w) { w.opener = null; w.location = r.url; } else location.href = r.url; reload(); } catch (x) { w?.close(); throw x; }
  }, 'btn')), h('p.muted', {}, 'In the real app, WhatsApp opens with this text and you press send. The sample sends nothing.')];
}
async function invoice(id) {
  const v = await api('GET', `/api/invoices/${id}`), { inv, buyer, clk, next, confirmation: c } = v, base = `/api/invoices/${id}`, reload = () => render();
  const running = clk.state === 'running', open = v.outstanding > 0;
  const nextBox = h('div.sheet.next', {}, h('h2', {}, next.label),
    next.kind === 'deliver' && h('a.btn', { href: `#/edit/${id}` }, 'Add delivery date'),
    next.kind === 'resolve' && [h('p', {}, inv.objection_text), form([field('Date it was fixed', 'date', { type: 'date', required: true, max: v.today, min: inv.objection_date, value: v.today })], 'Mark as fixed', async (d) => { await api('POST', `${base}/resolve`, d); reload(); })],
    next.kind === 'pack' && h('p', {}, 'Reminders have not worked. Speak to your CA or lawyer before filing, because a claim can affect the relationship. ', h('a', { href: `pack.html?i=${id}` }, 'Open the claim file')),
    running && open && next.kind !== 'pack' && (next.kind === 'message' ? composer(v, next.stage, reload) : h('details', {}, h('summary', {}, 'Send a message anyway'), composer(v, v.next.late > 0 ? 'nudge' : 'heads_up', reload))));
  const docs = h('div.sheet', {}, h('h2', {}, `Proof: ${v.proof.score} of 100`), h('ul.checks', {}, v.proof.items.map((p) => h('li' + (p.ok ? '.ok' : ''), {}, p.label, h('span.muted', {}, p.ok ? ' (done)' : ' (missing)')))),
    v.evidence.map((e) => h('div.row.between', {}, h('a', { href: location.hash }, e.filename), act('Remove', async () => { if (confirm(`Remove ${e.filename}? This cannot be undone.`)) { await api('DELETE', `${base}/evidence/${e.id}`); reload(); } }, 'btn.link'))),
    h('details', { open: !v.evidence.length }, h('summary', {}, 'Add a document'), form([pick('What is it?', 'kind', [['challan', 'Delivery challan or e-way bill'], ['invoice', 'Invoice'], ['order', 'Purchase order or written terms'], ['acceptance', 'Signed receipt from the buyer'], ['other', 'Other']]), field('File', 'file', { type: 'file', required: true, accept: 'image/jpeg,image/png,image/webp,application/pdf' }, 'PDF or photo, up to 8 MB')], 'Upload', async (d) => { await api('POST', `${base}/evidence?kind=${d.kind}&name=${encodeURIComponent(d.file.name)}`, d.file); reload(); })));
  const law = h('div.sheet', {}, h('h2', {}, 'Delayed-payment rules'), v.eligibility.eligible ? (running ? [h('dl.facts', {}, h('dt', {}, 'Last day to pay by law'), h('dd', {}, nice(clk.legalDue)), v.calc && [h('dt', {}, 'Estimated interest so far'), h('dd', {}, rupees(v.calc.total))]), h('p.muted', {}, `Uses 3 × the RBI bank rate you set (${me.org.bank_rate}%). An estimate, not legal advice.`)] : h('p', {}, 'The clock is not running yet.')) : [h('p', {}, 'These rules may not cover this invoice:'), h('ul', {}, v.eligibility.reasons.map((r) => h('li', {}, r)))], h('a', { href: `pack.html?i=${id}` }, 'Open the claim file'));
  const sug = h('div');
  const rf = form([field('What did they say?', 'body', { rows: 3 }), pick('This means', 'kind', [['promise', 'They promised a date'], ['delay', 'They asked for time'], ['says_paid', 'They say it is paid'], ['problem', 'They raised a problem'], ['other', 'Something else']]), field('Promised date', 'promised_on', { type: 'date', min: v.today })], 'Save reply', async (d) => { await api('POST', `${base}/replies`, d); if (d.kind === 'problem' && !inv.objection_date) toast('Saved. If it is about the goods, also record it under "Record a problem".'); reload(); },
    me.ai && act('Read it for me', async () => { const t = rf.elements.body.value.trim(); if (!t) throw new Error('Paste the reply first'); const r = await api('POST', `/api/ai/reply/${id}`, { body: t }); rf.elements.kind.value = r.kind; rf.elements.promised_on.value = r.promised_on || ''; sug.replaceChildren(h('p', {}, r.summary), h('p.muted', {}, 'Suggested reply. Edit before sending:'), h('p.quote', {}, r.suggested_reply)); }));

  if (me.ai) rf.append(h('p.muted', {}, `“Read it for me” uses AI. ${me.ai.notice}`));
  const log = [c && [c.day, `${c.person}${c.role ? ` (${c.role})` : ''} ${c.result === 'ok' ? 'confirmed delivery' : 'reported a problem'}. Received date given: ${nice(c.received_on)}`], ...v.messages.map((m) => [m.day, `You opened a message in WhatsApp:\n${m.body}`]), ...v.replies.map((r) => [r.day, `Reply noted${r.promised_on ? `, payment promised by ${nice(r.promised_on)}` : ''}${r.body ? `:\n${r.body}` : ''}`]), inv.objection_date && [inv.objection_date, `Problem recorded: ${inv.objection_text}`], inv.objection_resolved_date && [inv.objection_resolved_date, 'Problem marked as fixed']].filter(Boolean).sort((a, b) => b[0].localeCompare(a[0]));
  return [h('div.row.between', {}, h('h1', {}, `${buyer.name}, invoice ${inv.number}`), h('a.btn.ghost', { href: `#/edit/${id}` }, 'Edit')),
    v.dateMismatch && h('div.warn', {}, `Your delivery date is ${nice(inv.delivery_date)}, but the buyer entered ${nice(c.received_on)}. Check your challan and correct it if needed.`),
    h('div.two', {}, h('div', {}, nextBox,
      h('div.sheet', {}, h('h2', {}, 'Payments'), v.payments.length ? h('table', {}, h('tbody', {}, v.payments.map((p) => h('tr', {}, h('td', {}, nice(p.paid_on)), h('td', {}, p.ref || ''), h('td.n', {}, rupees(p.amount)), h('td', {}, act('Remove', async () => { if (confirm('Remove this payment record?')) { await api('DELETE', `${base}/payments/${p.id}`); reload(); } }, 'btn.link')))))) : h('p.muted', {}, 'None recorded yet.'),
        open && h('details', {}, h('summary', {}, 'Record a payment'), form([h('div.grid2', {}, field('Amount in rupees', 'amount', { required: true, inputmode: 'decimal', value: v.outstanding / 100 }), field('Date received', 'paid_on', { type: 'date', required: true, max: v.today, value: v.today })), field('Reference (optional)', 'ref', { placeholder: 'UTR or cheque number' })], 'Save payment', async (d) => { await api('POST', `${base}/payments`, d); reload(); }))),
      h('div.sheet', {}, h('h2', {}, 'History'), h('ul.log', {}, log.length ? log.map(([d, t]) => h('li', {}, h('span.muted', {}, nice(d) + '\n'), t)) : h('li.muted', {}, 'Messages, replies and confirmations appear here.')), h('details', {}, h('summary', {}, 'Record a reply from the buyer'), rf, sug), inv.delivery_date && !inv.objection_date && h('details', {}, h('summary', {}, 'Record a problem with the goods'), form([field('Date the buyer told you', 'date', { type: 'date', required: true, min: inv.delivery_date, max: v.today, value: v.today }), field('What is the problem?', 'text', { rows: 2, required: true })], 'Save problem', async (d) => { await api('POST', `${base}/objection`, d); reload(); })))),
    h('div', {}, h('div.sheet', {}, c && h('div.stamp' + (c.result === 'ok' ? '' : '.stamp-bad'), {}, h('b', { lang: 'hi' }, c.result === 'ok' ? 'माल मिला' : 'समस्या दर्ज'), h('span', {}, c.result === 'ok' ? 'Goods received' : 'Problem reported')),
      h('dl.facts', {}, h('dt', {}, 'Outstanding'), h('dd', {}, rupees(v.outstanding)), h('dt', {}, 'Invoice total'), h('dd', {}, rupees(inv.amount)), h('dt', {}, 'Delivered'), h('dd', {}, nice(inv.delivery_date) || 'Not yet'), h('dt', {}, 'Due'), h('dd', {}, nice(clk.friendlyDue) || 'Not set'), h('dt', {}, 'Goods'), h('dd', {}, inv.description || 'Not entered')),
      !c && act('Copy confirmation link', async () => { await navigator.clipboard.writeText(v.link); toast('Link copied'); })), docs, law))];
}
async function buyersView() {
  const list = await api('GET', '/api/buyers');
  const edit = (b = {}) => form([h('div.grid2', {}, field('Name', 'name', { required: true, value: b.name }), field('WhatsApp number', 'phone', { inputmode: 'tel', value: b.phone }), field('GSTIN', 'gstin', { maxlength: 15, value: b.gstin }), pick('Message language', 'lang', [['hinglish', 'Hinglish'], ['hindi', 'Hindi'], ['english', 'English']], b.lang)), tick('Important relationship. Never mention the law or send formal reminders.', 'sensitive', b.sensitive)], b.id ? 'Save' : 'Add buyer', async (d) => { await api(b.id ? 'PUT' : 'POST', b.id ? `/api/buyers/${b.id}` : '/api/buyers', d); toast('Saved'); render(); });
  return [h('h1', {}, 'Buyers'), list.map((b) => h('div.sheet', {}, h('div.row.between', {}, h('h2', {}, b.name), b.sensitive ? h('span.tag', {}, 'Important relationship') : null), h('dl.facts', {}, h('dt', {}, 'Outstanding'), h('dd', {}, rupees(b.outstanding)), h('dt', {}, 'Overdue'), h('dd', {}, rupees(b.overdue)), h('dt', {}, 'Usually pays after'), h('dd', {}, b.avgDays === null ? 'No paid invoices yet' : days(b.avgDays))), h('details', {}, h('summary', {}, 'Edit'), edit(b)))), h('div.sheet', {}, h('details', { open: !list.length }, h('summary', {}, 'Add a buyer'), edit()))];
}
function importView() {
  const out = h('div'); const sample = 'invoice_no,buyer,phone,amount,invoice_date,delivery_date,agreed_days,terms_in_writing,description\nINV-101,Sample Buyer,,"1,20,000",01/12/2026,03/12/2026,30,yes,Steel brackets\n';
  return [h('h1', {}, 'Import invoices'), h('div.sheet', {}, h('p', {}, 'Export your sales register as CSV and rename the columns to match the sample. Dates can be 2026-12-28 or 28/12/2026.'), h('p', {}, h('a', { href: URL.createObjectURL(new Blob([sample], { type: 'text/csv' })), download: 'maalmila-sample.csv' }, 'Download the sample CSV')), form([field('CSV file', 'file', { type: 'file', accept: '.csv,text/csv', required: true })], 'Import', async (d) => { const r = await api('POST', '/api/import', { csv: await d.file.text() }); out.replaceChildren(h('h2', {}, `${r.added} added`), ...(r.errors.length ? [h('div.warn', {}, `${r.errors.length} rows were skipped. Fix them and import again:`, h('ul', {}, r.errors.slice(0, 50).map((e) => h('li', {}, `Row ${e.row}: ${e.error}`))))] : []), h('a', { href: '#/' }, 'Go to Today')); }), out)];
}
function settings() {
  const o = me.org;
  return [h('h1', {}, 'Settings'), h('div.sheet', {}, form([field('Business name', 'name', { required: true, value: o.name }), h('div.grid2', {}, pick('Udyam category', 'category', [['micro', 'Micro'], ['small', 'Small'], ['medium', 'Medium'], ['unregistered', 'Not registered']], o.category), pick('Main activity', 'activity', [['manufacturing', 'Manufacturing'], ['services', 'Services'], ['trading', 'Wholesale or retail trading']], o.activity), field('Udyam number', 'udyam_no', { value: o.udyam_no }), field('Udyam registration date', 'udyam_date', { type: 'date', max: me.today, value: o.udyam_date }), field('RBI bank rate (%)', 'bank_rate', { type: 'number', step: '0.01', min: 0, max: 30, required: true, value: o.bank_rate }, 'Check rbi.org.in when the rate changes'), field('Bank rate as of', 'bank_rate_asof', { type: 'date', required: true, max: me.today, value: o.bank_rate_asof })), field('UPI ID for reminders (optional)', 'upi', { value: o.upi })], 'Save settings', async (d) => { await api('PUT', '/api/org', d); me = await api('GET', '/api/me'); toast('Saved'); }, h('a', { href: '#/' }, 'Go to Today')), h('p.muted', {}, me.ai ? `AI reading is on. ${me.ai.notice}` : 'AI reading is off on this server. Everything else works.'))];
}
async function ownerView() {
  const o = await api('GET', '/api/owner'), t = o.totals, day = (s) => s ? nice(new Date(Date.parse(s) + 198e5).toISOString().slice(0, 10)) : 'Never';
  const card = (a) => {
    const out = h('div', { role: 'status' });
    return h('div.sheet', {}, h('div.row.between', {}, h('h3', {}, a.name), a.owner ? h('span.tag.g', {}, 'Owner') : a.suspended ? h('span.tag.p', {}, 'Paused') : null),
      h('dl.facts', {}, h('dt', {}, 'Email'), h('dd', {}, a.email), h('dt', {}, 'Joined'), h('dd', {}, day(a.created_at)), h('dt', {}, 'Last activity'), h('dd', {}, day(a.last_active)), h('dt', {}, 'Invoices'), h('dd', {}, String(a.invoices)), h('dt', {}, 'Links answered'), h('dd', {}, `${a.answered} of ${a.links}`)),
      !a.owner && h('details', {}, h('summary', {}, `Manage ${a.name}`),
        act(a.suspended ? 'Resume account' : 'Pause account', async () => { if (a.suspended || confirm(`Pause ${a.name}? They will be logged out and cannot log in until you resume it.`)) { await api('POST', `/api/owner/${a.id}/pause`, { on: !a.suspended }); render(); } }),
        h('h3', {}, 'Reset password'), form([field('Your owner password', 'password', { type: 'password', required: true, autocomplete: 'current-password' })], 'Create a new password', async (d, f) => { const r = await api('POST', `/api/owner/${a.id}/reset`, d); f.reset(); out.replaceChildren(h('p.warn', {}, `New password: ${r.password} . Shown once. Give it to them privately and ask them to change it in Settings.`)); }), out,
        h('h3', {}, 'Delete for good'), form([field('Type the business name', 'name', { required: true, autocomplete: 'off' }, `Deletes ${a.name}, its invoices and files. This cannot be undone.`), field('Your owner password', 'password', { type: 'password', required: true, autocomplete: 'current-password' })], 'Delete account', async (d) => { await api('POST', `/api/owner/${a.id}/delete`, d); toast('Account deleted'); render(); })));
  };
  return [h('h1', {}, 'Owner'), h('div.totals', {}, h('div', {}, 'Links answered', h('b', {}, t.links ? `${Math.round(100 * t.answered / t.links)}%` : 'None sent'), h('span.muted', {}, `${t.answered} of ${t.links}. Pilot goal: 50%`)), h('div', {}, 'Active in the last 7 days', h('b', {}, `${t.active} of ${t.customers}`)), h('div', {}, 'Payments being tracked', h('b', {}, rupees(t.outstanding)))),
    h('p.muted', {}, 'You see counts and totals here. Customers’ invoices, buyers and messages are left out.'),
    h('h2', {}, 'Accounts'), o.accounts.map(card),
    h('div.sheet', {}, h('h2', {}, 'What owners have done'), h('ul.log', {}, o.log.length ? o.log.map((l) => h('li', {}, `${day(l.at)}: ${l.action} ${l.target}`)) : h('li.muted', {}, 'Nothing yet.')))];
}
let run = 0;
async function render() {
  const mine = ++run, [, page = '', id] = location.hash.split('/');
  try {
    if (!me && !['login', 'signup'].includes(page)) me = await api('GET', '/api/me').catch(() => null);
    if (!me && !['login', 'signup'].includes(page)) { location.replace('#/login'); return; }
    const v = { login: () => authView('login'), signup: () => authView('signup'), '': today, invoices, new: () => invoiceForm(), edit: () => invoiceForm(id), invoice: () => invoice(id), buyers: buyersView, import: importView, settings, ...(me?.org.owner && { owner: ownerView }) }[page] || (() => h('p', {}, 'Page not found'));
    const out = await v(); if (mine !== run) return;
    $('#ownerlink').hidden = !me?.org.owner;
    $('#top').hidden = !me || ['login', 'signup'].includes(page); main.replaceChildren(...[out].flat(3).filter(Boolean));
    document.title = `${$('h1', main)?.textContent || 'Page not found'} | MaalMila`;
    for (const a of document.querySelectorAll('.top nav a')) a.getAttribute('href') === `#/${page}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  } catch (x) { if (mine === run) main.replaceChildren(h('p.error', { role: 'alert' }, x.message), act('Try again', async () => render())); }
}
$('#logout')?.addEventListener('click', async () => { await api('POST', '/api/logout', {}); me = null; location.hash = '#/login'; });
addEventListener('hashchange', () => { render().then(() => { scrollTo(0, 0); main.focus({ preventScroll: true }); }); });
render();

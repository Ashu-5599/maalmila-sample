// The sample keeps everything in this browser. It copies the server's rules by using the same clock, message and CSV code.
import { addDays, clock, dayIST, daysBetween, eligibility, interest, nextAction, proof, todayIST } from './clock.js';
import { normDate, parseCsv, toPaise } from './csv.js';
import { draft } from './messages.js';

const KEY = 'maalmila-sample-1', id = () => crypto.randomUUID(), now = () => new Date().toISOString();
const bad = (m) => { throw Object.assign(new Error(m), { status: 400 }); };
function fresh() {
  const t = todayIST(), at = (n) => `${addDays(t, -n)}T06:00:00.000Z`;
  const s = { day: t, org: { id: 'o', name: 'Sample Engineering Works', email: 'sample@example.test', udyam_no: 'SAMPLE-NOT-REAL', udyam_date: '2022-06-01', category: 'micro', activity: 'manufacturing', bank_rate: 6.25, bank_rate_asof: '2026-12-04', upi: null },
    buyers: [['a', 'Demo Auto Parts', 'hinglish', 0], ['b', 'Example Pumps', 'english', 1], ['c', 'Namoona Textiles', 'hindi', 0]].map(([i, name, lang, sensitive]) => ({ id: i, name, lang, sensitive, phone: null, gstin: null })), invoices: [], payments: [], evidence: [], messages: [], replies: [], confirmations: [] };
  const inv = (i, buyer_id, number, amount, ago, agreed_days, description) => s.invoices.push({ id: i, buyer_id, number, amount: amount * 100, invoice_date: addDays(t, -ago), delivery_date: addDays(t, -ago), agreed_days, terms_in_writing: 1, description, objection_date: null, objection_text: null, objection_resolved_date: null, created_at: at(ago) });
  const conf = (invoice_id, person, ago, result = 'ok', note = null) => s.confirmations.push({ invoice_id, person, role: 'Store', result, note, received_on: addDays(t, -ago), at: at(ago) });
  inv('se125', 'c', 'SE-125', 112000, 2, 45, 'Loom spare parts');
  inv('se121', 'c', 'SE-121', 46000, 12, 30, 'Rollers, 20 pieces'); conf('se121', 'Store desk', 12, 'problem', '2 rollers have scratches'); Object.assign(s.invoices.at(-1), { objection_date: addDays(t, -12), objection_text: '2 rollers have scratches' });
  inv('se118', 'b', 'SE-118', 85500, 40, 30, 'Pump brackets, 150 pieces'); conf('se118', 'Goods inward', 40);
  inv('se104', 'a', 'SE-104', 240000, 98, 30, 'Machined flanges, 400 pieces'); conf('se104', 'Store desk', 98); s.payments.push({ id: id(), invoice_id: 'se104', amount: 4000000, paid_on: addDays(t, -30), ref: 'Part payment' });
  inv('se092', 'a', 'SE-092', 60000, 120, 30, 'Drill jigs'); s.payments.push({ id: id(), invoice_id: 'se092', amount: 6000000, paid_on: addDays(t, -68), ref: 'Sample' });
  return s;
}
export function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.day === todayIST()) return s; } catch { /* start again */ } const s = fresh(); save(s); return s; }
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
export const reset = () => localStorage.removeItem(KEY);

export function view(s, i) {
  const inv = s.invoices.find((x) => x.id === i) || bad('Not found'), of = (k) => s[k].filter((x) => x.invoice_id === inv.id), today = todayIST();
  const buyer = s.buyers.find((b) => b.id === inv.buyer_id), payments = of('payments').sort((a, b) => a.paid_on.localeCompare(b.paid_on)), evidence = of('evidence'), messages = of('messages'), replies = of('replies'), c = of('confirmations')[0];
  const confirmation = c ? { ...c, day: dayIST(c.at) } : null, outstanding = inv.amount - payments.reduce((n, p) => n + p.amount, 0), clk = clock(inv), el = eligibility(s.org, inv.delivery_date), pf = proof(inv, evidence, c?.result === 'ok' ? c : null);
  const calc = el.eligible && clk.state === 'running' && today >= clk.interestFrom && outstanding > 0 ? interest({ principal: inv.amount, payments, from: clk.interestFrom, asOf: today, bankRate: s.org.bank_rate }) : null;
  const promise = replies.filter((r) => r.promised_on).at(-1) || null;
  const next = nextAction({ inv, clk, outstanding, today, confirmation, lastMessage: messages.at(-1), promise, buyer, eligible: el.eligible, score: pf.score });
  return { inv, buyer, payments, evidence, messages, replies, confirmation, outstanding, clk, eligibility: el, proof: pf, calc, promise, next, dateMismatch: !!(c && inv.delivery_date && c.received_on !== inv.delivery_date), link: new URL(`buyer.html?i=${inv.id}`, location.href).href, today };
}
export function confirmDelivery(s, i, d) {
  const inv = s.invoices.find((x) => x.id === i); if (s.confirmations.some((c) => c.invoice_id === i)) return;
  if (!d.person?.trim()) bad('Please enter your name'); if (d.received_on > todayIST()) bad('The date received cannot be in the future'); if (d.result === 'problem' && !d.note?.trim()) bad('Please say what is wrong with the goods');
  s.confirmations.push({ invoice_id: i, result: d.result, person: d.person, role: d.role, note: d.note, received_on: d.received_on, at: now() });
  if (!inv.delivery_date) inv.delivery_date = d.received_on; if (d.result === 'problem' && !inv.objection_date) Object.assign(inv, { objection_date: todayIST(), objection_text: d.note }); save(s);
}
const past = (d, w) => { if (d && d > todayIST()) bad(`${w} cannot be in the future`); };
function addInvoice(s, d, amount, old) {
  if (!amount) bad('Enter a valid amount'); past(d.invoice_date, 'Invoice date'); past(d.delivery_date, 'Delivery date');
  if (s.invoices.some((x) => x !== old && x.buyer_id === d.buyer_id && x.number === d.number)) bad(`Invoice ${d.number} already exists for this buyer`);
  const v = { buyer_id: d.buyer_id, number: d.number, amount, description: d.description || null, invoice_date: d.invoice_date || null, delivery_date: d.delivery_date || null, agreed_days: d.agreed_days === '' || d.agreed_days == null ? null : Number(d.agreed_days), terms_in_writing: d.terms_in_writing ? 1 : 0 };
  if (old) return Object.assign(old, v); const n = { id: id(), objection_date: null, objection_text: null, objection_resolved_date: null, created_at: now(), ...v }; s.invoices.unshift(n); return n;
}
function api(method, url, d) {
  const s = load(), [, , a, i, sub, x] = url.pathname.split('/'), done = (r = { ok: true }) => { save(s); return r; };
  const inv = a === 'invoices' && i ? s.invoices.find((y) => y.id === i) || bad('Not found') : null;
  if (a === 'me') return { org: s.org, ai: null, today: todayIST() };
  if (a === 'org') { Object.assign(s.org, d, { bank_rate: Number(d.bank_rate) }); return done(); }
  if (a === 'buyers') {
    if (method === 'GET') return s.buyers.map((b) => { const vs = s.invoices.filter((y) => y.buyer_id === b.id).map((y) => view(s, y.id)), paid = vs.filter((v) => v.outstanding <= 0 && v.inv.delivery_date).map((v) => daysBetween(v.inv.delivery_date, v.payments.at(-1).paid_on)); return { ...b, outstanding: vs.reduce((n, v) => n + v.outstanding, 0), overdue: vs.filter((v) => v.clk.friendlyDue && v.clk.friendlyDue < v.today).reduce((n, v) => n + v.outstanding, 0), avgDays: paid.length ? Math.round(paid.reduce((n, y) => n + y, 0) / paid.length) : null }; });
    if (s.buyers.some((b) => b.id !== i && b.name === d.name)) bad('You already have a buyer with this name');
    const v = { name: d.name, phone: null, gstin: d.gstin || null, lang: d.lang || 'hinglish', sensitive: d.sensitive ? 1 : 0 }; if (i) { Object.assign(s.buyers.find((b) => b.id === i), v); return done(); } const n = { id: id(), ...v }; s.buyers.push(n); return done({ id: n.id });
  }
  if (a === 'import') { let added = 0; const errors = []; parseCsv(d.csv).forEach((r, n) => { try { if (!r.invoice_no || !r.buyer) bad('invoice_no and buyer are required'); const amount = toPaise(r.amount); if (!amount) bad('Enter a valid amount'); let b = s.buyers.find((y) => y.name === r.buyer); if (!b) s.buyers.push((b = { id: id(), name: r.buyer, phone: null, gstin: null, lang: 'hinglish', sensitive: 0 })); addInvoice(s, { ...r, buyer_id: b.id, number: r.invoice_no, invoice_date: normDate(r.invoice_date), delivery_date: normDate(r.delivery_date), terms_in_writing: /^(yes|y|true|1)$/i.test(r.terms_in_writing || '') }, amount); added++; } catch (e) { errors.push({ row: n + 2, error: e.message }); } }); return done({ added, errors }); }
  if (a !== 'invoices') bad('This part is switched off in the sample');
  if (!i) { if (method === 'POST') { const n = addInvoice(s, d, toPaise(d.amount)); return done({ id: n.id }); } return s.invoices.map((y) => { const v = view(s, y.id); return { id: y.id, number: y.number, buyer: v.buyer.name, amount: y.amount, outstanding: v.outstanding, due: v.clk.friendlyDue || null, state: v.clk.state, late: v.clk.friendlyDue ? daysBetween(v.clk.friendlyDue, v.today) : null, confirmed: v.confirmation?.result || null, next: v.next }; }); }
  if (!sub) { if (method === 'GET') return view(s, i); addInvoice(s, d, toPaise(d.amount), inv); return done(); }
  if (method === 'DELETE') { s[sub] = s[sub].filter((y) => y.id !== x); return done(); }
  const v = view(s, i);
  if (sub === 'draft') { if (v.clk.state !== 'running') bad('Fix the open problem or add a delivery date first'); return { body: draft(x, { org: s.org, buyer: v.buyer, inv, due: v.clk.friendlyDue, outstanding: v.outstanding, late: daysBetween(v.clk.friendlyDue, v.today), link: v.link, eligible: v.eligibility.eligible }) }; }
  if (sub === 'messages') { s.messages.push({ invoice_id: i, stage: d.stage, body: d.body, day: v.today }); return done({ url: `message.html?i=${i}` }); }
  if (sub === 'payments') { const n = toPaise(d.amount); if (!n) bad('Enter a valid amount'); if (n > v.outstanding) bad('This is more than the amount still outstanding'); past(d.paid_on, 'Payment date'); s.payments.push({ id: id(), invoice_id: i, amount: n, paid_on: d.paid_on, ref: d.ref }); return done(); }
  if (sub === 'replies') { if (d.kind === 'promise' && !d.promised_on) bad('Add the date they promised to pay'); s.replies.push({ invoice_id: i, kind: d.kind, body: d.body, promised_on: d.kind === 'promise' ? d.promised_on : null, day: v.today }); return done(); }
  if (sub === 'objection') { past(d.date, 'Date'); Object.assign(inv, { objection_date: d.date, objection_text: d.text }); return done(); }
  if (sub === 'resolve') { past(d.date, 'Date'); inv.objection_resolved_date = d.date; return done(); }
  if (sub === 'evidence') { s.evidence.push({ id: id(), invoice_id: i, kind: url.searchParams.get('kind'), filename: url.searchParams.get('name'), sha256: 'Not calculated in the sample', created_at: now() }); return done(); }
  return bad('Not found');
}
const real = window.fetch.bind(window);
window.fetch = async (u, o = {}) => {
  if (!String(u).startsWith('/api/')) return real(u, o);
  const out = (status, b) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  try { return out(200, api(o.method || 'GET', new URL(u, location.origin), typeof o.body === 'string' ? JSON.parse(o.body) : null)); } catch (e) { if (!e.status) console.error(e); return out(e.status || 500, { error: e.status ? e.message : 'Something went wrong' }); }
};

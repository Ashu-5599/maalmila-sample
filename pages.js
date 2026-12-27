import { niceDate, rupees } from './messages.js';
import { dayIST } from './clock.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shell = (title, body, cls = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css"></head><body class="${cls}">${body}</body></html>`;

export const notFoundPage = () => shell('Not found', '<main class="slip"><h1>This link is not valid</h1><p>Ask the supplier to send it again.</p></main>', 'public');

export function confirmPage({ org, inv, confirmation, today, error }) {
  if (confirmation) {
    const ok = confirmation.result === 'ok';
    return shell('Recorded', `<main class="slip"><div class="stamp ${ok ? '' : 'stamp-bad'}"><b lang="hi">${ok ? 'माल मिला' : 'समस्या दर्ज'}</b><span>${ok ? 'Goods received' : 'Problem reported'}</span></div>
<h1>${ok ? 'Delivery confirmed' : 'Problem recorded'}</h1><p>${esc(confirmation.person)} recorded this on ${esc(niceDate(dayIST(confirmation.at)))} for invoice ${esc(inv.number)} from ${esc(org.name)}.</p>
${ok ? '' : `<p class="quote">${esc(confirmation.note)}</p>`}<p class="muted">This record cannot be changed here. If something is wrong, contact ${esc(org.name)}.</p></main>`, 'public');
  }
  return shell('Confirm delivery', `<main class="slip"><p class="from">${esc(org.name)} is asking</p><h1>Did these goods arrive?<small lang="hi">क्या यह माल मिल गया?</small></h1>
<dl class="facts"><dt>Invoice</dt><dd>${esc(inv.number)}</dd>${inv.description ? `<dt>Goods</dt><dd>${esc(inv.description)}</dd>` : ''}<dt>Sent to</dt><dd>${esc(inv.buyer_name)}</dd></dl>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post"><label>Date received <span lang="hi">मिलने की तारीख</span><input type="date" name="received_on" required max="${today}" value="${esc(inv.delivery_date || today)}"></label>
<label>Your name <span lang="hi">आपका नाम</span><input name="person" required maxlength="80" autocomplete="name"></label>
<label>Your role (optional)<input name="role" maxlength="80" placeholder="Store, accounts, owner"></label>
<button class="btn big" name="result" value="ok">Yes, received in order <span lang="hi">हाँ, सही मिला</span></button>
<details><summary>There is a problem with the goods</summary><label>What is wrong?<textarea name="note" rows="3" maxlength="1000"></textarea></label><button class="btn ghost" name="result" value="problem">Report the problem</button></details></form>
<p class="muted">This confirms receipt only. It is not a payment. Your name, the time and your internet address are saved and shared with ${esc(org.name)} as a delivery record.</p></main>`, 'public');
}

export function claimPage(v, org, today) {
  const { inv, buyer, clk, calc, evidence, confirmation: c, payments, messages, replies, proof, eligibility } = v;
  const row = (a, b) => `<tr><th>${esc(a)}</th><td>${b}</td></tr>`;
  const missing = proof.items.filter((i) => !i.ok).map((i) => i.label);
  const events = [
    inv.invoice_date && [inv.invoice_date, 'Invoice dated'], inv.delivery_date && [inv.delivery_date, 'Goods delivered (supplier record)'],
    c && [dayIST(c.at), `${c.person}${c.role ? ` (${c.role})` : ''} ${c.result === 'ok' ? 'confirmed receipt' : 'reported a problem'} through the confirmation link, giving received date ${niceDate(c.received_on)}`],
    inv.objection_date && [inv.objection_date, `Buyer objection: ${inv.objection_text || ''}`],
    inv.objection_resolved_date && [inv.objection_resolved_date, 'Supplier recorded the objection as resolved'],
    ...payments.map((p) => [p.paid_on, `Payment of ${rupees(p.amount)}${p.ref ? ` (ref ${p.ref})` : ''}`]),
    ...messages.map((m) => [m.day, `Message prepared in WhatsApp (${m.stage.replace('_', ' ')})`]),
    ...replies.map((r) => [r.day, `Buyer reply noted: ${r.promised_on ? `payment promised by ${niceDate(r.promised_on)}. ` : ''}${r.body || ''}`]),
  ].filter(Boolean).sort((a, b) => a[0].localeCompare(b[0]));
  return shell(`Claim file ${inv.number}`, `<main class="pack"><div class="noprint row"><a href="/app#/invoice/${inv.id}">Back to invoice</a><button class="btn" id="print">Print or save as PDF</button></div>
<h1>Delayed payment file</h1><p>Invoice ${esc(inv.number)}. Prepared ${niceDate(today)} from records kept by the supplier.</p>
${missing.length || !eligibility.eligible ? `<div class="warn"><b>Check before using this file</b><ul>${missing.map((m) => `<li>Missing: ${esc(m)}</li>`).join('')}${eligibility.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}
<h2>1. Parties</h2><table>${row('Supplier', esc(org.name))}${row('Udyam number', esc(org.udyam_no || 'Not entered'))}${row('Udyam registration date', esc(niceDate(org.udyam_date) || 'Not entered'))}${row('Category and activity', esc(`${org.category}, ${org.activity}`))}${row('Buyer', esc(buyer.name))}${row('Buyer GSTIN', esc(buyer.gstin || 'Not entered'))}</table>
<h2>2. Supply and due date</h2><table>${row('Goods or services', esc(inv.description || 'Not entered'))}${row('Invoice amount', rupees(inv.amount))}${row('Terms', inv.agreed_days == null ? 'No terms recorded' : `${inv.agreed_days} days, ${inv.terms_in_writing ? 'in writing' : 'not in writing'}`)}${row('Clock starts', esc(niceDate(clk.start) || 'Not started'))}${row('Last day to pay under sections 2(b) and 15', esc(niceDate(clk.legalDue) || 'Not calculated'))}</table>
<h2>3. Amount outstanding</h2><table>${row('Invoice amount', rupees(inv.amount))}${row('Less payments received', rupees(inv.amount - v.outstanding))}${row('Principal outstanding', `<b>${rupees(v.outstanding)}</b>`)}${calc ? row(`Estimated interest to ${niceDate(today)}`, rupees(calc.total)) + row('Estimated total', `<b>${rupees(v.outstanding + calc.total)}</b>`) : row('Interest', 'Not calculated')}</table>
${calc && calc.rows.length ? `<h3>Interest working</h3><p>Compound interest with monthly rests at three times the RBI bank rate: 3 × ${org.bank_rate}% = ${calc.annualRate}% a year. Bank rate as of ${niceDate(org.bank_rate_asof)}, applied to the whole period. Rates changed over time, so a CA should verify this. Payments are set against principal first.</p><table><thead><tr><th>From</th><th>To</th><th class="n">Principal at start</th><th class="n">Interest</th><th class="n">Total interest</th></tr></thead><tbody>${calc.rows.map((r) => `<tr><td>${niceDate(r.from)}</td><td>${niceDate(r.to)}</td><td class="n">${rupees(r.principal)}</td><td class="n">${rupees(r.interest)}</td><td class="n">${rupees(r.cumulative)}</td></tr>`).join('')}</tbody></table>` : ''}
<h2>4. Timeline</h2><table>${events.map(([d, t]) => row(niceDate(d), esc(t))).join('') || row('', 'Nothing recorded')}</table>
<h2>5. Evidence</h2><table><thead><tr><th>Type</th><th>File</th><th>Added</th><th>SHA-256 fingerprint</th></tr></thead><tbody>${evidence.map((e) => `<tr><td>${esc(e.kind)}</td><td>${esc(e.filename)}</td><td>${niceDate(dayIST(e.created_at))}</td><td class="hash">${e.sha256}</td></tr>`).join('') || '<tr><td colspan="4">No files added</td></tr>'}</tbody></table>
<p class="muted">Estimate prepared by software from information entered by the supplier. It is not legal advice and has not been checked by a lawyer or chartered accountant. New delayed-payment cases are filed on the MSME ODR portal, odr.msme.gov.in.</p></main><script src="/print.js"></script>`, 'packpage');
}

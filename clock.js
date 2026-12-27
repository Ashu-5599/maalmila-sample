// Payment clock. Pure functions, no I/O.
// Source: MSMED Act 2006, sections 2(b), 2(n), 15 and 16.
//  - Clock starts on actual delivery. If the buyer objects IN WRITING within 15 days
//    of delivery, it starts on the day the supplier removes the objection.
//  - No written terms: pay before the day that follows 15 days (so by day 15).
//  - Written terms: pay by the agreed date, never later than 45 days.
//  - Late: compound interest, monthly rests, 3x the RBI bank rate.
// Everything here is an estimate for the supplier, not a legal determination.

export const OBJECTION_WINDOW = 15;
export const NO_TERMS_DAYS = 15;
export const MAX_TERMS_DAYS = 45;
const DAY = 86400000;

export const toUTC = (d) => Date.parse(d + 'T00:00:00Z');
export const isDate = (d) =>
  typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(toUTC(d)) &&
  new Date(toUTC(d)).toISOString().slice(0, 10) === d;
export const addDays = (d, n) => new Date(toUTC(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
// Stored timestamps are UTC. The calendar day shown on any record must be the Indian one.
export const dayIST = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(ts));
export const todayIST = () => dayIST(Date.now());

// Same day-of-month n months later, clamped to month end (31 Jan -> 28 Feb).
export function addMonths(d, n) {
  const [y, m, day] = d.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(day, last))).toISOString().slice(0, 10);
}

// Does the delayed-payment chapter plausibly cover this supply?
export function eligibility(org, deliveryDate) {
  const reasons = [];
  if (!['micro', 'small'].includes(org.category))
    reasons.push('Only Udyam-registered micro and small enterprises are covered.');
  if (org.activity === 'trading')
    reasons.push('Wholesale and retail traders are generally treated as not covered.');
  if (!org.udyam_date) reasons.push('Add your Udyam registration date in Settings.');
  else if (deliveryDate && org.udyam_date > deliveryDate)
    reasons.push('Goods were delivered before your Udyam registration. Courts have often refused such claims, and the point is before a larger Supreme Court bench.');
  return { eligible: reasons.length === 0, reasons };
}

// inv: delivery_date, agreed_days|null, terms_in_writing, objection_date|null, objection_resolved_date|null
export function clock(inv) {
  if (!inv.delivery_date) return { state: 'not_delivered' };
  let start = inv.delivery_date;
  let objectionCounts = false;
  if (inv.objection_date) {
    objectionCounts = daysBetween(inv.delivery_date, inv.objection_date) <= OBJECTION_WINDOW;
    if (objectionCounts) {
      if (!inv.objection_resolved_date) return { state: 'disputed', objectionCounts };
      start = inv.objection_resolved_date;
    }
  }
  const hasTerms = inv.agreed_days !== null && inv.agreed_days !== undefined;
  const legalDays = hasTerms && inv.terms_in_writing
    ? Math.min(inv.agreed_days, MAX_TERMS_DAYS) : NO_TERMS_DAYS;
  return {
    state: 'running', objectionCounts, start,
    legalDue: addDays(start, legalDays),
    interestFrom: addDays(start, legalDays + 1),
    // What the two sides actually agreed. Reminders follow this, so they never surprise a buyer.
    friendlyDue: addDays(start, hasTerms ? inv.agreed_days : NO_TERMS_DAYS),
  };
}

// Amounts in paise. Payments reduce principal first (the conservative reading for a supplier).
// Interest runs on each day the money was still outstanding, through `asOf` inclusive.
export function interest({ principal, payments = [], from, asOf, bankRate }) {
  const annual = (bankRate * 3) / 100;
  const byDay = new Map();
  let bal = principal;
  for (const p of payments) {
    if (p.paid_on < from) bal -= p.amount;
    else byDay.set(p.paid_on, (byDay.get(p.paid_on) || 0) + p.amount);
  }
  const rows = [];
  let compounded = 0, accrued = 0, month = 1, rowStart = from, opening = Math.max(bal, 0);
  if (asOf < from || bal <= 0) return { total: 0, annualRate: bankRate * 3, rows };
  let next = addMonths(from, month);
  const close = (to) => {
    compounded += accrued;
    rows.push({ from: rowStart, to, principal: opening, interest: Math.round(accrued), cumulative: Math.round(compounded) });
    accrued = 0;
  };
  for (let d = from; d <= asOf; d = addDays(d, 1)) {
    if (d === next) {
      close(addDays(d, -1));
      rowStart = d; opening = bal; month += 1; next = addMonths(from, month);
    }
    if (byDay.has(d)) bal -= byDay.get(d);
    if (bal <= 0) { if (accrued > 0) close(addDays(d, -1)); return { total: Math.round(compounded), annualRate: bankRate * 3, rows }; }
    accrued += ((bal + compounded) * annual) / 365;
  }
  close(asOf);
  return { total: Math.round(compounded), annualRate: bankRate * 3, rows };
}

// What a clear record needs, in order of how much it matters.
export function proof(inv, evidence, confirmation) {
  const has = (k) => evidence.some((e) => e.kind === k);
  const items = [
    { key: 'confirmed', label: 'Buyer confirmed delivery', ok: !!confirmation || has('acceptance'), weight: 40 },
    { key: 'challan', label: 'Delivery challan or e-way bill', ok: has('challan'), weight: 20 },
    { key: 'invoice', label: 'Copy of the invoice', ok: has('invoice'), weight: 20 },
    { key: 'order', label: 'Purchase order or written terms', ok: has('order'), weight: 20 },
  ];
  return { score: items.reduce((s, i) => s + (i.ok ? i.weight : 0), 0), items };
}

// The one thing to do next. Deliberately slow to escalate.
export function nextAction({ inv, clk, outstanding, today, confirmation, lastMessage, promise, buyer, eligible, score }) {
  if (outstanding <= 0) return { kind: 'done', label: 'Paid in full' };
  if (clk.state === 'not_delivered') return { kind: 'deliver', label: 'Add the delivery date' };
  if (clk.state === 'disputed') return { kind: 'resolve', label: 'Fix the problem the buyer reported', urgent: true };
  const late = daysBetween(clk.friendlyDue, today);
  const quiet = lastMessage ? daysBetween(lastMessage.day, today) : 99;
  if (!confirmation && late <= 0 && !(lastMessage && lastMessage.stage === 'confirm' && quiet < 3))
    return { kind: 'message', stage: 'confirm', label: 'Ask the buyer to confirm delivery', late };
  if (promise && promise.promised_on >= today)
    return { kind: 'wait', label: `Wait: payment promised by ${promise.promised_on}`, late };
  if (late < -5) return { kind: 'wait', label: 'Nothing to do yet', late };
  if (quiet < 4) return { kind: 'wait', label: 'Messaged recently. Give them a few days', late };
  if (late <= 0) return { kind: 'message', stage: 'heads_up', label: 'Send a friendly heads-up', late };
  if (late <= 7) return { kind: 'message', stage: 'nudge', label: 'Send a gentle reminder', late, urgent: true };
  if (late <= 21 || buyer.sensitive) return { kind: 'message', stage: 'firm', label: 'Ask for a payment date', late, urgent: true };
  if (late <= 45 || !eligible) return { kind: 'message', stage: 'formal', label: 'Send a formal reminder', late, urgent: true };
  return { kind: 'pack', label: score < 60 ? 'Collect missing proof, then see your CA' : 'Take the claim file to your CA or lawyer', late, urgent: true };
}

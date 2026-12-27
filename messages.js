// Plain templates, so the product works fully with AI switched off.
// Hindi and Hinglish wording should be reviewed by a native speaker before launch.
export const STAGES = ['confirm', 'heads_up', 'nudge', 'firm', 'formal'];
export const LANGS = ['english', 'hindi', 'hinglish'];

export const rupees = (paise) =>
  '₹' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);
export const niceDate = (d) => d ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')) : '';

const T = {
  english: {
    confirm: (c) => `Hello ${c.buyer}, this is ${c.org}. Our goods against invoice ${c.number} were delivered on ${c.delivered}. Could your team please confirm they arrived? It takes under a minute:\n${c.link}\nThank you.`,
    heads_up: (c) => `Hello ${c.buyer}, a quick heads-up that invoice ${c.number} for ${c.amount} is due on ${c.due}. Please tell us if you need any paperwork from us.${c.upi}\n- ${c.org}`,
    nudge: (c) => `Hello ${c.buyer}, invoice ${c.number} for ${c.amount} was due on ${c.due}. It may have been missed. Could you please check and let us know?${c.upi}\n- ${c.org}`,
    firm: (c) => `Hello ${c.buyer}, invoice ${c.number} for ${c.amount} is now ${c.late} days past due. Please share the date on which we can expect payment, so we can plan our own purchases.${c.upi}\n- ${c.org}`,
    formal: (c) => `Dear ${c.buyer}, invoice ${c.number} for ${c.amount} was due on ${c.due} and is still unpaid. We value working with you and want to settle this directly. Please confirm a payment date within 7 days.${c.law}${c.upi}\nRegards, ${c.org}`,
    law: ' As a registered micro/small enterprise, our payment terms are covered by the MSMED Act, 2006.',
    upi: 'UPI',
  },
  hinglish: {
    confirm: (c) => `Namaste ${c.buyer} ji, ${c.org} se. Invoice ${c.number} ka maal ${c.delivered} ko deliver hua tha. Kripya is link par confirm kar dijiye ki maal mil gaya:\n${c.link}\nDhanyavaad.`,
    heads_up: (c) => `Namaste ${c.buyer} ji, invoice ${c.number} ka ${c.amount} ka payment ${c.due} ko due hai. Koi document chahiye ho to bata dijiye.${c.upi}\n- ${c.org}`,
    nudge: (c) => `Namaste ${c.buyer} ji, invoice ${c.number} ka ${c.amount} ka payment ${c.due} ko due tha. Shayad miss ho gaya ho, ek baar check kar lijiye.${c.upi}\n- ${c.org}`,
    firm: (c) => `Namaste ${c.buyer} ji, invoice ${c.number} ka ${c.amount} ab ${c.late} din se pending hai. Kripya payment ki date bata dijiye, taaki hum apni purchase plan kar sakein.${c.upi}\n- ${c.org}`,
    formal: (c) => `Namaste ${c.buyer} ji, invoice ${c.number} ka ${c.amount} ${c.due} ko due tha aur abhi tak pending hai. Hum aapke saath kaam ko mahatva dete hain aur ise seedhe suljhana chahte hain. Kripya 7 din mein payment ki date confirm karein.${c.law}${c.upi}\n- ${c.org}`,
    law: ' Registered micro/small enterprise hone ke naate hamare payment terms MSMED Act, 2006 ke antargat aate hain.',
    upi: 'UPI',
  },
  hindi: {
    confirm: (c) => `नमस्ते ${c.buyer} जी, ${c.org} से। इनवॉइस ${c.number} का माल ${c.delivered} को पहुँचाया गया था। कृपया इस लिंक पर पुष्टि करें कि माल मिल गया:\n${c.link}\nधन्यवाद।`,
    heads_up: (c) => `नमस्ते ${c.buyer} जी, इनवॉइस ${c.number} का ${c.amount} का भुगतान ${c.due} को देय है। कोई दस्तावेज़ चाहिए हो तो बताइए।${c.upi}\n- ${c.org}`,
    nudge: (c) => `नमस्ते ${c.buyer} जी, इनवॉइस ${c.number} का ${c.amount} का भुगतान ${c.due} को देय था। शायद छूट गया हो, कृपया एक बार देख लीजिए।${c.upi}\n- ${c.org}`,
    firm: (c) => `नमस्ते ${c.buyer} जी, इनवॉइस ${c.number} का ${c.amount} अब ${c.late} दिन से बाकी है। कृपया भुगतान की तारीख बता दीजिए, ताकि हम अपनी खरीद की योजना बना सकें।${c.upi}\n- ${c.org}`,
    formal: (c) => `आदरणीय ${c.buyer} जी, इनवॉइस ${c.number} का ${c.amount} ${c.due} को देय था और अभी तक बाकी है। हम आपके साथ काम को महत्व देते हैं और इसे सीधे सुलझाना चाहते हैं। कृपया 7 दिन में भुगतान की तारीख बताइए।${c.law}${c.upi}\n- ${c.org}`,
    law: ' पंजीकृत सूक्ष्म/लघु उद्यम होने के नाते हमारी भुगतान शर्तें MSMED अधिनियम, 2006 के अंतर्गत आती हैं।',
    upi: 'UPI',
  },
};

export function draft(stage, { org, buyer, inv, due, outstanding, late, link, eligible }) {
  const t = T[buyer.lang] || T.english;
  return t[stage]({
    org: org.name, buyer: buyer.name, number: inv.number, amount: rupees(outstanding),
    delivered: niceDate(inv.delivery_date), due: niceDate(due), late: Math.max(late, 0), link,
    // The law is only mentioned when it plausibly applies and the buyer is not marked sensitive.
    law: eligible && !buyer.sensitive ? t.law : '',
    upi: org.upi && stage !== 'confirm' ? `\n${t.upi}: ${org.upi}` : '',
  });
}

export function whatsappUrl(phone, text) {
  let p = String(phone || '').replace(/\D/g, '');
  if (p.length === 10) p = '91' + p;
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

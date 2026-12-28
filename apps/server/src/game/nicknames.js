const copy = {
  empty: 'Type a nickname to join.',
  tooLong: 'Pick a shorter name: 16 characters or fewer.',
  contact: 'Leave out phone numbers and emails. Pick a nickname instead.',
  rude: 'Please pick a different name.',
  taken: 'Someone already has that name. Add a number or pick another.',
};

const MAX_LENGTH = 16;
const MAX_DIGITS = 6; // 7+ digits looks like a phone number

// Anna should review this list. Kept short on purpose: long lists block innocent names.
const BLOCKED = [
  'fuck', 'shit', 'cunt', 'bitch', 'nigg', 'rape', 'nazi', 'whore', 'dick', 'penis', 'porn',
  '傻逼', '操你', '妈的', '他妈', '去死',
];

// Simple look-alike swaps so "sh1t" is caught too.
const LOOK_ALIKE = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', $: 's' };

function clean(raw) {
  return String(raw ?? '')
    .normalize('NFKC')                   // full-width letters and digits become plain ones
    .replace(/\s+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')     // control and zero-width characters
    .trim();
}

function squash(name) {
  return name
    .toLowerCase()
    .replace(/[0-9$]/g, (c) => LOOK_ALIKE[c] ?? c)
    .replace(/[^\p{L}\p{N}]/gu, '');     // so "f.u.c.k" is caught
}

function looksLikeContact(name) {
  if (name.includes('@')) return true;
  if (/https?:|www\./i.test(name)) return true;
  return (name.match(/\d/g) ?? []).length > MAX_DIGITS;
}

export function checkNickname(raw, existingNicknames = []) {
  const nickname = clean(raw);
  if (nickname.length === 0) return { ok: false, message: copy.empty };
  // Array.from counts characters, not UTF-16 units, so 小龙 is 2 and emoji are 1.
  if (Array.from(nickname).length > MAX_LENGTH) return { ok: false, message: copy.tooLong };
  if (looksLikeContact(nickname)) return { ok: false, message: copy.contact };
  const squashed = squash(nickname);
  if (BLOCKED.some((word) => squashed.includes(word))) return { ok: false, message: copy.rude };
  const key = nickname.toLowerCase();
  if (existingNicknames.some((n) => n.toLowerCase() === key)) return { ok: false, message: copy.taken };
  return { ok: true, nickname };
}

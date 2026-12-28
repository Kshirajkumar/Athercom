import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGroupInviteUrl,
  buildInviteMessage,
  buildProfileInviteUrl,
  buildSharePreviewMeta,
  buildSmsInviteUrl,
  buildTelegramInviteUrl,
  buildWhatsAppInviteUrl,
  COUNTRY_DIAL_CODES,
  formatAuthError,
  isUnauthorizedDomainError,
  normalizePhoneWithCode,
  parseQrInvitePayload,
  sanitizePhoneDigits,
  validatePhoneNumber,
} from './qrInvite';

test('buildProfileInviteUrl creates canonical deep link', () => {
  const url = buildProfileInviteUrl('https://athercom.vercel.app/', 'userABC123456789012345', 'alex_r');
  assert.equal(
    url,
    'https://athercom.vercel.app/?add=userABC123456789012345&ref=alex_r'
  );
});

test('buildGroupInviteUrl creates group invite link', () => {
  const url = buildGroupInviteUrl('https://athercom.vercel.app', 'grp_42', 'Finals Prep');
  assert.equal(url, 'https://athercom.vercel.app/?join=grp_42&group=Finals+Prep');
});

test('parseQrInvitePayload parses HTTPS URL, custom scheme, @username, prefix, and raw UID', () => {
  assert.deepEqual(
    parseQrInvitePayload('https://athercom.vercel.app/?add=Dv2pbLqBAxPh1OA8mninuxJpKcd2&ref=kshiraj'),
    { kind: 'uid', value: 'Dv2pbLqBAxPh1OA8mninuxJpKcd2', ref: 'kshiraj' }
  );
  assert.deepEqual(parseQrInvitePayload('campuschat://add?uid=abcDEF123456789012345'), {
    kind: 'uid',
    value: 'abcDEF123456789012345',
    ref: undefined,
  });
  assert.deepEqual(parseQrInvitePayload('@Maya_Lin'), {
    kind: 'username',
    value: 'maya_lin',
  });
  assert.deepEqual(parseQrInvitePayload('user:abc_123'), {
    kind: 'uid',
    value: 'abc_123',
  });
  assert.deepEqual(parseQrInvitePayload('Dv2pbLqBAxPh1OA8mninuxJpKcd2'), {
    kind: 'uid',
    value: 'Dv2pbLqBAxPh1OA8mninuxJpKcd2',
  });
  assert.deepEqual(parseQrInvitePayload('alex_r'), {
    kind: 'username',
    value: 'alex_r',
  });
  assert.equal(parseQrInvitePayload(''), null);
  assert.equal(parseQrInvitePayload('not a valid link!!'), null);
});

test('buildWhatsAppInviteUrl supports optional phone number and senderPhone', () => {
  const invite = 'https://athercom.vercel.app/?add=uid12345678901234567890';
  const generic = buildWhatsAppInviteUrl(invite, 'Kshiraj');
  assert.ok(generic.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(generic).includes(invite));

  const targeted = buildWhatsAppInviteUrl(invite, 'Kshiraj', '+91 98765-43210', undefined, '+919988776655');
  assert.ok(targeted.startsWith('https://wa.me/919876543210?text='));
  assert.ok(decodeURIComponent(targeted).includes('+919988776655'));
});

test('buildTelegramInviteUrl and buildSmsInviteUrl include senderPhone when provided', () => {
  const invite = 'https://athercom.vercel.app/?add=uid12345678901234567890';
  const tg = buildTelegramInviteUrl(invite, 'Kshiraj', undefined, '+15551234567');
  assert.ok(tg.startsWith('https://t.me/share/url?url='));
  assert.ok(tg.includes(encodeURIComponent(invite)));
  assert.ok(decodeURIComponent(tg).includes('+15551234567'));

  const sms = buildSmsInviteUrl(invite, 'Kshiraj', '+91 9876543210', '+911122334455');
  assert.ok(sms.startsWith('sms:919876543210?body='));
  assert.ok(decodeURIComponent(sms).includes('+911122334455'));
});

test('COUNTRY_DIAL_CODES, normalizePhoneWithCode, and validatePhoneNumber handle valid & invalid numbers', () => {
  assert.ok(COUNTRY_DIAL_CODES.some((c) => c.code === '+91'));
  assert.equal(normalizePhoneWithCode('+91', '98765 43210'), '+919876543210');
  assert.equal(normalizePhoneWithCode('+91', '+1 (555) 234-5678'), '+15552345678');
  assert.equal(normalizePhoneWithCode('+91', '   '), '');

  assert.deepEqual(validatePhoneNumber(''), { valid: true, normalized: '' });
  assert.deepEqual(validatePhoneNumber('+91 98765-43210'), {
    valid: true,
    normalized: '+919876543210',
  });
  const shortRes = validatePhoneNumber('12345');
  assert.equal(shortRes.valid, false);
  assert.ok(shortRes.error);
});

test('buildInviteMessage includes senderPhone when provided', () => {
  const msg = buildInviteMessage('Aarav', 'https://athercom.vercel.app/?add=abc', undefined, '+919876543210');
  assert.ok(msg.includes('+919876543210'));
  assert.ok(msg.includes('https://athercom.vercel.app/?add=abc'));
});

test('sanitizePhoneDigits strips punctuation and whitespace', () => {
  assert.equal(sanitizePhoneDigits('+1 (555) 234-5678'), '15552345678');
});

test('formatAuthError gives actionable message for unauthorized-domain', () => {
  const msg = formatAuthError(
    new Error('origin_mismatch'),
    'athercom.vercel.app'
  );
  assert.ok(msg.includes('athercom.vercel.app'));
  assert.ok(msg.includes('Authorized JavaScript origins'));
  assert.equal(isUnauthorizedDomainError(msg), true);
});

test('buildSharePreviewMeta formats default, personal invite, and group invite previews', () => {
  const base = buildSharePreviewMeta({ origin: 'https://athercom.vercel.app/' });
  assert.equal(base.domain, 'athercom.vercel.app');
  assert.equal(base.imageUrl, 'https://athercom.vercel.app/og-preview.jpg');
  assert.ok(base.title.includes('Meet Campus Chat'));

  const person = buildSharePreviewMeta({
    origin: 'https://athercom.vercel.app',
    addUid: 'usr_123',
    refHandle: 'kshiraj',
    senderName: 'Kshiraj',
  });
  assert.ok(person.title.includes('Kshiraj'));
  assert.ok(person.url.includes('add=usr_123'));

  const grp = buildSharePreviewMeta({
    origin: 'https://athercom.vercel.app',
    joinId: 'grp_99',
    groupName: 'Finals Prep',
  });
  assert.ok(grp.title.includes('Finals Prep'));
  assert.ok(grp.url.includes('join=grp_99'));
});


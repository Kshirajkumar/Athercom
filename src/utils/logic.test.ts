import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateUsername,
  validateEmail,
  filterChats,
  filterContacts,
  toggleEventRsvp,
  countUnreadAlerts,
  markAllAlertsRead,
  splitHighlightParts,
  checkTttWinner,
  pickTttBotMove,
  createC4Board,
  dropC4Disc,
  checkC4Winner,
  formatClockTime,
} from './logic';
import { INITIAL_STATE } from '../data/seed';

test('validateUsername accepts valid handles and rejects invalid ones', () => {
  assert.deepEqual(validateUsername('@nila_07'), { valid: true, clean: 'nila_07' });
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('this_username_is_far_too_long').valid, false);
  assert.equal(validateUsername('bad handle!').valid, false);
});

test('validateEmail verifies basic college email format', () => {
  assert.equal(validateEmail('nila@campus.edu'), true);
  assert.equal(validateEmail('invalid-email'), false);
});

test('filterChats filters by group, unread, and query', () => {
  const groups = filterChats(INITIAL_STATE.chats, 'groups', '');
  assert.equal(groups.length, 2);
  assert.ok(groups.every((c) => c.isGroup));

  const unread = filterChats(INITIAL_STATE.chats, 'unread', '');
  assert.equal(unread.length, 2);

  const byQuery = filterChats(INITIAL_STATE.chats, 'all', 'library');
  assert.equal(byQuery.length, 1);
  assert.equal(byQuery[0].id, 'asha');
});

test('filterContacts matches name, username, and status', () => {
  assert.equal(filterContacts(INITIAL_STATE.contacts, '@kiran').length, 1);
  assert.equal(filterContacts(INITIAL_STATE.contacts, 'Online').length, 2);
});

test('toggleEventRsvp flips going state and attendee count', () => {
  const toggled = toggleEventRsvp(INITIAL_STATE.events, 'open-mic');
  const openMic = toggled.find((e) => e.id === 'open-mic')!;
  assert.equal(openMic.going, true);
  assert.equal(openMic.attendees, 69);

  const reverted = toggleEventRsvp(toggled, 'open-mic');
  const openMic2 = reverted.find((e) => e.id === 'open-mic')!;
  assert.equal(openMic2.going, false);
  assert.equal(openMic2.attendees, 68);
});

test('alerts unread count and markAllAlertsRead work properly', () => {
  assert.equal(countUnreadAlerts(INITIAL_STATE.alerts), 4);
  const read = markAllAlertsRead(INITIAL_STATE.alerts);
  assert.equal(countUnreadAlerts(read), 0);
});

test('splitHighlightParts isolates matching query case-insensitively', () => {
  const parts = splitHighlightParts('the Lab record is due', 'lab');
  assert.deepEqual(parts, [
    { text: 'the ', match: false },
    { text: 'Lab', match: true },
    { text: ' record is due', match: false },
  ]);
});

test('tic-tac-toe winner detection and bot blocking', () => {
  const winning = ['X', 'X', 'X', null, 'O', null, 'O', null, null] as const;
  assert.equal(checkTttWinner([...winning]).winner, 'X');

  const blockBoard = ['X', 'X', null, null, 'O', null, null, null, null] as const;
  assert.equal(pickTttBotMove([...blockBoard], 'O'), 2);
});

test('connect four drop and horizontal win detection', () => {
  let board = createC4Board();
  for (let c = 0; c < 4; c++) {
    const res = dropC4Disc(board, c, 'R');
    assert.ok(res);
    board = res.board;
  }
  assert.equal(checkC4Winner(board), 'R');
});

test('formatClockTime formats minutes and seconds', () => {
  assert.equal(formatClockTime(0), '0:00');
  assert.equal(formatClockTime(75), '1:15');
  assert.equal(formatClockTime(605), '10:05');
});

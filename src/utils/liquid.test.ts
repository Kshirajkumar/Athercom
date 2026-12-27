import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUsernameSuggestions,
  computeSlidingThumbOffset,
  generateWaveformBars,
  getMoodPreset,
  isMoodId,
  summarizeReactions,
  toggleMessageReaction,
} from './liquid';

test('getMoodPreset returns matching mood and falls back to aurora', () => {
  assert.equal(getMoodPreset('sunset').id, 'sunset');
  assert.equal(getMoodPreset('unknown').id, 'aurora');
  assert.equal(isMoodId('midnight'), true);
  assert.equal(isMoodId('neon'), false);
});

test('computeSlidingThumbOffset clamps bounds and flips for RTL', () => {
  assert.equal(computeSlidingThumbOffset(0, 5), 0);
  assert.equal(computeSlidingThumbOffset(2, 5), 200);
  assert.equal(computeSlidingThumbOffset(9, 5), 400);
  assert.equal(computeSlidingThumbOffset(-3, 5), 0);
  assert.equal(computeSlidingThumbOffset(2, 5, true), -200);
  assert.equal(computeSlidingThumbOffset(1, 0), 0);
});

test('toggleMessageReaction toggles reactions immutably and summarizes counts', () => {
  const initial = {};
  const added1 = toggleMessageReaction(initial, 'm1', '🔥', 'u1');
  const added2 = toggleMessageReaction(added1, 'm1', '🔥', 'u2');
  const added3 = toggleMessageReaction(added2, 'm1', '👍', 'u1');

  assert.deepEqual(initial, {});
  const summary = summarizeReactions(added3.m1, 'u1');
  assert.equal(summary[0].emoji, '🔥');
  assert.equal(summary[0].count, 2);
  assert.equal(summary[0].reactedByMe, true);
  assert.equal(summary[1].emoji, '👍');
  assert.equal(summary[1].count, 1);

  const removed = toggleMessageReaction(added3, 'm1', '🔥', 'u1');
  assert.deepEqual(removed.m1['🔥'], ['u2']);
  const cleared = toggleMessageReaction(toggleMessageReaction(removed, 'm1', '🔥', 'u2'), 'm1', '👍', 'u1');
  assert.equal(cleared.m1, undefined);
});

test('buildUsernameSuggestions produces valid unique handles', () => {
  const list = buildUsernameSuggestions('@Alex Rivera!!');
  assert.ok(list.length >= 3);
  for (const item of list) {
    assert.ok(item.length >= 3 && item.length <= 20);
    assert.match(item, /^[a-z0-9_]+$/);
  }
  assert.deepEqual(buildUsernameSuggestions('a'), ['campus', 'campus_dev', 'campus_live', 'campus_26']);
});

test('generateWaveformBars is deterministic and bounded', () => {
  const a = generateWaveformBars('msg-42', 16);
  const b = generateWaveformBars('msg-42', 16);
  assert.deepEqual(a, b);
  assert.equal(a.length, 16);
  assert.ok(a.every((h) => h >= 0.24 && h <= 1));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLudoState,
  ludoApplyMove,
  ludoApplyRoll,
  ludoLegalTokens,
  ludoTrackCell,
} from './ludo';

test('creates a valid 2–4 player game with tokens in base', () => {
  for (const count of [2, 3, 4] as const) {
    const state = createLudoState(count);
    assert.equal(state.positions.length, count);
    assert.ok(state.positions.every((row) => row.every((p) => p === -1)));
  }
});

test('only a six releases a token from base', () => {
  const state = createLudoState();
  assert.deepEqual(ludoLegalTokens(state, 5), []);
  assert.deepEqual(ludoLegalTokens(state, 6), [0, 1, 2, 3]);
});

test('requires an exact roll to finish', () => {
  const state = createLudoState();
  state.positions[0][0] = 55;
  assert.deepEqual(ludoLegalTokens(state, 3), []);
  assert.deepEqual(ludoLegalTokens(state, 2), [0]);
});

test('advances turn when no token can move', () => {
  const state = createLudoState();
  const next = ludoApplyRoll(state, 3);
  assert.equal(next.currentPlayer, 1);
  assert.equal(next.lastRoll, null);
});

test('maps each player to a distinct starting track segment', () => {
  assert.equal(ludoTrackCell(0, 1), 0);
  assert.equal(ludoTrackCell(1, 1), 13);
  assert.equal(ludoTrackCell(2, 1), 26);
  assert.equal(ludoTrackCell(3, 1), 39);
});

test('rejects a move without a roll and invalid token selection', () => {
  const state = createLudoState();
  assert.throws(() => ludoApplyMove(state, 0), /Roll the dice/);
  assert.throws(() => ludoApplyMove({ ...state, lastRoll: 2 }, 0), /cannot make/);
});

test('a six grants another roll after moving', () => {
  const rolled = ludoApplyRoll(createLudoState(), 6);
  const moved = ludoApplyMove(rolled, 0).state;
  assert.equal(moved.currentPlayer, 0);
});

test('three consecutive sixes forfeit the turn', () => {
  let state = createLudoState();
  state = ludoApplyRoll(state, 6);
  state = ludoApplyMove(state, 0).state;
  state = ludoApplyRoll(state, 6);
  state = ludoApplyMove(state, 1).state;
  state = ludoApplyRoll(state, 6);
  assert.equal(state.currentPlayer, 1);
  assert.equal(state.lastRoll, null);
});

test('a player wins only after all four tokens reach home', () => {
  const state = createLudoState();
  state.positions[0] = [57, 57, 57, 56];
  const rolled = ludoApplyRoll(state, 1);
  const result = ludoApplyMove(rolled, 3);
  assert.equal(result.state.winner, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { isAppRootSnapshot, type AppNavigationSnapshot } from '../hooks/useAppBackNavigation';

const snapshot = (overrides: Partial<AppNavigationSnapshot> = {}): AppNavigationSnapshot => ({
  screen: 'chats',
  chatId: null,
  roomId: null,
  gameId: null,
  gameSessionId: null,
  ...overrides,
});

test('the chat list is the guarded application home screen', () => {
  assert.equal(isAppRootSnapshot(snapshot()), true);
});

test('a detail screen is not treated as the application root', () => {
  assert.equal(isAppRootSnapshot(snapshot({ screen: 'chat', chatId: 'chat-1' })), false);
  assert.equal(isAppRootSnapshot(snapshot({ screen: 'group', chatId: 'chat-1' })), false);
  assert.equal(isAppRootSnapshot(snapshot({ screen: 'settings' })), false);
});

test('active room and game sessions are not treated as the application root', () => {
  assert.equal(isAppRootSnapshot(snapshot({ roomId: 'room-1' })), false);
  assert.equal(isAppRootSnapshot(snapshot({ gameId: 'ludo' })), false);
  assert.equal(isAppRootSnapshot(snapshot({ gameSessionId: 'game-1' })), false);
});

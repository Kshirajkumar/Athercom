import { useEffect, useRef } from 'react';
import type { GameId, ScreenId } from '../types';

export interface AppNavigationSnapshot {
  screen: ScreenId;
  chatId: string | null;
  roomId: string | null;
  gameId: GameId | null;
  gameSessionId: string | null;
}

interface AppNavigationHistoryState {
  __athercomNavigation: true;
  snapshot: AppNavigationSnapshot;
}

export function isAppRootSnapshot(snapshot: AppNavigationSnapshot): boolean {
  return (
    snapshot.screen === 'chats' &&
    snapshot.roomId === null &&
    snapshot.gameId === null &&
    snapshot.gameSessionId === null
  );
}

/**
 * Mirrors in-app navigation into the same-document browser history.
 *
 * Android system Back, Chrome's back gesture, and the browser Back button then
 * restore the previous Athercom screen instead of navigating away from the app.
 * A duplicate home entry acts as a guard so the first Back at the home screen
 * remains inside Athercom.
 */
export function useAppBackNavigation(
  snapshot: AppNavigationSnapshot,
  restore: (snapshot: AppNavigationSnapshot) => void
): void {
  const snapshotRef = useRef(snapshot);
  const restoreRef = useRef(restore);
  const lastSnapshotKeyRef = useRef<string | null>(null);

  snapshotRef.current = snapshot;
  restoreRef.current = restore;

  useEffect(() => {
    const toHistoryState = (value: AppNavigationSnapshot): AppNavigationHistoryState => ({
      __athercomNavigation: true,
      snapshot: value,
    });

    const initialSnapshot = snapshotRef.current;
    const existingState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    const rootState = toHistoryState(initialSnapshot);

    // Preserve unrelated history metadata while marking this document as an app.
    window.history.replaceState(
      { ...existingState, ...rootState },
      '',
      window.location.href
    );
    // Keep one in-app entry behind the initial screen for reliable Android Back handling.
    window.history.pushState(rootState, '', window.location.href);
    lastSnapshotKeyRef.current = JSON.stringify(initialSnapshot);

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as AppNavigationHistoryState | null;
      if (state?.__athercomNavigation && state.snapshot) {
        const target = state.snapshot;
        lastSnapshotKeyRef.current = JSON.stringify(target);
        restoreRef.current(target);

        // At the home screen, add the guard entry again so Back cannot close
        // the Chrome tab or navigate to the page that opened Athercom.
        if (isAppRootSnapshot(target)) {
          window.history.pushState(toHistoryState(target), '', window.location.href);
        }
        return;
      }

      // A foreign history entry should never become the destination of an
      // in-app Back gesture. Restore the latest app state and keep the guard.
      const current = snapshotRef.current;
      lastSnapshotKeyRef.current = JSON.stringify(current);
      window.history.pushState(toHistoryState(current), '', window.location.href);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const key = JSON.stringify(snapshot);
    if (lastSnapshotKeyRef.current === null) {
      lastSnapshotKeyRef.current = key;
      return;
    }
    if (lastSnapshotKeyRef.current === key) return;

    lastSnapshotKeyRef.current = key;
    const historyState: AppNavigationHistoryState = {
      __athercomNavigation: true,
      snapshot,
    };
    window.history.pushState(historyState, '', window.location.href);
  }, [
    snapshot.screen,
    snapshot.chatId,
    snapshot.roomId,
    snapshot.gameId,
    snapshot.gameSessionId,
  ]);
}

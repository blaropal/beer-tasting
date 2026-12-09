import { useEffect } from 'react';
import type { RoomTheme } from '@beer/shared';

/**
 * Applies a room's theme (DESIGN.md §11.7) to the whole page while mounted:
 * `data-theme` on <html> swaps the colour tokens. Undefined (no snapshot
 * yet) keeps the standard look.
 */
export function useRoomTheme(theme: RoomTheme | undefined): void {
  useEffect(() => {
    if (theme !== 'CHRISTMAS') return;
    const root = document.documentElement;
    root.dataset.theme = 'christmas';
    return () => {
      delete root.dataset.theme;
    };
  }, [theme]);
}

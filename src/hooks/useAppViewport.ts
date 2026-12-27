import { useEffect, useState } from 'react';

/**
 * Syncs `--app-height` to `window.visualViewport.height` so the app shell and sticky chat
 * composer adapt cleanly above Android/iOS soft keyboards without overlap or clipping.
 */
export function useAppViewport() {
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const update = () => {
      const h = Math.round(vv.height);
      document.documentElement.style.setProperty('--app-height', `${h}px`);
      // Treat > 130px drop from screen/inner height as an open soft keyboard on touch viewports
      const isNarrow = window.innerWidth < 1024;
      const heightDrop = window.innerHeight - vv.height;
      setKeyboardOpen(isNarrow && heightDrop > 130);
    };

    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('orientationchange', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return { keyboardOpen };
}

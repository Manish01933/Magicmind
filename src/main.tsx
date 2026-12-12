import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Evict any legacy cached Service Worker / Workbox cache from previous deployments
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker
    .getRegistrations()
    .then(async (regs) => {
      if (regs.length === 0) return;
      await Promise.all(
        regs.map(async (reg) => {
          try {
            await reg.update();
          } catch {
            // ignore update check failure
          }
          return reg.unregister();
        })
      );
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if (hadController) {
        window.location.reload();
      }
    })
    .catch(() => {
      // ignore SW cleanup errors
    });
}

createRoot(document.getElementById('root')!).render(<App />);

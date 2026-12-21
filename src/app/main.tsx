import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import '../styles/fonts.css';
import '../styles/tokens.css';
import '../styles/base.css';
import { applyLocale, messagesReady } from '../i18n';
import { onModes } from '../modes/store';
import { startBackupIfOn } from '../sync/key';
import { applyDisplay, setAutoNight } from './display';
import { isMapRoute } from './nav';
import { holdForMap, whenQuiet } from './quiet';
import { appRoutes } from './routes';
import { switchToNewVersion, watchForNewVersion } from './update';
import './shell.css';

// Theme before the first paint, so a dark or low-glare screen never flashes light. "Automatic" turns to Low glare
// between sunset and sunrise (night mode).
onModes((s) => setAutoNight(s.night.on));
applyLocale();
applyDisplay();

// On a map screen the live map comes before the work that can wait (quiet.ts); the map home takes over from here.
if (isMapRoute(location.pathname)) holdForMap();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

function open(at: HTMLElement) {
  createRoot(at).render(
    <StrictMode>
      <RouterProvider router={createBrowserRouter(appRoutes)} />
    </StrictMode>,
  );
}

// The opening picture (index.html) goes on the glass before the app starts its first long piece of work. A page opened
// in the background paints nothing, so it does not wait.
const painted = new Promise<void>((resolve) => {
  if (document.visibilityState === 'hidden') return resolve();
  requestAnimationFrame(() => setTimeout(resolve));
  setTimeout(resolve, 1000);
});
// English is part of the start download; another language's first words come beside it.
// A new version that is ready takes over here, before anything is drawn: the page reloads and the picture stays.
void Promise.all([painted, messagesReady('first')?.catch(() => undefined), switchToNewVersion()]).then(([, , reloading]) => {
  if (!reloading) open(root);
});

// Backup of needs and places: only on devices where the person turned it on (src/sync).
whenQuiet(startBackupIfOn);

// The rest of the language, for the next screen.
whenQuiet(() => void messagesReady()?.catch(() => undefined), true);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // Keeping a copy of the app for the next visit without signal can wait until this one has drawn.
  whenQuiet(() => void navigator.serviceWorker.register('/sw.js'));
  watchForNewVersion();
}

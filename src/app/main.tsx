import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import '../styles/fonts.css';
import '../styles/tokens.css';
import '../styles/base.css';
import { applyLocale } from '../i18n';
import { onModes } from '../modes/store';
import { startBackupIfOn } from '../sync/key';
import { applyDisplay, setAutoNight } from './display';
import { appRoutes } from './routes';
import './shell.css';

// Theme before the first paint, so a dark or low-glare screen never flashes light. "Automatic" turns to Low glare
// between sunset and sunrise (night mode).
onModes((s) => setAutoNight(s.night.on));
applyLocale();
applyDisplay();

const router = createBrowserRouter(appRoutes);
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

// Backup of needs and places: only on devices where the person turned it on (src/sync).
startBackupIfOn();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  void navigator.serviceWorker.register('/sw.js');
}

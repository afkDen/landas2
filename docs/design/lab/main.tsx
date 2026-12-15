/**
 * Design lab: prototype screens for the art directions, served by the app's Vite dev server (never built).
 *
 * Open http://127.0.0.1:3101/docs/design/lab/index.html for the list, or
 * ?d=<direction>&s=<screen>&theme=light|dark for one screen.
 *
 * Each direction lives in docs/design/directions/<direction>/ and exports from `screens.tsx`:
 *   export const meta = { name: 'Direction name', summary: 'one line' };
 *   export const screens: Record<string, { title: string; render: () => JSX.Element }> = { home: …, search: … };
 * The direction imports its own CSS from screens.tsx; only one direction loads per page, so styles never mix.
 */
import { StrictMode, Suspense, lazy, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';

type Screen = { title: string; render: () => JSX.Element };
type DirectionModule = { meta?: { name: string; summary?: string }; screens: Record<string, Screen> };

const modules = import.meta.glob<DirectionModule>('../directions/*/screens.tsx');
const dirName = (path: string) => path.split('/').at(-2)!;

const q = new URLSearchParams(location.search);
const d = q.get('d');
const s = q.get('s');
const theme = q.get('theme');
if (theme) document.documentElement.dataset.theme = theme;

function Index() {
  return (
    <main style={{ font: '16px/1.5 system-ui', padding: 24 }}>
      <h1>LANDAS design lab</h1>
      <p>Directions found: {Object.keys(modules).map(dirName).join(', ') || 'none yet'}.</p>
      <ul>
        {Object.keys(modules).map((p) => (
          <li key={p}>
            <a href={`?d=${dirName(p)}`}>{dirName(p)}</a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function load(): ComponentType {
  const path = Object.keys(modules).find((p) => dirName(p) === d);
  if (!path) return Index;
  return lazy(async () => {
    const mod = await modules[path]();
    if (!s || !mod.screens[s]) {
      return {
        default: () => (
          <main style={{ font: '16px/1.5 system-ui', padding: 24 }}>
            <h1>{mod.meta?.name ?? d}</h1>
            <p>{mod.meta?.summary}</p>
            <ul>
              {Object.entries(mod.screens).map(([k, v]) => (
                <li key={k}>
                  <a href={`?d=${d}&s=${k}`}>{v.title}</a>
                </li>
              ))}
            </ul>
          </main>
        ),
      };
    }
    const Screen = () => mod.screens[s].render();
    return { default: Screen };
  });
}

const View = load();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={null}>
      <View />
    </Suspense>
  </StrictMode>,
);

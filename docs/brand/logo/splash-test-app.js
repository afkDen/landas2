// Fake app for the splash test pages: waits ?hold= ms (default 0), then replaces #root like a first React render.
const hold = Number(new URLSearchParams(location.search).get('hold') ?? 0);
const mount = () => {
  const root = document.getElementById('root');
  const app = document.createElement('main');
  app.textContent = 'App mounted';
  app.style.cssText = 'font:600 20px system-ui;padding:24px';
  root.replaceChildren(app);
  requestAnimationFrame(() => { performance.mark('app-mounted'); window.__mounted = performance.now(); });
};
setTimeout(mount, hold);

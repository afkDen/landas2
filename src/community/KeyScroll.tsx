import { useEffect, useRef } from 'react';

/**
 * A step with only text to read can be longer than the sheet. With no control inside it, a keyboard could not scroll it
 * in every browser, so the sheet itself takes focus, and only while there is something to scroll.
 */
export function KeyScroll() {
  const at = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const body = at.current?.closest<HTMLElement>('.r2-sheet-body, .r2-panel-body');
    if (!body) return;
    const set = () => {
      const more = body.scrollHeight > body.clientHeight + 1;
      if (more && !body.querySelector('a[href], button, input')) body.tabIndex = 0;
      else body.removeAttribute('tabindex');
    };
    const watch = new ResizeObserver(set);
    watch.observe(body);
    for (const child of body.children) watch.observe(child);
    return () => {
      watch.disconnect();
      body.removeAttribute('tabindex');
    };
  }, []);
  return <span ref={at} hidden />;
}

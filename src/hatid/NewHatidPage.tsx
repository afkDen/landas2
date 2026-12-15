import { useState } from 'react';
import { m } from '../i18n';
import { Civic, Path } from '../community/Civic';
import { Icon } from '../ui/Icon';
export function Component() {
  const [notice, setNotice] = useState('');
  const url = new URL('/h/check-in', window.location.origin).href;
  async function share() {
    setNotice('');
    if (navigator.share) {
      try {
        await navigator.share({ text: m.atlas_civic_message(), url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice(m.atlas_civic_copied());
    } catch {
      setNotice(m.atlas_civic_manual());
    }
  }
  return (
    <Civic
      title={m.atlas_civic_hatid()}
      intro={m.atlas_civic_hatid_intro()}
      note={
        <>
          <Icon name="info" />
          <p>{m.atlas_civic_aid()}</p>
        </>
      }
    >
      <h2>{m.atlas_civic_preview()}</h2>
      <p>{m.atlas_civic_shared()}</p>
      <label>
        {m.atlas_civic_link()}
        <input className="civic-input" readOnly value={url} onFocus={(e) => e.target.select()} />
      </label>
      <button className="btn btn-primary" type="button" onClick={() => void share()}>
        <Icon name="share" />
        {typeof navigator.share === 'function' ? m.atlas_civic_share() : m.atlas_civic_copy()}
      </button>
      <div role="status">{notice}</div>
      <Path to="/h/check-in" icon="call">
        {m.atlas_civic_view()}
      </Path>
    </Civic>
  );
}

/**
 * Place search field: the WAI-ARIA APG "combobox with listbox popup" pattern, list autocomplete with manual selection
 * (https://www.w3.org/WAI/ARIA/apg/patterns/combobox/ , editable combobox with list autocomplete).
 *
 * Keys, with focus always staying in the field (options are pointed to with aria-activedescendant):
 *   Down / Up        open the list, move through the options (wraps)
 *   Alt+Down         open the list without moving
 *   Enter            pick the highlighted option
 *   Escape           close the list; pressed again (list closed), clear the field
 *   Tab              leave the field; the list closes
 * Screen readers hear the result count in plain words ("5 places found.") from a polite status region, once typing
 * pauses. Every option and button is at least 56 / 48 px tall (DESIGN.md §7).
 *
 * Two homes: a plain field on a page (plan a walk), and the map home, where `shell` turns it into one task: only the field
 * until it is opened, then results that stay while the phone's keyboard comes and goes, and Escape leaves it.
 */
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale } from '../i18n';
import { m } from '../i18n/paraglide/messages.js';
import { useSaved } from '../places/use-saved';
import { Icon } from '../ui/Icon';
import { whenQuiet } from '../app/quiet';
import { getSearch } from './client';
import type { BBox, LngLat, SearchResponse, SearchResult } from './engine';
import { kindIcon, kindLabel } from './kinds';
import { readRecent } from './recent';
import { savedMatches, withSaved, type OwnPlace } from './saved-matches';
import './search.css';

const TYPE_PAUSE_MS = 120;
const ANNOUNCE_PAUSE_MS = 700;
const SLOW_MS = 900;

function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export interface SearchBoxProps {
  onSelect(place: SearchResult): void;
  /** The map view, so nearby places come first. */
  bbox?: BBox;
  /** Where to look when there is no map view. */
  near?: LngLat;
  focusOnEntry?: boolean;
  /** Search as the map home's task: closed it is only a field. */
  shell?: { open: boolean; onOpen(): void; onLeave(): void };
  /** Text to start with (coming back to a search). */
  initialQuery?: string;
  onQuery?(query: string): void;
  /** The places now listed. */
  onOptions?(places: SearchResult[]): void;
  /** A value at the end of a place's row, such as its walking time. */
  end?(place: SearchResult): ReactNode;
  /** One more line about a place. */
  note?(place: SearchResult): string | undefined;
}

const NONE: SearchResult[] = [];

export function SearchBox({ onSelect, bbox, near, focusOnEntry, shell, initialQuery = '', onQuery, onOptions, end, note }: SearchBoxProps) {
  const closed = !!shell && !shell.open;
  const id = useId();
  const inputId = `${id}-input`;
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const inputRef = useRef<HTMLInputElement>(null);
  const keyboardMove = useRef(false);
  const online = useOnline();

  const [query, setText] = useState(initialQuery);
  const setQuery = useCallback((q: string) => {
    setText(q);
    onQuery?.(q);
  }, [onQuery]);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [recent] = useState<SearchResult[]>(() => readRecent());
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const [slow, setSlow] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [retry, setRetry] = useState(0);

  const trimmed = query.trim();
  const showingRecent = trimmed.length === 0;
  const settled = response !== null && response.query === query;
  const locale = useLocale();
  const { places, shortcuts } = useSaved();
  const own = useMemo(() => {
    const all: OwnPlace[] = places.map((place) => ({ place }));
    if (shortcuts.work) all.unshift({ place: shortcuts.work, label: m.shell_saved_work() });
    if (shortcuts.home) all.unshift({ place: shortcuts.home, label: m.shell_saved_home() });
    return savedMatches(query, all);
  }, [places, shortcuts, query]);
  const found = settled && trimmed.length >= 2 ? response.results : NONE;
  const matches = useMemo(() => withSaved(own, found), [own, found]);
  const options = showingRecent ? recent : matches;
  const noMatch = !showingRecent && settled && options.length === 0 && trimmed.length >= 2;
  const offlineMiss = noMatch && (response.offline || !online);
  const expanded = !closed && (open || !!shell) && options.length > 0;
  useEffect(() => onOptions?.(options), [onOptions, options]);

  // Search while typing: a short pause, newest answer wins.
  useEffect(() => {
    if (trimmed.length < 2 || closed) return;
    let cancelled = false;
    const slowTimer = window.setTimeout(() => !cancelled && setSlow(true), SLOW_MS);
    const timer = window.setTimeout(async () => {
      try {
        const res = await getSearch().search(query, { bbox, near, english: locale === 'en' });
        if (cancelled || res.stale) return;
        // The same words asked again (the map settled on a spot) keep the walker's place in the list.
        setResponse(res);
      } finally {
        window.clearTimeout(slowTimer);
        if (!cancelled) setSlow(false);
      }
    }, TYPE_PAUSE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(slowTimer);
    };
  }, [query, trimmed, bbox, near, retry, closed, locale]);

  useEffect(() => {
    if (focusOnEntry) inputRef.current?.focus();
  }, [focusOnEntry]);

  // Warm the worker (and the small national list) as soon as the field is in use, or once the map has drawn.
  useEffect(() => {
    if (closed) return whenQuiet(() => void getSearch().ready());
    void getSearch().ready();
  }, [closed]);

  // Say what changed, in plain words, once typing pauses.
  useEffect(() => {
    let text = '';
    if (slow) text = m.search_status_searching();
    else if (showingRecent) text = open && recent.length ? m.search_status_recent({ count: recent.length }) : '';
    else if (noMatch)
      text = offlineMiss ? m.search_offline_no_match_body() : m.search_no_match_body({ searchText: trimmed });
    else if (settled) text = m.search_status_count({ count: options.length });
    const t = window.setTimeout(() => setAnnouncement(text), text ? ANNOUNCE_PAUSE_MS : 0);
    return () => window.clearTimeout(t);
  }, [slow, showingRecent, open, recent.length, noMatch, offlineMiss, trimmed, settled, options.length]);

  const choose = useCallback(
    (place: SearchResult) => {
      setOpen(false);
      onSelect(place);
    },
    [onSelect],
  );

  const clear = () => {
    setQuery('');
    setSlow(false);
    setActive(-1);
    setResponse(null);
  };

  const focusField = (selectAll = false) => {
    inputRef.current?.focus();
    if (selectAll) inputRef.current?.select();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const n = options.length;
    keyboardMove.current = e.key === 'ArrowDown' || e.key === 'ArrowUp';
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!n) return;
        if (e.altKey) return setOpen(true);
        if (!expanded) {
          setOpen(true);
          setActive(0);
        } else setActive((a) => (a + 1) % n);
        return;
      case 'ArrowUp':
        e.preventDefault();
        if (!n) return;
        if (!expanded) {
          setOpen(true);
          setActive(n - 1);
        } else setActive((a) => (a <= 0 ? n - 1 : a - 1));
        return;
      case 'Enter':
        if (expanded && active >= 0 && active < n) {
          e.preventDefault();
          choose(options[active]!);
        }
        return;
      case 'Escape':
        if (shell) {
          if (closed) return;
          e.preventDefault();
          e.stopPropagation();
          if (active >= 0) setActive(-1);
          else if (query) clear();
          else shell.onLeave();
        } else if (expanded) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
        } else if (query) {
          e.preventDefault();
          clear();
        }
        return;
      case 'Tab':
        setOpen(false);
        return;
    }
  };

  useEffect(() => {
    if (keyboardMove.current && expanded && active >= 0) {
      keyboardMove.current = false;
      document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [expanded, active, id]);

  const optionId = (i: number) => `${id}-opt-${i}`;

  return (
    <div className="srch" data-shell={shell ? (closed ? 'closed' : 'open') : undefined}>
      <label className="sr" htmlFor={inputId}>
        {m.search_field_label()}
      </label>
      <div className="srch-field">
        {shell?.open ? (
          <button type="button" className="srch-leave" aria-label={m.find_search_leave()} onClick={shell.onLeave}><Icon name="back" weight="bold" /></button>
        ) : (
          <Icon name="search" className="srch-field-icon" />
        )}
        <input
          ref={inputRef}
          id={inputId}
          className="srch-input"
          type="text"
          inputMode="search"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
          aria-describedby={showingRecent && !closed ? hintId : undefined}
          aria-keyshortcuts={shell ? '/' : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder={m.search_field_placeholder()}
          value={query}
          onClick={() => closed && shell.onOpen()}
          onChange={(e) => {
            if (closed) shell.onOpen();
            setQuery(e.target.value);
            setSlow(false);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setOpen(true);
            if (closed) shell.onOpen();
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {closed && <kbd aria-hidden="true">/</kbd>}
        {query && !closed && (
          <button
            type="button"
            className="srch-clear"
            aria-label={m.search_clear_button()}
            onClick={() => {
              clear();
              focusField();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      {showingRecent && !closed && (
        <p id={hintId} className="srch-hint">
          {m.search_hint()}
        </p>
      )}
      {!online && !showingRecent && !noMatch && settled && response.incomplete && (
        <p className="srch-note">{m.search_offline_note()}</p>
      )}

      {showingRecent && !closed && !recent.length && (
        <div className="srch-examples">
          <h2 className="t-title">{m.search_examples()}</h2>
          {[m.search_market(), m.search_hall(), m.search_church()].map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => {
                setQuery(term);
                setActive(-1);
                focusField();
              }}
            >
              <Icon name="search" />
              {term}
            </button>
          ))}
        </div>
      )}
      {showingRecent && expanded && <h2 className="t-title">{m.search_recent_aria()}</h2>}
      <ul
        id={listId}
        role="listbox"
        className="srch-list"
        aria-label={showingRecent ? m.search_recent_aria() : m.search_results_aria()}
        hidden={!expanded}
      >
        {options.map((r, i) => {
          const saved = !showingRecent && i < own.length;
          return (<li
            key={`${r.id}-${i}`}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            className="srch-opt"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(r)}
            onMouseMove={() => {
              keyboardMove.current = false;
              if (active !== i) setActive(i);
            }}
          >
            <Icon name={saved ? 'saved' : kindIcon(r.kind)} className="srch-opt-icon" />
            <span className="srch-opt-text">
              <span className="srch-opt-name">{r.name}</span>
              <span className="srch-opt-meta">
                <span>{saved ? (r.id === shortcuts.home?.id ? m.shell_saved_home() : r.id === shortcuts.work?.id ? m.shell_saved_work() : m.shell_saved_title()) : kindLabel(r.kind)}</span>
                {r.area && <span className="srch-opt-area">{r.area}</span>}
              </span>
              {note?.(r) && <span className="srch-opt-note">{note(r)}</span>}
              {r.approx && <span className="srch-opt-note">{m.search_result_approx()}</span>}
              {!online && r.fromDevice && <span className="srch-opt-note">{m.search_result_downloaded()}</span>}
            </span>
            {end && <span className="srch-opt-end">{end(r)}</span>}
          </li>);
        })}
      </ul>

      {slow && !settled && !closed && <p className="srch-note">{m.search_status_searching()}</p>}

      {noMatch && !closed && (
        <div className="srch-empty">
          <p>{offlineMiss ? m.search_offline_no_match_body() : m.search_no_match_body({ searchText: trimmed })}</p>
          <button
            type="button"
            className="srch-again"
            onClick={() => {
              if (offlineMiss) setRetry((r) => r + 1);
              focusField(true);
            }}
          >
            {offlineMiss ? m.search_offline_button() : m.search_no_match_button()}
          </button>
        </div>
      )}

      <div role="status" aria-live="polite" aria-atomic="true" className="srch-vh">
        {announcement}
      </div>
    </div>
  );
}

import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../src/styles/fonts.css';
import '../../../src/styles/tokens.css';
import '../../../src/styles/base.css';
import { Notice, Sheet, TaskPanel, TimetableRow, type SheetHeight } from '../../../src/ui/AtlasParts';
import { Turtle } from '../../../src/ui/Turtle';
import { LabMap, PLACES, appStyle } from '../../design/lab/LabMap';

const query = new URLSearchParams(location.search);
const theme = query.get('theme');
document.documentElement.dataset.theme = theme === 'night' || theme === 'dark' ? theme : 'light';
const wide = matchMedia('(min-width: 1024px)');
function subscribe(update: () => void) {
  wide.addEventListener('change', update);
  return () => wide.removeEventListener('change', update);
}

const places = [
  { icon: 'home', name: 'Home', detail: 'Legazpi Village', time: 14, distance: '850 m' },
  { icon: 'place', name: 'Ayala Museum', detail: 'Makati Avenue', time: 6, distance: '350 m' },
  { icon: 'save', name: 'Greenbelt Park', detail: 'Legazpi Street', time: 9, distance: '550 m' },
  { icon: 'place', name: 'Ayala Triangle Gardens', detail: 'Paseo de Roxas', time: 12, distance: '700 m' },
  { icon: 'place', name: 'Washington SyCip Park', detail: 'Legazpi Village', time: 18, distance: '1.1 km' },
];

function Preview() {
  const desktop = useSyncExternalStore(subscribe, () => wide.matches);
  const [open, setOpen] = useState(!desktop);
  const [height, setHeight] = useState<SheetHeight>('half');
  const [selected, select] = useState<(typeof places)[number]>();
  const [confirmed, confirm] = useState(false);
  const question = 'Where are you going?';
  const title = selected?.name ?? question;
  const back = () => {
    select(undefined);
    confirm(false);
  };
  const close = () => {
    setOpen(false);
    back();
  };
  const rows = (limit?: number) => (
    <div className="preview-list">
      {places.slice(0, limit).map((place) => (
        <TimetableRow
          key={place.name}
          {...place}
          unit="min"
          onClick={() => {
            select(place);
            setHeight('half');
          }}
        />
      ))}
    </div>
  );
  const list = (limit?: number) => (
    <>
      {rows(limit)}
      <Notice>Rain may make the paths slippery.</Notice>
    </>
  );
  const body = selected ? (
    <>
      <TimetableRow {...selected} unit="min" />
      {confirmed && (
        <p className="preview-picked" role="status">
          You chose {selected.name}.
        </p>
      )}
      <div className="preview-list">
        <Notice tone="blocked">The footbridge is closed. Use the street crossing.</Notice>
      </div>
    </>
  ) : (
    list()
  );
  const action = (
    <button className="btn btn-primary" onClick={confirmed ? back : () => confirm(true)}>
      {confirmed ? 'Choose another place' : 'Choose this place'}
    </button>
  );
  const showAll = (
    <button
      className="btn btn-primary"
      onClick={() => {
        setHeight('full');
        setOpen(true);
      }}
    >
      See all places
    </button>
  );

  return (
    <>
      {desktop && (
        <TaskPanel
          title={open ? question : title}
          onBack={selected && !open ? back : undefined}
          footer={selected && !open ? action : showAll}
          masthead={
            <div className="preview-brand t-title">
              Landas<small>Makati · Preview</small>
            </div>
          }
        >
          {open || !selected ? list(4) : body}
          {(!selected || open) && (
            <div className="preview-rest t-title">
              <Turtle state="idle" size={100} />
              Take your time.
            </div>
          )}
        </TaskPanel>
      )}
      <div className="preview-map">
        <LabMap
          center={PLACES.makatiAyala}
          zoom={16}
          interactive={false}
          style={(ctx) => appStyle(ctx, theme === 'dark' || theme === 'night' ? theme : 'light')}
        />
        <small>© OpenStreetMap contributors</small>
        {!desktop && (
          <button autoFocus className="btn btn-primary preview-open" onClick={() => setOpen(true)}>
            Choose a place
          </button>
        )}
      </div>
      <Sheet
        title={title}
        open={open}
        height={height}
        onClose={close}
        onHeightChange={setHeight}
        expandLabel="Make sheet taller"
        shrinkLabel="Make sheet shorter"
        footer={
          selected ? (
            action
          ) : (
            <button className="btn btn-primary" onClick={height === 'full' ? close : () => setHeight('full')}>
              {height === 'full' ? 'Return to map' : 'See all places'}
            </button>
          )
        }
      >
        {selected && (
          <button className="btn btn-quiet" onClick={back}>
            Back to places
          </button>
        )}
        {body}
        {!selected && (
          <div className="preview-rest t-title">
            <Turtle state="idle" size={100} />
            Take your time.
          </div>
        )}
      </Sheet>
    </>
  );
}

if (import.meta.env.DEV) createRoot(document.getElementById('root')!).render(<Preview />);

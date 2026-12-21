import type { ReactNode } from 'react';
import { m } from '../i18n';
import { Icon } from '../ui/Icon';
import { Panel } from '../ui/Panel';
import { Sheet, type SheetRest } from '../ui/Sheet';
import { useMapShell } from './shell';

/**
 * One task over the map: the phone's sheet or the desktop's panel with the same content. With `back` it gets a Back
 * control: floating over the map on the phone, at the top of the panel on the desktop. `id` changes with the content,
 * so new content arrives with a short rise.
 */
export function Surface({ id, label, children, foot, back, rest, onRest }: {
  id: string;
  label: string;
  children: ReactNode;
  foot?: ReactNode;
  back?: () => void;
  rest?: SheetRest;
  onRest?: (rest: SheetRest) => void;
}) {
  const { wide } = useMapShell();
  const body = <div className="find-body" key={id}>{children}</div>;
  if (wide) {
    return (
      <Panel label={label} foot={foot}>
        {back && <button type="button" className="r2-back find-back" onClick={back}><Icon name="back" weight="bold" />{m.shell_back()}</button>}
        {body}
      </Panel>
    );
  }
  return (
    <>
      {back && (
        <button type="button" className="r2-back r2-back-float find-back-float" onClick={back}>
          <Icon name="back" weight="bold" />
          {m.shell_back()}
        </button>
      )}
      <Sheet label={label} foot={foot} rest={rest} onRest={onRest}>{body}</Sheet>
    </>
  );
}

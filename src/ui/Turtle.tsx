import { Pawikan, type TurtleState } from './Pawikan';
import './turtle.css';

export type { TurtleState };

type TurtleProps = {
  state?: TurtleState;
  size?: number;
  moving?: boolean;
};

function pauseWhenHidden(svg: SVGSVGElement | null) {
  if (!svg) return;
  const update = () => svg.toggleAttribute('data-paused', document.hidden);
  update();
  document.addEventListener('visibilitychange', update);
  return () => document.removeEventListener('visibilitychange', update);
}

export function Turtle({ state = 'idle', size = 96, moving = true }: TurtleProps) {
  return (
    <svg
      key={state}
      ref={moving ? pauseWhenHidden : undefined}
      className="pawikan"
      data-pose={state}
      data-moving={moving}
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 256 256"
    >
      <Pawikan state={state} />
    </svg>
  );
}

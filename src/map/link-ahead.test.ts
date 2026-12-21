import type { Map as MapLibreMap } from 'maplibre-gl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { linkAhead } from './link-ahead';

/** As much of MapLibre's program cache and of WebGL as the real thing uses (maplibre-gl 6.22 `Program`). */
function fake() {
  let built = false;
  let links = 0;
  let drawnUpTo = true;
  let onRender = () => {};
  const gl = {
    LINK_STATUS: 1, ATTACHED_SHADERS: 2,
    getExtension: () => ({ COMPLETION_STATUS_KHR: 3 }),
    SYNC_STATUS: 4, SIGNALED: 5,
    isContextLost: () => false,
    fenceSync: () => ({}), deleteSync: () => {}, flush: () => {},
    getSyncParameter: () => (drawnUpTo ? 5 : 6),
    createProgram: () => ({}),
    shaderSource: () => {}, compileShader: () => {}, attachShader: () => {}, deleteShader: () => {},
    linkProgram: () => void links++,
    getAttachedShaders: () => [],
    getProgramParameter: (_: object, name: number): unknown => (name === 3 ? built : name === 1 ? true : 2),
  };
  const list: ({ failedToCreate?: boolean; program: object } | undefined)[] = [];
  const cache = {
    programs: new Map([['line', new Map([['', new Map([['mercator', list]])]])]]),
    compiled: [] as object[],
    getProgram() {
      if (list[0]) return list[0];
      const program = gl.createProgram();
      (gl.linkProgram as (p: object) => void)(program);
      const failedToCreate = !gl.getProgramParameter(program, 1) && gl.getProgramParameter(program, 2) === 0;
      list[0] = { program, failedToCreate };
      cache.compiled.push(list[0]);
      return list[0];
    },
  };
  const map = { on: (_: string, fn: () => void) => void (onRender = fn), triggerRepaint: vi.fn(), painter: { context: { gl }, programCache: cache } };
  return { map, cache, finish: () => (built = true), links: () => links, draw: () => onRender(), drawsPending: (yes: boolean) => (drawnUpTo = !yes) };
}

describe('programs linked beside the page', () => {
  afterEach(() => void vi.unstubAllGlobals());

  it('says "not there yet" until the driver is done, then hands over the finished program without linking again', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
    const { map, cache, finish, links } = fake();
    const waiting = linkAhead(map as unknown as MapLibreMap);

    const first = cache.getProgram();
    expect(first.failedToCreate).toBe(true);
    expect(waiting()).toBe(true);
    frames.shift()!(0);
    expect(cache.getProgram()).toBe(first);
    expect(map.triggerRepaint).not.toHaveBeenCalled();

    finish();
    frames.shift()!(0);
    const second = cache.getProgram();
    expect(second.failedToCreate).toBe(false);
    expect(second.program).toBe(first.program);
    expect(cache.compiled).toEqual([second]);
    expect(links()).toBe(1);
    expect(map.triggerRepaint).toHaveBeenCalledOnce();
    expect(waiting()).toBe(false);
    expect(frames).toHaveLength(0);
  });

  it('leaves a map alone whose insides it does not know', () => {
    expect(() => linkAhead({} as MapLibreMap)).not.toThrow();
  });

  it('asks the driver nothing while it is still drawing', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn));
    const { map, cache, finish, draw, drawsPending } = fake();
    const waiting = linkAhead(map as unknown as MapLibreMap);
    cache.getProgram();
    drawsPending(true);
    draw();
    finish();
    frames.shift()!(0);
    expect(waiting()).toBe(true);

    drawsPending(false);
    frames.shift()!(0);
    expect(waiting()).toBe(false);
  });
});

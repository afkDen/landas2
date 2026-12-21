/**
 * Lets the graphics driver build the map's shaders beside the page instead of in front of it.
 *
 * MapLibre builds each shader program in the frame that first needs it and then asks whether it linked. That question
 * makes the page stand still until the driver is done: on a first visit, over twenty programs, 60 % of all the time the
 * map kept the page busy. Browsers link beside the page and can say when they are done, through
 * KHR_parallel_shader_compile or, without it, a fence behind the link. So the first request for a program only starts
 * it: for that moment MapLibre is told the program is not there, which it knows how to live with (as after a lost
 * context), and skips that draw. Once the driver reports it built, MapLibre makes its program object around the
 * finished one and the map draws again. A layer appears a few frames later, on a page that never stops answering.
 *
 * It leans on MapLibre's `painter.programCache`, read defensively: when that looks different, the map works as MapLibre
 * ships it. The package version is pinned; link-ahead.test.ts and the map e2e tests cover an upgrade.
 */
import type { Map as MapLibreMap } from 'maplibre-gl';

/** How much of one frame goes to taking in finished programs. */
const FRAME_SHARE_MS = 6;
/** Finished programs wait this long for the ones still building, so they are taken in while the driver is at rest. */
const GATHER_MS = 300;
/** Taking in asks the driver questions, answered after every draw before them. It waits this long for those to finish. */
const DRAWS_MS = 1000;

interface Program {
  failedToCreate?: boolean;
}
type Slots = Map<string, Map<string, Map<string, (Program | undefined)[]>>>;
interface ProgramCache {
  programs: Slots;
  compiled: Program[];
  getProgram: (variant: object) => Program;
}

/** Forgets a program that was not ready, so that it is made again when asked for. */
export function forget(cache: Pick<ProgramCache, 'programs' | 'compiled'>, unready: Program): void {
  for (const byConfig of cache.programs.values()) {
    for (const byProjection of byConfig.values()) {
      for (const list of byProjection.values()) {
        const at = list.indexOf(unready);
        if (at >= 0) list[at] = undefined;
      }
    }
  }
  cache.compiled = cache.compiled.filter((p) => p !== unready);
}

/** Returns whether a layer still waits for its program: the map is not at rest until then, whatever its `idle` says. */
export function linkAhead(map: MapLibreMap): () => boolean {
  const painter = (map as unknown as { painter?: { context?: { gl?: WebGL2RenderingContext }; programCache?: ProgramCache } }).painter;
  const gl = painter?.context?.gl;
  const cache = painter?.programCache;
  if (!gl || !(cache?.programs instanceof Map) || !Array.isArray(cache.compiled) || typeof cache.getProgram !== 'function') return () => false;
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;

  const building = new Map<WebGLProgram, { variant: object; program: Program; fence: WebGLSync | null }>();
  /** The program whose link was just started, and the finished one MapLibre is being given. */
  let started: WebGLProgram | null = null;
  let finished: WebGLProgram | null = null;

  const getProgram = cache.getProgram.bind(cache);
  const createProgram = gl.createProgram.bind(gl);
  const linkProgram = gl.linkProgram.bind(gl);
  const parameter = gl.getProgramParameter.bind(gl);

  // While MapLibre wraps a finished program, making and linking it again is left out.
  gl.createProgram = () => finished ?? createProgram();
  for (const step of ['shaderSource', 'compileShader', 'attachShader'] as const) {
    const real = (gl[step] as (...args: unknown[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[step] = (...args: unknown[]) => {
      if (!finished) real(...args);
    };
  }
  gl.linkProgram = (program) => {
    if (finished) return;
    linkProgram(program);
    started = program;
  };
  gl.getProgramParameter = (program, name) => {
    if (program === started && (name === gl.LINK_STATUS || name === gl.ATTACHED_SHADERS)) return name === gl.LINK_STATUS ? false : 0;
    return parameter(program, name) as unknown;
  };

  const done = (link: WebGLProgram, fence: WebGLSync | null) =>
    parallel ? !!parameter(link, parallel.COMPLETION_STATUS_KHR) : !fence || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED;

  // The end of the latest map frame in the driver's queue.
  let draws: WebGLSync | null = null;
  const drew = () => {
    if (draws) gl.deleteSync(draws);
    draws = building.size ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (draws) gl.flush();
  };
  map.on('render', drew);
  const atRest = () => !draws || gl.getSyncParameter(draws, gl.SYNC_STATUS) === gl.SIGNALED;

  let since = 0;
  /** When finished programs began to wait for the draws ahead of them. */
  let held = 0;
  let taken = false;
  const look = () => {
    if (gl.isContextLost()) building.clear();
    const ready = [...building].filter(([link, { fence }]) => done(link, fence));
    const now = performance.now();
    const gathered = ready.length > 0 && (ready.length === building.size || now - since > GATHER_MS);
    held = gathered ? held || now : 0;
    if (gathered && (atRest() || now - held > DRAWS_MS)) {
      for (const [link, { variant, program, fence }] of ready) {
        // Reading a program's inputs takes a moment too: a few per frame.
        if (performance.now() - now > FRAME_SHARE_MS) break;
        building.delete(link);
        if (fence) gl.deleteSync(fence);
        const shaders = gl.getAttachedShaders(link) ?? [];
        forget(cache, program);
        finished = link;
        try {
          getProgram(variant);
        } finally {
          finished = null;
        }
        for (const shader of shaders) gl.deleteShader(shader);
        taken = true;
      }
    }
    if (building.size) requestAnimationFrame(look);
    if (taken && !building.size) {
      taken = false;
      map.triggerRepaint();
    }
  };

  cache.getProgram = (variant) => {
    started = null;
    const program = getProgram(variant);
    if (started) {
      if (!building.size) {
        since = performance.now();
        requestAnimationFrame(look);
      }
      const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (fence) gl.flush();
      building.set(started, { variant, program, fence });
      started = null;
    }
    return program;
  };
  return () => building.size > 0;
}

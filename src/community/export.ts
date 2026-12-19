/**
 * Map-editor files from verified street checks (SPEC AC19). LANDAS never edits OpenStreetMap itself: these files are
 * loaded into MapRoulette, where a person opens each suggestion in an editor, checks it, and saves it under their own
 * account. Format: MapRoulette task files, one GeoJSON Feature per line with an `id` of `way/<n>`
 * (https://learn.maproulette.org/documentation/task-files/), and the tag-fix `cooperativeWork` block, version 2,
 * type 1 (https://learn.maproulette.org/documentation/creating-cooperative-challenges/), both read 2026-12-20.
 *
 * Two files, because MapRoulette needs every task in one file to carry the same kind of work:
 * - suggested fixes (tag fix): whole ways only, where two people (or a moderator) agree on a value the map lacks;
 * - places to look at (plain tasks): what volunteers saw at corners and crossings, or on part of a way, which a
 *   person has to place on the right node or side themselves.
 * Text in the files is English for map editors; it is never shown on a LANDAS screen.
 */
import { DONE, type TaskStatus } from './agree';
import type { Answers } from './questions';
import { isWalkway, type StreetTask } from './split';

export interface TaskResult {
  key: string;
  status: TaskStatus;
  /** Verified answers only (src/community/agree.ts finalAnswers). */
  answers: Answers;
}

export interface MapRouletteFeature {
  type: 'Feature';
  id: string;
  geometry: { type: 'LineString'; coordinates: Array<[number, number]> } | { type: 'MultiLineString'; coordinates: Array<Array<[number, number]>> };
  properties: Record<string, string | number>;
  cooperativeWork?: {
    meta: { version: 2; type: 1 };
    operations: Array<{
      operationType: 'modifyElement';
      data: { id: string; operations: Array<{ operation: 'setTags'; data: Record<string, string> }> };
    }>;
  };
}

export interface ExportFiles {
  tagFix: MapRouletteFeature[];
  review: MapRouletteFeature[];
}

export const SOURCE = 'LANDAS volunteer street check (two people, or a moderator where they disagreed)';

/** Tags a verified answer implies for a whole way. Empty when the answer is not a whole-way fact. */
export function tagsFor(task: StreetTask, answers: Answers): Record<string, string> {
  const tags: Record<string, string> = {};
  const { facts } = task;
  if (!isWalkway(task.kind) && facts.sidewalk !== 'separate' && facts.sidewalk !== 'mixed') {
    if (answers.sidewalk === 'both' && facts.sidewalk !== 'both') tags.sidewalk = 'both';
    if (answers.sidewalk === 'none' && facts.sidewalk !== 'no') tags.sidewalk = 'no';
  }
  if (isWalkway(task.kind)) {
    if (answers.surface === 'smooth' && facts.smoothness !== 'good') tags.smoothness = 'good';
    if (answers.surface === 'rough' && facts.smoothness !== 'bad') tags.smoothness = 'bad';
    if (answers.surface === 'loose' && facts.surface !== 'unpaved') tags.surface = 'unpaved';
  }
  const lit = { lit: 'yes', some: 'limited', dark: 'no' } as const;
  const want = answers.lighting && answers.lighting !== 'unsure' ? lit[answers.lighting] : undefined;
  if (want && facts.lit !== want) tags.lit = want;
  return tags;
}

/** Plain notes for a map editor about things that sit on nodes or one side, which no whole-way tag can say. */
export function notesFor(task: StreetTask, answers: Answers): string[] {
  const notes: string[] = [];
  if (answers.curbs === 'high') notes.push('High curbs with no ramp at the corners. Check each kerb node (kerb=raised).');
  if (answers.curbs === 'ramped') notes.push('Curbs are lowered or ramped at the corners. Check each kerb node (kerb=lowered or flush).');
  if (answers.ramps === 'no_ramp') notes.push('Steps without a ramp beside them. Check ramp:wheelchair=no on the steps.');
  if (answers.crossings === 'signal') notes.push('A crossing with traffic lights. Check crossing=traffic_signals on the crossing node.');
  if (answers.crossings === 'marked') notes.push('A painted crossing without lights. Check crossing=uncontrolled with crossing:markings.');
  if (answers.crossings === 'none') notes.push('No marked place to cross along this stretch.');
  if (answers.obstacles === 'fixed') notes.push('Something fixed blocks the walking space (a post, pole or built stall). Map it as a barrier where it stands.');
  if (answers.sidewalk === 'one_side' && !isWalkway(task.kind)) notes.push('A sidewalk on one side only. Check which side (sidewalk=left or sidewalk=right).');
  if (!isWalkway(task.kind) && (answers.surface === 'rough' || answers.surface === 'loose'))
    notes.push(`The sidewalk surface is ${answers.surface === 'rough' ? 'cracked or bumpy' : 'loose ground'}. Check sidewalk:surface or sidewalk:smoothness.`);
  return notes;
}

const lineGeometry = (parts: StreetTask[]): MapRouletteFeature['geometry'] =>
  parts.length === 1
    ? { type: 'LineString', coordinates: parts[0]!.line }
    : { type: 'MultiLineString', coordinates: parts.map((p) => p.line) };

/**
 * Builds both files. A whole-way tag is suggested only when every stretch of the way in the mapathon is verified
 * and they all agree; anything partial becomes a note in "places to look at". "Unsure" never leaves LANDAS.
 */
export function buildExport(mapathonName: string, tasks: StreetTask[], results: TaskResult[]): ExportFiles {
  const byKey = new Map(results.map((r) => [r.key, r]));
  const ways = new Map<number, StreetTask[]>();
  for (const t of tasks) ways.set(t.way, [...(ways.get(t.way) ?? []), t]);

  const tagFix: MapRouletteFeature[] = [];
  const review: MapRouletteFeature[] = [];
  for (const [way, parts] of [...ways].sort((a, b) => a[0] - b[0])) {
    parts.sort((a, b) => a.seqStart - b.seqStart);
    const id = `way/${way}`;
    const name = parts.find((p) => p.name)?.name ?? '';
    const verified = parts.map((p) => byKey.get(p.key)).filter((r): r is TaskResult => !!r && DONE.has(r.status));

    // Whole-way tags: every stretch verified, the way wholly inside the area, and the same tags from each stretch.
    if (verified.length === parts.length && parts.every((p) => p.wayInside)) {
      const each = parts.map((p) => tagsFor(p, byKey.get(p.key)!.answers));
      const keys = new Set(each.flatMap((t) => Object.keys(t)));
      const tags: Record<string, string> = {};
      for (const k of keys) if (each.every((t) => t[k] !== undefined && t[k] === each[0]![k])) tags[k] = each[0]![k]!;
      if (Object.keys(tags).length) {
        tagFix.push({
          type: 'Feature',
          id,
          geometry: lineGeometry(parts),
          properties: {
            name,
            suggestion: Object.entries(tags).map(([k, v]) => `${k}=${v}`).join('; '),
            mapathon: mapathonName,
            source: SOURCE,
          },
          cooperativeWork: {
            meta: { version: 2, type: 1 },
            operations: [{ operationType: 'modifyElement', data: { id, operations: [{ operation: 'setTags', data: tags }] } }],
          },
        });
      }
    }

    // Notes: from every verified stretch, plus whole-way tags that could not be suggested because only part was checked.
    const noted = parts.filter((p) => {
      const r = byKey.get(p.key);
      return r && DONE.has(r.status);
    });
    const notes = new Set<string>();
    for (const p of noted) {
      const answers = byKey.get(p.key)!.answers;
      for (const n of notesFor(p, answers)) notes.add(n);
      const partial = !(verified.length === parts.length && parts.every((q) => q.wayInside));
      if (partial) {
        const tags = tagsFor(p, answers);
        if (Object.keys(tags).length)
          notes.add(`Part of this way: ${Object.entries(tags).map(([k, v]) => `${k}=${v}`).join(', ')} (split the way or check the rest first).`);
      }
    }
    if (notes.size) {
      review.push({
        type: 'Feature',
        id,
        geometry: lineGeometry(noted),
        properties: { name, notes: [...notes].join(' '), mapathon: mapathonName, source: SOURCE },
      });
    }
  }
  return { tagFix, review };
}

/** Newline-delimited GeoJSON, one Feature per line, as the MapRoulette API accepts. */
export function toNdjson(features: MapRouletteFeature[]): string {
  return features.map((f) => JSON.stringify(f)).join('\n') + (features.length ? '\n' : '');
}

/** Checks one file against the MapRoulette task-file rules this module relies on. Returns the problems found. */
export function validateTaskFile(text: string): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  const kinds = new Set<boolean>();
  const allowed = new Set(['type', 'id', 'properties', 'geometry', 'cooperativeWork', 'bbox']);
  const lines = text.split('\n').filter((l) => l.length);
  lines.forEach((line, i) => {
    let f: MapRouletteFeature;
    try {
      f = JSON.parse(line);
    } catch {
      problems.push(`line ${i + 1}: not JSON`);
      return;
    }
    if (line.includes('\u001e')) problems.push(`line ${i + 1}: record separator`);
    if (new TextEncoder().encode(line).length > 2 * 1024 * 1024) problems.push(`line ${i + 1}: over 2 MB`);
    if (f.type !== 'Feature') problems.push(`line ${i + 1}: not a Feature`);
    for (const k of Object.keys(f)) if (!allowed.has(k)) problems.push(`line ${i + 1}: member ${k}`);
    if (typeof f.id !== 'string' || !/^(node|way|relation)\/\d+$/.test(f.id)) problems.push(`line ${i + 1}: id`);
    else if (ids.has(f.id.toLowerCase())) problems.push(`line ${i + 1}: duplicate id`);
    else ids.add(f.id.toLowerCase());
    if (!f.geometry || !['LineString', 'MultiLineString'].includes(f.geometry.type)) problems.push(`line ${i + 1}: geometry`);
    if (Object.keys(f.properties ?? {}).some((k) => k.startsWith('mr:'))) problems.push(`line ${i + 1}: reserved property`);
    if (new TextEncoder().encode(JSON.stringify(f.properties ?? {})).length > 64 * 1024) problems.push(`line ${i + 1}: properties over 64 KB`);
    kinds.add(!!f.cooperativeWork);
    const cw = f.cooperativeWork;
    if (cw) {
      const op = cw.operations?.[0];
      if (cw.meta?.version !== 2 || cw.meta?.type !== 1) problems.push(`line ${i + 1}: cooperativeWork meta`);
      if (cw.operations?.length !== 1 || op?.operationType !== 'modifyElement' || op.data?.id !== f.id) problems.push(`line ${i + 1}: operation`);
      const sets = op?.data?.operations ?? [];
      if (!sets.length || sets.some((s) => s.operation !== 'setTags' || !Object.keys(s.data ?? {}).length)) problems.push(`line ${i + 1}: setTags`);
    }
  });
  if (kinds.size > 1) problems.push('mixed kinds of work');
  if (lines.length > 100_000) problems.push('over 100,000 features');
  return problems;
}

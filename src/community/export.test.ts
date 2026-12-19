import { expect, test } from 'vitest';
import { buildExport, toNdjson, validateTaskFile, type TaskResult } from './export';
import type { MapFacts, StreetTask } from './split';

const facts: MapFacts = { lit: 'unknown', sidewalk: 'unknown', smoothness: 'unknown', surface: 'unknown' };
function task(way: number, seqStart: number, seqEnd: number, o: Partial<StreetTask> = {}): StreetTask {
  return {
    key: `w${way}:${seqStart}-${seqEnd}`, way, seqStart, seqEnd, kind: 12, name: 'Mabini Street', lengthM: 120,
    line: [[121 + seqStart / 1e4, 14.5], [121 + seqEnd / 1e4, 14.5]], center: [121, 14.5], wayInside: true, facts, ...o,
  };
}
const done = (key: string, answers: TaskResult['answers'], status: TaskResult['status'] = 'agreed'): TaskResult => ({ key, status, answers });

test('verified whole-way facts become MapRoulette tag-fix tasks that pass the task-file rules', () => {
  const tasks = [task(11, 0, 4), task(11, 4, 9), task(12, 0, 3, { kind: 1, facts: { ...facts, lit: 'yes' } })];
  const files = buildExport('Ermita walk', tasks, [
    done('w11:0-4', { sidewalk: 'none', lighting: 'dark' }),
    done('w11:4-9', { sidewalk: 'none', lighting: 'dark' }, 'resolved'),
    done('w12:0-3', { lighting: 'lit', surface: 'rough' }),
  ]);
  expect(files.tagFix.map((f) => [f.id, f.cooperativeWork!.operations[0]!.data.operations[0]!.data])).toEqual([
    ['way/11', { sidewalk: 'no', lit: 'no' }],
    ['way/12', { smoothness: 'bad' }], // lit=yes is already on the map: not suggested again
  ]);
  expect(files.tagFix[0]!.geometry.type).toBe('MultiLineString');
  const text = toNdjson(files.tagFix);
  expect(text.split('\n').filter(Boolean)).toHaveLength(2);
  expect(validateTaskFile(text)).toEqual([]);
});

test('unverified, disputed, unsure or partial answers never become a tag fix', () => {
  const tasks = [task(21, 0, 4), task(21, 4, 8), task(22, 0, 4, { wayInside: false }), task(23, 0, 2), task(24, 0, 2)];
  const files = buildExport('x', tasks, [
    done('w21:0-4', { lighting: 'dark' }),
    done('w21:4-8', { lighting: 'dark' }, 'one'), // the second half has one check only
    done('w22:0-4', { lighting: 'dark' }), // the way continues outside the area
    done('w23:0-2', { lighting: 'unsure' }),
    done('w24:0-2', { lighting: 'dark' }, 'disputed'),
  ]);
  expect(files.tagFix).toEqual([]);
  // The verified part still reaches a person, as a note to check.
  expect(files.review.map((f) => f.id)).toEqual(['way/21', 'way/22']);
  expect(String(files.review[0]!.properties.notes)).toContain('lit=no');
  expect(validateTaskFile(toNdjson(files.review))).toEqual([]);
});

test('corner, crossing and obstacle findings are notes for a person, not tags', () => {
  const files = buildExport('x', [task(31, 0, 3)], [
    done('w31:0-3', { curbs: 'high', crossings: 'none', obstacles: 'fixed', ramps: 'no_ramp', sidewalk: 'one_side' }),
  ]);
  expect(files.tagFix).toEqual([]);
  expect(files.review).toHaveLength(1);
  const notes = String(files.review[0]!.properties.notes);
  for (const word of ['kerb=raised', 'No marked place', 'barrier', 'ramp:wheelchair=no', 'sidewalk=left']) expect(notes).toContain(word);
  expect(files.review[0]!.cooperativeWork).toBeUndefined();
});

test('the validator catches files MapRoulette would refuse', () => {
  const good = { type: 'Feature', id: 'way/1', geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] }, properties: {} };
  expect(validateTaskFile(JSON.stringify(good))).toEqual([]);
  expect(validateTaskFile([good, good].map((f) => JSON.stringify(f)).join('\n'))).toContain('line 2: duplicate id');
  expect(validateTaskFile(JSON.stringify({ ...good, id: 'w1' }))).toContain('line 1: id');
  expect(validateTaskFile(JSON.stringify({ ...good, extra: 1 }))).toContain('line 1: member extra');
  expect(validateTaskFile(JSON.stringify({ ...good, properties: { 'mr:priority': 'high' } }))).toContain('line 1: reserved property');
  const tagged = { ...good, id: 'way/2', cooperativeWork: { meta: { version: 2, type: 1 }, operations: [{ operationType: 'modifyElement', data: { id: 'way/3', operations: [{ operation: 'setTags', data: { lit: 'yes' } }] } }] } };
  expect(validateTaskFile(JSON.stringify(tagged))).toContain('line 1: operation');
  expect(validateTaskFile([good, { ...tagged, cooperativeWork: { ...tagged.cooperativeWork, operations: [{ ...tagged.cooperativeWork.operations[0]!, data: { ...tagged.cooperativeWork.operations[0]!.data, id: 'way/2' } }] } }].map((f) => JSON.stringify(f)).join('\n'))).toContain('mixed kinds of work');
  expect(validateTaskFile('not json')).toContain('line 1: not JSON');
});

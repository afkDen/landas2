import { describe, expect, test } from 'vitest';
import { assessEdge, assessNode, groundFacts } from './cost';
import { Barrier, Crossing, EdgeKind, INCLINE_UNKNOWN, INCLINE_UP, INCLINE_YES, KERB_HEIGHT_UNKNOWN, Kerb, Lit, NodeKind, PROVENANCE_SLOTS, Provenance, Structure, Tri, type AttrRecord } from './graph-format';
import { BASE_PROFILES, makeProfile } from './profiles';
import type { Issue } from './types';

const wheelchair = BASE_PROFILES.wheelchair;
const blind = BASE_PROFILES.blind_low_vision;

function rec(over: Partial<AttrRecord> = {}): AttrRecord {
  return {
    kind: EdgeKind.footway, surface: 0, smoothness: 0, kerb: 0, incline: INCLINE_UNKNOWN, widthCm: 0,
    kerbHeightMm: KERB_HEIGHT_UNKNOWN, steps: Tri.no, stepCount: 0, rampWheelchair: 0, handrail: 0, crossing: Crossing.none,
    crossingIsland: 0, tactile: 0, lit: 0, covered: 0, structure: 0, sidewalkLeft: 0, sidewalkRight: 0, elevator: 0,
    wheelchair: 0, conveying: 0, access: 0, barrier: 0, audibleSignal: 0, openingHours: null,
    // I1: every non-steps way carries an inferred "no steps" (medium)
    provenance: 2 << (2 * PROVENANCE_SLOTS.indexOf('steps')),
    ...over,
  };
}
const prov = (slot: (typeof PROVENANCE_SLOTS)[number], code: number) => code << (2 * PROVENANCE_SLOTS.indexOf(slot));
const issue = (a: { issues: Issue[] }, check: string) => a.issues.find((i) => i.check === check);

describe('three states', () => {
  test('explicit steps are known-bad for a profile without stairs, a cost for one with stairs', () => {
    const steps = rec({ kind: EdgeKind.steps, steps: Tri.yes, provenance: 0 });
    expect(assessEdge(steps, wheelchair).blocked).toBe(true);
    expect(issue(assessEdge(steps, wheelchair), 'steps')?.state).toBe('bad');
    const cane = assessEdge(steps, BASE_PROFILES.cane_senior);
    expect(cane.blocked).toBe(false);
    expect(cane.add).toBeGreaterThan(0);
    expect(issue(cane, 'steps')?.caution).toBe(true);
  });

  test('the inferred "no steps" (I1) is never known-ok: unknown, quiet, and it never blocks', () => {
    const a = assessEdge(rec(), wheelchair);
    const s = issue(a, 'steps')!;
    expect(s).toMatchObject({ state: 'unknown', inferred: true, quiet: true });
    expect(a.blocked).toBe(false);
    expect(assessEdge(rec(), { ...wheelchair, missingData: 'cautious' }).blocked).toBe(false);
  });

  test('an explicit steps=no is known-ok', () => {
    expect(issue(assessEdge(rec({ provenance: 0 }), wheelchair), 'steps')?.state).toBe('ok');
  });

  test('incline: known over the limit blocks, a direction without a value is unknown', () => {
    expect(assessEdge(rec({ incline: 120 }), wheelchair).blocked).toBe(true);
    expect(assessEdge(rec({ incline: -120 }), wheelchair).blocked).toBe(true);
    const gentle = assessEdge(rec({ incline: 30 }), wheelchair);
    expect(gentle.blocked).toBe(false);
    expect(issue(gentle, 'incline')?.state).toBe('ok');
    const steepish = assessEdge(rec({ incline: 70 }), wheelchair);
    expect(issue(steepish, 'incline')?.caution).toBe(true);
    expect(steepish.factor).toBeGreaterThan(gentle.factor);
    expect(issue(assessEdge(rec({ incline: INCLINE_UP }), wheelchair), 'incline')?.state).toBe('unknown');
  });

  test('an inferred width (I5, est_width) never passes or fails a hard limit', () => {
    const wide = assessEdge(rec({ widthCm: 300, provenance: prov('width', 1) }), wheelchair);
    expect(issue(wide, 'width')).toMatchObject({ state: 'unknown', inferred: true });
    const narrow = assessEdge(rec({ widthCm: 50, provenance: prov('width', 1) }), wheelchair);
    expect(narrow.blocked).toBe(false);
    expect(assessEdge(rec({ widthCm: 50, provenance: 0 }), wheelchair).blocked).toBe(true);
    expect(issue(assessEdge(rec({ widthCm: 150, provenance: 0 }), wheelchair), 'width')?.state).toBe('ok');
  });

  test('unknowns add cost (more when cautious) and are reported, never treated as barriers when optimistic', () => {
    const opt = assessNode(null, true, wheelchair);
    expect(opt.blocked).toBe(false);
    expect(opt.add).toBeGreaterThan(0);
    expect(issue(opt, 'kerb')).toMatchObject({ state: 'unknown', blocksWhenCautious: true });
    const cautious = assessNode(null, true, { ...wheelchair, missingData: 'cautious' });
    expect(cautious.blocked).toBe(true);
    expect(cautious.blockedByUnknown).toBe(true);
    const unknownEdge = assessEdge(rec(), wheelchair);
    expect(unknownEdge.factor).toBeGreaterThan(1);
    expect(assessEdge(rec(), { ...wheelchair, missingData: 'cautious' }).factor).toBeGreaterThan(unknownEdge.factor);
  });

  test('curbs: a mapped height wins, the type gives a nominal height, an inferred value is unknown', () => {
    const kerbNode = (o: Partial<AttrRecord>) => rec({ kind: NodeKind.kerb, provenance: 0, ...o });
    expect(assessNode(kerbNode({ kerb: Kerb.lowered }), false, wheelchair).blocked).toBe(false);
    expect(assessNode(kerbNode({ kerb: Kerb.raised }), false, wheelchair).blocked).toBe(true);
    expect(assessNode(kerbNode({ kerb: Kerb.raised, kerbHeightMm: 10 }), false, wheelchair).blocked).toBe(false);
    expect(assessNode(kerbNode({ kerb: Kerb.flush, kerbHeightMm: 60 }), false, wheelchair).blocked).toBe(true);
    expect(issue(assessNode(kerbNode({ kerb: Kerb.lowered, provenance: prov('kerb', 2) }), false, wheelchair), 'kerb')?.state).toBe('unknown');
    // a cane user has no curb limit: a raised curb is fine
    expect(assessNode(kerbNode({ kerb: Kerb.raised }), false, BASE_PROFILES.cane_senior).blocked).toBe(false);
  });

  test('crossings: prohibited blocks everyone, unknown type blocks only a cautious blind walker', () => {
    const node = (crossing: number) => rec({ kind: NodeKind.crossing, crossing, provenance: 0 });
    for (const p of Object.values(BASE_PROFILES)) expect(assessNode(node(Crossing.prohibited), false, p).blocked).toBe(true);
    expect(assessNode(node(0), false, blind).blocked).toBe(false);
    expect(assessNode(node(0), false, { ...blind, missingData: 'cautious' }).blocked).toBe(true);
    const unmarked = assessNode(node(Crossing.unmarked), false, blind);
    const signals = assessNode(node(Crossing.traffic_signals), false, blind);
    expect(unmarked.add).toBeGreaterThan(signals.add);
  });

  test('Ligtas night walking favours lit streets and main roads, from objective tags only', () => {
    const night = BASE_PROFILES.ligtas_night;
    const lit = assessEdge(rec({ kind: EdgeKind.residential, lit: Lit.yes, provenance: 0 }), night);
    const dark = assessEdge(rec({ kind: EdgeKind.residential, lit: Lit.no, provenance: 0 }), night);
    const unknown = assessEdge(rec({ kind: EdgeKind.residential }), night);
    expect(dark.factor).toBeGreaterThan(unknown.factor);
    expect(unknown.factor).toBeGreaterThan(lit.factor);
    expect(dark.blocked).toBe(false);
    const path = assessEdge(rec({ kind: EdgeKind.path, lit: Lit.yes, provenance: 0 }), night);
    expect(path.factor).toBeGreaterThan(lit.factor);
    // the day profile ignores lighting
    expect(issue(assessEdge(rec({ lit: Lit.no, provenance: 0 }), BASE_PROFILES.standard), 'lit')).toBeUndefined();
  });

  test('every factor is at least 1 and every addition at least 0 (A* heuristic stays admissible)', () => {
    const samples = [rec(), rec({ kind: EdgeKind.trunk }), rec({ kind: EdgeKind.steps, steps: Tri.yes }), rec({ lit: Lit.yes, provenance: 0 }), rec({ incline: -40, provenance: 0 })];
    for (const p of Object.values(BASE_PROFILES)) {
      for (const r of samples) {
        const a = assessEdge(r, p);
        expect(a.factor).toBeGreaterThanOrEqual(1);
        expect(a.add).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test('a custom profile keeps its base and marks changed limits as the walker\'s own', () => {
    const p = makeProfile('wheelchair', { id: 'mine', limits: { maxInclinePermille: 50 }, missingData: 'cautious' });
    expect(p.limits.maxInclinePermille).toEqual({ value: 50, source: { standard: 'user', item: 'maxInclinePermille' } });
    expect(p.limits.minWidthCm.source.standard).toBe('bp344_2024');
    expect(assessEdge(rec({ incline: 60, provenance: 0 }), p).blocked).toBe(true);
    expect(assessEdge(rec({ incline: 60, provenance: 0 }), wheelchair).blocked).toBe(false);
  });
});
describe('custom limits on ways and corners', () => {
  const careful = makeProfile('cane_senior', { limits: { maxKerbMm: 0 }, missingData: 'cautious' });
  test('a zero curb limit adds a cautious check without losing crossings or changing the base', () => {
    expect(assessNode(null, true, careful).blockedByUnknown).toBe(true);
    expect(careful.safetyCritical).toContain('crossing');
    expect(BASE_PROFILES.cane_senior.safetyCritical).toEqual(['crossing']);
    const relaxed = makeProfile('wheelchair', { limits: { maxKerbMm: null }, missingData: 'cautious' });
    expect(assessNode(null, true, relaxed).blocked).toBe(false);
  });
  test('way curb measurements override type and inferred values never pass', () => {
    expect(assessEdge(rec({ kerb: Kerb.lowered }), careful).blocked).toBe(true);
    expect(assessEdge(rec({ kerb: Kerb.raised, kerbHeightMm: 0 }), careful).blocked).toBe(false);
    expect(assessEdge(rec({ kerbHeightMm: 0, provenance: prov('kerb', 1) }), careful).blockedByUnknown).toBe(true);
    expect(assessEdge(rec(), careful).blocked).toBe(false);
  });
  test('crossing ways with missing or inferred type are unchecked', () => {
    const way = rec({ kind: EdgeKind.crossing, crossing: 0 });
    expect(assessEdge(way, careful).blockedByUnknown).toBe(true);
    const inferred = { ...way, crossing: Crossing.marked, provenance: prov('crossing', 3) };
    expect(assessEdge(inferred, careful).blockedByUnknown).toBe(true);
    expect(issue(assessEdge(inferred, blind), 'crossing')).toMatchObject({ state: 'unknown', inferred: true });
    expect(assessEdge({ ...way, crossing: Crossing.marked }, careful).blocked).toBe(false);
  });
});

test('personal limits expand cautious checks while a copy of the defaults retains its sources', () => {
  const limits = { minWidthCm: 95, maxInclinePermille: 0, stairsAllowed: false, speedMps: 1.2 };
  const p = makeProfile('standard', { limits, missingData: 'cautious' });
  expect(p.safetyCritical).toEqual(expect.arrayContaining(['steps', 'incline', 'width']));
  expect(p.limits.speedMps.source).toEqual(BASE_PROFILES.standard.limits.speedMps.source);
  const gate = rec({ kind: NodeKind.barrier, barrier: Barrier.gate });
  expect(assessNode(gate, false, p).blockedByUnknown).toBe(true);
  expect(assessNode({ ...gate, widthCm: 94 }, false, p).blockedByUnknown).toBe(false);
  expect(assessNode({ ...gate, widthCm: 94 }, false, p).blocked).toBe(true);
  const exact = rec({ incline: 0, widthCm: 95, provenance: 0 });
  expect(assessEdge(exact, p).blocked).toBe(false);
  for (const provenance of [prov('incline', 1), prov('width', 2), prov('steps', 2)]) {
    expect(assessEdge({ ...exact, provenance }, p).blockedByUnknown).toBe(true);
  }
  expect(makeProfile('wheelchair', { limits: { minWidthCm: 90, stairsAllowed: false } }).safetyCritical).toEqual(['kerb']);
  expect(makeProfile('ligtas_night', { id: 'custom:night' }).safetyCritical).toContain('lit');
});

describe('venue-inherited opening_hours and passage nodes', () => {
  const passageAt = (hour: number): typeof wheelchair => ({
    ...wheelchair,
    prefs: {
      ...wheelchair.prefs,
      hoursAt: { day: 0, minute: hour * 60 },
      passage: { closedWays: [] },
    },
  });

  test('INFERRED_HIGH venue hours evaluate open vs closed with prefs.passage', () => {
    const mallCorridor = rec({
      kind: EdgeKind.corridor,
      structure: Structure.indoor,
      openingHours: 'Mo-Su 10:00-21:00',
      provenance: prov('openingHours', Provenance.inferredHigh),
    });

    const open = assessEdge(mallCorridor, passageAt(14));
    expect(open.blocked).toBe(false);
    expect(open.blockedByUnknown).toBe(false);
    expect(issue(open, 'hours')?.state).toBe('ok');

    const closed = assessEdge(mallCorridor, passageAt(22));
    expect(closed.blocked).toBe(true);
    expect(closed.blockedByUnknown).toBe(false);
    expect(issue(closed, 'hours')?.state).toBe('bad');
  });

  test('low and medium provenance hours remain untrusted and block-unknown under prefs.passage', () => {
    for (const code of [Provenance.inferredLow, Provenance.inferredMedium]) {
      const lowTrust = rec({
        kind: EdgeKind.corridor,
        structure: Structure.indoor,
        openingHours: 'Mo-Su 10:00-21:00',
        provenance: prov('openingHours', code),
      });
      const res = assessEdge(lowTrust, passageAt(14));
      expect(res.blocked).toBe(true);
      expect(res.blockedByUnknown).toBe(true);
      expect(issue(res, 'hours')?.state).toBe('unknown');
    }
  });

  test('corridors and indoor ways with missing or unparseable hours stay blocked-unknown under prefs.passage', () => {
    const missing = rec({ kind: EdgeKind.corridor, structure: Structure.indoor, openingHours: null, provenance: 0 });
    const resMissing = assessEdge(missing, passageAt(14));
    expect(resMissing.blocked).toBe(true);
    expect(resMissing.blockedByUnknown).toBe(true);
    expect(issue(resMissing, 'hours')?.state).toBe('unknown');

    const unparseable = rec({
      kind: EdgeKind.corridor,
      structure: Structure.indoor,
      openingHours: 'Jul-Feb closed; Mar-Jun Mo-Su',
      provenance: prov('openingHours', Provenance.inferredHigh),
    });
    const resOdd = assessEdge(unparseable, passageAt(14));
    expect(resOdd.blocked).toBe(true);
    expect(resOdd.blockedByUnknown).toBe(true);
    expect(issue(resOdd, 'hours')?.state).toBe('unknown');
  });

  test('assessNode enforces venue hours on entrance and elevator nodes', () => {
    const entrance = rec({
      kind: NodeKind.barrier,
      openingHours: 'Mo-Su 10:00-21:00',
      provenance: prov('openingHours', Provenance.inferredHigh),
    });
    const openNode = assessNode(entrance, false, passageAt(14));
    expect(openNode.blocked).toBe(false);
    expect(issue(openNode, 'hours')?.state).toBe('ok');
    const closedNode = assessNode(entrance, false, passageAt(22));
    expect(closedNode.blocked).toBe(true);
    expect(issue(closedNode, 'hours')?.state).toBe('bad');

    const plainElevator = rec({
      kind: NodeKind.elevator,
      structure: Structure.none,
      openingHours: null,
      provenance: 0,
    });
    const outdoor = assessNode(plainElevator, false, passageAt(14));
    expect(outdoor.blocked).toBe(false);
    expect(issue(outdoor, 'hours')).toBeUndefined();
  });
});

test('ground facts read explicit slope and surface only, whatever the profile', () => {
  expect(groundFacts(rec({ incline: 20, surface: 1 }))).toEqual({ incline: 'flat', surface: 'smooth' });
  expect(groundFacts(rec({ incline: -80, surface: 4 }))).toEqual({ incline: 'steep', surface: 'rough' });
  expect(groundFacts(rec({ incline: 0, surface: 1, smoothness: 5 })).surface).toBe('rough');
  for (const incline of [INCLINE_UNKNOWN, INCLINE_UP, INCLINE_YES]) expect(groundFacts(rec({ incline })).incline).toBe('unknown');
  const inferred = rec({ incline: 0, surface: 1, provenance: prov('incline', 1) | prov('surface', 2) });
  expect(groundFacts(inferred)).toEqual({ incline: 'unknown', surface: 'unknown' });
  expect(groundFacts(rec({ surface: 0 })).surface).toBe('unknown');
});

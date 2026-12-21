import { describe, expect, it } from 'vitest';
import { canReload } from './update-rules';

describe('screens that may reload for a new version', () => {
  it.each(['/', '/place/n123', '/station/lrt1-fernando-poe-jr', '/you', '/you/', '/about/data'])('%s may', (path) => {
    expect(canReload(path)).toBe(true);
  });

  it.each(['/go', '/plan', '/report/new', '/hatid/new', '/h/abc', '/audit/abc', '/offline/new', '/profiles', '/signin', '/community/new', '/console/barriers', '/unknown'])(
    '%s may not',
    (path) => {
      expect(canReload(path)).toBe(false);
    },
  );
});

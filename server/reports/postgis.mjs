import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PgDialect } from 'drizzle-orm/pg-core';
import { submit } from './routes.ts';
import { activeFloods } from '../weather/data.ts';
import { parseCell } from '../../src/modes/grid.ts';

const modules = new URL('../../node_modules/.report-test/node_modules/@electric-sql/', import.meta.url);
const { PGlite } = await import(new URL('pglite/dist/index.js', modules));
const { postgis } = await import(new URL('pglite-postgis/dist/index.js', modules));
const pg = new PGlite({ extensions: { postgis } });
const dialect = new PgDialect();

// Compile the actual parameterized Drizzle statements. A batch is one transaction,
// so a failed insert or failed commit cannot return a receipt.
const db = {
  execute(query) {
    const { sql, params } = dialect.sqlToQuery(query);
    const run = (connection) => connection.query(sql, params);
    return { run, then: (resolve, reject) => run(pg).then(resolve, reject) };
  },
  batch(queries) {
    return pg.transaction(async (tx) => {
      const results = [];
      for (const query of queries) results.push(await query.run(tx));
      return results;
    });
  },
};

async function account(trust = 1, age = 2) {
  const id = crypto.randomUUID();
  const createdAt = new Date(Date.now() - age * 86_400_000);
  await pg.query('insert into users (id, handle, trust, created_at) values ($1,$2,$3,$4)',
    [id, 'u' + id.slice(0, 8), trust, createdAt]);
  return { id, trust, createdAt };
}

const pin = () => ({
  client_id: crypto.randomUUID(), hazard: 'flooding', kind: 'quick_pin',
  lon: 120.982341, lat: 14.574321, created_at: new Date().toISOString(),
});
const floods = () => activeFloods(db, parseCell('145_1209'));

try {
  await pg.exec('create extension postgis');
  for (const name of ['0001_tables', '0004_report_submission']) {
    await pg.exec(readFileSync('db/migrations/' + name + '.sql', 'utf8'));
  }
  const trusted = await account(), young = await account(1, 0);
  const original = pin();
  assert.equal((await submit(db, young, original)).status, 201);
  assert.deepEqual(await floods(), []);
  assert.equal((await submit(db, trusted, original)).status, 201);
  assert.equal((await submit(db, trusted, original)).status, 200);
  assert.deepEqual(await floods(), [{ lon: 120.9824, lat: 14.5744 }]);
  assert.equal((await pg.query('select count(*)::int as n from reports')).rows[0].n, 2);
  await assert.rejects(submit(db, trusted, { ...original, lon: 121 }), { status: 409 });
  const stale = { ...pin(), created_at: new Date(Date.now() - 14_400_000).toISOString() };
  await assert.rejects(submit(db, trusted, stale), { status: 422 });

  for (const status of ['draft', 'held', 'pending', 'unconfirmed', 'cleared', 'rejected', 'unknown']) {
    await pg.query('update reports set status=$1 where reporter_id=$2', [status, trusted.id]);
    assert.deepEqual(await floods(), []);
  }
  await pg.query("update reports set status='open', expires_at=now()-interval '1 hour' where reporter_id=$1", [trusted.id]);
  assert.equal((await submit(db, trusted, original)).status, 200);
  assert.deepEqual(await floods(), []);

  for (const user of [young, trusted]) {
    for (let i = 0; i < 4; i++) await submit(db, user, pin());
    await assert.rejects(submit(db, user, pin()), { status: 429 });
    assert.equal((await submit(db, user, original)).status, 200);
  }
  for (let i = 0; i < 6; i++) await submit(db, await account(0), pin());
  assert.equal((await pg.query("select count(*)::int as n from reports where status='held'")).rows[0].n, 1);
  await pg.exec("update reports set created_at=now()-interval '1 hour'");
  await assert.rejects(submit(db, young, pin()), { status: 429 });
  for (let batch = 0; batch < 3; batch++) {
    for (let i = 0; i < 5; i++) await submit(db, trusted, pin());
    await pg.exec("update reports set created_at=now()-interval '1 hour'");
  }
  await assert.rejects(submit(db, trusted, pin()), { status: 429 });
  await submit(db, await account(), { ...pin(), hazard: 'broken_surface' });
  const pending = await pg.query("select count(*)::int as n from reports where status='pending' and tier='permanent' and expires_at is null");
  assert.equal(pending.rows[0].n, 1);
} finally {
  await pg.close();
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresStore } from '../storage.mjs';

class FakePool {
  constructor() {
    this.calls = [];
    this.rows = [];
    this.ended = false;
  }
  async query(sql, params = []) {
    this.calls.push({ sql, params });
    if (sql.includes('SELECT payload')) return { rows: this.rows };
    if (sql.includes('INSERT INTO')) {
      this.rows = [{ payload: JSON.parse(params[0]) }];
      return { rows: [] };
    }
    return { rows: [] };
  }
  async end() { this.ended = true; }
}

test('Neon store initializes an empty game state without overwriting existing rows', async () => {
  const pool = new FakePool();
  const store = createPostgresStore({ connectionString: 'postgres://test', PoolClass: class { constructor() { return pool; } } });
  assert.deepEqual(await store.load(), { accounts: [], gyms: [], waitingRooms: [] });
  assert.equal(pool.calls.length, 2);
  await store.close();
  assert.equal(pool.ended, true);
});

test('Neon store loads an existing saved state', async () => {
  const pool = new FakePool();
  const state = { accounts: [{ id: 'AB12' }], gyms: [{ name: 'Northern Tribe', reputation: 20 }], waitingRooms: [] };
  pool.rows = [{ payload: state }];
  const store = createPostgresStore({ connectionString: 'postgres://test', PoolClass: class { constructor() { return pool; } } });
  assert.deepEqual(await store.load(), state);
  assert.equal(pool.calls.some(call => call.sql.includes('INSERT INTO')), false);
});

test('Neon writes are serialized and flush waits for the latest snapshot', async () => {
  const pool = new FakePool();
  const store = createPostgresStore({ connectionString: 'postgres://test', PoolClass: class { constructor() { return pool; } } });
  const first = { accounts: [{ id: 'ONE' }], gyms: [], waitingRooms: [] };
  const second = { accounts: [{ id: 'TWO' }], gyms: [], waitingRooms: [] };
  store.save(first);
  store.save(second);
  await store.flush();
  assert.deepEqual(pool.rows[0].payload, second);
  assert.equal(pool.calls.filter(call => call.sql.includes('INSERT INTO')).length, 2);
  await store.close();
});

test('Neon store refuses malformed persisted state', async () => {
  const pool = new FakePool();
  pool.rows = [{ payload: { accounts: 'not-an-array', gyms: [], waitingRooms: [] } }];
  const store = createPostgresStore({ connectionString: 'postgres://test', PoolClass: class { constructor() { return pool; } } });
  await assert.rejects(store.load(), /invalid Jiu-Jitsu Legends save/);
  await store.close();
});

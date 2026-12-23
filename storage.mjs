import pg from 'pg';

const { Pool } = pg;
const emptyState = () => ({ accounts: [], gyms: [], waitingRooms: [] });

export function createPostgresStore({ connectionString = process.env.DATABASE_URL, PoolClass = Pool } = {}) {
  if (!connectionString) throw new Error('DATABASE_URL is required for Neon storage.');
  const pool = new PoolClass({
    connectionString,
    // Neon connection strings use sslmode=require; pg-connection-string
    // currently maps that mode to full certificate and hostname verification.
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });
  let writeQueue = Promise.resolve();
  let lastWriteError = null;

  async function load() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.jjl_game_state (
        state_id smallint PRIMARY KEY CHECK (state_id = 1),
        payload jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const result = await pool.query(
      'SELECT payload FROM public.jjl_game_state WHERE state_id = 1'
    );
    const state = result.rows[0]?.payload;
    if (state == null) return emptyState();
    if (!state || typeof state !== 'object' ||
      !Array.isArray(state.accounts) || !Array.isArray(state.gyms) ||
      !Array.isArray(state.waitingRooms)) {
      throw new Error('Neon contains an invalid Jiu-Jitsu Legends save; refusing to overwrite it.');
    }
    return state;
  }

  function save(state) {
    const snapshot = JSON.stringify(state);
    writeQueue = writeQueue.then(async () => {
      await pool.query(
        `INSERT INTO public.jjl_game_state (state_id, payload, updated_at)
         VALUES (1, $1::jsonb, now())
         ON CONFLICT (state_id) DO UPDATE
         SET payload = EXCLUDED.payload, updated_at = now()`,
        [snapshot]
      );
      lastWriteError = null;
    }).catch(error => {
      lastWriteError = error;
      console.error('Neon save failed:', error);
    });
    return writeQueue;
  }

  async function flush() {
    await writeQueue;
    if (lastWriteError) throw lastWriteError;
  }

  async function close() {
    await pool.end();
  }

  return { load, save, flush, close };
}

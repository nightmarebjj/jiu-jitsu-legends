import pg from 'pg';

const { Pool } = pg;
const emptyState = () => ({ accounts: [], gyms: [], waitingRooms: [] });

export function createPostgresStore({ connectionString = process.env.DATABASE_URL, PoolClass = Pool } = {}) {
  if (!connectionString) throw new Error('DATABASE_URL is required for Neon storage.');
  const pool = new PoolClass({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });
  let writeQueue = Promise.resolve();
  let lastWriteError = null;

  async function load() {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.jjl_game_state (
        state_key text PRIMARY KEY,
        state jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const result = await pool.query(
      'SELECT state FROM public.jjl_game_state WHERE state_key = $1',
      ['main']
    );
    const state = result.rows[0]?.state;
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
        `INSERT INTO public.jjl_game_state (state_key, state, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (state_key) DO UPDATE
         SET state = EXCLUDED.state, updated_at = now()`,
        ['main', snapshot]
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

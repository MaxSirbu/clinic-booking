import pg from "pg";

export type Pool = pg.Pool;
/** Either the pool or one connection inside a transaction: queries work with both. */
export type Db = pg.Pool | pg.PoolClient;

const TIMESTAMPTZ = 1184;

export function createPool(connectionString: string): Pool {
  return new pg.Pool({
    connectionString,
    max: 10,
    types: {
      // Moments in time leave the database as ISO text, which is also what the API returns.
      getTypeParser: ((oid: number, format?: "text" | "binary") =>
        oid === TIMESTAMPTZ
          ? (value: string) => new Date(value).toISOString()
          : pg.types.getTypeParser(oid, format as "text")) as typeof pg.types.getTypeParser,
    },
  });
}

/** Runs the steps as one unit: all of them are saved, or none. */
export async function inTransaction<T>(
  pool: Pool,
  steps: (db: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await steps(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

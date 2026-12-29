import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { Pool } from 'pg'

// The workers get their database pools from src/lib/db, so that pg is
// imported only by the database code. These tests pin the settings the
// workers used to set up inline, so moving them did not change the connections.

// The shared mock in tests/setup.ts is an arrow function, which cannot be
// called with new; this one can.
vi.mock('pg', () => ({
  Pool: vi.fn(function () {
    return { query: vi.fn(), connect: vi.fn(), end: vi.fn() }
  }),
}))

beforeEach(() => {
  vi.resetModules()
  vi.mocked(Pool).mockClear()
  vi.stubEnv('DATABASE_URL', 'postgresql://app@db-pooled/pageslop')
  vi.stubEnv('DATABASE_URL_DIRECT', 'postgresql://app@db-direct/pageslop')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('db clients', () => {
  it('worker client uses the direct URL with at most 5 connections', async () => {
    await import('@/lib/db/worker-client')
    expect(Pool).toHaveBeenCalledTimes(1)
    expect(Pool).toHaveBeenCalledWith({
      connectionString: 'postgresql://app@db-direct/pageslop',
      max: 5,
    })
  })

  it('app client uses DATABASE_URL with at most 10 connections', async () => {
    await import('@/lib/db/client')
    expect(Pool).toHaveBeenCalledTimes(1)
    expect(Pool).toHaveBeenCalledWith({
      connectionString: 'postgresql://app@db-pooled/pageslop',
      max: 10,
    })
  })

  it('closeDb ends the app pool', async () => {
    const { closeDb } = await import('@/lib/db/client')
    const pool = vi.mocked(Pool).mock.results[0].value as { end: ReturnType<typeof vi.fn> }
    await closeDb()
    expect(pool.end).toHaveBeenCalledTimes(1)
  })
})

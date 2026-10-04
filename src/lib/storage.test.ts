import { afterEach, expect, it, vi } from 'vitest'
import { transact } from './storage'

afterEach(() => vi.unstubAllGlobals())

function fakeIndexedDb() {
  const tx: Record<string, any> = { objectStore: () => ({}) }
  const db = { close: vi.fn(), transaction: () => tx, objectStoreNames: { contains: () => true } }
  vi.stubGlobal('indexedDB', { open: () => { const request: Record<string, any> = { result: db }; queueMicrotask(() => request.onsuccess?.()); return request } })
  return { tx, db }
}

it('rejects and closes the db when the transaction aborts', async () => {
  const { tx, db } = fakeIndexedDb()
  const promise = transact('readwrite', () => { queueMicrotask(() => tx.onabort()) })
  await expect(promise).rejects.toThrow('저장')
  expect(db.close).toHaveBeenCalled()
})

it('resolves with the result on completion', async () => {
  const { tx, db } = fakeIndexedDb()
  const promise = transact<number>('readonly', (_store, setResult) => { setResult(7); queueMicrotask(() => tx.oncomplete()) })
  await expect(promise).resolves.toBe(7)
  expect(db.close).toHaveBeenCalled()
})

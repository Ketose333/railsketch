import { parseScenario } from './scenario'
import type { Scenario } from '../types'

const DB_NAME = 'rail-scenario-planner'
const STORE = 'scenarios'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: 'id' }) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(Error('브라우저 저장소를 열 수 없습니다.'))
  })
}

export async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore, setResult: (value: T) => void, reject: (reason: Error) => void) => void): Promise<T> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    let result: T
    tx.oncomplete = () => { db.close(); resolve(result) }
    tx.onerror = () => { db.close(); reject(Error('브라우저 저장에 실패했습니다. 파일로 백업해 주세요.')) }
    tx.onabort = () => { db.close(); reject(Error('브라우저 저장이 중단되었습니다. 저장 공간이 부족할 수 있으니 파일로 백업해 주세요.')) }
    run(tx.objectStore(STORE), value => { result = value }, reject)
  })
}

export async function saveScenario(scenario: Scenario): Promise<void> {
  const clean = parseScenario(scenario)
  return transact('readwrite', (store, resolve, reject) => {
    const request = store.put(clean)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(Error('브라우저 저장에 실패했습니다. 파일로 백업해 주세요.'))
  })
}

export type ScenarioList = { items: Scenario[]; skipped: number }

export function listScenarios(): Promise<ScenarioList> {
  return transact('readonly', (store, resolve, reject) => {
    const request = store.getAll()
    request.onsuccess = () => {
      const items: Scenario[] = []
      let skipped = 0
      for (const record of request.result) {
        try { items.push(parseScenario(record)) } catch { skipped++ }
      }
      resolve({ items: items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), skipped })
    }
    request.onerror = () => reject(Error('시나리오 목록을 읽을 수 없습니다.'))
  })
}

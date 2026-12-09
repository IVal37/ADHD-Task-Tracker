import { Dexie, type Table } from 'dexie'
import type { CheckinRow, OutboxRow, RepeatRow, SettingRow, TaskRow } from './types.ts'

class SidedoorDB extends Dexie {
  tasks!: Table<TaskRow, string>
  repeats!: Table<RepeatRow, string>
  checkins!: Table<CheckinRow, string>
  settings!: Table<SettingRow, string>
  outbox!: Table<OutboxRow, number>

  constructor() {
    // Passed in, not left to Dexie, so a test can give each pretend device its own.
    super('sidedoor', { indexedDB: globalThis.indexedDB, IDBKeyRange: globalThis.IDBKeyRange })
    // Null keys are left out of an index, so `repeat_id` lists occurrences only.
    this.version(1).stores({
      tasks: 'id, repeat_id, status',
      repeats: 'id',
      checkins: 'id',
      settings: 'key',
      outbox: '++seq',
    })
  }
}

export const db = new SidedoorDB()

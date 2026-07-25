import { afterEach, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

import {
  DATA_VERSION,
  getPStateFilePath,
  loadPState,
  persistentStateChanged,
  savePState,
  shouldSavePState,
  toPState,
} from '../store/p-state.es'

const temporaryDirectories = []

const makeTemporaryDirectory = () => {
  const directory = mkdtempSync(join(tmpdir(), 'drop-counter-p-state-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('永続フォーマット', () => {
  test('ホワイトリスト対象だけを保存する', () => {
    const sessions = [{ id: 's-1' }]
    const records = [{ id: 'r-1', spots: ['A'], drops: [] }]

    assert.deepEqual(toPState({
      sessions,
      activeSessionId: 's-1',
      records,
      inFlight: { spots: ['A'] },
      observed: [{ path: 'api_port/port' }],
      ready: true,
      unexpected: '保存してはいけない',
    }), {
      $dataVersion: DATA_VERSION,
      sessions,
      activeSessionId: 's-1',
      records,
    })
  })

  test('壊れたフィールドは安全な既定値に戻す', () => {
    assert.deepEqual(toPState({
      sessions: 'broken',
      activeSessionId: 123,
      records: null,
    }), {
      $dataVersion: DATA_VERSION,
      sessions: [],
      activeSessionId: null,
      records: [],
    })
  })

  test('配列内の壊れた要素を復元対象から除く', () => {
    assert.deepEqual(toPState({
      sessions: [null, {}, { id: 's-1' }],
      activeSessionId: 'missing',
      records: [
        null,
        { id: 'spots-broken', spots: null, drops: [] },
        { id: 'drops-broken', spots: [], drops: null },
        { id: 'r-1', spots: ['A'], drops: [] },
      ],
    }), {
      $dataVersion: DATA_VERSION,
      sessions: [{ id: 's-1' }],
      activeSessionId: null,
      records: [{ id: 'r-1', spots: ['A'], drops: [] }],
    })
  })

  test('保存対象の参照が変わった時だけ変更と判定する', () => {
    const sessions = [{ id: 's-1' }]
    const records = [{ id: 'r-1' }]
    const previous = { sessions, activeSessionId: 's-1', records }

    assert.equal(persistentStateChanged(
      { ...previous, observed: [{ path: 'x' }] },
      { ...previous, observed: [] },
    ), false)
    assert.equal(persistentStateChanged(
      { ...previous, records: [...records] },
      previous,
    ), true)
  })

  test('読み込み完了後の永続フィールド変更だけを保存対象にする', () => {
    const sessions = [{ id: 's-1' }]
    const records = []
    const ready = { ready: true, sessions, activeSessionId: 's-1', records }

    assert.equal(shouldSavePState(
      ready,
      { ...ready, ready: false, sessions: [] },
    ), false, '復元直後は保存しない')
    assert.equal(shouldSavePState(
      { ...ready, observed: [{ path: 'x' }] },
      { ...ready, observed: [] },
    ), false, 'runtime 専用フィールドだけの変更では保存しない')
    assert.equal(shouldSavePState(
      { ...ready, records: [{ id: 'r-1' }] },
      ready,
    ), true)
  })
})

describe('ファイル保存と復元', () => {
  test('records.json を専用ディレクトリへ保存して復元する', () => {
    const appDataPath = makeTemporaryDirectory()
    const state = {
      sessions: [{ id: 's-1' }],
      activeSessionId: 's-1',
      records: [{ id: 'r-1', spots: ['A'], drops: [] }],
      inFlight: { spots: ['A'] },
    }

    assert.equal(
      getPStateFilePath(appDataPath),
      join(appDataPath, 'drop-counter', 'records.json'),
    )

    savePState(state, appDataPath)

    const raw = JSON.parse(readFileSync(getPStateFilePath(appDataPath), 'utf8'))
    assert.equal(raw.$dataVersion, DATA_VERSION)
    assert.equal('inFlight' in raw, false)
    assert.deepEqual(loadPState(appDataPath), {
      sessions: [{ id: 's-1' }],
      activeSessionId: 's-1',
      records: [{ id: 'r-1', spots: ['A'], drops: [] }],
    })
  })

  test('ファイルが無ければ空の状態を返す', () => {
    assert.deepEqual(loadPState(makeTemporaryDirectory()), {
      sessions: [],
      activeSessionId: null,
      records: [],
    })
  })

  test('不正な JSON や未知のバージョンは空の状態へ倒す', () => {
    const invalidJsonPath = makeTemporaryDirectory()
    const invalidJsonFile = getPStateFilePath(invalidJsonPath)
    writeFileSync(invalidJsonFile, '{broken', 'utf8')
    assert.deepEqual(loadPState(invalidJsonPath), {
      sessions: [],
      activeSessionId: null,
      records: [],
    })
    assert.equal(existsSync(`${invalidJsonFile}.bak`), true)
    assert.equal(existsSync(invalidJsonFile), false)
    assert.equal(readFileSync(`${invalidJsonFile}.bak`, 'utf8'), '{broken')

    const futureVersionPath = makeTemporaryDirectory()
    const futureVersionFile = getPStateFilePath(futureVersionPath)
    const futureVersionData = JSON.stringify({
      $dataVersion: '999.0.0',
      sessions: [{ id: 'future' }],
      activeSessionId: 'future',
      records: [{ id: 'future' }],
    })
    writeFileSync(futureVersionFile, futureVersionData, 'utf8')
    assert.deepEqual(loadPState(futureVersionPath), {
      sessions: [],
      activeSessionId: null,
      records: [],
    })
    assert.equal(readFileSync(`${futureVersionFile}.bak`, 'utf8'), futureVersionData)
    assert.equal(existsSync(futureVersionFile), false)
  })
})

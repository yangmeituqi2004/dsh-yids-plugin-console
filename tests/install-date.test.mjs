import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const HOST = new URL('../index.js', import.meta.url)
const CLIENT = new URL('../client.js', import.meta.url)

/** Slice a braced block starting at `marker`, tracking nesting so indentation does not matter. */
const block = (source, marker) => {
  const start = source.indexOf(marker)
  assert.notEqual(start, -1, `missing ${marker}`)
  let depth = 0
  let opened = false
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]
    if (char === '{') {
      depth += 1
      opened = true
    } else if (char === '}') {
      depth -= 1
      if (opened && depth === 0) return source.slice(start, index + 1)
    }
  }
  assert.fail(`unterminated block ${marker}`)
}

test('mergeInstallDates prefers the recorded date and learns an unrecorded one', async () => {
  const source = await readFile(HOST, 'utf8')
  const merge = new Function(
    `${block(source, 'function isRecord(')}\n${block(source, 'function mergeInstallDates(')}\nreturn mergeInstallDates`,
  )()

  const recorded = { alpha: '2026-01-02T03:04:05.000Z' }
  const observed = {
    alpha: '2026-09-09T09:09:09.000Z',
    beta: '2026-11-29T11:17:00.000Z',
    gamma: '',
  }
  const { merged, learned } = merge(recorded, observed)

  assert.equal(merged.alpha, '2026-01-02T03:04:05.000Z', 'a recorded date must win over the filesystem')
  assert.equal(merged.beta, '2026-11-29T11:17:00.000Z', 'an unrecorded plugin takes the observed date')
  assert.equal(merged.gamma, undefined, 'an empty observation must not be stored')
  assert.deepEqual(learned, { beta: '2026-11-29T11:17:00.000Z' }, 'only newly learned dates are persisted')

  assert.deepEqual(merge(undefined, { solo: '2026-12-08T01:22:00.000Z' }), {
    merged: { solo: '2026-12-08T01:22:00.000Z' },
    learned: { solo: '2026-12-08T01:22:00.000Z' },
  })
})

test('preference state keeps install dates and drops unusable values', async () => {
  const source = await readFile(HOST, 'utf8')
  const normalize = new Function(
    `${block(source, 'function isRecord(')}\n${block(source, 'function normalizeState(')}\nreturn normalizeState`,
  )()

  const state = normalize({
    notes: {},
    installedAt: {
      good: '2026-11-29T11:17:00.000Z',
      bad: 'not a date',
      empty: '',
      numeric: 1735000000000,
    },
  })

  assert.equal(state.installedAt.good, '2026-11-29T11:17:00.000Z')
  assert.equal('bad' in state.installedAt, false, 'an unparseable date must be dropped')
  assert.equal('empty' in state.installedAt, false)
  assert.equal('numeric' in state.installedAt, false)
  assert.deepEqual(normalize({}).installedAt, {}, 'a missing map normalizes to an empty map')
})

test('inventory reports an install date per installed plugin and persists learned ones', async () => {
  const source = await readFile(HOST, 'utf8')

  const collect = block(source, 'async function collectInstalledAt(')
  assert.match(collect, /birthtimeMs|birthtime/, 'must read the directory creation time')

  const inventory = block(source, 'async function inventoryOf(')
  assert.match(inventory, /installedAt/, 'inventory must carry the install dates')
  assert.match(inventory, /collectInstalledAt\(/, 'inventory must read the dates off the filesystem')

  const route = block(source, 'const handle = async (method, route, body) =>')
  assert.match(route, /mergeInstallDates\(/, 'the inventory route must merge recorded and observed dates')
  assert.match(route, /writeState\(\{ \.\.\.state, installedAt: merged \}\)/, 'learned dates must be persisted')
  assert.match(route, /installedAt: merged/, 'the response must serve the merged map')

  assert.match(source, /installedAt: \{\}/, 'the empty state must include the date map')
})

test('saving preferences never lets the client overwrite a recorded install date', async () => {
  const source = await readFile(HOST, 'utf8')
  const mergePrefs = new Function(
    `${block(source, 'function isRecord(')}\n${block(source, 'function emptyState(')}\n${block(source, 'function normalizeState(')}\n${block(source, 'function mergePrefs(')}\nreturn mergePrefs`,
  )()

  const stored = { notes: {}, installedAt: { keep: '2026-11-29T11:17:00.000Z' }, order: [], hidden: [], removed: [] }

  // A client that predates the feature posts no date map at all.
  const older = mergePrefs(stored, { notes: { a: 'note' }, order: ['a'] })
  assert.equal(older.installedAt.keep, '2026-11-29T11:17:00.000Z', 'a missing map must not erase history')
  assert.equal(older.notes.a, 'note', 'the posted notes still apply')
  assert.deepEqual(older.order, ['a'])

  // A client cannot invent or blank a date either.
  const forged = mergePrefs(stored, { installedAt: { keep: '1999-01-01T00:00:00.000Z' } })
  assert.equal(forged.installedAt.keep, '2026-11-29T11:17:00.000Z', 'the host owns the date map')

  // Nothing stored yet: the posted map is still not trusted as history.
  assert.deepEqual(mergePrefs(undefined, { installedAt: { x: '2026-12-01T00:00:00.000Z' } }).installedAt, {})
})

test('the detail panel shows a localized install date', async () => {
  const source = await readFile(CLIENT, 'utf8')

  const body = block(source, 'const detailBody = ')
  assert.match(body, /t\('installedAtLabel'\)/, 'the detail rows must label the install date')
  assert.match(body, /installedAt/, 'the detail rows must render the value')

  assert.match(source, /installedAtLabel: '安装日期'/, 'zh locale needs the label')
  assert.match(source, /installedAtLabel: 'Installed'/, 'en locale needs the label')

  const card = block(source, 'function BundleCard(')
  assert.match(card, /installedAt/, 'the card must receive the install date')

  assert.match(source, /function formatInstallDate\(/, 'a formatter turns the stamp into a short date')
  const format = new Function(`${block(source, 'function formatInstallDate(')}\nreturn formatInstallDate`)()
  assert.equal(format(undefined), undefined)
  assert.equal(format('not a date'), undefined)
  assert.match(format('2026-11-29T11:17:00.000Z'), /^\d{4}-\d{2}-\d{2}$/)
})

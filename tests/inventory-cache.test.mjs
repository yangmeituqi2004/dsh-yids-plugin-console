import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const HOST = new URL('../index.js', import.meta.url)

const section = (source, name) => {
  const start = source.indexOf(name)
  assert.notEqual(start, -1, `missing ${name}`)
  const end = source.indexOf('\n}\n', start)
  assert.notEqual(end, -1, `cannot find end of ${name}`)
  return source.slice(start, end + 3)
}

// The panel used to ship the manager's whole record set to the browser: the full
// plugin-entry list (which the client never reads) plus every row's copy of its
// package icon as base64. That payload was megabytes per visit.
test('inventory no longer carries the plugin entry list or the registry list', async () => {
  const source = await readFile(HOST, 'utf8')
  const inventory = section(source, 'async function inventoryOf(')
  assert.doesNotMatch(inventory, /listPlugins\(/, 'the client never reads entries; do not fetch them')
  assert.doesNotMatch(inventory, /registries\(/, 'the client never reads registries; do not resolve them')
})

test('a row is projected to a searchable title instead of a second copy of its meta', async () => {
  const source = await readFile(HOST, 'utf8')
  const compact = section(source, 'function compactBundle(')
  assert.match(compact, /title: isRecord\(row\.meta\) \? compactText\(row\.meta\.title\)/, 'row meta must be flattened')
  assert.doesNotMatch(compact, /icon[^\n]*row/, 'rows must not keep a base64 icon copy')
})

test('inventory reads are cached and collapsed into one in-flight request', async () => {
  const source = await readFile(HOST, 'utf8')
  assert.match(source, /const INVENTORY_TTL = \d+/, 'need a bounded cache window')
  assert.match(source, /inventoryInFlight/, 'concurrent visits must share one read')
  assert.match(source, /await inventorySnapshot\(\)/, 'the inventory route must go through the snapshot')
})

test('any forwarded action invalidates the cached inventory', async () => {
  const source = await readFile(HOST, 'utf8')
  const after = source.slice(source.indexOf('const result = await act('))
  assert.match(
    after.slice(0, 400),
    /inventoryCache = undefined/,
    'a mutation must not leave a stale snapshot behind',
  )
})

test('the temporary timing probe is gone', async () => {
  const source = await readFile(HOST, 'utf8')
  assert.doesNotMatch(source, /kind === 'timing'/, 'debug probe must not ship')
})

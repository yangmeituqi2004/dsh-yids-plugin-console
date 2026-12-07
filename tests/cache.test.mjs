import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const CLIENT = new URL('../client.js', import.meta.url)
const readClient = () => readFile(CLIENT, 'utf8')

function section(source, name) {
  const start = source.indexOf(`function ${name}(`)
  assert.notEqual(start, -1, `missing function ${name}`)
  const end = source.indexOf('\n    }\n', start)
  assert.notEqual(end, -1, `cannot find end of ${name}`)
  return source.slice(start, end + 7)
}

test('isFresh respects the TTL window (behaviour)', async () => {
  const source = await readClient()
  const isFresh = new Function(`${section(source, 'isFresh')}\nreturn isFresh`)()
  assert.equal(isFresh({ at: 1000 }, 10000, 5000), true, 'inside window is fresh')
  assert.equal(isFresh({ at: 1000 }, 10000, 10999), true, 'just inside window')
  assert.equal(isFresh({ at: 1000 }, 10000, 11000), false, 'at the boundary is stale')
  assert.equal(isFresh({ at: 1000 }, 10000, 12000), false, 'past window is stale')
  assert.equal(isFresh(undefined, 10000, 5000), false, 'missing entry is stale')
  assert.equal(isFresh({}, 10000, 5000), false, 'entry without timestamp is stale')
})

test('hydrateVersions rebuilds the visible update map from cache (behaviour)', async () => {
  const source = await readClient()
  const hydrateVersions = new Function(`${section(source, 'hydrateVersions')}\nreturn hydrateVersions`)()
  const a = { status: 'listed', versions: [{ version: '1.1.0' }] }
  const b = { status: 'refused' }
  assert.deepEqual(
    hydrateVersions({ foo: { at: 1, result: a }, bar: { at: 2, result: b } }),
    { foo: a, bar: b },
  )
  assert.deepEqual(hydrateVersions(undefined), {})
})

test('panel owns a cross-mount cache and mounts from it without a spinner', async () => {
  const source = await readClient()
  assert.ok(source.includes('const PANEL_CACHE ='), 'missing module-level cross-mount cache')
  assert.ok(source.includes('PANEL_CACHE.inventory'), 'inventory is not written to cache')
  assert.ok(source.includes('PANEL_CACHE.versions'), 'version results are not written to cache')
  const compact = source.replace(/\s+/g, ' ')
  assert.match(
    compact,
    /const \[loading, setLoading\] = useState\(!PANEL_CACHE\.inventory\)/,
    'initial loading state must be false when cached inventory exists',
  )
})

test('version check skips the network while a cached result is fresh', async () => {
  const source = await readClient()
  const compact = source.replace(/\s+/g, ' ')
  assert.match(
    compact,
    /isFresh\(PANEL_CACHE\.versions\[name\], VERSIONS_TTL, Date\.now\(\)\)/,
    'checkBundleVersions must short-circuit on a fresh cached result',
  )
  assert.ok(source.includes('const VERSIONS_TTL ='), 'missing version TTL')
})

test('refresh forces a re-check instead of reusing cache', async () => {
  const source = await readClient()
  assert.ok(source.includes('force === true'), 'refresh path must have a force flag')
  assert.ok(source.includes('load(false, true)'), 'refresh button must force-load inventory')
})

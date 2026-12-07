import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const CLIENT = new URL('../client.js', import.meta.url)

const section = (source, name) => {
  const start = source.indexOf(name)
  assert.notEqual(start, -1, `missing ${name}`)
  const end = source.indexOf('\n    }\n', start)
  assert.notEqual(end, -1, `cannot find end of ${name}`)
  return source.slice(start, end + 7)
}

test('client does not render a check-for-updates control', async () => {
  const source = await readFile(CLIENT, 'utf8')
  assert.doesNotMatch(source, /t\(['"]checkUpdate['"]\)/)
  assert.ok(!/onClick[^}]*t\(['"]checking['"]\)/.test(source), 'checking spinner must not be a button')
})

test('spinner is a real SVG circle, not a small square-looking border box', async () => {
  const source = await readFile(CLIENT, 'utf8')
  const spinner = section(source, 'function Spinner(')
  assert.match(spinner, /'svg'/, 'spinner root must be an svg')
  assert.match(spinner, /'circle'/, 'spinner must draw a circle')
  assert.match(spinner, /viewBox/, 'spinner needs a viewBox')
  assert.match(spinner, /strokeDasharray/, 'spinner arc needs stroke-dasharray')
  assert.ok(source.includes('.dsh-pa-spin-track'), 'missing track circle style')
  assert.ok(source.includes('.dsh-pa-spin-arc'), 'missing arc circle style')
})

test('version checks run right after load through a bounded pool, not all at once', async () => {
  const source = await readFile(CLIENT, 'utf8')
  assert.ok(source.includes('Promise.allSettled'), 'must await the whole check batch')
  assert.ok(
    source.includes('targets.map((b) => () => checkBundleVersions(b.name))'),
    'every registry bundle must be queued for a check after load',
  )
  assert.match(
    source,
    /const VERSION_CHECK_CONCURRENCY = \d+/,
    'concurrency must be a named constant so the pool stays bounded',
  )
  assert.ok(
    !/Promise\.allSettled\(targets\.map\(\(b\) => checkBundleVersions\(b\.name\)\)\)/.test(source),
    'the unbounded fan-out that starved the host server must be gone',
  )
})

test('updateCandidate matches the official installable-update rule', async () => {
  const source = await readFile(CLIENT, 'utf8')
  const helper = section(source, 'function installableUpdate(')
  const candidate = section(source, 'function updateCandidate(')
  const build = new Function(`${helper}\n${candidate}\nreturn updateCandidate`)()
  const installableUpdate = new Function(`${helper}\nreturn installableUpdate`)()

  const listed = (versions, installed = '1.0.0') => ({ status: 'listed', installed, versions })
  const v = (version, extra = {}) => ({ version, bundle: true, ...extra })

  assert.equal(installableUpdate(v('1.1.0'), '1.0.0'), true)
  assert.equal(installableUpdate(v('1.1.0', { prerelease: true }), '1.0.0'), false)
  assert.equal(installableUpdate(v('1.1.0', { deprecated: 'old' }), '1.0.0'), false)
  assert.equal(installableUpdate(v('1.1.0', { incompatible: {} }), '1.0.0'), false)
  assert.equal(installableUpdate(v('1.1.0', { bundle: false }), '1.0.0'), false)
  assert.equal(installableUpdate(v('1.0.0'), '1.0.0'), false)

  const bundle = { update: 'registry', version: '1.0.0' }
  assert.equal(build(bundle, undefined), undefined)
  assert.equal(build(bundle, listed([])), undefined)
  assert.equal(build(bundle, listed([v('1.1.0', { prerelease: true })])), undefined)
  assert.equal(build(bundle, listed([v('1.1.0', { incompatible: {} })])), undefined)
  assert.equal(build(bundle, { status: 'refused' }), undefined)
  assert.equal(build(bundle, listed([v('1.1.0')])), '1.1.0')
  assert.equal(build(bundle, listed([v('1.1.0', { deprecated: 'x' }), v('1.2.0')])), '1.2.0')
})

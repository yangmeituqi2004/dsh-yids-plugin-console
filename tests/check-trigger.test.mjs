import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const src = () => readFile(new URL('../client.js', import.meta.url), 'utf8')

// Real bug guard: the effect that launches version checks must NOT be gated on
// a state value that ordinary (non-forced) loads never set — otherwise checks
// never start, the spinner never stops, and nothing is ever marked updatable.
test('version checks are not gated behind updateCheckedFor === generatedAt', async () => {
  const source = await src()
  const start = source.indexOf('const checkTriggerEffect')
  // The old broken form used `updateCheckedFor !== data?.generatedAt` as an
  // early-return guard in the versions effect. It must be gone.
  const versionsEffect = (() => {
    const s = source.indexOf('checkingRef.current = true')
    assert.notEqual(s, -1, 'version-check effect not found')
    return source.slice(Math.max(0, s - 400), s + 900)
  })()
  assert.doesNotMatch(
    versionsEffect,
    /updateCheckedFor !== data\?\.generatedAt/,
    'version-check effect must not early-return on updateCheckedFor/generatedAt mismatch',
  )
})

test('a ref tracks which inventory generation was checked (not render state)', async () => {
  const source = await src()
  assert.match(source, /checkedRef\s*=\s*useRef/, 'need a checked-generation ref')
  assert.match(source, /checkedRef\.current/, 'checked ref must be read in the effect')
})

test('refresh spinner is bounded by in-flight checks, not a never-set flag', async () => {
  const source = await src()
  // The updatable-filter spinner must fire while any version check is unsettled
  // (either actively draining, or not yet started for this inventory). It must
  // not depend on updateCheckedFor === generatedAt — a value ordinary loads
  // never set, which would leave the spinner spinning forever.
  const body = (() => {
    const s = source.indexOf("filter === 'updatable'")
    // Skip the filter predicate inside useMemo (the one with return false),
    // find the body() empty-state branch instead.
    const bodyStart = source.indexOf("if (visible.length === 0)")
    assert.notEqual(bodyStart, -1, 'empty-state branch not found')
    return source.slice(bodyStart, bodyStart + 500)
  })()
  assert.ok(
    body.includes('checkingUpdates') || body.includes('checkingRef'),
    'spinner must depend on an in-flight flag set around the checks',
  )
  assert.doesNotMatch(body, /updateCheckedFor !== data\?\.generatedAt/,
    'spinner must not depend on the broken generatedAt comparison')
})

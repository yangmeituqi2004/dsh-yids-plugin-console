import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const require = createRequire(import.meta.url)
const dir = new URL('../', import.meta.url)
const read = (p) => readFile(new URL(p, dir), 'utf8')

test('package.json is publish-ready with a dsh- name and required metadata', async () => {
  const pkg = JSON.parse(await read('package.json'))
  assert.match(pkg.name, /^dsh-/, 'name must start with dsh-')
  assert.equal(pkg.name, 'dsh-yids-plugin-console')
  assert.ok(pkg.description.length > 20, 'needs a real description')
  assert.ok(Array.isArray(pkg.keywords) && pkg.keywords.includes('dsh-plugin'))
  assert.equal(pkg.license, 'MIT')
  assert.equal(pkg.author, 'yangmeituqi2004')
  assert.ok(pkg.repository.url.includes('github.com/yangmeituqi2004/'), 'repository url is a placeholder')
  assert.equal(pkg.engines.dsh, '>=0.2.0 <0.4.0')
  assert.equal(pkg.publishConfig.access, 'public')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  // Every published file must exist in the files allow-list.
  for (const f of ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'README.en.md', 'LICENSE', 'CHANGELOG.md']) {
    assert.ok(pkg.files.includes(f), `files missing ${f}`)
  }
})

test('bundle identity is consistent across manifest, patch, host and client', async () => {
  const pkg = JSON.parse(await read('package.json'))
  const patch = await read('cordis.patch.yml')
  const index = await read('index.js')
  const client = await read('client.js')

  assert.ok(patch.includes(`id: ${pkg.name}`), 'patch id must equal package name')
  assert.ok(patch.includes(`name: ${pkg.name}`), 'patch name must equal package name')
  assert.ok(index.includes(`const ROUTE = '/${pkg.name}'`), 'host route must match package name')
  assert.ok(client.includes(`id: '${pkg.name}'`), 'client module id must match package name')
  assert.ok(client.includes(`const ROUTE = '/${pkg.name}'`), 'client route must match host route')
  assert.ok(!index.includes('dsh-plugin-admin'), 'no stale old package name in host')
  assert.ok(!client.includes('dsh-plugin-admin'), 'no stale old package name in client')
})

test('market index example is a valid format-1 single-plugin entry', async () => {
  const pkg = JSON.parse(await read('package.json'))
  const idx = JSON.parse(await read('market/index.example.json'))
  assert.equal(idx.format, 1)
  assert.ok(idx.title.en && idx.title.zh)
  assert.equal(idx.plugins.length, 1)
  const p = idx.plugins[0]
  assert.equal(p.name, 'dsh-yids-plugin-console')
  assert.ok(p.versions.length >= 2)
  assert.equal(p.versions[0].version, pkg.version)
  assert.equal(p.versions[0].engines.dsh, '>=0.2.0 <0.4.0')
  assert.deepEqual(p.versions[0].source, { type: 'npm' })
  assert.equal(p.versions[1].version, '0.3.4')
  assert.equal(p.versions[2].version, '0.3.3')
  assert.equal(p.versions[3].version, '0.3.2')
  assert.equal(p.versions[4].version, '0.3.1')
  assert.equal(p.versions[5].version, '0.3.0')

  // Validate the example with the same reader DSH runs, so the test fails for
  // the reason Discover would: DSH rejects a whole index over one bad value.
  const { parseMarketIndex } = marketIndexLibrary()
  const indexUrl = 'https://yangmeituqi2004.github.io/dsh-yids-plugin-console/market/index.json'
  const parsed = parseMarketIndex(idx, indexUrl)
  assert.deepEqual(parsed.plugins[0].metadata.category, 'productivity',
    'an undeclared category is dropped, so the plugin loses its card filter')
  assert.ok(parsed.metadata.categories.productivity, 'the example must declare its own category')
  assert.ok(p.versions.every((v) => v.publishTimestamp >= 1_700_000_000 && v.publishTimestamp < 1e11),
    'publish timestamps are Unix seconds, not milliseconds')
  const byVersion = Object.fromEntries(parsed.plugins[0].versions.map((v) => [v.version, v]))
  assert.equal(byVersion[p.versions[0].version].publishTimestamp > byVersion['0.3.4'].publishTimestamp, true,
    'versions come out newest first, whatever the file order is')
  assert.equal(byVersion['0.3.3'].publishTimestamp > byVersion['0.3.2'].publishTimestamp, true,
    'each version sorts above the one before it')
  assert.equal(byVersion['0.3.2'].publishTimestamp > byVersion['0.3.1'].publishTimestamp, true,
    'each version sorts above the one before it')
  assert.equal(byVersion['0.3.1'].publishTimestamp > byVersion['0.3.0'].publishTimestamp, true,
    'each version sorts above the one before it')
  // The icon is an absolute https URL on a different host, so it must stay as written.
  assert.equal(parsed.plugins[0].icon,
    'https://raw.githubusercontent.com/yangmeituqi2004/dsh-yids-plugin-console/main/icon.svg')
})

test('a category the index never declares takes the whole index down', async () => {
  const { parseMarketIndex } = marketIndexLibrary()
  const idx = JSON.parse(await read('market/index.example.json'))
  const broken = structuredClone(idx)
  delete broken.metadata.categories
  assert.throws(
    () => parseMarketIndex(broken, 'https://example.invalid/market/index.json'),
    (error) => error.name === 'MarketIndexError'
      && error.path === '$.plugins[0].metadata.category'
      && error.message.includes('undeclared id'),
    'the regression this guards: the example once used category "productivity" without declaring it',
  )
})

/**
 * Load DSH's format-1 reader, a devDependency. Validating the example with the
 * same code DSH runs is what catches a category id the index never declared,
 * which would otherwise take the whole index down on the Discover page.
 * @returns {{ parseMarketIndex: (value: unknown, indexUrl: string) => unknown }}
 */
function marketIndexLibrary() {
  return require('@deepseek-ai/dsh-plugin-market-index')
}

test('license and both READMEs are present', async () => {
  const lic = await read('LICENSE')
  assert.match(lic, /MIT License/)
  const zh = await read('README.md')
  const en = await read('README.en.md')
  assert.ok(zh.includes('dsh-yids-plugin-console') && en.includes('dsh-yids-plugin-console'))
  assert.ok(zh.includes('安装'), 'main README must be Chinese')
  assert.ok(en.includes('Install'), 'English README must exist')
  assert.ok(zh.includes('docs/screenshots/'), 'main README must embed screenshots')
  assert.ok(en.includes('docs/screenshots/'), 'English README must embed screenshots')
})

test('install command is pinned to a full 40-hex commit SHA', async () => {
  const zh = await read('README.md')
  const en = await read('README.en.md')
  const pinned = /github:yangmeituqi2004\/dsh-yids-plugin-console#[0-9a-f]{40}/
  assert.match(zh, pinned, 'Chinese README install command must be pinned to a full SHA')
  assert.match(en, pinned, 'English README install command must be pinned to a full SHA')
})

test('screenshot files referenced by the READMEs exist', async () => {
  for (const name of ['plugin-list.png', 'updatable-details.png', 'search-and-note.png']) {
    const data = await readFile(new URL(`../docs/screenshots/${name}`, import.meta.url))
    assert.ok(data.length > 1000, `${name} looks empty`)
  }
})

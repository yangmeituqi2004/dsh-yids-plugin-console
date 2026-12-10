import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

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
  const idx = JSON.parse(await read('market/index.example.json'))
  assert.equal(idx.format, 1)
  assert.ok(idx.title.en && idx.title.zh)
  assert.equal(idx.plugins.length, 1)
  const p = idx.plugins[0]
  assert.equal(p.name, 'dsh-yids-plugin-console')
  assert.ok(p.versions.length >= 2)
  assert.equal(p.versions[0].version, '0.3.1')
  assert.equal(p.versions[0].engines.dsh, '>=0.2.0 <0.4.0')
  assert.deepEqual(p.versions[0].source, { type: 'npm' })
  assert.equal(p['dist-tags'].latest, p.versions[0].version)
  assert.equal(p.versions[1].version, '0.3.0')
})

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

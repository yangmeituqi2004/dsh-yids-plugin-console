const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const indexFile = path.join(root, 'index.js')
const source = fs.readFileSync(indexFile, 'utf8')

// Pull the five functions we need straight out of the bundle so the real
// code path runs rather than a re-implementation of it.
function slice(name) {
  const start = source.indexOf(`function ${name}(`)
  if (start < 0) throw new Error(`missing ${name}`)
  let depth = 0
  let opened = false
  for (let i = start; i < source.length; i += 1) {
    const c = source[i]
    if (c === '{') { depth += 1; opened = true } else if (c === '}') {
      depth -= 1
      if (opened && depth === 0) return source.slice(start, i + 1)
    }
  }
  throw new Error(`unterminated ${name}`)
}
function sliceAsync(name) {
  const start = source.indexOf(`async function ${name}(`)
  if (start < 0) throw new Error(`missing ${name}`)
  let depth = 0
  let opened = false
  for (let i = start; i < source.length; i += 1) {
    const c = source[i]
    if (c === '{') { depth += 1; opened = true } else if (c === '}') {
      depth -= 1
      if (opened && depth === 0) return source.slice(start, i + 1)
    }
  }
  throw new Error(`unterminated ${name}`)
}

const code = [
  'const { join } = require("node:path")',
  'const { readFile } = require("node:fs/promises")',
  'const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v)',
  'const console = { warn: () => {}, error: () => {} }',
  'const NOTES_OK_TTL = 5 * 60 * 1000',
  'const NOTES_FAIL_TTL = 60 * 1000',
  'const notesCache = new Map()',
  slice('githubRepoOf'),
  sliceAsync('packageRepositoryOf'),
  sliceAsync('githubReleases'),
  sliceAsync('readChangelog'),
  slice('parseChangelog'),
  slice('mergeNotes'),
  slice('compareVersions'),
  sliceAsync('releaseNotes'),
  'module.exports = { releaseNotes, mergeNotes, parseChangelog, githubRepoOf, compareVersions }',
].join('\n')

const tmp = path.join(require('os').tmpdir(), `yids-notes-smoke-${Date.now()}.cjs`)
fs.writeFileSync(tmp, code)
const { releaseNotes, githubRepoOf, parseChangelog } = require(tmp)

// The CHANGELOG lookup reads `<dir>/node_modules/<name>/CHANGELOG.md`, so the
// directory has to be the profile the panel really runs in, not the repo.
const pluginDir = process.env.DSH_PROFILE_DIR ?? path.join(process.env.USERPROFILE ?? '', '.dsh', 'profiles', 'desktop')
const bundle = { name: 'dsh-yids-plugin-console', version: '0.3.0', source: 'github:yangmeituqi2004/dsh-yids-plugin-console' }

;(async () => {
  const data = await releaseNotes(bundle.name, bundle, pluginDir)
  console.log('source      :', data.source)
  console.log('repo        :', data.repo)
  console.log('installed   :', data.installed)
  console.log('note count  :', data.notes.length)
  for (const note of data.notes) {
    console.log('  -', note.version, '|', note.title ?? '(no title)', '|', note.publishedAt ?? '(no date)', '|', (note.body || '').split('\n')[0].slice(0, 60))
  }

  const first = data.notes[0]
  const changelogOnly = { ...data, source: 'changelog', notes: parseChangelog(require('node:fs').readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8')) }
  const checks = {
    'source merged both sources': data.source === 'both',
    'repo recovered from spec': data.repo === 'yangmeituqi2004/dsh-yids-plugin-console',
    'notes returned for the installed copy': data.notes.length >= 3,
    'the released version and the shipped version both appear': data.notes.some((n) => n.version === '0.2.0') && data.notes.some((n) => n.version === '0.3.0'),
    'newest version leads': data.notes[0].version === '0.3.0',
    'a version from both sources keeps the release prose': data.notes.find((n) => n.version === '0.2.0')?.title !== undefined,
  }
  for (const [label, ok] of Object.entries(checks)) {
    console.log((ok ? 'PASS' : 'FAIL').padEnd(5), label)
    if (!ok) process.exitCode = 1
  }

  // The CHANGELOG path is what an offline panel renders, so assert on it directly.
  const cl = changelogOnly.notes[0]
  const raw = changelogOnly.notes.find((n) => n.version === '0.3.0')
  console.log('  parsed 0.3.0 title:', JSON.stringify(raw.title), '| date:', raw.publishedAt)
  console.log('  parsed 0.3.0 body first line:', JSON.stringify((raw.body || '').trim().split('\n')[0]))
  const clChecks = {
    'CHANGELOG newest first': cl.version === '0.3.0',
    '0.3.0 present in CHANGELOG': changelogOnly.notes.some((n) => n.version === '0.3.0'),
    'a bare entry without a heading title yields none': raw.title === undefined,
    'a bare entry without a date yields none': raw.publishedAt === undefined,
    'the prose line is kept in the body': /更新内容/.test(raw.body),
    'empty notes are dropped, not blank blocks': changelogOnly.notes.every((n) => n.body.trim() !== ''),
    'older entries survive': changelogOnly.notes.some((n) => n.version === '0.2.0'),
  }
  console.log('\n-- CHANGELOG fallback --')
  for (const [label, ok] of Object.entries(clChecks)) {
    console.log((ok ? 'PASS' : 'FAIL').padEnd(5), label)
    if (!ok) process.exitCode = 1
  }

  // A spec-less bundle must still resolve through the shipped package.json.
  const fallback = await releaseNotes(bundle.name, { name: bundle.name, version: '0.2.0' }, pluginDir)
  console.log('\nfallback (no source spec) ->', fallback.source, '| repo:', fallback.repo)
  if (fallback.repo !== 'yangmeituqi2004/dsh-yids-plugin-console') {
    console.log('FAIL  package.json repository fallback')
    process.exitCode = 1
  } else {
    console.log('PASS  package.json repository fallback')
  }

  // A bundle with no spec and no on-disk package must degrade to source 'none'.
  const empty = await releaseNotes('no-such-plugin-xyz', { name: 'no-such-plugin-xyz' }, path.join(require('os').tmpdir(), `yids-empty-${Date.now()}`))
  console.log('\nunknown plugin ->', empty.source, '| notes:', empty.notes.length)
  if (empty.source !== 'none' || empty.notes.length !== 0) {
    console.log('FAIL  unknown plugin degrades to none')
    process.exitCode = 1
  } else {
    console.log('PASS  unknown plugin degrades to none')
  }

  fs.rmSync(tmp, { force: true })
})().catch((error) => {
  console.error('smoke crashed:', error)
  process.exitCode = 1
})
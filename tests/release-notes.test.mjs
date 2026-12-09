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

/**
 * Lift one host function out of index.js so its real body can run here.
 *
 * The host file is not importable from a test (it registers a bundle), so the
 * declaration is sliced out and evaluated alone. `isRecord` is defined first
 * because several of these helpers rely on it.
 */
const hostFunction = (source, name, requires = []) => {
  const body = block(source, `function ${name}(`)
  const bodyStart = source.indexOf(body)
  // Walk back from the declaration to the last line that opens a function:
  // doc blocks can themselves contain `*/`, so a plain lastIndexOf finds the
  // wrong one.
  let lineStart = source.lastIndexOf('\n', bodyStart - 1) + 1
  const opener = /^(export\s+)?(async\s+)?function\s+\w+\s*\(/
  while (lineStart > 0 && !opener.test(source.slice(lineStart, bodyStart))) {
    lineStart = source.lastIndexOf('\n', lineStart - 2) + 1
  }
  const prefix = source.slice(lineStart, bodyStart)
  // The declaration keyword must survive the cut, or an async body parses as sync.
  assert.match(prefix, /^(export\s+)?(async\s+)?function\b/, `unexpected declaration form for ${name}`)
  const dependencies = requires.map((dependency) => hostFunction(source, dependency)).join('\n')
  return new Function(
    `const isRecord = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)\n${dependencies}\n${prefix}${body}\nreturn ${name}`,
  )()
}

test('parseChangelog splits one entry per version heading', async () => {
  const source = await readFile(HOST, 'utf8')
  const parse = hostFunction(source, 'parseChangelog')

  const notes = parse(
    [
      '# Changelog',
      '',
      '## 0.2.0 — Install dates',
      '',
      '- records the install date',
      '- trims the inventory payload',
      '',
      '## [0.1.0] (2026-12-01)',
      '',
      'First release.',
    ].join('\n'),
  )

  assert.equal(notes.length, 2, 'the document title is not a version')
  assert.equal(notes[0].version, '0.2.0')
  assert.equal(notes[0].title, 'Install dates', 'the em dash separator must not survive')
  assert.match(notes[0].body, /records the install date/)
  assert.match(notes[0].body, /trims the inventory payload/)

  assert.equal(notes[1].version, '0.1.0', 'brackets around a version are stripped')
  assert.equal(notes[1].publishedAt, '2026-12-01T00:00:00.000Z', 'a heading date becomes a stamp')
  assert.equal(notes[1].title, undefined, 'a heading with no title carries none')
  assert.equal(notes[1].body, 'First release.')

  assert.deepEqual(parse('no headings here'), [], 'prose without headings yields nothing')
})

test('githubRepoOf reads a repository out of every install spec shape', async () => {
  const source = await readFile(HOST, 'utf8')
  const repoOf = hostFunction(source, 'githubRepoOf')

  assert.equal(repoOf('github:yangmeituqi2004/dsh-yids-plugin-console#6e5f1da'), 'yangmeituqi2004/dsh-yids-plugin-console')
  assert.equal(repoOf('git+https://github.com/owner/repo.git'), 'owner/repo')
  assert.equal(repoOf('https://github.com/owner/repo'), 'owner/repo')
  assert.equal(repoOf('git@github.com:owner/repo.git'), 'owner/repo')
  assert.equal(repoOf(undefined), undefined)
  assert.equal(repoOf(''), undefined)
  assert.equal(repoOf('@scope/name@1.2.3'), undefined, 'a registry range names no repository')
})

test('the host resolves notes from GitHub and the shipped CHANGELOG, then merges', async () => {
  const source = await readFile(HOST, 'utf8')

  const resolve = block(source, 'async function releaseNotes(')
  assert.match(resolve, /githubRepoOf\(bundle\?\.source\)/, 'the install spec is the first repository source')
  assert.match(resolve, /packageRepositoryOf\(dir, name\)/, 'a missing spec falls back to package.json')
  assert.match(resolve, /githubReleases\(repo\)/, 'GitHub Releases is the preferred content')
  assert.match(resolve, /readChangelog\(dir, name\)/, 'the shipped CHANGELOG is the offline backup')
  assert.match(resolve, /mergeNotes\(released, shipped\)/, 'both sources feed one history')
  assert.match(resolve, /'none'/, 'an absent history is reported, not thrown')

  const order = resolve.indexOf('githubReleases(') < resolve.indexOf('readChangelog(')
  assert.equal(order, true, 'GitHub Releases must be tried before the local CHANGELOG')

  assert.match(source, /const NOTES_OK_TTL = \d+/, 'a successful lookup is reused')
  assert.match(
    source,
    /if \(cached !== undefined && Date\.now\(\) - cached\.at < NOTES_OK_TTL\)/,
    'only a successful answer is reused; a failure is never served from cache',
  )
  assert.doesNotMatch(source, /NOTES_FAIL_TTL/, 'a failed lookup must not be remembered at all')
  assert.match(block(source, 'async function githubReleasesOnce('), /AbortSignal\.timeout\(\d+\)/, 'the lookup must not hang the panel')
  assert.match(block(source, 'async function githubReleasesOnce('), /!response\.ok/, 'a non-200 response must not be read as notes')
  assert.match(block(source, 'async function githubReleases('), /attempt < 2/, 'a transient failure is retried once')

  // A swallowed lookup failure used to report source 'none', which the dialog
  // renders as "this plugin publishes no releases" — a false statement about a
  // repository that does have them. The failure must be distinguishable.
  assert.match(resolve, /githubFailure/, 'the resolver must record why GitHub had nothing')
  assert.match(resolve, /'error'/, 'a failed lookup is its own source state, not an empty history')
  assert.match(
    resolve,
    /if \(!\(source === 'error' \|\| source === 'none'\)\)/,
    'only a real answer may enter the notes cache',
  )
})

test('a version missing from one source still reaches the dialog', async () => {
  const source = await readFile(HOST, 'utf8')
  const merge = hostFunction(source, 'mergeNotes', ['compareVersions'])
  const compare = hostFunction(source, 'compareVersions')

  // The real shape of the problem: GitHub has published releases, the package
  // ships a newer version that no release page mentions yet.
  const merged = merge(
    [
      { version: '0.2.0', title: 'Install dates', publishedAt: '2026-12-07T20:04:37Z', body: 'from github' },
      { version: '0.1.0', title: 'First release', body: 'from github' },
    ],
    [
      { version: '0.3.0', body: 'what changed' },
      { version: '0.2.0', body: 'from changelog' },
    ],
  )

  assert.deepEqual(
    merged.map((note) => note.version),
    ['0.3.0', '0.2.0', '0.1.0'],
    'every version from either source appears, newest first',
  )
  assert.equal(merged[0].body, 'what changed', 'a version only the package knows is kept')
  assert.equal(merged[1].title, 'Install dates', 'the release prose wins where both know a version')
  assert.equal(merged[1].publishedAt, '2026-12-07T20:04:37Z')
  assert.equal(merged[2].title, 'First release', 'a version only GitHub knows is kept')

  assert.deepEqual(
    merge(undefined, [{ version: '1.0.0', body: 'x' }]).map((note) => note.version),
    ['1.0.0'],
    'no GitHub releases still serves the package history',
  )
  assert.deepEqual(merge([{ version: '1.0.0', body: 'x' }], undefined).length, 1, 'no package history still serves GitHub')
  assert.deepEqual(merge(undefined, undefined), [], 'neither source yields an empty history')
  assert.deepEqual(merge([{ version: '1.0.0', body: 'x' }, { version: '1.0.0', body: 'y' }], []).length, 1, 'a duplicate version collapses')

  assert.ok(compare('0.10.0', '0.9.0') > 0, 'numeric segments must not compare as strings')
  assert.ok(compare('0.2.0', '0.10.0') < 0)
  assert.equal(compare('1.0.0', '1.0.0'), 0)
  // Semver prerelease suffixes are ranked as plain labels, not semver rules, so
  // the ordering stays predictable when a project does not follow semver exactly.
  assert.deepEqual(
    merge(
      [{ version: '0.3.0-beta.1', body: 'b' }],
      [{ version: '0.3.0', body: 'r' }],
    ).map((note) => note.version),
    ['0.3.0-beta.1', '0.3.0'],
    'a prerelease label of the same version sorts by its own segments',
  )
})

test('the notes route reads the plugin name and serves the resolved history', async () => {
  const source = await readFile(HOST, 'utf8')

  const route = block(source, 'const handle = async (method, route, body')
  assert.match(route, /page === 'notes'|route === 'notes'/, 'the notes endpoint must be routed')
  assert.match(route, /params\?\.get\('name'\)/, 'the plugin name arrives as a query parameter')
  assert.match(route, /releaseNotes\(/, 'the route delegates to the resolver')
  assert.match(
    source,
    /handle\(method, route, body, url\.searchParams\)/,
    'the request handler must forward the query string',
  )
})

test('the update row offers a "what changed" button beside the update button', async () => {
  const source = await readFile(CLIENT, 'utf8')

  const list = block(source, 'function VersionList(')
  assert.match(list, /onShowNotes/, 'the version list must be able to open the dialog')
  assert.match(list, /t\('notesAction'\)/, 'the row needs a localized label')

  const labels = list.match(/t\('notesAction'\)/g) ?? []
  assert.ok(labels.length >= 3, 'every terminal state keeps the button, not only the installable one')

  assert.match(source, /notesAction: '更新内容'/, 'zh locale names the button')
  assert.match(source, /notesAction: 'What changed'/, 'en locale names the button')

  const card = block(source, 'function BundleCard(')
  assert.match(card, /onShowNotes: \(version\) => onShowNotes\(bundle, version\)/, 'the card binds the bundle')

  const page = block(source, 'const onShowNotes = useCallback(')
  assert.match(page, /PANEL_CACHE\.notes\[name\]/, 'a reopened dialog must not refetch')
  assert.match(page, /\/notes\?name=/, 'the panel asks the host for the history')
  assert.match(page, /present\('loading'\)/, 'the dialog opens before the answer arrives')
  assert.match(page, /present\('error'/, 'a failed lookup is reported in the dialog')
  // Caching an error would pin "no release notes" for the whole TTL, so a user
  // who opens the dialog again after a rate limit reset would still see nothing.
  assert.match(page, /source === 'error'/, 'a failed lookup must not enter the notes cache')
  assert.match(
    page,
    /Array\.isArray\(payload\?\.notes\) && payload\.notes\.length > 0/,
    'an empty history is not cached either: that is what a failed lookup looks like',
  )
})

test('the dialog renders each version newest first without trusting remote HTML', async () => {
  const source = await readFile(CLIENT, 'utf8')

  const dialog = block(source, 'function ReleaseNotesDialog(')
  assert.match(dialog, /role: 'dialog'/, 'the dialog is announced as a dialog')
  assert.match(dialog, /Escape/, 'the dialog closes on Escape')
  assert.match(dialog, /notesNoBody/, 'an empty release body says so instead of leaving a gap')
  assert.match(dialog, /renderMarkdown\(/, 'release bodies are rendered from text')

  const markdown = new Function(
    'h',
    `${block(source, 'function renderInline(')}\n${block(source, 'function renderMarkdown(')}\nreturn renderMarkdown`,
  )((tag, props, ...children) => ({ tag, props, children }))
  const nodes = markdown(['some **bold** text', '- first item', '- second item'])
  assert.equal(Array.isArray(nodes), true)
  assert.equal(nodes.length, 2, 'a paragraph and a list are separate blocks')
  assert.equal(nodes[1].tag, 'ul', 'dash lines become a list, not literal dashes')

  assert.match(
    source,
    /function renderMarkdown/,
    'the renderer must exist',
  )
  assert.doesNotMatch(
    block(source, 'function renderMarkdown('),
    /dangerouslySetInnerHTML|innerHTML/,
    'remote release text must never be parsed as HTML',
  )
  assert.match(
    source,
    /String\(line\)|String\(text\)/,
    'the renderer coerces its input instead of assuming a string',
  )
})

test('the dialog copy exists in both locales', async () => {
  const source = await readFile(CLIENT, 'utf8')
  for (const key of ['notesTitle', 'notesLoading', 'notesEmpty', 'notesCurrent', 'notesFromGithub', 'notesFromChangelog', 'notesRetry']) {
    const occurrences = source.match(new RegExp(`${key}:`, 'g')) ?? []
    assert.equal(occurrences.length, 2, `${key} needs a zh and an en value`)
  }
})

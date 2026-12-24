/**
 * Host half of the plugin admin panel.
 *
 * The panel is a Client contribution; this half answers the two questions the
 * browser cannot answer by itself: what this profile actually installed, where
 * those files live, and what the user wrote about them. Every mutation is
 * forwarded to the profile's own `pluginManager`, so this bundle never becomes
 * a second writer of the profile and never edits `cordis.patch.yml` itself.
 *
 * @module dsh-yids-plugin-console
 */

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { spawn } from 'node:child_process'

/** Route prefix served by this bundle. */
const ROUTE = '/dsh-yids-plugin-console'

/** Preferences file, placed below the DSH home directory. */
const STATE_DIR = 'plugin-admin'
const STATE_FILE = 'state.json'

/** Largest JSON body accepted for one request. */
const MAX_BODY_BYTES = 64 * 1024

export const inject = ['webServer', 'skills']

/**
 * Serve the plugin admin API.
 * @param ctx - owning Cordis context.
 */
export function apply(ctx) {
  const homeDir = () => {
    const home = ctx.get('profileContext')?.home
    return typeof home === 'string' && home !== '' ? home : undefined
  }

  const profileDir = () => {
    const dir = ctx.get('profileContext')?.dir
    return typeof dir === 'string' && dir !== '' ? dir : undefined
  }

  const statePath = () => {
    const home = homeDir()
    return home === undefined ? undefined : join(home, STATE_DIR, STATE_FILE)
  }

  const readState = async () => {
    const path = statePath()
    if (path === undefined) return emptyState()
    try {
      return normalizeState(JSON.parse(await readFile(path, 'utf8')))
    } catch {
      return emptyState()
    }
  }

  const writeState = async (next) => {
    const path = statePath()
    if (path === undefined) throw new Error('this profile exposes no home directory')
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  }

  const manager = () => {
    const service = ctx.get('pluginManager')
    if (service === undefined) throw new Error('pluginManager is unavailable in this profile')
    return service
  }

  // Reading the profile inventory is the expensive half of this panel: the manager
  // re-reads every installed manifest synchronously, and the browser asks on every
  // mount. A short cache plus single-flight collapses the burst a page reload makes
  // into one read, and a mutation drops it so the next visit sees the new state.
  const INVENTORY_TTL = 3000
  let inventoryCache
  let inventoryInFlight

  const inventorySnapshot = async () => {
    const dir = profileDir()
    if (inventoryCache !== undefined && inventoryCache.dir === dir && Date.now() - inventoryCache.at < INVENTORY_TTL) {
      return inventoryCache.data
    }
    if (inventoryInFlight !== undefined && inventoryInFlight.dir === dir) return inventoryInFlight.promise
    const promise = inventoryOf(manager(), dir)
      .then((data) => {
        inventoryCache = { at: Date.now(), dir, data }
        return data
      })
      .finally(() => {
        if (inventoryInFlight !== undefined && inventoryInFlight.dir === dir) inventoryInFlight = undefined
      })
    inventoryInFlight = { dir, promise }
    return promise
  }

  /**
   * Whether a request carries a live host session.
   *
   * These routes hang off the shared webserver, and a prefix handler runs before
   * any index gate, so each handler answers whoever connects unless it checks for
   * itself. Every route below can read the profile's inventory or mutate it —
   * enable, disable, update, uninstall — and a listener bound to loopback is not a
   * permission model: any local process can speak HTTP to it. So a request without
   * a session cookie is refused, and a host that cannot offer the check is refused
   * too, because "no way to verify" must never read as "verified".
   *
   * `authorizeIndex` is the seam the shipped static server uses: it answers whether
   * this request may be served at all, without writing to the socket. The scratch
   * response swallows the 401 it would otherwise emit, so this half keeps ownership
   * of the response and can answer in its own JSON shape.
   *
   * @param req - incoming request.
   * @returns true only for a request the host has already authenticated.
   */
  const sessionValid = (req) => {
    const connection = ctx.get('connection')
    if (connection === undefined || typeof connection.authorizeIndex !== 'function') return false
    const secure = ctx.get('webServer')?.protocol === 'https:'
    const scratch = { writeHead: () => {}, end: () => {} }
    return connection.authorizeIndex(req, scratch, secure) === true
  }

  /** Answer a request that carries no session, in this bundle's own JSON shape. */
  const writeUnauthorized = (res) => {
    const text = JSON.stringify({
      ok: false,
      error: { code: 'unauthorized', message: 'dsh web authentication required; reopen the URL printed by dsh web' },
    })
    res.writeHead(401, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': String(Buffer.byteLength(text)),
    })
    res.end(text)
  }

  const handle = async (method, route, body, params) => {    if (method === 'GET' && route === 'inventory') {
      const inventory = await inventorySnapshot()
      const state = await readState()
      const { merged, learned } = mergeInstallDates(state.installedAt, inventory.installedAt)
      if (Object.keys(learned).length > 0) {
        // Learning the date locks it in, so a later reinstall of the directory cannot
        // silently rewrite history. A read-only home only costs that stability.
        try {
          await writeState({ ...state, installedAt: merged })
        } catch {
          // Serving the inventory matters more than persisting the observation.
        }
      }
      return { ok: true, data: { ...inventory, installedAt: merged, prefs: { ...state, installedAt: merged } } }
    }

    if (method === 'GET' && route === 'notes') {
      const name = String(params?.get('name') ?? '').trim()
      if (name === '') return { ok: false, error: { code: 'name', message: 'a plugin name is required' } }
      const inventory = await inventorySnapshot()
      const bundle = (inventory.bundles ?? []).find((item) => item?.name === name)
      return { ok: true, data: await releaseNotes(name, bundle, profileDir()) }
    }

    if (method === 'POST' && route === 'action') {
      const request = isRecord(body) ? body : {}
      if (request.kind === 'open-path') {
        return { ok: true, data: await openPathInExplorer(String(request.path ?? '')) }
      }
      if (request.kind === 'mark-removed') {
        const name = String(request.name ?? '')
        const state = await readState()
        const removed = new Set(state.removed ?? [])
        if (request.value === true) removed.add(name)
        else removed.delete(name)
        await writeState({ ...state, removed: [...removed] })
        return { ok: true, data: [...removed] }
      }
      const result = await act(manager(), request)
      // Any manager call can change what the next inventory reports.
      inventoryCache = undefined
      if (request.kind === 'remove') {
        const name = String(request.name ?? '')
        const state = await readState()
        if (name in state.installedAt) {
          const installedAt = { ...state.installedAt }
          delete installedAt[name]
          await writeState({ ...state, installedAt })
        }
      }
      return { ok: true, data: result }
    }

    if (method === 'POST' && route === 'prefs') {
      const next = mergePrefs(await readState(), body)
      await writeState(next)
      return { ok: true, data: next }
    }

    if (method === 'GET' && route === 'skills') {
      return { ok: true, data: await skillsOverview(ctx) }
    }

    return { ok: false, error: { code: 'route', message: `${method} ${route || '/'} is not served` } }
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE,
        handler: async (req, res) => {
          // The gate is here, before the body is read and before any route runs,
          // so a new route cannot be added without inheriting the check.
          if (!sessionValid(req)) {
            writeUnauthorized(res)
            return
          }
          let payload
          let status = 200
          try {
            const url = new URL(req.url ?? '/', 'http://localhost')
            const method = (req.method ?? 'GET').toUpperCase()
            const route = url.pathname.slice(ROUTE.length).replace(/^\/+/, '')
            const body = method === 'POST' ? await readJsonBody(req) : undefined
            payload = await handle(method, route, body, url.searchParams)
            if (payload.ok !== true) status = 404
          } catch (error) {
            payload = { ok: false, error: describe(error) }
            status = 400
          }
          const text = JSON.stringify(payload)
          res.writeHead(status, {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            'content-length': String(Buffer.byteLength(text)),
          })
          res.end(text)
        },
      }),
    'dsh-yids-plugin-console: routes',
  )
}

/**
 * Read the whole request body as JSON.
 * @param req - incoming request.
 * @returns parsed value, or `undefined` for an empty body.
 */
function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        req.destroy()
        reject(new Error('request body is too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (text === '') {
        resolve(undefined)
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        reject(new Error('request body is not JSON'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * Read each installed plugin directory's creation time.
 *
 * The plugin manager keeps no install timestamp, so the directory birth time is the
 * only durable signal the filesystem offers. Directories that vanish or refuse to
 * report a birth time are simply left out; a missing date is honest, a made-up one
 * is not.
 *
 * @param paths - `name -> absolute install directory` for profile-installed plugins.
 * @returns `name -> ISO stamp` for the directories that reported one.
 */
async function collectInstalledAt(paths) {
  const observed = {}
  if (!isRecord(paths)) return observed
  const names = Object.keys(paths)
  const stats = await Promise.all(
    names.map((name) => stat(paths[name]).catch(() => undefined)),
  )
  for (let index = 0; index < names.length; index += 1) {
    const info = stats[index]
    if (info === undefined) continue
    const stamp = new Date(info.birthtimeMs > 0 ? info.birthtimeMs : info.ctimeMs)
    if (Number.isFinite(stamp.getTime())) observed[names[index]] = stamp.toISOString()
  }
  return observed
}

/**
 * Collect the profile inventory in one pass.
 *
 * The browser renders a name, a version and a handful of badges per plugin, so the
 * manager's full record set is far larger than anything the panel can show. Sending
 * it whole cost megabytes and seconds per visit; every field is projected down to
 * what the panel actually reads, and repeated rows are stripped of the display meta
 * they duplicate from their bundle.
 *
 * @param manager - profile plugin manager.
 * @param dir - absolute profile directory, when known.
 */
async function inventoryOf(manager, dir) {
  const bundles = await manager.listBundles()

  const paths = {}
  if (dir !== undefined) {
    for (const bundle of bundles) {
      if (bundle?.availability === 'profile') {
        paths[bundle.name] = join(dir, 'node_modules', bundle.name)
      }
    }
  }

  return {
    bundles: bundles.map(compactBundle),
    paths,
    installedAt: await collectInstalledAt(paths),
    generatedAt: new Date().toISOString(),
  }
}

/**
 * Project one bundle record onto the fields the panel renders.
 * @param bundle - record from the profile plugin manager.
 * @returns the same plugin, with display meta flattened and rows trimmed.
 */
function compactBundle(bundle) {
  if (!isRecord(bundle)) return bundle
  const meta = isRecord(bundle.meta)
    ? {
        title: compactText(bundle.meta.title),
        description: compactText(bundle.meta.description),
        icon: typeof bundle.meta.icon === 'string' ? bundle.meta.icon : undefined,
      }
    : undefined
  const rows = Array.isArray(bundle.rows)
    ? bundle.rows.map((row) => {
        if (!isRecord(row)) return row
        return {
          rowId: row.rowId,
          moduleName: row.moduleName,
          enabled: row.enabled === true,
          // A row repeats its package's meta wholesale, including the base64 icon.
          // The panel only needs a searchable label, so the title is flattened here.
          title: isRecord(row.meta) ? compactText(row.meta.title) : undefined,
        }
      })
    : undefined

  const out = {}
  for (const key of [
    'name', 'version', 'description', 'official', 'availability', 'enabled', 'installed',
    'optional', 'removable', 'readOnlyReason', 'source', 'update', 'listedByDefault', 'error',
  ]) {
    if (bundle[key] !== undefined) out[key] = bundle[key]
  }
  if (meta !== undefined) out.meta = meta
  if (rows !== undefined) out.rows = rows
  return out
}

/**
 * Flatten a localized text value to the one string a panel can render.
 *
 * Mirrors the client's `pickText`, so search and titles keep working after the
 * projection: a plain string passes through, a locale map yields its Chinese or
 * English entry, and anything else falls back to its first usable string.
 *
 * @param value - localized text candidate.
 * @returns one non-empty string, or `undefined`.
 */
function compactText(value) {
  if (typeof value === 'string') return value === '' ? undefined : value
  if (!isRecord(value)) return undefined
  for (const key of ['zh', 'en']) {
    if (typeof value[key] === 'string' && value[key] !== '') return value[key]
  }
  for (const entry of Object.values(value)) {
    if (typeof entry === 'string' && entry !== '') return entry
  }
  return undefined
}

/**
 * Forward one user action to the profile plugin manager.
 * @param manager - profile plugin manager.
 * @param request - `{ kind, ... }` action payload.
 */
async function act(manager, request) {
  const name = typeof request.name === 'string' ? request.name : ''
  const kind = typeof request.kind === 'string' ? request.kind : ''

  if (kind === 'toggle-bundle') {
    return manager.setBundleEnabled(name, request.enabled === true)
  }

  if (kind === 'toggle-entry') {
    const entryId = typeof request.entryId === 'string' ? request.entryId : ''
    return manager.setPluginEnabled(entryId, request.enabled === true)
  }

  if (kind === 'remove') {
    return manager.removeBundle(name)
  }

  if (kind === 'versions') {
    return manager.listVersions(name, {})
  }

  if (kind === 'update') {
    const version = typeof request.version === 'string' ? request.version : ''
    return manager.updateBundle(name, version, {})
  }

  throw new Error(`unknown action ${kind === '' ? '(empty)' : kind}`)
}

/**
 * Reveal a local path in the platform file explorer.
 * @param path - absolute path to reveal.
 * @returns the command the platform resolved, with its exit state.
 */
async function openPathInExplorer(path) {
  if (typeof path !== 'string' || path === '') {
    throw new Error('empty path')
  }
  return new Promise((resolve, reject) => {
    const command = process.platform === 'win32'
      ? { cmd: 'explorer.exe', args: [`/select,${path}`] }
      : process.platform === 'darwin'
        ? { cmd: 'open', args: ['-R', path] }
        : { cmd: 'xdg-open', args: [path] }
    let settled = false
    const child = spawn(command.cmd, command.args, { detached: true, stdio: 'ignore' })
    child.on('error', (error) => {
      if (!settled) {
        settled = true
        reject(new Error(`failed to open: ${error.message}`))
      }
    })
    child.on('spawn', () => {
      if (!settled) {
        settled = true
        // Detached, so the handler returns immediately without waiting for the app.
        resolve({ opened: true, command: command.cmd, path })
      }
    })
    setTimeout(() => {
      if (!settled) {
        settled = true
        resolve({ opened: true, command: command.cmd, path })
      }
    }, 2500)
    child.unref?.()
  })
}

/**
 * Release history for one installed plugin.
 *
 * A panel row answers "is there a newer version"; the dialog behind it has to
 * answer "what changed", and only the package's own release history knows that.
 * GitHub Releases is the source maintainers actually write, so it wins whenever
 * the install spec names a repository; the CHANGELOG shipped in the package is
 * the offline backup. Anything that fails simply falls through to the next
 * source, because a dialog with no notes beats an error page.
 */

/** How long a successful release lookup is reused, in milliseconds. */
const NOTES_OK_TTL = 5 * 60 * 1000

const notesCache = new Map()

/**
 * Resolve the release history for one installed plugin.
 *
 * Two sources each know something the other does not: GitHub Releases carries
 * the notes a maintainer wrote for a published tag, and the CHANGELOG shipped
 * inside the package carries the version the user actually has installed. A
 * release page that lags behind the package — the common case right after a
 * release — would otherwise leave the installed version with no entry at all,
 * so both are read and merged.
 *
 * @param name - plugin name as installed.
 * @param bundle - the panel's compacted record for that plugin.
 * @param dir - absolute profile directory, when known.
 * @returns `{ source, repo, installed, notes, githubFailure }` with notes newest first.
 */
async function releaseNotes(name, bundle, dir) {
  const installed = typeof bundle?.version === 'string' ? bundle.version : undefined
  const key = `${name}@${installed ?? ''}#${dir ?? ''}`
  const cached = notesCache.get(key)
  if (cached !== undefined && Date.now() - cached.at < NOTES_OK_TTL) {
    return cached.data
  }

  let repo
  let released
  let githubFailure
  try {
    repo = githubRepoOf(bundle?.source) ?? (await packageRepositoryOf(dir, name))
    if (repo !== undefined) released = await githubReleases(repo)
  } catch (cause) {
    // A private, deleted or rate-limited repository costs the better source
    // only — but the failure must be remembered, or an empty history is
    // presented as "this plugin publishes no releases", which is a lie.
    githubFailure = cause instanceof Error ? cause.message : String(cause)
  }

  const shipped = await readChangelog(dir, name)
  const notes = mergeNotes(released, shipped)
  const fromGithub = Array.isArray(released) ? released.length : 0
  const fromShipped = Array.isArray(shipped) ? shipped.length : 0
  const source = fromGithub > 0 && fromShipped > 0
    ? 'both'
    : fromGithub > 0
      ? 'github'
      : fromShipped > 0
        ? 'changelog'
        : githubFailure !== undefined
          ? 'error'
          : 'none'

  const data = { source, repo, installed, notes, githubFailure }
  // A lookup with no answer at all — a timeout, a rate limit, a deleted
  // repository — is never remembered. Caching it is what turned one dropped
  // request into a permanent "this plugin publishes no release notes".
  if (!(source === 'error' || source === 'none')) {
    notesCache.set(key, { at: Date.now(), ok: true, data })
  }
  return data
}

/**
 * Merge two histories into one list, newest version first.
 *
 * A version present in both keeps the GitHub entry — that is where maintainers
 * edit prose — and inherits a title, date or body only where the release left
 * it blank. Taking either source alone drops versions: GitHub lags behind an
 * unreleased package, and a package does not carry notes for a version older
 * than the one it ships.
 *
 * @param released - notes from GitHub Releases, or `undefined` when unavailable.
 * @param shipped - notes parsed out of the packaged CHANGELOG, or `undefined`.
 * @returns one entry per version, newest first.
 */
function mergeNotes(released, shipped) {
  const byVersion = new Map()
  for (const note of [released, shipped]) {
    if (!Array.isArray(note)) continue
    for (const entry of note) {
      if (!isRecord(entry) || typeof entry.version !== 'string' || entry.version === '') continue
      const known = byVersion.get(entry.version)
      if (known === undefined) {
        byVersion.set(entry.version, { ...entry })
        continue
      }
      // The first source that supplied an entry wins; the later one only fills gaps.
      byVersion.set(entry.version, {
        ...known,
        title: known.title ?? entry.title,
        publishedAt: known.publishedAt ?? entry.publishedAt,
        body: typeof known.body === 'string' && known.body.trim() !== '' ? known.body : entry.body,
        url: known.url ?? entry.url,
        prerelease: known.prerelease === true ? true : entry.prerelease,
      })
    }
  }
  return [...byVersion.values()].sort((a, b) => compareVersions(b.version, a.version))
}

/**
 * Order two version strings by numeric segments.
 *
 * Enough to sort a changelog: `0.10.0` must beat `0.9.0`, which string
 * comparison gets wrong. A pre-release suffix sorts below its release.
 *
 * @returns negative when `a` is older than `b`, positive when newer, 0 when equal.
 */
function compareVersions(a, b) {
  const parts = (value) => String(value).split(/[.+-]/).filter((part) => part !== '')
  const left = parts(a)
  const right = parts(b)
  const length = Math.max(left.length, right.length)
  for (let index = 0; index < length; index += 1) {
    const one = left[index]
    const other = right[index]
    if (one === undefined) return -1
    if (other === undefined) return 1
    const x = Number(one)
    const y = Number(other)
    if (!Number.isNaN(x) && !Number.isNaN(y)) {
      if (x !== y) return x < y ? -1 : 1
    } else if (one !== other) {
      return one < other ? -1 : 1
    }
  }
  return 0
}

/**
 * Pull `owner/repo` out of whatever the install spec or package.json recorded.
 * @param source - install source string, when the manager reports one.
 */
function githubRepoOf(source) {
  if (typeof source !== 'string' || source === '') return undefined
  const text = source.replace(/^git\+/, '')
  const full = /github\.com[/:]([\w.-]+)\/([\w.-]+)/i.exec(text)
  if (full !== null) return `${full[1]}/${full[2].replace(/\.git$/i, '')}`
  const short = /^github:([\w.-]+)\/([\w.-]+)/i.exec(text)
  if (short !== null) return `${short[1]}/${short[2].replace(/\.git$/i, '')}`
  return undefined
}

/**
 * Read the repository a package declares, for installs recorded without a source.
 * @param dir - absolute profile directory.
 * @param name - plugin name.
 */
async function packageRepositoryOf(dir, name) {
  if (dir === undefined) return undefined
  try {
    const text = await readFile(join(dir, 'node_modules', name, 'package.json'), 'utf8')
    const manifest = JSON.parse(text)
    if (!isRecord(manifest)) return undefined
    const field = manifest.repository
    const url = typeof field === 'string'
      ? field
      : isRecord(field) && typeof field.url === 'string'
        ? field.url
        : undefined
    return githubRepoOf(url)
  } catch {
    return undefined
  }
}

/**
 * List published releases.
 *
 * A single blip — a dropped connection, a 502 from an intermediary, a burst of
 * 429s — is retried once before the lookup is called failed. The dialog has no
 * second chance to tell "no releases" from "the request died", so the cost of
 * one extra attempt is far below the cost of a false empty history.
 * @param repo - `owner/repo`.
 */
async function githubReleases(repo) {
  const transient = (cause) => {
    const status = Number((/(\d{3})/.exec(String(cause?.message ?? '')) ?? [])[1])
    if (status === 429 || status === 502 || status === 503 || status === 504) return true
    return cause instanceof Error && cause.name === 'TimeoutError'
  }
  let last
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await githubReleasesOnce(repo)
    } catch (cause) {
      last = cause
      if (attempt === 1 || !transient(cause)) break
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
  }
  throw last
}

/** One attempt at the releases call; the retry policy lives in the caller. */
async function githubReleasesOnce(repo) {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=50`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'dsh-yids-plugin-console' },
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error(`GitHub responded ${response.status}`)
  const body = await response.json()
  if (!Array.isArray(body)) throw new Error('GitHub returned no release list')
  return body
    .map((item) => {
      const record = isRecord(item) ? item : {}
      const tag = typeof record.tag_name === 'string' ? record.tag_name : ''
      return {
        version: tag.replace(/^v/i, ''),
        title: typeof record.name === 'string' && record.name !== '' ? record.name : undefined,
        publishedAt: typeof record.published_at === 'string' ? record.published_at : undefined,
        body: typeof record.body === 'string' ? record.body : '',
        url: typeof record.html_url === 'string' ? record.html_url : undefined,
        prerelease: record.prerelease === true,
      }
    })
    .filter((item) => item.version !== '')
}

/**
 * Read the CHANGELOG shipped inside an installed package.
 * @param dir - absolute profile directory.
 * @param name - plugin name.
 */
async function readChangelog(dir, name) {
  if (dir === undefined) return undefined
  try {
    const text = await readFile(join(dir, 'node_modules', name, 'CHANGELOG.md'), 'utf8')
    const notes = parseChangelog(text)
    return notes.length === 0 ? undefined : notes
  } catch {
    return undefined
  }
}

/**
 * Split a CHANGELOG into one entry per version heading.
 *
 * Only the conventional shape is understood — `## 0.2.0`, `## [0.2.0] — title`
 * or `## v0.2.0 (2026-12-08)` — because anything looser starts guessing which
 * lines are headings and produces notes nobody wrote.
 *
 * @param text - CHANGELOG.md contents.
 */
function parseChangelog(text) {
  const notes = []
  let current
  for (const line of String(text).split(/\r?\n/)) {
    const heading = /^#{1,3}\s+\[?v?(\d[0-9A-Za-z.\-+]*)\]?(.*)$/.exec(line)
    if (heading !== null) {
      if (current !== undefined) notes.push(current)
      const date = /\(?\b(\d{4}-\d{2}-\d{2})\b\)?/.exec(heading[2])
      const title = heading[2]
        .replace(/\(?\b\d{4}-\d{2}-\d{2}\b\)?/g, '')
        .replace(/[—–-]+\s*/, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .trim()
      current = {
        version: heading[1],
        title: title === '' ? undefined : title,
        publishedAt: date === null ? undefined : `${date[1]}T00:00:00.000Z`,
        body: '',
      }
      continue
    }
    if (current !== undefined) current.body = current.body === '' ? line : `${current.body}\n${line}`
  }
  if (current !== undefined) notes.push(current)
  return notes
    .map((note) => ({ ...note, body: note.body.trim() }))
    .filter((note) => note.version !== '')
}

/** @returns the empty preference set. */
function emptyState() {
  return { notes: {}, order: [], hidden: [], removed: [], installedAt: {} }
}

/**
 * Coerce a stored or posted value into the preference shape.
 * @param value - candidate value.
 */
function normalizeState(value) {
  const source = isRecord(value) ? value : {}
  const notes = {}
  if (isRecord(source.notes)) {
    for (const [name, note] of Object.entries(source.notes)) {
      if (typeof note === 'string' && note !== '') notes[name] = note
    }
  }
  const list = (input) =>
    Array.isArray(input) ? input.filter((item) => typeof item === 'string' && item !== '') : []
  const installedAt = {}
  if (isRecord(source.installedAt)) {
    for (const [name, stamp] of Object.entries(source.installedAt)) {
      if (typeof stamp === 'string' && Number.isFinite(Date.parse(stamp))) installedAt[name] = stamp
    }
  }
  return { notes, order: list(source.order), hidden: list(source.hidden), removed: list(source.removed), installedAt }
}

/**
 * Combine the install dates this panel recorded with the ones the filesystem reports.
 *
 * A recorded date always wins: it survives reinstalling a directory, and it is the
 * only value that stays stable across a profile moved between machines. A plugin
 * seen for the first time adopts its directory creation time, which is then
 * persisted so later reads no longer depend on the filesystem.
 *
 * @param recorded - the `installedAt` map from state.json.
 * @param observed - ISO stamps read from each installed plugin's directory.
 * @returns the merged map and the entries that were learned just now.
 */
function mergeInstallDates(recorded, observed) {
  const merged = {}
  const learned = {}
  const saved = isRecord(recorded) ? recorded : {}
  for (const [name, stamp] of Object.entries(saved)) {
    if (typeof stamp === 'string' && Number.isFinite(Date.parse(stamp))) merged[name] = stamp
  }
  if (isRecord(observed)) {
    for (const [name, stamp] of Object.entries(observed)) {
      if (typeof stamp !== 'string' || !Number.isFinite(Date.parse(stamp))) continue
      if (merged[name] !== undefined) continue
      merged[name] = stamp
      learned[name] = stamp
    }
  }
  return { merged, learned }
}

/**
 * Apply a posted preference body while keeping the install dates the host recorded.
 *
 * Dates are an observation the host made, not a preference the browser owns: a
 * client holding a stale cache would post a map without the dates it never saw,
 * erasing history for every other surface. Only the inventory route and the
 * explicit removal paths may change them.
 *
 * @param stored - the current preference set read from disk.
 * @param posted - the posted body.
 * @returns the preference set to persist.
 */
function mergePrefs(stored, posted) {
  const current = isRecord(stored) ? stored : emptyState()
  const next = normalizeState(posted)
  next.installedAt = normalizeState(current).installedAt
  return next
}

/**
 * Read the host's skill catalog for the read-only Skill Management page.
 *
 * DSH already selects skills on demand from the catalog descriptions, so this
 * route only reports what is installed: names, routing descriptions, source and
 * provider, absolute instruction paths, and an approximate catalog token cost.
 * It never writes preferences or changes how the host loads skills.
 *
 * @param ctx - owning Cordis context.
 * @returns a catalog snapshot, or `unavailable` when the host has no skills service.
 */
async function skillsOverview(ctx) {
  const skills = ctx.get('skills')
  if (skills === undefined || typeof skills.snapshot !== 'function') {
    return { skills: [], unavailable: true }
  }
  const snapshot = await skills.snapshot()
  const items = (snapshot.skills ?? []).map((item) => ({
    name: item.name,
    description: item.description,
    whenToUse: item.whenToUse,
    source: item.source,
    provider: item.provider,
    path: item.path,
    resourceBase: item.resourceBase,
    invocation: {
      modelInvocable: item.invocation?.modelInvocable === true,
      userInvocable: item.invocation?.userInvocable === true,
    },
    estimatedTokens: estimateSkillTokens(item.description, item.whenToUse),
  }))
  return { skills: items, complete: snapshot.complete === true }
}

/** Rough token estimate for a skill's catalog entry, in tokens. */
function estimateSkillTokens(description, whenToUse) {
  const text = `${description ?? ''} ${whenToUse ?? ''}`
  const chinese = (text.match(/[\u4e00-\u9fff]/g) ?? []).length
  const rest = text.length - chinese
  return Math.ceil(chinese + rest / 4)
}

/**
 * @param value - candidate value.
 * @returns whether it is a plain object.
 */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Turn a thrown value into a transportable error.
 * @param error - thrown value.
 */
function describe(error) {
  if (error instanceof Error) {
    const code =
      typeof error.code === 'string' && error.code !== '' ? error.code : 'operation-error'
    return { code, message: error.message }
  }
  return { code: 'operation-error', message: String(error) }
}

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

export const inject = ['webServer']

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

  const handle = async (method, route, body) => {
    if (method === 'GET' && route === 'inventory') {
      const inventory = await inventoryOf(manager(), profileDir())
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

    return { ok: false, error: { code: 'route', message: `${method} ${route || '/'} is not served` } }
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'prefix',
        path: ROUTE,
        handler: async (req, res) => {
          let payload
          let status = 200
          try {
            const url = new URL(req.url ?? '/', 'http://localhost')
            const method = (req.method ?? 'GET').toUpperCase()
            const route = url.pathname.slice(ROUTE.length).replace(/^\/+/, '')
            const body = method === 'POST' ? await readJsonBody(req) : undefined
            payload = await handle(method, route, body)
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
 * @param manager - profile plugin manager.
 * @param dir - absolute profile directory, when known.
 */
async function inventoryOf(manager, dir) {
  const [bundles, entries, registries] = await Promise.all([
    manager.listBundles(),
    manager.listPlugins(),
    manager.registries().catch(() => undefined),
  ])

  const paths = {}
  if (dir !== undefined) {
    for (const bundle of bundles) {
      if (bundle?.availability === 'profile') {
        paths[bundle.name] = join(dir, 'node_modules', bundle.name)
      }
    }
  }

  return {
    bundles,
    entries,
    registries,
    paths,
    profileDir: dir,
    installedAt: await collectInstalledAt(paths),
    generatedAt: new Date().toISOString(),
  }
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

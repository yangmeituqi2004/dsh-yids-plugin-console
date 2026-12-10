/**
 * The panel's routes are mounted on the shared webserver, so the host's own
 * session gate does not run for them: a prefix handler answers whoever connects,
 * and a listener on loopback is reachable by every process on the machine. Each
 * route below can read the profile or mutate it — enable, disable, update,
 * uninstall — so an unauthenticated caller must be refused before any of that
 * work starts.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const HOST = join(here, '..', 'index.js')
const CLIENT = join(here, '..', 'client.js')

/** The source of one brace-balanced function or const declaration. */
function block(source, signature) {
  const start = source.indexOf(signature)
  assert.notEqual(start, -1, `${signature} must exist`)
  let depth = 0
  let opened = false
  for (let i = start; i < source.length; i += 1) {
    const c = source[i]
    if (c === '{') {
      depth += 1
      opened = true
    } else if (c === '}') {
      depth -= 1
      if (opened && depth === 0) return source.slice(start, i + 1)
    }
  }
  return source.slice(start)
}

test('every route is gated before it reads a body or runs a handler', async () => {
  const source = await readFile(HOST, 'utf8')
  const handler = block(source, 'handler: async (req, res) =>')

  assert.match(handler, /if \(!sessionValid\(req\)\)/, 'the handler must ask for a session first')
  assert.match(handler, /writeUnauthorized\(res\)/, 'an unauthenticated request is answered, not served')

  const gate = handler.indexOf('sessionValid(req)')
  assert.notEqual(gate, -1)
  assert.ok(gate < handler.indexOf('readJsonBody(req)'), 'the body must not be parsed before the gate')
  assert.ok(gate < handler.indexOf('await handle('), 'no route may run before the gate')
  assert.ok(gate < handler.indexOf("res.writeHead(status"), 'the gate must answer the request itself')
})

test('the gate asks the host, and refuses when the host cannot answer', async () => {
  const source = await readFile(HOST, 'utf8')
  const gate = block(source, 'const sessionValid = (req) =>')

  assert.match(gate, /ctx\.get\('connection'\)/, 'the session lives with the connection service')
  assert.match(
    gate,
    /typeof connection\.authorizeIndex !== 'function'\) return false/,
    'a host without the seam must refuse, never fall through to serving',
  )
  assert.match(gate, /authorizeIndex\(req, scratch, secure\) === true/, 'only an affirmative answer admits the request')
  assert.match(gate, /protocol === 'https:'/, 'a TLS listener mints and checks Secure cookies')

  // The scratch response keeps this half's ownership of the socket: the seam is
  // asked a question, not handed the reply.
  assert.match(gate, /writeHead: \(\) => \{\}, end: \(\) => \{\}/, 'the probe must not be able to write the real response')
  assert.doesNotMatch(gate, /writeUnauthorized/, 'the gate decides; a separate writer answers')
})

test('the refusal is a real 401 in the bundle own JSON shape', async () => {
  const source = await readFile(HOST, 'utf8')
  const refuse = block(source, 'const writeUnauthorized = (res) =>')

  assert.match(refuse, /res\.writeHead\(401/, 'an unauthenticated caller must not receive a 200 or a 404')
  assert.match(refuse, /code: 'unauthorized'/, 'the client can tell a refusal from an empty answer')
  assert.match(refuse, /'cache-control': 'no-store'/, 'a refusal must never be reused from cache')
  assert.match(refuse, /application\/json/, 'the panel parses JSON, so the refusal speaks it too')
})

test('the destructive routes inherit the gate without repeating it', async () => {
  const source = await readFile(HOST, 'utf8')

  // All mutations funnel through one handler, so the single gate at the entry
  // covers toggle, update, uninstall and prefs at once. A route added later
  // inherits the check by construction rather than by remembering to copy it.
  assert.match(source, /method === 'POST' && route === 'action'/, 'the action route carries the mutations')
  assert.match(source, /await act\(manager\(\), request\)/, 'the mutations reach the plugin manager through one seam')
  assert.match(source, /if \(request\.kind === 'remove'\)/, 'uninstall runs inside the gated handler')

  const gates = source.match(/sessionValid\(req\)/g) ?? []
  assert.equal(gates.length, 1, 'the gate is defined once and called once at the handler entry')
})

/**
 * Mount the real host half against a stand-in context and hand back the prefix
 * handler, so the refusal is exercised as behaviour rather than as source text.
 */
async function mount(options) {
  const { apply } = await import(pathToFileURL(HOST).href)
  const state = { managerAsked: 0, captured: undefined }
  const ctx = {
    get(name) {
      if (name === 'connection') {
        if (options.connection === 'absent') return undefined
        return {
          authorizeIndex: () => options.authorized === true,
          openList: () => {},
        }
      }
      if (name === 'webServer') return { protocol: 'http:' }
      if (name === 'pluginManager') {
        state.managerAsked += 1
        throw new Error('the plugin manager must not be reached for this request')
      }
      return undefined
    },
    effect(run) {
      run()
    },
    webServer: {
      register(config) {
        state.captured = config
      },
    },
  }
  apply(ctx)
  assert.notEqual(state.captured, undefined, 'apply must register the prefix routes')
  assert.equal(state.captured.kind, 'prefix')
  assert.equal(state.captured.path, '/dsh-yids-plugin-console')
  return { handler: state.captured.handler, state }
}

function recorder() {
  const out = { status: 0, headers: {}, body: '' }
  const res = {
    writeHead(status, headers) {
      out.status = status
      out.headers = headers ?? {}
    },
    end(text) {
      out.body = text ?? ''
    },
  }
  return { out, res }
}

test('an unauthenticated caller is refused before the profile is touched', async () => {
  const { handler, state } = await mount({ authorized: false })
  const { out, res } = recorder()

  await handler({ url: '/dsh-yids-plugin-console/action', method: 'POST', headers: {} }, res)

  assert.equal(out.status, 401, 'the caller learns nothing about the profile')
  assert.equal(out.headers['cache-control'], 'no-store')
  assert.match(String(out.headers['content-type']), /application\/json/)
  const payload = JSON.parse(out.body)
  assert.equal(payload.ok, false)
  assert.equal(payload.error.code, 'unauthorized')
  assert.equal(state.managerAsked, 0, 'the uninstall path never starts')
})

test('a host without the session seam refuses instead of falling open', async () => {
  const { handler, state } = await mount({ connection: 'absent' })
  const { out, res } = recorder()

  await handler({ url: '/dsh-yids-plugin-console/inventory', method: 'GET', headers: {} }, res)

  assert.equal(out.status, 401, 'an unverifiable request is a refused request')
  assert.equal(JSON.parse(out.body).error.code, 'unauthorized')
  assert.equal(state.managerAsked, 0)
})

test('an authenticated caller reaches the routes', async () => {
  const { handler } = await mount({ authorized: true })
  const { out, res } = recorder()

  await handler({ url: '/dsh-yids-plugin-console/not-a-route', method: 'GET', headers: {} }, res)

  assert.equal(out.status, 404, 'the gate passed and the router answered')
  assert.equal(JSON.parse(out.body).error.code, 'route')
})

test('the browser sends the session cookie with every panel request', async () => {
  const client = await readFile(CLIENT, 'utf8')

  // A same-origin fetch carries the host cookie by default; credentials: 'omit'
  // or a hardcoded origin would silently turn every call into a 401.
  assert.doesNotMatch(client, /credentials: 'omit'/, 'the panel must send the session cookie')
  assert.doesNotMatch(client, /credentials: 'same-origin'\s*\?\s*'omit'/, 'no conditional opt-out either')
  assert.doesNotMatch(client, /'omit'/, 'nothing may strip credentials')
  assert.match(client, /const ROUTE = '\/dsh-yids-plugin-console'/, 'the panel talks to its own prefix')
  assert.match(client, /fetch\(`\$\{mountPrefix\(\)\}\$\{ROUTE\}\$\{path\}`/, 'the call is relative to the served page, so the cookie travels with it')
})

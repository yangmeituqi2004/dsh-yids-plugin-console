/**
 * The Skill Management page is read-only: DSH already loads skills on demand.
 * Its route reports the host's catalog (name, description, source, path) and
 * inherits the single host-session gate without touching preferences.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const HOST = join(here, '..', 'index.js')
const CLIENT = join(here, '..', 'client.js')

const { apply } = await import(pathToFileURL(HOST).href)

function harness(options = {}) {
  let captured
  const ctx = {
    get(name) {
      if (name === 'connection') return {
        authorizeIndex: () => options.authorized !== false,
        openList: () => {},
      }
      if (name === 'webServer') return { protocol: 'http:', register(config) { captured = config } }
      if (name === 'skills') return options.skills ?? undefined
      if (name === 'pluginManager') return { list: async () => [] }
      return undefined
    },
    on() {},
    effect(run) { run() },
    webServer: { register(config) { captured = config } },
  }
  apply(ctx)
  return { handler: captured.handler }
}

function recorder() {
  const out = { status: 0, body: '' }
  return {
    out,
    res: {
      writeHead(status) { out.status = status },
      end(text) { out.body = text ?? '' },
    },
  }
}

async function call(options, route) {
  const { handler } = harness(options)
  const { out, res } = recorder()
  const req = {
    url: `/dsh-yids-plugin-console/${route}`,
    method: 'GET',
    headers: {},
    on() {},
  }
  await handler(req, res)
  return { status: out.status, json: JSON.parse(out.body) }
}

test('the skills route returns the host catalog with descriptions, sources and paths', async () => {
  const skills = {
    async snapshot() {
      return {
        complete: true,
        skills: [
          {
            name: 'brainstorming',
            description: 'Generate ideas before creative work',
            whenToUse: 'Before building anything new',
            source: 'bundled',
            provider: 'runtime',
            path: 'C:/example/skills/brainstorming/SKILL.md',
            invocation: { modelInvocable: true, userInvocable: true },
          },
          {
            name: 'virtual-skill',
            description: 'A skill without a file',
            resourceBase: { kind: 'opaque', description: 'embedded' },
            invocation: { modelInvocable: true, userInvocable: false },
          },
        ],
      }
    },
  }
  const result = await call({ skills }, 'skills')
  assert.equal(result.status, 200)
  assert.equal(result.json.ok, true)
  assert.equal(result.json.data.complete, true)
  assert.equal(result.json.data.skills.length, 2)
  assert.deepEqual(result.json.data.skills[0], {
    name: 'brainstorming',
    description: 'Generate ideas before creative work',
    whenToUse: 'Before building anything new',
    source: 'bundled',
    provider: 'runtime',
    path: 'C:/example/skills/brainstorming/SKILL.md',
    invocation: { modelInvocable: true, userInvocable: true },
    estimatedTokens: 16,
  })
  assert.equal(result.json.data.skills[1].path, undefined)
  assert.equal(result.json.data.skills[1].invocation.userInvocable, false)
})

test('a host without a skills service reports unavailable instead of claiming an empty catalog', async () => {
  const result = await call({}, 'skills')
  assert.equal(result.status, 200)
  assert.equal(result.json.data.unavailable, true)
  assert.deepEqual(result.json.data.skills, [])
})

test('the skills route is read-only and inherits the single session gate', async () => {
  const source = await readFile(HOST, 'utf8')
  const gate = source.indexOf('if (!sessionValid(req))')
  assert.notEqual(gate, -1)
  const handle = source.slice(source.indexOf('const handle = async (method, route'))
  assert.ok(handle.includes("route === 'skills'"))
  assert.equal((source.match(/sessionValid\(req\)/g) ?? []).length, 1)
  assert.ok(!handle.includes("route === 'skill-mode'"), 'no mode mutation route')
  assert.ok(!handle.includes("route === 'token-saver'"), 'no token saver route')
  assert.ok(!/ctx\.tools\.register/.test(source), 'the host skill loader is not shadowed')
  assert.ok(!/agent\/pre-step/.test(source), 'no pre-step listener alters skill loading')

  const unauthorized = await call({ authorized: false }, 'skills')
  assert.equal(unauthorized.status, 401)
  assert.equal(unauthorized.json.error.code, 'unauthorized')
})

test('the client exposes a read-only Skill Management view next to the updatable filter', async () => {
  const client = await readFile(CLIENT, 'utf8')
  assert.match(client, /skillManage: 'Skill管理'/)
  assert.match(client, /skillManage: 'Skill Management'/)
  assert.match(client, /const \[skillView, setSkillView\] = useState\(false\)/, 'skill switching lives in PanelPage React state')
  assert.match(client, /onClick: \(\) => setSkillView\(true\)/, 'the button opens the Skill Management view')
  assert.match(client, /if \(skillView\) return h\(SkillManagementPage, \{ \.\.\.props, onBack: \(\) => setSkillView\(false\) \}\)/, 'the back button returns to the plugin list')
  assert.match(client, /function SkillManagementPage/, 'the Skill Management view exists')
  assert.match(client, /skillOnDemandNote/, 'it explains that on-demand is already the default')
  assert.match(client, /skillPath/, 'it shows each skill file path')
  assert.ok(!/modeOnDemand|modeAlways|modeOff|tokenSaverTitle|tsCompress\(/.test(client),
    'no mode switches or token-saver compression remain')
})

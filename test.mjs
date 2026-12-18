import assert from 'node:assert/strict'
import { apply } from './index.js'

function makeCtx(credentials) {
  return {
    effect: (fn) => fn(),
    webServer: { register: (route) => (routes.push(route), () => {}) },
    credentials,
    logger: { warn: () => {} },
  }
}

const routes = []

async function call(route) {
  const res = {
    writeHead(code, headers) {
      this.code = code
      Object.assign(this, headers)
      return this
    },
    end(body) {
      this.body = body
    },
  }
  await route.handler({ method: 'GET', url: '/dsh-plugins/provider-usage' }, res)
  return { res, body: JSON.parse(res.body) }
}

// Missing credentials: every provider fails loudly with its ref, others still render.
apply(makeCtx(undefined), {
  authFile: '/nonexistent/credentials.yml',
  providers: { 'opencode-go': { authFile: '/nonexistent/opencode-auth.json' } },
})
const missing = await call(routes[0])
assert.equal(missing.body.ok, false)
assert.equal(missing.body.providers.length, 3)
for (const provider of missing.body.providers) {
  assert.equal(provider.ok, false, provider.id)
  assert.match(provider.error, /OPENCODE_GO_API_KEY|KENARI_API_KEY|INFERHUB_API_KEY/)
}

// Normalization across all three providers from OpenAI-ish fixtures.
const fixtures = {
  'https://mock/opencode/usage': {
    usage: {
      rolling: { percent: 12, resetsAt: '2026-12-18T06:41:05.000Z' },
      weekly: { percent: 34, resetsAt: '2026-12-21T00:00:00.000Z' },
      monthly: { percent: 56, resetsAt: '2026-12-19T09:22:15.000Z' },
    },
  },
  'https://mock/kenari/v1/account/quota': {
    plan: {
      name: 'Indie',
      windows: {
        month: { used_frac: 0.25, resets_at: '2027-01-17T01:39:13Z' },
        week: { used_frac: 0.5, resets_at: '2026-12-25T01:39:13Z' },
      },
    },
  },
  'https://mock/kenari/v1/account/balance': {
    available_micro_idr: 20000000000,
    reserved_micro_idr: 0,
  },
  'https://mock/inferhub/v1/me/usage': {
    balance: { amount_usdc: '1.373627' },
    window: { kind: 'day', requests: 22, spend_usdc: '0.010564' },
    all_time: { spend_usdc: '0.023048' },
  },
}
const keys = {
  OPENCODE_GO_API_KEY: 'k1',
  KENARI_API_KEY: 'k2',
  INFERHUB_API_KEY: 'k3',
}

routes.length = 0
apply(
  makeCtx({ resolve: async (ref) => ({ value: keys[ref] }) }),
  {
    providers: {
      'opencode-go': { endpoint: 'https://mock/opencode/usage' },
      kenari: { baseURL: 'https://mock/kenari' },
      inferhub: { baseURL: 'https://mock/inferhub' },
    },
    fetchImpl: async (url) => {
      if (!(url in fixtures)) return { ok: false, status: 404, text: async () => 'not found' }
      return { ok: true, json: async () => fixtures[url] }
    },
  },
)
const all = await call(routes[0])
assert.equal(all.body.ok, true)
const byId = Object.fromEntries(all.body.providers.map((provider) => [provider.id, provider]))

assert.deepEqual(
  byId['opencode-go'].windows.map((entry) => [entry.key, entry.percent]),
  [
    ['rolling', 12],
    ['weekly', 34],
    ['monthly', 56],
  ],
)
assert.equal(byId['opencode-go'].windows[0].resetsAt, '2026-12-18T06:41:05.000Z')

assert.deepEqual(
  byId.kenari.windows.map((entry) => [entry.key, entry.percent]),
  [
    ['week', 50],
    ['month', 25],
  ],
)
assert.equal(byId.kenari.meta, 'Indie')
assert.match(byId.kenari.lines[0].value, /20\.000/)

assert.deepEqual(
  byId.inferhub.lines.map((line) => [line.key, line.value]),
  [
    ['balance', '$1.37'],
    ['today', '$0.0106 \u00b7 22 req'],
    ['all_time', '$0.0230'],
  ],
)

// One provider failing must not hide the other two.
routes.length = 0
apply(
  makeCtx({ resolve: async (ref) => ({ value: keys[ref] }) }),
  {
    providers: {
      'opencode-go': { endpoint: 'https://mock/opencode/usage' },
      kenari: { baseURL: 'https://mock/kenari' },
      inferhub: { baseURL: 'https://mock/inferhub-down' },
    },
    fetchImpl: async (url) => {
      if (url.includes('inferhub-down')) throw new Error('connection refused')
      return { ok: true, json: async () => fixtures[url] }
    },
  },
)
const partial = await call(routes[0])
assert.equal(partial.body.ok, true)
const partialById = Object.fromEntries(partial.body.providers.map((provider) => [provider.id, provider]))
assert.equal(partialById.kenari.ok, true)
assert.equal(partialById.inferhub.ok, false)
assert.match(partialById.inferhub.error, /connection refused/)

// Provider management: list all providers and persist one toggle through configEditor.
async function callManage(route, body) {
  const req =
    body === undefined
      ? { method: 'GET' }
      : {
          method: 'POST',
          async *[Symbol.asyncIterator]() {
            yield Buffer.from(JSON.stringify(body))
          },
        }
  const res = {
    writeHead(code, headers) {
      this.code = code
      Object.assign(this, headers)
      return this
    },
    end(text) {
      this.body = text
    },
  }
  await route.handler(req, res)
  return { code: res.code, body: JSON.parse(res.body) }
}

routes.length = 0
let savedConfig = null
const manageCtx = makeCtx(undefined)
manageCtx.fiber = { entry: { id: 'provider-usage' } }
manageCtx.get = (name) =>
  name === 'configEditor'
    ? {
        edit: async (entry, change) => {
          assert.equal(entry.id, 'provider-usage')
          savedConfig = change({ providers: { kenari: { baseURL: 'https://custom.example' } } }, {})
        },
      }
    : undefined
apply(manageCtx, {
  authFile: '/nonexistent/credentials.yml',
  providers: { 'opencode-go': { authFile: '/nonexistent/opencode-auth.json' } },
})
const listed = await callManage(routes[1])
assert.deepEqual(
  listed.body.providers.map((provider) => [provider.id, provider.enabled]),
  [
    ['opencode-go', true],
    ['kenari', true],
    ['inferhub', true],
  ],
)
const toggled = await callManage(routes[1], { id: 'kenari', enabled: false })
assert.equal(toggled.code, 200)
assert.equal(toggled.body.ok, true)
assert.equal(savedConfig.providers.kenari.enabled, false)
assert.equal(savedConfig.providers.kenari.baseURL, 'https://custom.example')

const invalid = await callManage(routes[1], { id: 'unknown', enabled: false })
assert.equal(invalid.code, 400)
assert.equal(invalid.body.ok, false)

console.log('provider-usage self-check ok')

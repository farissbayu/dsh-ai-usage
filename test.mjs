import assert from 'node:assert/strict'
import { apply } from './index.js'

const routes = []
const ctx = {
  effect: (fn) => fn(),
  webServer: { register: (route) => (routes.push(route), () => {}) },
  logger: { warn: (...args) => console.warn(...args) },
}

async function call(route) {
  const res = { writeHead(code, headers) { this.code = code; Object.assign(this, headers); return this }, end(body) { this.body = body } }
  await route.handler({ method: 'GET', url: '/dsh-plugins/kenari-usage' }, res)
  return { res, body: JSON.parse(res.body) }
}

// Missing credential: must fail loudly with the ref name.
apply(ctx, { authFile: '/nonexistent/kenari.yml' })
const missing = await call(routes[0])
assert.equal(missing.body.ok, false)
assert.match(missing.body.error, /KENARI_API_KEY/)

// Live test only when a key is supplied; routine check skips network.
const key = process.env.KENARI_API_KEY
if (key) {
  routes.length = 0
  apply(ctx, { apiKey: key })
  const live = await call(routes[0])
  assert.equal(live.body.ok, true, live.body.error)
  assert.ok(live.body.balance, 'balance present')
  assert.equal(typeof live.body.balance.available_micro_idr, 'number')
  if (live.body.quota) {
    for (const [name, window] of Object.entries(live.body.quota.windows)) {
      assert.equal(typeof window.percent, 'number', `${name}.percent`)
      assert.ok(window.resetsAt, `${name}.resetsAt`)
    }
  }
  console.log('live ok', JSON.stringify({ balance: live.body.balance.available_micro_idr, windows: Object.keys(live.body.quota?.windows ?? {}) }))
} else {
  console.log('missing-key ok (live test skipped: set KENARI_API_KEY)')
}

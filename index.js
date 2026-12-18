import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** The route the Client half reads; the API key never leaves the Host. */
// ponytail: unauthenticated loopback route (quota/balance only). Add a token check if the GUI is ever exposed beyond 127.0.0.1.
const ROUTE = '/dsh-plugins/kenari-usage'

export const inject = ['webServer', 'credentials']

/** Kenari's balance/quota endpoints require an unrestricted key for the account. */
function normalizeQuota(payload) {
  const windows = {}
  for (const [name, window] of Object.entries(payload?.plan?.windows ?? {})) {
    windows[name] = {
      percent: Math.round((Number(window.used_frac) || 0) * 100),
      resetsAt: window.resets_at ?? null,
      budgetRp: window.budget_rp ?? null,
      usedRp: window.used_rp ?? null,
      remainingRp: window.remaining_rp ?? null,
    }
  }
  return {
    planName: payload?.plan?.name ?? null,
    windows,
    coupon: payload?.coupon
      ? {
          name: payload.coupon.name ?? null,
          usedRp: payload.coupon.used_rp ?? null,
          remainingRp: payload.coupon.remaining_rp ?? null,
          expiresAt: payload.coupon.expires_at ?? null,
        }
      : null,
    alertPct: payload?.alert_pct ?? 80,
  }
}

export function apply(ctx, config = {}) {
  const providerId = config.providerId ?? 'kenari'
  const keyRef = config.apiKeyRef ?? 'KENARI_API_KEY'
  const baseURL = (config.baseURL ?? 'https://kenari.id').replace(/\/+$/, '')
  const cacheMs = (config.cacheSeconds ?? 30) * 1000
  const credsFile = config.authFile ?? join(homedir(), '.dsh', '.credentials.yaml')

  let cached

  async function readKey() {
    if (typeof config.apiKey === 'string' && config.apiKey.trim()) return config.apiKey.trim()
    // Covers KENARI_API_KEY from the store and every env layer under it.
    const stored = await ctx.credentials?.resolve(keyRef)
    if (stored?.value) return stored.value
    // Fallback for scripts outside a mounted credentials service.
    try {
      const text = await readFile(credsFile, 'utf8')
      const match = text.match(new RegExp(`^\\s*${keyRef}:\\s*(\\S+)\\s*$`, 'm'))
      if (match) return match[1].replace(/^["']|["']$/g, '')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
    throw new Error(`no ${providerId} API key found — ${keyRef} not set`)
  }

  async function getJson(path, key) {
    const res = await fetch(baseURL + path, {
      headers: {
        authorization: `Bearer ${key}`,
        accept: 'application/json',
        'user-agent': 'dsh-kenari-usage/1.0',
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) {
      const text = await res.text().catch(() => '')
      throw new Error(`${path}: HTTP ${res.status}${text ? ` ${text.slice(0, 200)}` : ''}`)
    }
    return res.json()
  }

  async function read() {
    if (cached && Date.now() - cached.at < cacheMs) return cached.body
    let body
    try {
      const key = await readKey()
      const [quotaRes, balanceRes] = await Promise.allSettled([
        getJson('/v1/account/quota', key),
        getJson('/v1/account/balance', key),
      ])
      const errors = []
      if (quotaRes.status === 'rejected') errors.push(quotaRes.reason?.message ?? String(quotaRes.reason))
      if (balanceRes.status === 'rejected') errors.push(balanceRes.reason?.message ?? String(balanceRes.reason))
      const quota = quotaRes.status === 'fulfilled' ? normalizeQuota(quotaRes.value) : null
      const balance = balanceRes.status === 'fulfilled' ? balanceRes.value : null
      if (!quota && !balance) throw new Error(errors.join('; '))
      body = { ok: true, fetchedAt: new Date().toISOString(), quota, balance, errors }
    } catch (error) {
      body = { ok: false, fetchedAt: new Date().toISOString(), error: error?.message ?? String(error) }
      ctx.logger?.warn('kenari-usage: %s', body.error)
    }
    cached = { at: Date.now(), body }
    return body
  }

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: ROUTE,
        async handler(req, res) {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.writeHead(405, { allow: 'GET, HEAD' }).end()
            return
          }
          const text = JSON.stringify(await read())
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          res.end(req.method === 'HEAD' ? undefined : text)
        },
      }),
    'kenari-usage: usage route',
  )
}

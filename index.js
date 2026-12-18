import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** The route the Client half reads; API keys never leave the Host. */
// ponytail: unauthenticated loopback route (usage/balance + config edit). Move behind the settings service if the GUI is exposed beyond 127.0.0.1.
const ROUTE = '/dsh-plugins/provider-usage'
const MANAGE_ROUTE = '/dsh-plugins/provider-usage/manage'
const USER_AGENT = 'dsh-provider-usage/1.0'

export const inject = ['webServer', 'credentials']

const BUILTIN = {
  'opencode-go': {
    adapter: 'opencode-go',
    label: 'OpenCode Go',
    short: 'Go',
    keyRef: 'OPENCODE_GO_API_KEY',
    endpoint: 'https://opencode.ai/inference/go/v1/usage',
  },
  kenari: {
    adapter: 'kenari',
    label: 'Kenari',
    short: 'Kenari',
    keyRef: 'KENARI_API_KEY',
    baseURL: 'https://kenari.id',
  },
  inferhub: {
    adapter: 'inferhub',
    label: 'InferHub',
    short: 'InferHub',
    keyRef: 'INFERHUB_API_KEY',
    baseURL: 'https://api.inferhub.dev',
  },
}

const WINDOW_ORDER = ['five_hour', 'rolling', 'week', 'weekly', 'month', 'monthly']

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)))
}

function formatIdr(rp) {
  if (rp === null || rp === undefined) return ''
  try {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(rp)
  } catch {
    return 'Rp ' + Math.round(rp)
  }
}

function formatUsd(value, balance = false) {
  const number = Number(value)
  if (!Number.isFinite(number)) return ''
  const decimals = balance ? (Math.abs(number) >= 1 ? 2 : 4) : 4
  return '$' + number.toFixed(decimals)
}

function defaultKeyRef(id) {
  return id.toUpperCase().replace(/[^A-Z0-9]+/g, '_') + '_API_KEY'
}

/** Every place the opencode CLI keeps `auth.json`, in lookup order. */
function candidateOpenCodeAuthFiles() {
  const home = homedir()
  return [
    process.env.XDG_DATA_HOME && join(process.env.XDG_DATA_HOME, 'opencode', 'auth.json'),
    join(home, '.local', 'share', 'opencode', 'auth.json'),
    join(home, '.config', 'opencode', 'auth.json'),
    join(home, 'Library', 'Application Support', 'opencode', 'auth.json'),
    process.env.APPDATA && join(process.env.APPDATA, 'opencode', 'auth.json'),
  ].filter(Boolean)
}

async function resolveKey(ctx, config, provider) {
  if (typeof provider.apiKey === 'string' && provider.apiKey.trim()) return provider.apiKey.trim()
  const stored = await ctx.credentials?.resolve(provider.keyRef)
  if (stored?.value) return stored.value

  if (provider.adapter === 'opencode-go') {
    const files = provider.authFile ? [provider.authFile] : candidateOpenCodeAuthFiles()
    for (const file of files) {
      try {
        const auth = JSON.parse(await readFile(file, 'utf8'))
        const key = auth?.[provider.providerId ?? 'opencode-go']?.key
        if (typeof key === 'string' && key.length > 0) return key
      } catch {
        // Missing or unreadable fallback; the credential error below names the ref.
      }
    }
  }

  const credsFile = config.authFile ?? join(homedir(), '.dsh', '.credentials.yaml')
  if (credsFile) {
    try {
      const text = await readFile(credsFile, 'utf8')
      const match = text.match(new RegExp(`^\\s*${provider.keyRef}:\\s*(\\S+)\\s*$`, 'm'))
      if (match) return match[1].replace(/^["']|["']$/g, '')
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
  throw new Error(`no ${provider.keyRef} credential found`)
}

async function getJson(url, key, doFetch) {
  const res = await doFetch(url, {
    headers: {
      authorization: `Bearer ${key}`,
      accept: 'application/json',
      'user-agent': USER_AGENT,
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`HTTP ${res.status}${text ? ` ${text.slice(0, 160)}` : ''}`)
  }
  return res.json()
}

function sortedWindows(windows) {
  const rank = (key) => {
    const index = WINDOW_ORDER.indexOf(key)
    return index === -1 ? WINDOW_ORDER.length : index
  }
  return windows.sort((a, b) => rank(a.key) - rank(b.key))
}

async function readOpenCodeGo(provider, key, doFetch) {
  const payload = await getJson(provider.endpoint, key, doFetch)
  const usage = payload?.usage ?? {}
  const windows = ['rolling', 'weekly', 'monthly']
    .map((name) => {
      const entry = usage[name]
      if (!entry) return null
      return {
        key: name,
        percent: clampPercent(entry.percent),
        resetsAt: entry.resetsAt ?? entry.resets_at ?? null,
      }
    })
    .filter(Boolean)
  return { windows }
}

async function readKenari(provider, key, doFetch) {
  const base = provider.baseURL.replace(/\/+$/, '')
  const [quotaRes, balanceRes] = await Promise.allSettled([
    getJson(`${base}/v1/account/quota`, key, doFetch),
    getJson(`${base}/v1/account/balance`, key, doFetch),
  ])
  const warnings = []
  if (quotaRes.status === 'rejected') warnings.push(quotaRes.reason?.message ?? String(quotaRes.reason))
  if (balanceRes.status === 'rejected') warnings.push(balanceRes.reason?.message ?? String(balanceRes.reason))
  const quota = quotaRes.status === 'fulfilled' ? quotaRes.value : null
  const balance = balanceRes.status === 'fulfilled' ? balanceRes.value : null
  if (!quota && !balance) throw new Error(warnings.join('; '))

  const windows = sortedWindows(
    Object.entries(quota?.plan?.windows ?? {}).map(([name, window]) => ({
      key: name,
      percent: clampPercent((Number(window.used_frac) || 0) * 100),
      resetsAt: window.resets_at ?? null,
    })),
  )
  const lines = []
  if (balance) {
    const available = balance.available_micro_idr / 1_000_000
    const reserved = balance.reserved_micro_idr / 1_000_000
    lines.push({
      key: 'balance',
      value: formatIdr(available),
      sub: reserved > 0 ? '(−' + formatIdr(reserved) + ')' : '',
    })
  }
  if (quota?.coupon?.name) {
    lines.push({
      key: 'coupon',
      value: quota.coupon.name,
      sub:
        quota.coupon.remainingRp !== null && quota.coupon.remainingRp !== undefined
          ? formatIdr(quota.coupon.remainingRp)
          : '',
    })
  }
  return { windows, lines, warnings, meta: quota?.plan?.name ?? null }
}

async function readInferHub(provider, key, doFetch) {
  const base = provider.baseURL.replace(/\/+$/, '')
  const payload = await getJson(`${base}/v1/me/usage`, key, doFetch)
  const lines = []
  if (payload?.balance?.amount_usdc !== undefined) {
    lines.push({ key: 'balance', value: formatUsd(payload.balance.amount_usdc, true) })
  }
  const window = payload?.window ?? {}
  if (window.spend_usdc !== undefined) {
    const requests = window.requests !== undefined ? ` · ${window.requests} req` : ''
    lines.push({ key: window.kind === 'day' ? 'today' : 'window', value: formatUsd(window.spend_usdc) + requests })
  }
  if (payload?.all_time?.spend_usdc !== undefined) {
    lines.push({ key: 'all_time', value: formatUsd(payload.all_time.spend_usdc) })
  }
  return { lines }
}

const ADAPTERS = {
  'opencode-go': readOpenCodeGo,
  kenari: readKenari,
  inferhub: readInferHub,
}

function collectProviders(config) {
  const overrides =
    config.providers && typeof config.providers === 'object' && !Array.isArray(config.providers)
      ? config.providers
      : {}
  const ids = Object.keys(BUILTIN)
  for (const [id, override] of Object.entries(overrides)) {
    if (!(id in BUILTIN) && override && typeof override === 'object' && typeof override.adapter === 'string') {
      ids.push(id)
    }
  }
  return ids
    .map((id) => {
      const builtin = BUILTIN[id]
      const override = overrides[id] && typeof overrides[id] === 'object' ? overrides[id] : {}
      const adapter = builtin ? builtin.adapter : override.adapter
      if (!ADAPTERS[adapter]) return null
      const base = builtin ?? {}
      return {
        ...base,
        ...override,
        id,
        adapter,
        label: override.label ?? base.label ?? id,
        short: override.short ?? base.short ?? id,
        keyRef: override.keyRef ?? base.keyRef ?? defaultKeyRef(id),
      }
    })
    .filter(Boolean)
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 64 * 1024) throw new Error('request body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function sendJson(res, status, body, head = false) {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(head ? undefined : text)
}

export function apply(ctx, config = {}) {
  const cacheMs = (config.cacheSeconds ?? 30) * 1000
  const doFetch = config.fetchImpl ?? fetch
  const providerConfigs = collectProviders(config)
  const providers = providerConfigs.filter((provider) => provider.enabled !== false)

  let cached

  async function readProvider(provider) {
    try {
      const key = await resolveKey(ctx, config, provider)
      const data = await ADAPTERS[provider.adapter](provider, key, doFetch)
      return {
        id: provider.id,
        label: provider.label,
        short: provider.short,
        pinned: provider.pinned !== false,
        ok: true,
        fetchedAt: new Date().toISOString(),
        ...data,
      }
    } catch (error) {
      return {
        id: provider.id,
        label: provider.label,
        short: provider.short,
        pinned: provider.pinned !== false,
        ok: false,
        fetchedAt: new Date().toISOString(),
        error: error?.message ?? String(error),
      }
    }
  }

  async function read() {
    if (cached && Date.now() - cached.at < cacheMs) return cached.body
    const results = await Promise.all(providers.map(readProvider))
    for (const result of results) {
      if (!result.ok) ctx.logger?.warn('provider-usage: %s: %s', result.id, result.error)
    }
    const body = {
      ok: results.some((result) => result.ok),
      fetchedAt: new Date().toISOString(),
      providers: results,
    }
    cached = { at: Date.now(), body }
    return body
  }

  function manageList() {
    return {
      providers: providerConfigs.map((provider) => ({
        id: provider.id,
        label: provider.label,
        short: provider.short,
        keyRef: provider.keyRef,
        adapter: provider.adapter,
        enabled: provider.enabled !== false,
        pinned: provider.pinned !== false,
        custom: !(provider.id in BUILTIN),
      })),
    }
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
          sendJson(res, 200, await read(), req.method === 'HEAD')
        },
      }),
    'provider-usage: usage route',
  )

  // ponytail: loopback-only config edit. Move behind the settings service if the GUI is exposed remotely.
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: MANAGE_ROUTE,
        async handler(req, res) {
          if (req.method === 'GET' || req.method === 'HEAD') {
            sendJson(res, 200, manageList(), req.method === 'HEAD')
            return
          }
          if (req.method !== 'POST') {
            res.writeHead(405, { allow: 'GET, HEAD, POST' }).end()
            return
          }
          try {
            const body = await readJsonBody(req)
            const action = body?.action ?? 'toggle'
            const entry = ctx.fiber?.entry
            const editor = ctx.get?.('configEditor')
            if (!entry || !editor) throw new Error('provider settings cannot be saved in this profile')

            if (action === 'toggle') {
              const id = body?.id
              const enabled = body?.enabled
              if (typeof id !== 'string' || !providerConfigs.some((provider) => provider.id === id) || typeof enabled !== 'boolean') {
                throw new Error('expected { id, enabled }')
              }
              await editor.edit(entry, (current) => {
                const existing = current.providers && typeof current.providers === 'object' ? current.providers : {}
                const next = { ...existing }
                const override = { ...(existing[id] ?? {}) }
                if (enabled) delete override.enabled
                else override.enabled = false
                if (Object.keys(override).length > 0) next[id] = override
                else delete next[id]
                return { ...current, providers: next }
              })
            } else if (action === 'pin') {
              const id = body?.id
              const pinned = body?.pinned
              if (typeof id !== 'string' || !providerConfigs.some((provider) => provider.id === id) || typeof pinned !== 'boolean') {
                throw new Error('expected { id, pinned }')
              }
              await editor.edit(entry, (current) => {
                const existing = current.providers && typeof current.providers === 'object' ? current.providers : {}
                const next = { ...existing }
                const override = { ...(existing[id] ?? {}) }
                if (pinned) delete override.pinned
                else override.pinned = false
                if (Object.keys(override).length > 0) next[id] = override
                else delete next[id]
                return { ...current, providers: next }
              })
            } else if (action === 'add') {
              const input = body?.provider
              if (!input || typeof input !== 'object') throw new Error('expected { provider }')
              const id = typeof input.id === 'string' ? input.id.trim() : ''
              if (!/^[a-z][a-z0-9-]*$/.test(id)) {
                throw new Error('provider id must be lowercase letters, digits, and hyphens')
              }
              if (id in BUILTIN || providerConfigs.some((provider) => provider.id === id)) {
                throw new Error(`provider ${id} already exists`)
              }
              const adapter = input.adapter
              if (typeof adapter !== 'string' || !(adapter in ADAPTERS)) throw new Error('unknown adapter type')
              const urlField = adapter === 'opencode-go' ? 'endpoint' : 'baseURL'
              const url = typeof input[urlField] === 'string' ? input[urlField].trim() : ''
              if (!url) throw new Error(`${urlField} is required`)
              let parsed
              try {
                parsed = new URL(url)
              } catch {
                throw new Error('URL is invalid')
              }
              if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                throw new Error('URL must use http or https')
              }
              const keyRefInput = typeof input.keyRef === 'string' ? input.keyRef.trim() : ''
              const keyRef = keyRefInput || defaultKeyRef(id)
              if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(keyRef)) {
                throw new Error('key ref must be an env-style identifier')
              }
              if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
                if (!ctx.credentials?.set) throw new Error('credential store cannot save this key')
                await ctx.credentials.set(keyRef, input.apiKey.trim())
              }
              const label = typeof input.label === 'string' && input.label.trim() ? input.label.trim() : id
              const short = typeof input.short === 'string' && input.short.trim() ? input.short.trim() : label
              await editor.edit(entry, (current) => {
                const existing = current.providers && typeof current.providers === 'object' ? current.providers : {}
                return {
                  ...current,
                  providers: {
                    ...existing,
                    [id]: { adapter, label, short, keyRef, [urlField]: url },
                  },
                }
              })
            } else if (action === 'remove') {
              const id = body?.id
              if (typeof id !== 'string' || id in BUILTIN) throw new Error('only custom providers can be removed')
              await editor.edit(entry, (current) => {
                const existing = current.providers && typeof current.providers === 'object' ? current.providers : {}
                if (!(id in existing)) throw new Error(`provider ${id} not found`)
                const next = { ...existing }
                delete next[id]
                return { ...current, providers: next }
              })
            } else {
              throw new Error('unknown action')
            }
            sendJson(res, 200, { ok: true })
          } catch (error) {
            sendJson(res, 400, { ok: false, error: error?.message ?? String(error) })
          }
        },
      }),
    'provider-usage: manage route',
  )
}

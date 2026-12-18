window.__ModuleLoader__.load({
	id: '@local/dsh-plugin-provider-usage',
	factory(require) {
		const React = require('react')
		const h = React.createElement
		const NS = 'providerUsage'
		const ROUTE = '/dsh-plugins/provider-usage'
		const MANAGE_ROUTE = '/dsh-plugins/provider-usage/manage'
		const REFRESH_MS = 60000
		const dicts = {
			en: {
				title: 'Provider usage',
				rolling: '5h',
				weekly: 'Week',
				monthly: 'Month',
				five_hour: '5h',
				week: 'Week',
				month: 'Month',
				balance: 'Balance',
				today: 'Today',
				all_time: 'All time',
				window: 'Usage',
				coupon: 'Coupon',
				resets: 'resets',
				refresh: 'Refresh usage',
				loading: 'Loading',
				failed: 'Usage unavailable',
				noProviders: 'No providers configured',
				manage: 'Manage providers',
				manageTitle: 'Providers',
				done: 'Done',
				saveFailed: 'Could not save provider settings',
			},
			id: {
				title: 'Pemakaian provider',
				rolling: '5 jam',
				weekly: 'Minggu',
				monthly: 'Bulan',
				five_hour: '5 jam',
				week: 'Minggu',
				month: 'Bulan',
				balance: 'Saldo',
				today: 'Hari ini',
				all_time: 'Total',
				window: 'Pemakaian',
				coupon: 'Kupon',
				resets: 'reset',
				refresh: 'Muat ulang pemakaian',
				loading: 'Memuat',
				failed: 'Pemakaian tidak tersedia',
				noProviders: 'Belum ada provider yang dikonfigurasi',
				manage: 'Kelola provider',
				manageTitle: 'Provider',
				done: 'Selesai',
				saveFailed: 'Gagal menyimpan pengaturan provider',
			},
		}
		// ponytail: bottom-right corner; swap `right`/`bottom` below for top-right.
		const CSS = [
			'.pu-root{position:fixed;right:14px;bottom:14px;z-index:1;font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
			'.pu-pills{display:flex;align-items:center;justify-content:flex-end;gap:6px;flex-wrap:wrap}',
			'.pu-pill{display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);cursor:default;outline:none}',
			'.pu-root:hover .pu-pill,.pu-root:focus-within .pu-pill{border-color:var(--dsw-alias-border-l2)}',
			'.pu-root:focus-within .pu-pill{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
			'.pu-brand{font-weight:600;color:var(--dsw-alias-label-primary)}',
			'.pu-pct{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}',
			'.pu-track{display:inline-block;width:44px;height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}',
			'.pu-fill{display:block;height:100%;border-radius:2px}',
			'.pu-panel{position:absolute;right:0;bottom:calc(100% + 8px);display:none;flex-direction:column;gap:10px;min-width:260px;max-width:360px;max-height:70vh;overflow-y:auto;padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1)}',
			'.pu-root:hover .pu-panel,.pu-root:focus-within .pu-panel{display:flex}',
			'.pu-head{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--dsw-alias-label-primary);font-weight:600}',
			'.pu-head-actions{display:flex;align-items:center;gap:4px}',
			'.pu-section{display:flex;flex-direction:column;gap:6px}',
			'.pu-manage{display:flex;flex-direction:column;gap:6px}',
			'.pu-manage-row{display:flex;align-items:center;gap:8px;cursor:pointer}',
			'.pu-manage-row input{accent-color:var(--dsw-alias-brand-primary)}',
			'.pu-manage-text{display:flex;flex-direction:column;min-width:0}',
			'.pu-linkbtn{all:unset;align-self:flex-start;cursor:pointer;font-size:11px;color:var(--dsw-alias-brand-primary)}',
			'.pu-linkbtn:hover{text-decoration:underline}',
			'.pu-linkbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
			'.pu-section+.pu-section{padding-top:9px;border-top:1px solid var(--dsw-alias-border-l1)}',
			'.pu-name{font-weight:600;color:var(--dsw-alias-label-primary)}',
			'.pu-row{display:flex;align-items:center;gap:8px;white-space:nowrap}',
			'.pu-label{width:56px;flex:none}',
			'.pu-row .pu-track{width:64px}',
			'.pu-reset{opacity:.7;margin-left:auto}',
			'.pu-btn{all:unset;cursor:pointer;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;border-radius:999px;color:inherit}',
			'.pu-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
			'.pu-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
			'.pu-error{color:var(--dsw-alias-state-error-primary)}',
			'.pu-msg{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:normal;word-break:break-word}',
		].join('')

		function StyleTag() {
			return h('style', null, CSS)
		}

		function until(iso) {
			const ms = new Date(iso).getTime() - Date.now()
			if (!Number.isFinite(ms) || ms <= 0) return ''
			const minutes = Math.round(ms / 60000)
			const days = Math.floor(minutes / 1440)
			const hours = Math.floor((minutes % 1440) / 60)
			const mins = minutes % 60
			if (days > 0) return days + 'd ' + hours + 'h'
			if (hours > 0) return hours + 'h ' + mins + 'm'
			return mins + 'm'
		}

		function clamp(percent) {
			return Math.max(0, Math.min(100, Number(percent) || 0))
		}

		function tone(percent) {
			if (percent >= 90) return 'var(--dsw-alias-state-error-primary)'
			if (percent >= 75) return 'var(--dsw-alias-state-warn-primary)'
			return 'var(--dsw-alias-brand-primary)'
		}

		function Track(props) {
			return h(
				'span',
				{ className: 'pu-track' },
				h('span', { className: 'pu-fill', style: { width: props.percent + '%', background: tone(props.percent) } }),
			)
		}

		function label(t, key) {
			return t(key) || key
		}

		function WindowRow(props) {
			const { t, entry } = props
			const percent = clamp(entry.percent)
			const left = entry.resetsAt ? until(entry.resetsAt) : ''
			return h(
				'div',
				{ className: 'pu-row', title: entry.resetsAt ? new Date(entry.resetsAt).toLocaleString() : undefined },
				h('span', { className: 'pu-label' }, label(t, entry.key)),
				h(Track, { percent }),
				h('span', { className: 'pu-pct' }, Math.round(percent) + '%'),
				left ? h('span', { className: 'pu-reset' }, t('resets') + ' ' + left) : null,
			)
		}

		function LineRow(props) {
			const { t, entry } = props
			return h(
				'div',
				{ className: 'pu-row' },
				h('span', { className: 'pu-label' }, label(t, entry.key)),
				h('span', { className: 'pu-pct' }, entry.value),
				entry.sub ? h('span', { className: 'pu-reset' }, entry.sub) : null,
			)
		}

		function worstPercent(provider) {
			const windows = provider.windows || []
			if (windows.length === 0) return null
			return Math.max.apply(null, windows.map((entry) => clamp(entry.percent)))
		}

		function summary(provider) {
			if (!provider.ok) return { kind: 'error', text: '!' }
			const worst = worstPercent(provider)
			if (worst !== null) return { kind: 'percent', percent: worst }
			const first = (provider.lines || [])[0]
			if (first) return { kind: 'text', text: first.value }
			return { kind: 'none', text: '' }
		}

		function Pill(props) {
			const { provider } = props
			const info = summary(provider)
			return h(
				'span',
				{ className: 'pu-pill' },
				h('span', { className: 'pu-brand' }, provider.short || provider.label || provider.id),
				info.kind === 'error' ? h('span', { className: 'pu-error' }, info.text) : null,
				info.kind === 'percent'
					? [
							h(Track, { key: 'track', percent: info.percent }),
							h('span', { key: 'pct', className: 'pu-pct' }, Math.round(info.percent) + '%'),
						]
					: null,
				info.kind === 'text' ? h('span', { className: 'pu-pct' }, info.text) : null,
				provider._loading ? h('span', { className: 'pu-pct' }, '\u2026') : null,
			)
		}

		function Section(props) {
			const { t, provider } = props
			const windows = provider.windows || []
			const lines = provider.lines || []
			const warnings = provider.warnings || []
			const title = (provider.label || provider.id) + (provider.meta ? ' \u00b7 ' + provider.meta : '')
			return h(
				'div',
				{ className: 'pu-section' },
				h('div', { className: 'pu-name' }, title),
				provider.ok ? null : h('div', { className: 'pu-error' }, t('failed') + (provider.error ? ': ' + provider.error : '')),
				...windows.map((entry, index) => h(WindowRow, { key: entry.key || index, t, entry })),
				...lines.map((entry, index) => h(LineRow, { key: entry.key || index, t, entry })),
				warnings.length > 0 ? h('div', { className: 'pu-msg' }, warnings.join('; ')) : null,
			)
		}

		function UsageWidget(props) {
			const t = typeof props.t === 'function' ? props.t : (key) => (dicts.en[key] ?? key)
			const [state, setState] = React.useState({ status: 'loading', providers: [] })
			const [manageOpen, setManageOpen] = React.useState(false)
			const [manage, setManage] = React.useState({ status: 'idle', providers: [], saving: null, error: null })

			const load = React.useCallback(() => {
				fetch(ROUTE, { headers: { accept: 'application/json' } })
					.then((response) => response.json())
					.then((body) => {
						if (!body) throw new Error('request failed')
						setState({ status: 'ready', providers: body.providers || [] })
					})
					.catch((error) => {
						setState({ status: 'error', message: (error && error.message) || String(error), providers: [] })
					})
			}, [])

			const loadManage = React.useCallback(() => {
				setManage((previous) => ({ ...previous, status: 'loading', error: null }))
				fetch(MANAGE_ROUTE, { headers: { accept: 'application/json' } })
					.then((response) => response.json())
					.then((body) => {
						if (!body || !Array.isArray(body.providers)) throw new Error('request failed')
						setManage({ status: 'ready', providers: body.providers, saving: null, error: null })
					})
					.catch((error) => {
						setManage({
							status: 'error',
							providers: [],
							saving: null,
							error: (error && error.message) || String(error),
						})
					})
			}, [])

			const toggleProvider = React.useCallback(
				(id, enabled) => {
					setManage((previous) => ({ ...previous, saving: id, error: null }))
					fetch(MANAGE_ROUTE, {
						method: 'POST',
						headers: { 'content-type': 'application/json', accept: 'application/json' },
						body: JSON.stringify({ id, enabled }),
					})
						.then((response) => response.json())
						.then((body) => {
							if (!body || !body.ok) throw new Error((body && body.error) || t('saveFailed'))
							setManage((previous) => ({
								...previous,
								saving: null,
								providers: previous.providers.map((provider) =>
									provider.id === id ? { ...provider, enabled } : provider,
								),
							}))
							load()
							loadManage()
						})
						.catch((error) => {
							setManage((previous) => ({
								...previous,
								saving: null,
								error: t('saveFailed') + ': ' + ((error && error.message) || String(error)),
							}))
						})
				},
				[load, loadManage, t],
			)

			React.useEffect(() => {
				load()
				const timer = setInterval(load, REFRESH_MS)
				return () => clearInterval(timer)
			}, [load])

			const refresh = h(
				'button',
				{ type: 'button', className: 'pu-btn', 'aria-label': t('refresh'), title: t('refresh'), onClick: load },
				'\u21bb',
			)
			const manageButton = h(
				'button',
				{
					type: 'button',
					className: 'pu-btn',
					'aria-label': t('manage'),
					'aria-pressed': manageOpen,
					title: t('manage'),
					onClick: () => {
						if (manageOpen) {
							setManageOpen(false)
							return
						}
						setManageOpen(true)
						loadManage()
					},
				},
				'\u2699',
			)

			const providers = state.providers || []
			const loading = state.status === 'loading'
			const managePanel = h(
				'div',
				{ className: 'pu-manage' },
				manage.status === 'loading'
					? h('div', { className: 'pu-msg' }, t('loading') + '\u2026')
					: manage.providers.map((provider) =>
							h(
								'label',
								{ key: provider.id, className: 'pu-manage-row' },
								h('input', {
									type: 'checkbox',
									checked: Boolean(provider.enabled),
									disabled: manage.saving === provider.id,
									onChange: (event) => toggleProvider(provider.id, event.target.checked),
								}),
								h(
									'span',
									{ className: 'pu-manage-text' },
									h('span', { className: 'pu-name' }, provider.label || provider.id),
									h('span', { className: 'pu-msg' }, provider.keyRef || ''),
								),
							),
						),
				manage.error ? h('div', { className: 'pu-error' }, manage.error) : null,
				h(
					'button',
					{ type: 'button', className: 'pu-linkbtn', onClick: () => setManageOpen(false) },
					t('done'),
				),
			)

			return h(
				'div',
				{ className: 'pu-root', tabIndex: 0 },
				h(StyleTag),
				h(
					'div',
					{ className: 'pu-pills' },
					providers.length > 0
						? providers.map((provider) => h(Pill, { key: provider.id, provider: { ...provider, _loading: loading } }))
						: h(
								'span',
								{ className: 'pu-pill' },
								h('span', { className: 'pu-brand' }, 'Usage'),
								h('span', { className: state.status === 'error' ? 'pu-error' : 'pu-pct' }, state.status === 'error' ? '!' : '\u2026'),
							),
				),
				h(
					'div',
					{ className: 'pu-panel' },
					h(
						'div',
						{ className: 'pu-head' },
						h('span', null, manageOpen ? t('manageTitle') : t('title')),
						h('div', { className: 'pu-head-actions' }, manageButton, refresh),
					),
					manageOpen
						? managePanel
						: state.status === 'error'
							? h('div', { className: 'pu-error' }, t('failed') + ': ' + state.message)
							: providers.length === 0
								? h('div', { className: 'pu-msg' }, loading ? t('loading') + '\u2026' : t('noProviders'))
								: providers.map((provider) => h(Section, { key: provider.id, t, provider })),
				),
			)
		}

		return {
			inject: ['slots', 'locale'],
			apply(ctx) {
				const disposeDicts = Object.entries(dicts).map(([locale, dict]) => ctx.locale.register(NS, locale, dict))
				const disposeSlot = ctx.slots.inject('shell.overlay', () =>
					ctx.slots.register(
						{
							name: 'shell.overlay',
							id: 'provider-usage',
							order: 100,
							locale: NS,
						},
						UsageWidget,
					),
				)
				ctx.effect(() => () => {
					disposeSlot()
					for (const dispose of disposeDicts) dispose()
				})
			},
		}
	},
})

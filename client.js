window.__ModuleLoader__.load({
	id: '@local/dsh-plugin-kenari-usage',
	factory(require) {
		const React = require('react')
		const h = React.createElement
		const NS = 'kenariUsage'
		const ROUTE = '/dsh-plugins/kenari-usage'
		const REFRESH_MS = 60000
		const dicts = {
			en: {
				title: 'Kenari',
				five_hour: '5h',
				week: 'Week',
				month: 'Month',
				resets: 'resets',
				balance: 'Balance',
				coupon: 'Coupon',
				refresh: 'Refresh usage',
				loading: 'Loading',
				failed: 'Usage unavailable',
				partial: 'Some data unavailable',
			},
			id: {
				title: 'Kenari',
				five_hour: '5 jam',
				week: 'Minggu',
				month: 'Bulan',
				resets: 'reset',
				balance: 'Saldo',
				coupon: 'Kupon',
				refresh: 'Muat ulang pemakaian',
				loading: 'Memuat',
				failed: 'Pemakaian tidak tersedia',
				partial: 'Sebagian data tidak tersedia',
			},
		}
		// ponytail: bottom-right corner; swap `right`/`bottom` below for top-right.
		const CSS = [
			'.knu-root{position:fixed;right:14px;bottom:14px;z-index:1;font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
			'.knu-pill{display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);cursor:default;outline:none}',
			'.knu-root:hover .knu-pill,.knu-root:focus-within .knu-pill{border-color:var(--dsw-alias-border-l2)}',
			'.knu-root:focus-within .knu-pill{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
			'.knu-brand{font-weight:600;color:var(--dsw-alias-label-primary)}',
			'.knu-pct{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}',
			'.knu-track{display:inline-block;width:44px;height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}',
			'.knu-fill{display:block;height:100%;border-radius:2px}',
			'.knu-panel{position:absolute;right:0;bottom:calc(100% + 8px);display:none;flex-direction:column;gap:8px;min-width:236px;max-width:340px;padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l1)}',
			'.knu-root:hover .knu-panel,.knu-root:focus-within .knu-panel{display:flex}',
			'.knu-head{display:flex;align-items:center;justify-content:space-between;gap:8px;color:var(--dsw-alias-label-primary);font-weight:600}',
			'.knu-row{display:flex;align-items:center;gap:8px;white-space:nowrap}',
			'.knu-label{width:52px;flex:none}',
			'.knu-row .knu-track{width:64px}',
			'.knu-reset{opacity:.7;margin-left:auto}',
			'.knu-btn{all:unset;cursor:pointer;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;border-radius:999px;color:inherit}',
			'.knu-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
			'.knu-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
			'.knu-error{color:var(--dsw-alias-state-error-primary)}',
			'.knu-msg{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:normal;word-break:break-word}',
			'.knu-rule{height:1px;background:var(--dsw-alias-border-l1)}',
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

		function clamp(entry) {
			return Math.max(0, Math.min(100, Number(entry && entry.percent) || 0))
		}

		function tone(percent) {
			if (percent >= 90) return 'var(--dsw-alias-state-error-primary)'
			if (percent >= 75) return 'var(--dsw-alias-state-warn-primary)'
			return 'var(--dsw-alias-brand-primary)'
		}

		function rupiah(rp) {
			if (rp === null || rp === undefined) return ''
			try {
				return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(rp)
			} catch {
				return 'Rp ' + Math.round(rp)
			}
		}

		function Track(props) {
			const percent = props.percent
			return h(
				'span',
				{ className: 'knu-track' },
				h('span', { className: 'knu-fill', style: { width: percent + '%', background: tone(percent) } }),
			)
		}

		function Row(props) {
			const { t, label, entry } = props
			const percent = clamp(entry)
			const left = entry && entry.resetsAt ? until(entry.resetsAt) : ''
			return h(
				'div',
				{ className: 'knu-row', title: entry && entry.resetsAt ? new Date(entry.resetsAt).toLocaleString() : undefined },
				h('span', { className: 'knu-label' }, label),
				h(Track, { percent }),
				h('span', { className: 'knu-pct' }, Math.round(percent) + '%'),
				left ? h('span', { className: 'knu-reset' }, t('resets') + ' ' + left) : null,
			)
		}

		function UsageWidget(props) {
			const t = typeof props.t === 'function' ? props.t : (key) => (dicts.en[key] ?? key)
			const [state, setState] = React.useState({ status: 'loading' })

			const load = React.useCallback(() => {
				fetch(ROUTE, { headers: { accept: 'application/json' } })
					.then((response) => response.json())
					.then((body) => {
						if (!body || !body.ok) throw new Error((body && body.error) || 'request failed')
						setState({ status: 'ready', body })
					})
					.catch((error) => {
						setState({ status: 'error', message: (error && error.message) || String(error) })
					})
			}, [])

			React.useEffect(() => {
				load()
				const timer = setInterval(load, REFRESH_MS)
				return () => clearInterval(timer)
			}, [load])

			const refresh = h(
				'button',
				{ type: 'button', className: 'knu-btn', 'aria-label': t('refresh'), title: t('refresh'), onClick: load },
				'\u21bb',
			)

			if (state.status !== 'ready') {
				const error = state.status === 'error'
				return h(
					'div',
					{ className: 'knu-root', tabIndex: 0 },
					h(StyleTag),
					h(
						'span',
						{ className: 'knu-pill', title: error ? state.message : t('loading') },
						h('span', { className: 'knu-brand' }, 'Kenari'),
						h('span', { className: error ? 'knu-error' : null }, error ? '!' : '\u2026'),
					),
					h(
						'div',
						{ className: 'knu-panel' },
						h('div', { className: 'knu-head' }, h('span', null, t('title')), refresh),
						h('div', { className: 'knu-error' }, error ? t('failed') : t('loading') + '\u2026'),
						error ? h('div', { className: 'knu-msg' }, state.message) : null,
					),
				)
			}

			const { quota, balance, errors } = state.body
			const windows = quota?.windows ?? {}
			const windowKeys = ['five_hour', 'week', 'month'].filter((key) => windows[key])
			const worst = windowKeys.length ? Math.max(...windowKeys.map((key) => clamp(windows[key]))) : null
			const availableRp = balance ? balance.available_micro_idr / 1_000_000 : null

			return h(
				'div',
				{ className: 'knu-root', tabIndex: 0 },
				h(StyleTag),
				h(
					'span',
					{ className: 'knu-pill' },
					h('span', { className: 'knu-brand' }, 'Kenari'),
					worst !== null
						? [h(Track, { key: 'track', percent: worst }), h('span', { key: 'pct', className: 'knu-pct' }, Math.round(worst) + '%')]
						: h('span', { className: 'knu-pct' }, rupiah(availableRp)),
				),
				h(
					'div',
					{ className: 'knu-panel' },
					h('div', { className: 'knu-head' }, h('span', null, t('title') + (quota?.planName ? ' · ' + quota.planName : '')), refresh),
					...windowKeys.map((key) => h(Row, { key, t, label: t(key), entry: windows[key] })),
					balance
						? h(
								'div',
								{ className: 'knu-row' },
								h('span', { className: 'knu-label' }, t('balance')),
								h('span', { className: 'knu-pct' }, rupiah(availableRp)),
								balance.reserved_micro_idr > 0
									? h('span', { className: 'knu-reset' }, '(−' + rupiah(balance.reserved_micro_idr / 1_000_000) + ')')
									: null,
							)
						: null,
					quota?.coupon
						? h(
								'div',
								{ className: 'knu-row' },
								h('span', { className: 'knu-label' }, t('coupon')),
								h('span', { className: 'knu-pct' }, quota.coupon.name || ''),
								quota.coupon.remainingRp !== null && quota.coupon.remainingRp !== undefined
									? h('span', { className: 'knu-reset' }, rupiah(quota.coupon.remainingRp))
									: null,
							)
						: null,
					errors && errors.length > 0
						? [
								h('div', { key: 'rule', className: 'knu-rule' }),
								h('div', { key: 'msg', className: 'knu-msg' }, t('partial') + ': ' + errors.join('; ')),
							]
						: null,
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
							id: 'kenari-usage',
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

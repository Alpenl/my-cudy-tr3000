'use strict';
'require view';
'require poll';
'require fs';
'require ui';

return view.extend({
	secret: '',
	latency: {},
	nodes: [],
	current: '',
	groups: {},

	api: function(path, opts) {
		var headers = { 'Content-Type': 'application/json' };
		if (this.secret)
			headers.Authorization = 'Bearer ' + this.secret;
		opts = opts || {};
		opts.headers = headers;
		var base = window.location.protocol + '//' + window.location.hostname + ':9090';
		return fetch(base + path, opts).then(function(r) {
			if (!r.ok) throw new Error(r.status);
			return r.status === 204 ? null : r.json();
		});
	},

	load: function() {
		var self = this;
		return fs.read('/etc/sing-box/clash.secret').then(function(res) {
			// LuCI's fs.read resolves to the file content (older builds: { data })
			self.secret = (typeof res === 'string' ? res : (res && res.data ? res.data : '')).trim();
			return Promise.all([
				self.api('/proxies/proxy'),
				self.api('/proxies/auto').catch(function() { return null; }),
				self.api('/proxies/auto-all').catch(function() { return null; })
			]);
		});
	},

	lat: function(name) {
		var el = document.querySelector('.sb-lat[data-node="' + name + '"]');
		return el;
	},

	measure: function(name) {
		var self = this, el = this.lat(name);
		if (el) el.textContent = '…';
		var url = encodeURIComponent('https://www.gstatic.com/generate_204');
		return this.api('/proxies/' + encodeURIComponent(name) + '/delay?url=' + url + '&timeout=5000')
			.then(function(r) {
				var cls = r.delay < 500 ? 'sb-good' : (r.delay < 900 ? '' : 'sb-bad');
				self.latency[name] = { text: r.delay + ' ms', cls: cls };
			})
			.catch(function() {
				self.latency[name] = { text: _('超时'), cls: 'sb-bad' };
			})
			.then(function() {
				var live = self.lat(name);
				if (live && self.latency[name]) {
					live.textContent = self.latency[name].text;
					live.className = 'sb-lat ' + self.latency[name].cls;
				}
			});
	},

	choose: function(name) {
		var self = this;
		return this.api('/proxies/proxy', { method: 'PUT', body: JSON.stringify({ name: name }) })
			.then(function() {
				return self.api('/proxies/proxy');
			})
			.then(function(p) {
				self.current = p.now;
				document.getElementById('sb-current').textContent = p.now;
				document.getElementById('sb-mode').textContent =
					p.now.startsWith('auto') ? _('自动组') : _('手动');
			})
			.catch(function(e) {
				ui.addNotification(null, E('p', _('切换失败：') + e.message), 'error');
			});
	},

	render: function(data) {
		var self = this, proxy = data[0], auto = data[1], autoAll = data[2];
		this.current = proxy.now;
		this.groups = { auto: auto, 'auto-all': autoAll };

		var rows = proxy.all.filter(function(n) { return n !== 'auto' && n !== 'auto-all'; });

		var groupRow = function(tag, label, cur) {
			return E('div', { 'class': 'tr', 'style': 'display:flex;align-items:center;gap:1em;padding:.7em 0;border-top:1px solid rgba(128,128,128,.15)' }, [
				E('div', { 'class': 'td', 'style': 'flex:1;min-width:0' }, [
					E('strong', {}, label),
					cur ? E('span', { 'style': 'opacity:.6;margin-left:.6em' }, '· ' + cur) : ''
				]),
				E('div', { 'class': 'td', 'style': 'text-align:right' }, [
					E('button', {
						'class': 'btn cbi-button',
						'click': ui.createHandlerFn(self, 'choose', tag)
					}, _('使用'))
				])
			]);
		};

		var nodeRow = function(name) {
			var hit = self.latency[name];
			return E('div', { 'class': 'tr', 'style': 'display:flex;align-items:center;gap:1em;padding:.55em 0;border-top:1px solid rgba(128,128,128,.12)' }, [
				E('div', { 'class': 'td', 'style': 'flex:1;min-width:0;font-family:monospace' }, [
					name,
					name === self.current ? E('span', { 'class': 'label', 'style': 'margin-left:.6em' }, _('当前')) : ''
				]),
				E('div', { 'class': 'td sb-lat ' + (hit ? hit.cls : ''), 'data-node': name,
					'style': 'width:6em;flex:0 0 6em;text-align:right;opacity:.85' }, hit ? hit.text : '—'),
				E('div', { 'class': 'td', 'style': 'flex:0 0 auto' }, [
					E('button', {
						'class': 'btn cbi-button',
						'click': ui.createHandlerFn(self, 'choose', name)
					}, _('切换'))
				])
			]);
		};

		var view = E('div', { 'class': 'cbi-map' }, [
			E('h2', { 'name': 'content' }, _('代理节点')),
			E('div', { 'class': 'cbi-map-descr' }, _('节点来自本机 sing-box；切换立即生效并持久化到重启之后。')),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('当前')),
				E('div', { 'class': 'tr', 'style': 'display:flex;align-items:center;padding:.7em 0' }, [
					E('div', { 'class': 'td', 'style': 'flex:1' }, [
						E('strong', { 'id': 'sb-current' }, this.current),
						E('span', { 'id': 'sb-mode', 'style': 'margin-left:.6em;opacity:.6' },
							this.current.startsWith('auto') ? _('自动组') : _('手动'))
					])
				])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('自动组')),
				groupRow('auto', 'auto', auto ? auto.now : ''),
				groupRow('auto-all', 'auto-all', autoAll ? autoAll.now : '')
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [
					_('节点'),
					E('button', {
						'class': 'btn cbi-button cbi-button-action',
						'style': 'float:right',
						'click': ui.createHandlerFn(self, function() {
							return Promise.all(rows.map(function(n) { return self.measure(n); }));
						})
					}, _('全部测速'))
				]),
				E('div', {}, rows.map(nodeRow))
			])
		]);

		poll.add(L.bind(function() {
			return this.api('/proxies/proxy').then(L.bind(function(p) {
				var cur = document.getElementById('sb-current');
				if (cur) cur.textContent = p.now;
			}, this)).catch(function() {});
		}, this), 10);

		return view;
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});

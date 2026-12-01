'use strict';
'require view';
'require poll';
'require fs';
'require ui';

var API_PORT = 9090;

function fmtBytes(n) {
	n = Number(n) || 0;
	var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0;
	while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
	return (i ? n.toFixed(1) : n) + ' ' + u[i];
}

function fmtDur(ms) {
	var s = Math.floor((Date.now() - new Date(ms).getTime()) / 1000);
	if (s < 60) return s + 's';
	if (s < 3600) return Math.floor(s / 60) + 'm';
	if (s < 86400) return Math.floor(s / 3600) + 'h' + Math.floor((s % 3600) / 60) + 'm';
	return Math.floor(s / 86400) + 'd';
}

return view.extend({
	tab: 'overview',
	secret: '',
	data: { connections: null, proxies: null, rules: null, sub: '' },
	busy: false,

	apiBase: function() {
		var saved = '';
		try { saved = window.localStorage.getItem('sb_api') || ''; } catch (e) {}
		return saved || '/cgi-bin/sbapi';
	},

	api: function(path, opts) {
		opts = opts || {};
		opts.headers = Object.assign({}, opts.headers || {});
		var sid = (window.L && L.env && L.env.sessionid) || '';
		if (sid)
			document.cookie = 'sbsid=' + sid + '; path=/cgi-bin; SameSite=Strict';
		var base = this.apiBase();
		return fetch(base + path, opts).then(function(r) {
			if (!r.ok) throw new Error('HTTP ' + r.status);
			return r.status === 204 ? null : r.json();
		});
	},

	load: function() {
		var self = this;
		return fs.read('/etc/sing-box/clash.secret').then(function(res) {
			self.secret = (typeof res === 'string' ? res : (res && res.data) || '').trim();
			return fs.read('/etc/sing-box/subscription.url').catch(function() { return ''; });
		}).then(function(url) {
			self.data.sub = (typeof url === 'string' ? url : (url && url.data) || '').trim();
			return Promise.all([
				self.api('/connections').catch(function(e) { self.apiError = '连接接口：' + e.message; return null; }),
				self.api('/proxies').catch(function(e) { self.apiError = '节点接口：' + e.message; return null; }),
				self.api('/version').catch(function(e) { self.apiError = '状态接口：' + e.message; return null; })
			]);
		}).then(function(res) {
			self.data.connections = (res[0] && res[0].connections) ? res[0] : null;
			self.data.proxies = (res[1] && res[1].proxies) ? res[1] : null;
			self.version = res[2] ? res[2].version : '?';
			return res;
		});
	},

	/* ---------- shared bits ---------- */

	card: function(title, body, extra) {
		return E('div', { 'class': 'cbi-section' }, [
			E('h3', { 'style': 'display:flex;align-items:center;gap:.6em' }, [ title, extra || '' ]),
			body
		]);
	},

	status: function(text, kind) {
		var el = document.getElementById('sb-status');
		if (!el) return;
		el.textContent = text;
		el.style.color = kind === 'err' ? '#b3261e' : '';
		if (text) setTimeout(function() { if (el.textContent === text) el.textContent = ''; }, 4000);
	},

	/* ---------- tabs ---------- */

	renderOverview: function() {
		var self = this, c = this.data.connections || { connections: [] };
		var proxy = (this.data.proxies && this.data.proxies.proxies) ? this.data.proxies.proxies : {};
		var sel = proxy.proxy || {};
		var conns = c.connections || [];
		var nowGroup = proxy[sel.now];
		var nodeLabel = (nowGroup && nowGroup.now) ? (sel.now + ' → ' + nowGroup.now) : (sel.now || '—');

		var stat = function(label, value) {
			return E('div', { 'style': 'flex:1;min-width:8em;padding:.6em .8em;border:1px solid rgba(128,128,128,.2);border-radius:10px' }, [
				E('div', { 'style': 'font-size:.78em;opacity:.6' }, label),
				E('div', { 'style': 'font-size:1.25em;font-weight:600;margin-top:.2em' }, value)
			]);
		};

		var banner = '';
		if (!this.data.connections && !this.data.proxies) {
			var ep = this.apiBase();
			banner = E('div', {
				'style': 'border:1px solid #d9534f;border-radius:10px;padding:.8em 1em;margin-bottom:1em;background:rgba(217,83,79,.06)'
			}, [
				E('strong', {}, _('无法连接 Clash API')),
				E('div', { 'style': 'margin-top:.4em' }, _('尝试的地址：') + ep),
				E('div', { 'style': 'margin-top:.4em;opacity:.8' }, _('面板通过 /cgi-bin/sbapi 代理访问本机 API；如果这里报错，通常是 sing-box 未运行。')),
				E('div', { 'style': 'margin-top:.6em;display:flex;gap:.6em;align-items:center;flex-wrap:wrap' }, [
					E('input', {
						'class': 'cbi-input-text', 'id': 'sb-api-input',
						'style': 'flex:1;min-width:16em;font-family:monospace',
						'value': ep, 'placeholder': '/cgi-bin/sbapi'
					}),
					E('button', {
						'class': 'btn cbi-button cbi-button-action',
						'click': function() {
							var v = document.getElementById('sb-api-input').value.trim().replace(/\/+$/, '');
							try { window.localStorage.setItem('sb_api', v); } catch (e) {}
							location.reload();
						}
					}, _('保存并重试'))
				])
			]);
		}

		return E('div', {}, [ banner,
			E('div', { 'style': 'display:flex;gap:.8em;flex-wrap:wrap;margin-bottom:1em' }, [
				stat(_('下载总量'), fmtBytes(c.downloadTotal)),
				stat(_('上传总量'), fmtBytes(c.uploadTotal)),
				stat(_('活动连接'), String(conns.length)),
				stat(_('当前节点'), nodeLabel)
			]),
			this.card(_('运行信息'), E('div', { 'class': 'cbi-value' }, [
				E('div', {}, [
					E('div', {}, _('内核版本') + '：' + this.version),
					E('div', {}, _('自动组') + '：auto → ' + ((proxy.auto && proxy.auto.now) || '—')),
					E('div', {}, _('测速组') + '：auto-all → ' + ((proxy['auto-all'] && proxy['auto-all'].now) || '—')),
					E('div', {}, _('API') + '：' + this.apiBase())
				])
			]), E('button', {
				'class': 'btn cbi-button cbi-button-action',
				'click': ui.createHandlerFn(this, function() {
					return fs.exec('/etc/init.d/sing-box', ['restart']).then(function(r) {
						self.status(_('已重启'), r.code === 0 ? 'ok' : 'err');
						setTimeout(function() { location.reload(); }, 4000);
					});
				})
			}, _('重启服务')))
		]);
	},

	renderNodes: function() {
		var self = this, data = this.data.proxies || { proxies: {} }, groups = data.proxies || {};
		var out = [];
		if (!this.data.proxies)
			return E('div', { 'class': 'cbi-section' }, E('p', {}, _('节点数据不可用：请先在「概览」里确认 Clash API 地址连通。')));

		var group = function(tag) {
			var g = groups[tag];
			if (!g || !g.all) return null;
			var isSelector = g.type === 'Selector';
			return E('div', { 'style': 'margin-bottom:1em' }, [
				E('div', { 'style': 'display:flex;align-items:center;gap:.6em;padding:.4em 0' }, [
					E('strong', {}, tag),
					E('span', { 'style': 'opacity:.6;font-size:.85em' }, isSelector ? _('手动选择') : _('自动测速')),
					E('span', { 'style': 'margin-left:auto;opacity:.7' }, g.now || '')
				]),
				E('div', {}, g.all.map(function(name) {
					var n = groups[name] || {};
					var isGroup = n.type === 'Selector' || n.type === 'Urltest';
					if (isGroup)
						return E('div', { 'style': 'display:flex;align-items:center;gap:.8em;padding:.45em 0;border-top:1px solid rgba(128,128,128,.12)' }, [
							E('div', { 'style': 'flex:1;font-family:monospace' }, name + '  →  ' + (n.now || '—'))
						]);
					return E('div', { 'style': 'display:flex;align-items:center;gap:.8em;padding:.45em 0;border-top:1px solid rgba(128,128,128,.12)' }, [
						E('div', { 'style': 'flex:1;font-family:monospace' }, [
							name,
							name === g.now ? E('span', { 'class': 'label', 'style': 'margin-left:.5em' }, _('当前')) : ''
						]),
						E('div', { 'class': 'sb-lat', 'data-node': name, 'style': 'width:5.5em;text-align:right;opacity:.8' }, '—'),
						E('button', {
							'class': 'btn cbi-button',
							'disabled': !isSelector || name === g.now ? '' : null,
							'click': ui.createHandlerFn(self, function() {
								return self.api('/proxies/' + encodeURIComponent(tag), {
									method: 'PUT',
									headers: { 'Content-Type': 'application/json' },
									body: JSON.stringify({ name: name })
								}).then(function() {
									self.status(_('已切换到 ') + name, 'ok');
									location.reload();
								});
							})
						}, isSelector ? _('切换') : '—')
					]);
				}))
			]);
		};

		['proxy', 'auto', 'auto-all'].forEach(function(t) { var x = group(t); if (x) out.push(x); });

		return E('div', {}, [
			E('div', { 'style': 'margin-bottom:.8em' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-action',
					'click': ui.createHandlerFn(this, function() {
						var names = (groups.proxy && groups.proxy.all || []).filter(function(n) {
							return groups[n] && groups[n].type !== 'Selector' && groups[n].type !== 'Urltest';
						});
						return Promise.all(names.map(function(n) {
							return self.measure(n);
						}));
					})
				}, _('全部测速'))
			])
		].concat(out));
	},

	measure: function(name) {
		var self = this;
		var el = document.querySelector('.sb-lat[data-node="' + name + '"]');
		if (el) el.textContent = '…';
		var url = encodeURIComponent('https://www.gstatic.com/generate_204');
		return this.api('/proxies/' + encodeURIComponent(name) + '/delay?url=' + url + '&timeout=5000')
			.then(function(r) {
				if (!r || typeof r.delay !== 'number') throw new Error('no delay');
				if (el) el.textContent = r.delay + ' ms';
			})
			.catch(function() { if (el) el.textContent = _('超时'); });
	},

	renderConnections: function() {
		var self = this, c = this.data.connections || { connections: [] };
		var rows = (c.connections || []).slice(0, 200);

		return this.card(_('连接') + ' (' + rows.length + ')',
			E('div', { 'style': 'max-height:60vh;overflow:auto' }, rows.map(function(x) {
				var meta = x.metadata || {};
				return E('div', { 'style': 'display:flex;gap:.8em;align-items:center;padding:.4em 0;border-top:1px solid rgba(128,128,128,.12);font-size:.9em' }, [
					E('div', { 'style': 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, [
						E('span', { 'style': 'opacity:.6' }, (meta.network || '') + '  '),
						(meta.host || meta.destinationIP || '') + (meta.destinationPort ? ':' + meta.destinationPort : '')
					]),
					E('div', { 'style': 'width:9em;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, (x.chains || []).join(' → ')),
					E('div', { 'style': 'width:6em;text-align:right;opacity:.7' }, fmtBytes(x.download) + ' / ' + fmtBytes(x.upload)),
					E('button', {
						'class': 'btn cbi-button',
						'click': ui.createHandlerFn(self, function() {
							return self.api('/connections/' + encodeURIComponent(x.id), { method: 'DELETE' })
								.then(function() { self.status(_('已关闭该连接'), 'ok'); location.reload(); });
						})
					}, _('关闭'))
				]);
			})),
			E('button', {
				'class': 'btn cbi-button cbi-button-reset',
				'click': ui.createHandlerFn(this, function() {
					return self.api('/connections', { method: 'DELETE' }).then(function() {
						self.status(_('已关闭全部连接'), 'ok'); location.reload();
					});
				})
			}, _('全部关闭'))
		);
	},

	renderRules: function() {
		var self = this;
		return this.card(_('规则'), E('div', { 'style': 'max-height:60vh;overflow:auto;font-size:.9em' }, [
			E('button', {
				'class': 'btn cbi-button',
				'click': ui.createHandlerFn(this, function() {
					return self.api('/rules').then(function(d) {
						var box = document.getElementById('sb-rules');
						if (!box) return;
						box.innerHTML = '';
						(d.rules || []).forEach(function(r) {
							box.appendChild(E('div', { 'style': 'padding:.3em 0;border-top:1px solid rgba(128,128,128,.12)' }, [
								E('span', { 'style': 'opacity:.55;margin-right:.6em' }, r.type || ''),
								E('span', {}, (r.payload || '') + '  →  ' + (r.proxy || ''))
							]));
						});
					});
				})
			}, _('加载规则')),
			E('div', { 'id': 'sb-rules' })
		]));
	},

	renderLogs: function() {
		var self = this;
		var start = function() {
			var box = document.getElementById('sb-logs');
			if (!box) return;
			box.innerHTML = '';
			var base = self.apiBase() + '/logs?level=info';
			var ctl = new AbortController();
			fetch(base, {
				headers: self.secret ? { Authorization: 'Bearer ' + self.secret } : {},
				signal: ctl.signal
			}).then(function(r) {
				var reader = r.body.getReader(), dec = new TextDecoder(), buf = '';
				var read = function() {
					return reader.read().then(function(x) {
						if (x.done) return;
						buf += dec.decode(x.value, { stream: true });
						var lines = buf.split('\n');
						buf = lines.pop();
						lines.forEach(function(l) {
							if (!l.trim()) return;
							var txt = l;
							try { txt = JSON.parse(l).payload || l; } catch (e) {}
							box.appendChild(E('div', { 'style': 'padding:.15em 0;border-bottom:1px solid rgba(128,128,128,.08);font-family:monospace;font-size:.85em' }, txt));
							while (box.childNodes.length > 300) box.removeChild(box.firstChild);
						});
						return read();
					});
				};
				return read();
			}).catch(function() {});
			setTimeout(function() { ctl.abort(); }, 20000);
		};

		return this.card(_('日志'), E('div', {}, [
			E('button', { 'class': 'btn cbi-button', 'click': start }, _('开始抓取 20 秒')),
			E('div', { 'id': 'sb-logs', 'style': 'max-height:55vh;overflow:auto;margin-top:.6em' })
		]));
	},

	renderSubscription: function() {
		var self = this;
		var input = E('input', {
			'class': 'cbi-input-text',
			'type': 'password',
			'style': 'width:100%;font-family:monospace',
			'value': this.data.sub,
			'placeholder': 'https://…/subscribe?token=…'
		});
		var reveal = E('input', { 'type': 'checkbox' });
		var out = E('pre', { 'style': 'margin-top:.8em;white-space:pre-wrap;font-size:.85em;opacity:.85' }, '');

		var run = function(cmd, args, label) {
			return fs.exec(cmd, args || []).then(function(r) {
				out.textContent = (r.stdout || '') + (r.stderr || '');
				self.status(label + (r.code === 0 ? _(' 成功') : _(' 失败')), r.code === 0 ? 'ok' : 'err');
			}).catch(function(e) {
				out.textContent = String(e);
			});
		};

		reveal.addEventListener('change', function() {
			input.type = reveal.checked ? 'text' : 'password';
		});

		return this.card(_('订阅'), E('div', {}, [
			E('p', { 'style': 'opacity:.7;margin:.2em 0 .6em' }, _('订阅地址保存在路由器 /etc/sing-box/subscription.url（600），不会出现在本页面源码里。')),
			input,
			E('label', { 'style': 'display:inline-flex;align-items:center;gap:.4em;margin-top:.5em;font-size:.9em;opacity:.8' }, [
				reveal, _('显示地址')
			]),
			E('div', { 'style': 'margin-top:.6em;display:flex;gap:.6em;flex-wrap:wrap' }, [
				E('button', {
					'class': 'btn cbi-button cbi-button-action',
					'click': function() {
						var v = input.value.trim();
						if (!v) { self.status(_('地址为空'), 'err'); return; }
						fs.write('/etc/sing-box/subscription.url', v + '\n', 600).then(function() {
							self.data.sub = v;
							self.status(_('已保存'), 'ok');
						}).catch(function(e) { self.status(_('保存失败：') + e, 'err'); });
					}
				}, _('保存地址')),
				E('button', {
					'class': 'btn cbi-button',
					'click': function() { run('/usr/bin/sub-update', [], _('订阅更新')); }
				}, _('立即更新')),
				E('button', {
					'class': 'btn cbi-button',
					'click': function() { run('/etc/init.d/sing-box', ['restart'], _('重启服务')); }
				}, _('重启服务')),
				E('button', {
					'class': 'btn cbi-button',
					'click': function() { run('/etc/init.d/sing-box', ['stop'], _('停止服务')); }
				}, _('停止服务')),
				E('button', {
					'class': 'btn cbi-button cbi-button-action',
					'click': function() { run('/etc/init.d/sing-box', ['start'], _('启动服务')); }
				}, _('启动服务'))
			]),
			out
		]));
	},

	/* ---------- shell ---------- */

	render: function() {
		var self = this;
		var body = E('div', { 'id': 'sb-body' });
		var tabs = { overview: _('概览'), nodes: _('节点'), connections: _('连接'), rules: _('规则'), logs: _('日志'), subscription: _('订阅') };

		var switchTo = function(name) {
			self.tab = name;
			Array.prototype.forEach.call(document.querySelectorAll('.sb-tab'), function(b) {
				b.className = 'btn sb-tab' + (b.dataset.tab === name ? ' cbi-button-action' : '');
			});
			var fn = { overview: 'renderOverview', nodes: 'renderNodes', connections: 'renderConnections',
			           rules: 'renderRules', logs: 'renderLogs', subscription: 'renderSubscription' }[name];
			var node = self[fn]();
			body.innerHTML = '';
			body.appendChild(node);
		};

		var bar = E('div', { 'style': 'display:flex;gap:.5em;flex-wrap:wrap;margin-bottom:1em' },
			Object.keys(tabs).map(function(k) {
				return E('button', {
					'class': 'btn sb-tab' + (k === self.tab ? ' cbi-button-action' : ''),
					'data-tab': k,
					'click': function() { switchTo(k); }
				}, tabs[k]);
			}));

		var view = E('div', { 'class': 'cbi-map' }, [
			E('h2', { 'name': 'content' }, _('Sing-box')),
			E('div', { 'class': 'cbi-map-descr', 'id': 'sb-status', 'style': 'min-height:1.4em' }, ''),
			bar,
			body
		]);

		setTimeout(function() { switchTo(self.tab); }, 0);

		poll.add(function() {
			if (self.tab !== 'overview' && self.tab !== 'connections') return Promise.resolve();
			return self.api('/connections').then(function(c) {
				self.data.connections = c;
				var cur = document.getElementById('sb-body');
				if (cur && (self.tab === 'overview' || self.tab === 'connections')) {
					var fresh = self[self.tab === 'overview' ? 'renderOverview' : 'renderConnections']();
					cur.innerHTML = '';
					cur.appendChild(fresh);
				}
			}).catch(function() {});
		}, 5);

		return view;
	},

	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});

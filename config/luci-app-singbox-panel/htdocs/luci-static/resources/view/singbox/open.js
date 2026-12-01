'use strict';
'require view';

/*
 * Services -> Sing-box panel: MetaCubeXD embedded in the LuCI page.
 *
 * The dashboard runs in a same-origin <iframe>, so the LuCI sidebar and header
 * stay visible and the browser URL stays on the LuCI route. The parent seeds
 * the proxy endpoint (localStorage) and the session cookie before the frame
 * loads; MetaCubeXD then talks to /cgi-bin/sbapi, never to the API port.
 *
 * Seeding from the parent also means a stale service-worker cached shell can
 * no longer point the SPA at an old backend: the endpoint list is rewritten on
 * every visit.
 */
return view.extend({
	load: function() {
		var sid = (window.L && L.env && L.env.sessionid) || '';
		if (sid)
			document.cookie = 'sbsid=' + sid + '; path=/cgi-bin; SameSite=Strict';

		try {
			var backend = location.origin + '/cgi-bin/sbapi';
			localStorage.setItem('endpointList', JSON.stringify([
				{ id: 'sbproxy', url: backend, secret: '' }
			]));
			localStorage.setItem('selectedEndpoint', 'sbproxy');
		} catch (e) {}

		/* Drop the precache worker left by older MetaCubeXD builds. */
		try {
			if (window.navigator && navigator.serviceWorker)
				navigator.serviceWorker.getRegistrations().then(function(regs) {
					regs.forEach(function(reg) {
						if (reg.scope.indexOf('/metacubexd/') >= 0)
							reg.unregister();
					});
				}).catch(function() {});
			if (window.caches && caches.keys)
				caches.keys().then(function(keys) {
					keys.forEach(function(key) {
						if (key.indexOf('metacubexd') >= 0 || key.indexOf('workbox') >= 0)
							caches.delete(key);
					});
				}).catch(function() {});
		} catch (e) {}

		return Promise.resolve();
	},

	render: function() {
		return E('div', { 'class': 'sb-panel' }, [
			E('iframe', {
				'title': 'MetaCubeXD',
				'src': '/metacubexd/?embed=1',
				'style': 'display:block;width:100%;height:calc(100vh - 9.5rem);' +
					'min-height:480px;border:0;border-radius:8px;background:#0f1115'
			})
		]);
	},

	/* This view has nothing to save; hide LuCI's page action footer. */
	handleSave: null,
	handleSaveApply: null,
	handleReset: null
});

/*
 * MetaCubeXD bootstrap for the Sing-box LuCI panel.
 *
 * Served as /www/metacubexd/config.js and loaded by the SPA shell <head>
 * before any application code, so it also applies to browsers that still have
 * an older index.html in the service-worker cache.
 *
 * It does three things:
 *   1. points the default backend at the same-origin LuCI proxy,
 *   2. pins the SPA endpoint list to that proxy (localStorage, raw string key),
 *   3. replaces WebSocket for the proxy with the equivalent HTTP streams,
 *      because uhttpd cannot tunnel an HTTP Upgrade into a CGI script.
 *
 * Visitors without a LuCI session are sent to the bridge view, which logs them
 * in through LuCI before redirecting back here.
 */
(function () {
  'use strict';

  var BASE = location.origin + '/cgi-bin/sbapi';
  var BRIDGE = '/cgi-bin/luci/admin/services/singbox';

  window.__METACUBEXD_CONFIG__ = {
    defaultBackendURL: BASE,
    githubToken: '',
  };

  /* --- pin the endpoint list to the proxy -------------------------------- */
  try {
    var list = [];
    try { list = JSON.parse(localStorage.getItem('endpointList') || '[]'); } catch (e) { list = []; }
    if (!Array.isArray(list)) list = [];

    var found = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === 'sbproxy') {
        list[i].url = BASE;
        list[i].secret = '';
        found = true;
      }
    }
    if (!found) list.unshift({ id: 'sbproxy', url: BASE, secret: '' });

    localStorage.setItem('endpointList', JSON.stringify(list));
    localStorage.setItem('selectedEndpoint', 'sbproxy');
  } catch (e) { /* private mode: the SPA falls back to defaultBackendURL */ }

  /* --- HTTP stand-in for the live WebSocket endpoints -------------------- */
  (function () {
    var NativeWS = window.WebSocket;
    if (!NativeWS || !window.fetch || !window.TextDecoder) return;

    function proxyTarget(url) {
      try {
        var u = new URL(url, location.href);
        var origin = u.protocol === 'ws:' ? 'http://' + u.host
          : u.protocol === 'wss:' ? 'https://' + u.host
          : u.protocol + '//' + u.host;
        if (origin !== location.origin) return null;
        if (u.pathname.indexOf('/cgi-bin/sbapi/') !== 0) return null;
        return u;
      } catch (e) {
        return null;
      }
    }

    function ProxySocket(url) {
      var self = this;
      var target = proxyTarget(url);
      var httpUrl = (target.protocol === 'wss:' ? 'https://' : 'http://') +
        target.host + target.pathname + target.search;
      var listeners = {};
      var controller = window.AbortController ? new AbortController() : null;
      var signal = controller ? controller.signal : undefined;
      var stopped = false;
      var timer = null;
      var isConnections = /\/connections$/.test(target.pathname);
      var isTraffic = /\/traffic$/.test(target.pathname);
      var isMemory = /\/memory$/.test(target.pathname);
      var delay = 500;

      this.url = String(url);
      this.readyState = 0;
      this.bufferedAmount = 0;
      this.extensions = '';
      this.protocol = '';
      this.binaryType = 'blob';
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;

      function fire(type, detail) {
        var event = { type: type, target: self };
        if (type === 'message') event.data = detail;
        var handler = self['on' + type];
        if (typeof handler === 'function') {
          try { handler.call(self, event); } catch (e) { console.error(e); }
        }
        var fns = listeners[type] || [];
        for (var i = 0; i < fns.length; i++) {
          try { fns[i].call(self, event); } catch (e) { console.error(e); }
        }
      }

      function open() {
        if (self.readyState < 1) {
          self.readyState = 1;
          fire('open');
        }
      }

      function retry(reason) {
        if (stopped) return;
        if (reason) fire('error', reason);
        timer = setTimeout(start, delay);
        delay = Math.min(delay * 2, 5000);
      }

      function emit(line) {
        if (!stopped && line) fire('message', line);
      }

      function pump(response) {
        var reader = response.body.getReader();
        var decoder = new TextDecoder();
        var buffer = '';
        open();
        (function next() {
          reader.read().then(function (chunk) {
            if (stopped) {
              try { reader.cancel(); } catch (e) {}
              return;
            }
            if (chunk.done) {
              retry(null);
              return;
            }
            delay = 500;
            buffer += decoder.decode(chunk.value, { stream: true });
            var at;
            while ((at = buffer.indexOf('\n')) >= 0) {
              emit(buffer.slice(0, at).trim());
              buffer = buffer.slice(at + 1);
            }
            next();
          }).catch(function (err) { retry(err); });
        })();
      }

      function pollConnections() {
        fetch(httpUrl, { credentials: 'same-origin', cache: 'no-store', signal: signal })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.text();
          })
          .then(function (text) {
            if (stopped) return;
            delay = 500;
            open();
            emit(text.trim());
            timer = setTimeout(pollConnections, 1000);
          })
          .catch(function (err) { retry(err); });
      }

      /* Traffic and memory are sampled with one-shot requests (?once=1)
         instead of holding a streaming CGI slot each: uhttpd's script pool is
         small and shared per source address, and a busy Proxies/Config page
         needs free slots for ordinary REST calls. */
      function pollSample() {
        fetch(httpUrl + (httpUrl.indexOf('?') >= 0 ? '&' : '?') + 'once=1',
              { credentials: 'same-origin', cache: 'no-store', signal: signal })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.text();
          })
          .then(function (text) {
            if (stopped) return;
            delay = 500;
            open();
            text.split('\n').forEach(function (line) {
              line = line.trim();
              if (line) emit(line);
            });
            timer = setTimeout(pollSample, isTraffic ? 1000 : 2000);
          })
          .catch(function (err) { retry(err); });
      }

      function start() {
        if (stopped) return;
        timer = null;
        if (isConnections) {
          pollConnections();
          return;
        }
        if (isTraffic || isMemory) {
          pollSample();
          return;
        }
        fetch(httpUrl, { credentials: 'same-origin', cache: 'no-store', signal: signal })
          .then(function (response) {
            if (!response.ok || !response.body || !response.body.getReader)
              throw new Error('HTTP ' + response.status);
            pump(response);
          })
          .catch(function (err) { retry(err); });
      }

      this.close = function () {
        if (!stopped) {
          stopped = true;
          clearTimeout(timer);
          if (controller) { try { controller.abort(); } catch (e) {} }
          self.readyState = 3;
          fire('close');
        }
      };
      this.send = function () { /* subscriptions are read-only */ };
      this.addEventListener = function (type, fn) {
        (listeners[type] || (listeners[type] = [])).push(fn);
      };
      this.removeEventListener = function (type, fn) {
        var fns = listeners[type];
        if (!fns) return;
        var index = fns.indexOf(fn);
        if (index >= 0) fns.splice(index, 1);
      };

      /* The streams drop after uhttpd's 60 s script timeout; reconnect quietly
         so traffic/log charts stay continuous. */
      setTimeout(start, 0);
    }

    function PatchedWebSocket(url, protocols) {
      if (proxyTarget(url)) return new ProxySocket(url);
      return new NativeWS(url, protocols);
    }

    PatchedWebSocket.prototype = NativeWS.prototype;
    PatchedWebSocket.CONNECTING = 0;
    PatchedWebSocket.OPEN = 1;
    PatchedWebSocket.CLOSING = 2;
    PatchedWebSocket.CLOSED = 3;
    window.WebSocket = PatchedWebSocket;
  })();

  /* --- no LuCI session: bounce through the LuCI view (top-level only) ---- */
  if (window.self === window.top) {
    try {
      fetch(BASE + '/version', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (response) {
          if (response.status === 401 || response.status === 403)
            throw new Error('unauthorized');
          try { sessionStorage.removeItem('sb-relogin'); } catch (e) {}
        })
        .catch(function () {
          var already = false;
          try { already = sessionStorage.getItem('sb-relogin') === '1'; } catch (e) {}
          if (already) return;
          try { sessionStorage.setItem('sb-relogin', '1'); } catch (e) {}
          location.replace(BRIDGE);
        });
    } catch (e) {}
  }
})();

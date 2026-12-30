(function () {
    'use strict';
    // Anti auto-reload: when the app comes back to the foreground after a real absence Facebook reacts
    // to visibilitychange by refreshing the feed (and scrolling it back to the top, losing the post being
    // read). This stops Facebook's own handlers from seeing that "visible" event, while PureBook's
    // scripts (PiP, lock-screen audio) still get every event through the gate below.
    //  - Only a return that follows a "hidden" of at least minHiddenMs, on a page that has been open for
    //    at least minPageAgeMs, is blocked. The first load, a quick hide/show (notification shade, app
    //    switcher) and any "visible" without a "hidden" before it reach Facebook untouched: blocking those
    //    left the feed empty because Facebook waits for them to start drawing.
    //  - "hidden" events are left alone, so Facebook still pauses videos when you leave.
    //  - Videos that were playing when the app was hidden are resumed on return, because Facebook's
    //    handler that would have resumed them is the one being blocked.
    //  - A page restored from the back/forward cache (pageshow with persisted) is treated the same.
    // Unlike pinning document.visibilityState, nothing is faked, so code that reads it keeps working.
    // Settings: window.__pbAntiReloadCfg = { enabled, minHiddenMs, minPageAgeMs } before load.
    // Installed at document start (WebViewHardening.kt) and again by the script bundle; the guard
    // below makes the second run a no-op.
    try {
        if (window.__pbAntiReload) return;
        const cfg = window.__pbAntiReloadCfg = Object.assign({ enabled: true, minHiddenMs: 1500, minPageAgeMs: 5000 }, window.__pbAntiReloadCfg);
        if (!cfg.enabled) return;
        window.__pbAntiReload = true;

        const TYPES = ['visibilitychange', 'webkitvisibilitychange', 'freeze', 'resume', 'pageshow'];
        const MAX_REMEMBERED = 8;
        const DECISION_MS = 2000; // one return fires several events (visibilitychange, resume, pageshow)
        const ours = []; // [target, type, listener] registered by PureBook scripts
        const opts = {
            // A listener registered by Facebook's code comes from a script with a URL: its CDN, or
            // the page itself for inline scripts. PureBook's scripts are evaluated from the app
            // (no URL in the stack). When in doubt (no stack at all) it counts as Facebook's.
            fromPage: function () {
                const stack = String(new Error().stack || '');
                return !stack || /https?:\/\//i.test(stack);
            },
        };

        const origAdd = EventTarget.prototype.addEventListener;
        const origRemove = EventTarget.prototype.removeEventListener;

        EventTarget.prototype.addEventListener = function (type, listener, options) {
            if (listener && TYPES.indexOf(type) !== -1 && (this === document || this === window) && !opts.fromPage()) {
                ours.push([this, type, listener]);
                return;
            }
            return origAdd.call(this, type, listener, options);
        };
        EventTarget.prototype.removeEventListener = function (type, listener, options) {
            if (TYPES.indexOf(type) !== -1) {
                for (let i = ours.length - 1; i >= 0; i--) {
                    if (ours[i][0] === this && ours[i][1] === type && ours[i][2] === listener) ours.splice(i, 1);
                }
            }
            return origRemove.call(this, type, listener, options);
        };

        const startedAt = Date.now();
        let hiddenAt = 0;
        let decision = false;
        let decidedAt = 0;
        let wasPlaying = [];

        function gate(e) {
            const restore = e.type === 'pageshow';
            const visible = document.visibilityState === 'visible';
            const now = Date.now();
            if (!restore && !visible) {
                if (!hiddenAt) hiddenAt = now;
                wasPlaying = Array.prototype.filter.call(document.querySelectorAll('video'), v => !v.paused && !v.ended).slice(0, MAX_REMEMBERED);
            }
            ours.slice().forEach(entry => {
                if (entry[1] !== e.type) return;
                try { typeof entry[2] === 'function' ? entry[2].call(entry[0], e) : entry[2].handleEvent(e); } catch (err) {}
            });

            let blockable = false;
            if (restore) {
                blockable = e.persisted === true;
            } else if (visible) {
                if (hiddenAt > 0) {
                    decision = now - hiddenAt >= cfg.minHiddenMs && now - startedAt >= cfg.minPageAgeMs;
                    decidedAt = now;
                    hiddenAt = 0;
                }
                blockable = decision && now - decidedAt < DECISION_MS;
            }
            if (!blockable) return;
            e.stopImmediatePropagation();
            const inPip = document.body && document.body.hasAttribute('data-astryx-pip-active');
            if (!inPip) {
                wasPlaying.forEach(v => {
                    if (v.hasAttribute('data-astryx-handoff-muted')) return; // lock-screen handoff owns it
                    try { const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (err) {}
                });
            }
            wasPlaying = []; // never keep elements alive longer than one hide/show cycle
        }
        TYPES.forEach(t => origAdd.call(window, t, gate, true));

        window.__pbAntiReloadApi = { gate, ours, opts };
    } catch (err) {
        try { console.warn('[PureBook] anti_reload failed', err); } catch (e) {}
    }
})();

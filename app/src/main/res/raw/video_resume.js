(function () {
    'use strict';
    // Video position memory: Facebook rebuilds a <video> when you scroll past it (or leave the app for a
    // while) and the new one starts from 0:00. This remembers where each video / reel was and puts it back
    // when the same video comes back, so you continue instead of watching it again from the start.
    //  - Nothing scans the page: it listens (capture, on document) to the media events the videos fire
    //    (timeupdate is throttled to one save per second), so it costs next to nothing while scrolling.
    //  - A video is identified by its id: the /reel/<id>, /videos/<id> or ?v=<id> of the page when the video
    //    fills the screen, else the video link inside its post, else the file path of its source.
    //  - Not restored when: less than minSaveSec was watched, it had (almost) finished, the stored copy is
    //    older than maxAgeMs, the durations differ (another video behind the same key), or the video is
    //    already past the start. Going back to 0:00 on purpose forgets the position.
    // Settings: window.__pbVideoResumeCfg = { enabled, minSaveSec, endMarginSec, maxAgeMs, maxEntries, saveEveryMs }.
    try {
        if (window.__pbVideoResume) return;
        const cfg = window.__pbVideoResumeCfg = Object.assign({
            enabled: true, minSaveSec: 3, endMarginSec: 3, maxAgeMs: 6 * 3600 * 1000, maxEntries: 150, saveEveryMs: 1000,
        }, window.__pbVideoResumeCfg);
        if (!cfg.enabled) return;
        window.__pbVideoResume = true;

        const STORE_KEY = '__pbVideoPos';
        const LINK_SEL = 'a[href*="/reel/"],a[href*="/videos/"],a[href*="/watch"],a[href*="story_fbid"],a[href*="/posts/"],a[href*="/permalink"]';
        let mem = new Map(); // key -> { t, d, at }, oldest first
        try { const raw = sessionStorage.getItem(STORE_KEY); if (raw) mem = new Map(JSON.parse(raw)); } catch (e) {}
        let persistedAt = 0;
        function persist(now, force) {
            if (!force && now - persistedAt < 3000) return;
            persistedAt = now;
            try { sessionStorage.setItem(STORE_KEY, JSON.stringify(Array.from(mem.entries()))); } catch (e) {}
        }

        const keyCache = new WeakMap();   // video -> { src, url, at, key }
        const lastSave = new WeakMap();   // video -> time of its last save
        const decided = new WeakSet();    // videos whose restore has been settled
        const retry = new WeakMap();      // video -> { to, until } when a restore may need one more try

        function idFromUrl(path, search) {
            let m = (path || '').match(/\/(?:reel|videos|watch)\/(\d+)/);
            if (!m) m = (search || '').match(/[?&]v=(\d+)/);
            return m ? 'v:' + m[1] : null;
        }
        function coversScreen(v) {
            const r = v.getBoundingClientRect();
            const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
            const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
            return w * h > 0.5 * innerWidth * innerHeight;
        }
        function linkKey(v) {
            const art = v.closest && v.closest('[role="article"]');
            const a = art && art.querySelector(LINK_SEL);
            if (!a) return null;
            try {
                const u = new URL(a.href, location.href);
                const id = idFromUrl(u.pathname, u.search);
                if (id) return id;
                const s = u.searchParams.get('story_fbid') || u.searchParams.get('id');
                return 'l:' + u.pathname + (s ? '?' + s : '');
            } catch (e) { return null; }
        }
        function srcKey(v) {
            const s = v.currentSrc || v.src || '';
            if (!s || /^blob:/i.test(s)) return null;
            try { return 's:' + new URL(s).pathname; } catch (e) { return null; }
        }
        function keyOf(v) {
            const src = v.currentSrc || v.src || '';
            const now = Date.now();
            const c = keyCache.get(v);
            if (c && c.src === src && c.url === location.href && now - c.at < 5000) return c.key;
            let key = null;
            if (coversScreen(v)) key = idFromUrl(location.pathname, location.search);
            if (!key) key = linkKey(v);
            if (!key) key = srcKey(v);
            keyCache.set(v, { src, url: location.href, at: now, key });
            return key;
        }

        function save(v, force) {
            const t = v.currentTime, d = v.duration;
            if (!isFinite(t) || !isFinite(d) || d <= 0) return;
            const now = Date.now();
            if (!force && now - (lastSave.get(v) || 0) < cfg.saveEveryMs) return;
            lastSave.set(v, now);
            const key = keyOf(v);
            if (!key) return;
            if (t > d - cfg.endMarginSec) { mem.delete(key); return; }          // finished: start over next time
            if (t < cfg.minSaveSec) {
                if (decided.has(v)) mem.delete(key);                              // went back to the start on purpose
                return;
            }
            mem.delete(key);
            mem.set(key, { t, d, at: now });
            while (mem.size > cfg.maxEntries) mem.delete(mem.keys().next().value);
            persist(now, force);
        }

        function restore(v) {
            if (decided.has(v) || !(v.readyState >= 1) || !isFinite(v.duration) || v.duration <= 0) return;
            const key = keyOf(v);
            if (!key) return;
            decided.add(v);
            const e = mem.get(key);
            if (!e) return;
            if (Date.now() - e.at > cfg.maxAgeMs) { mem.delete(key); return; }
            if (Math.abs(e.d - v.duration) > 2) return;
            if (v.currentTime > cfg.minSaveSec) return;
            const to = Math.max(0, Math.min(e.t, v.duration - cfg.endMarginSec - 1));
            try { v.currentTime = to; } catch (err) { return; }
            retry.set(v, { to, until: Date.now() + 3000 });
        }

        // Facebook sometimes seeks back to 0 as it starts playing: put it back once.
        function recheck(v) {
            const r = retry.get(v);
            if (!r) return;
            retry.delete(v);
            if (Date.now() <= r.until && v.currentTime < r.to - 1.5) { try { v.currentTime = r.to; } catch (err) {} }
        }

        function onEvent(e) {
            const v = e && e.target;
            if (!v || v.tagName !== 'VIDEO') return;
            switch (e.type) {
                case 'timeupdate': save(v, false); break;
                case 'pause': save(v, true); break;
                case 'loadstart': decided.delete(v); keyCache.delete(v); retry.delete(v); break;
                case 'loadedmetadata': restore(v); break;
                case 'play': restore(v); break;
                case 'playing': restore(v); recheck(v); break;
            }
        }
        ['timeupdate', 'pause', 'loadstart', 'loadedmetadata', 'play', 'playing']
            .forEach(t => document.addEventListener(t, onEvent, true));

        function saveAll() {
            try { document.querySelectorAll('video').forEach(v => save(v, true)); } catch (e) {}
            persist(Date.now(), true);
        }
        window.addEventListener('pagehide', saveAll, true);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveAll(); }, true);

        window.__pbVideoResumeApi = { onEvent, mem, keyOf, cfg, saveAll };
    } catch (err) {
        try { console.warn('[PureBook] video_resume failed', err); } catch (e) {}
    }
})();

(function () {
    'use strict';
    // Fast forward for videos and reels: tap a video and a small bar with -15 s, +15 s and +30 s appears for a
    // few seconds, with the current time. Double tap (reel_gestures.js) keeps working as it is.
    //  - Only on videos that are at least MIN_DURATION long and fill a good part of the screen.
    //  - Not shown while the reel icons are hidden (hide mode keeps only the eye).
    try {
        if (window.__pbVideoSeek) return;
        window.__pbVideoSeek = true;

        const STEPS = [['\u221215 s', -15], ['+15 s', 15], ['+30 s', 30]];
        const MIN_DURATION = 20, SHOW_MS = 3500, MIN_AREA = 0.3;
        const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

        const activeVideo = () => {
            let best = null, area = 0;
            document.querySelectorAll('video').forEach(v => {
                const r = v.getBoundingClientRect();
                const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
                const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
                if (w * h > area) { area = w * h; best = v; }
            });
            return best;
        };
        const eligible = (v) => {
            if (!v || !isFinite(v.duration) || v.duration < MIN_DURATION) return false;
            const r = v.getBoundingClientRect();
            const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
            const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
            return w * h >= MIN_AREA * innerWidth * innerHeight;
        };
        function seekBy(v, delta) {
            if (!v || !isFinite(v.duration)) return false;
            v.currentTime = Math.max(0, Math.min(v.duration - 0.25, v.currentTime + delta));
            return true;
        }

        let pill = null, label = null, current = null, hideTimer = null;
        const stop = (e) => { if (e && e.stopPropagation) e.stopPropagation(); };
        function build() {
            pill = document.createElement('div');
            pill.id = 'mb-seek';
            pill.style.cssText = 'position:fixed;left:50%;bottom:30%;transform:translateX(-50%);z-index:2147483000;display:none;' +
                'align-items:center;gap:8px;padding:6px 10px;border-radius:20px;background:rgba(0,0,0,.6);color:#fff;font:600 14px sans-serif;';
            label = document.createElement('span');
            label.style.cssText = 'min-width:84px;text-align:center;opacity:.85';
            pill.appendChild(label);
            STEPS.forEach(([text, delta]) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.textContent = text;
                b.style.cssText = 'border:0;border-radius:14px;padding:6px 10px;background:rgba(255,255,255,.18);color:#fff;font:600 14px sans-serif;';
                b.addEventListener('click', (e) => {
                    if (e && e.preventDefault) e.preventDefault();
                    stop(e);
                    if (current && seekBy(current, delta)) refresh(current);
                    arm();
                });
                pill.appendChild(b);
            });
            ['pointerdown', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup']
                .forEach(t => pill.addEventListener(t, stop));
            document.body.appendChild(pill);
        }
        function refresh(v) { label.textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration); }
        function arm() {
            clearTimeout(hideTimer);
            hideTimer = setTimeout(() => { if (pill) pill.style.display = 'none'; }, SHOW_MS);
        }
        function show(v) {
            if (!pill) build();
            current = v;
            refresh(v);
            pill.style.display = 'flex';
            arm();
        }

        const onUI = (t) => !!(t && t.closest && t.closest('button,a,input,[role=button],[role=link],[role=slider],[id^=mb-]'));
        document.addEventListener('touchend', (e) => {
            const root = document.documentElement;
            if (root && root.classList && root.classList.contains('mb-hide-reel-ui')) return;
            if (onUI(e.target)) return;
            const t = e.changedTouches && e.changedTouches[0];
            if (!t) return;
            const v = activeVideo();
            if (!eligible(v)) return;
            const r = v.getBoundingClientRect();
            if (t.clientX < r.left || t.clientX > r.right || t.clientY < r.top || t.clientY > r.bottom) return;
            show(v);
        }, { capture: true, passive: true });

        window.__pbVideoSeek = { seekBy };
    } catch (err) {
        try { console.warn('[PureBook] video_seek failed', err); } catch (e) {}
    }
})();

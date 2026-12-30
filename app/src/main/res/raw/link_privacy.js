(function () {
    'use strict';
    // Link privacy: unwraps Facebook / affiliate redirect wrappers and strips tracking and
    // affiliate (commission) parameters from links in posts, comments, groups and chats, and from
    // links copied to the clipboard by the page ("Copy link").
    // Passes: 1) unwrap redirect wrappers, 2) normalise Shopee app links, 3) strip tracking + affiliate parameters.
    // Short links (bit.ly, shope.ee, vt.tiktok.com...) cannot be expanded from a page (CORS hides
    // the redirect target), so they are only cleaned here; native code resolves them.
    // Keep the host lists and parameter lists in step with LinkResolver.kt.
    try {
        if (window.__pbLinkPrivacy) return;
        window.__pbLinkPrivacy = true;

        const FB_HOST = /(^|\.)(facebook\.com|fb\.com|fb\.me|fb\.watch|messenger\.com|fbcdn\.net|fbsbx\.com)$/i;
        const SHIM_HOST = /^(l|lm)\.facebook\.com$/i;
        const SHOPEE_HOST = /(^|\.)shopee\.[a-z.]+$/i;

        // Redirect wrappers: [host regex, parameter names that carry the real destination, optional path regex].
        const WRAPPERS = [
            [/^(l|lm)\.facebook\.com$/i, ['u']],
            [/^(www\.)?google\.[a-z.]+$/i, ['q', 'url']],
            [SHOPEE_HOST, ['redirect', 'url', 'origin_link']],
            // Shopee's login wall keeps the page you wanted in "next".
            [SHOPEE_HOST, ['next'], /^\/(buyer\/login|verify\/traffic\/error)/i],
            [/(^|\.)lazada\.[a-z.]+$/i, ['url', 'redirect']],
            [/(^|\.)aliexpress\.[a-z.]+$/i, ['dl_target_url', 'url']],
            [/^go\.isclix\.com$/i, ['url']],
            [/(^|\.)accesstrade\.[a-z.]+$/i, ['url']],
            [/^ad\.admitad\.com$/i, ['ulp']],
            [/^click\.linksynergy\.com$/i, ['murl']],
            [/(^|\.)awin1\.com$/i, ['ued']],
            [/^go\.ecotrackings\.com$/i, ['url']],
        ];

        // Short-link hosts (expanded natively, not here).
        const SHORT_HOST = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rb\.gy|cutt\.ly|shorturl\.at|tiny\.cc|s\.id|t\.ly|lnkd\.in|vk\.cc|shope\.ee|shopee\.ee|s\.shopee\.vn|shp\.ee|vn\.shp\.ee|lzd\.co|s\.lazada\.vn|c\.lazada\.vn|vt\.tiktok\.com|vm\.tiktok\.com|s\.tiktok\.com|ti\.ki|s\.click\.aliexpress\.com|a\.aliexpress\.com|amzn\.to|amzn\.asia|a\.co|go\.isclix\.com|fast\.accesstrade\.com\.vn|ad\.admitad\.com|click\.linksynergy\.com|go\.ecotrackings\.com|go\.masoffer\.net|go\.ecomobi\.com|rt\.ecomobi\.com|tracking\.adpia\.vn|click\.adpia\.vn|invol\.co|invl\.io|invl\.me)$/i;

        const SHOP_HOST = /(^|\.)(shopee|lazada|tiki|sendo|tiktok|aliexpress|amazon|shp)\.[a-z.]+$|^(shope\.ee|lzd\.co|amzn\.to|a\.co)$/i;
        const TIKTOK_HOST = /(^|\.)tiktok\.com$/i;
        const AMAZON_HOST = /(^|\.)amazon\.[a-z.]+$/i;

        // Social / ad-click trackers, any site.
        const TRACK_EXACT = new Set([
            'fbclid', 'gclid', 'dclid', 'msclkid', 'mc_eid', 'mc_cid', 'igshid', 'ttclid', 'twclid',
            'yclid', 'wbraid', 'gbraid', '_ga', '_gl', 'mibextid', '__tn__', 'rdid',
            'fb_action_ids', 'fb_action_types', 'fb_source',
        ]);
        const TRACK_PREFIX = ['utm_', '__cft__', '__xts__', 'aff_', 'affiliate', 'pk_', 'mtm_', 'hsa_', 'vero_'];

        // Affiliate / commission parameters, any site.
        const AFF_EXACT = new Set([
            'smtt', 'sp_atk', 'xptdk', 'uls_trackid', 'mmp_pid', 'gads_t_sig', 'sub_aff_id',
            'laz_trackid', 'mkttid', 'exlaz', 'adjust_t', 'adjust_tracker', 'adjust_campaign',
            'af_xp', 'clickid', 'affid',
        ]);
        const AFF_REGEX = /^sub_id\d*$/;

        // Only on shopping hosts: functional on other sites.
        const SHOP_EXACT = new Set(['spm', 'scm', 'algo_pvid', 'algo_exp_id', 'pdp_ext_f', 'pdp_npi',
            'sk', 'terminal_id', 'afsmartredirect', 'gatewayadapt', 'browser_id',
            // Shopee
            'exp_group', 'from_source', 'publish_id', 'ev_code', 'deep_and_web', 'extraparams',
            // Lazada
            'clicktrackinfo', 'trafficfrom', 'dsource', 'laz_share_info', 'sourcetype', 'abbucket',
            'abtest', 'acm', 'utparam', 'urlflag', 'lzd_rec_event_src', 'pvid', 'offer_id']);
        const SHOP_PREFIX = ['af_'];
        const TIKTOK_EXACT = new Set(['_t', '_r', '_d', 'is_from_webapp', 'sender_device', 'sender_web_id',
            'is_copy_url', 'u_code', 'tt_from', 'refer', 'enter_from', 'social_share_type',
            'sec_user_id', 'timestamp', 'checksum', 'embed_source', 'link_reflow_popup_iteration_sharer']);
        const TIKTOK_PREFIX = ['share_'];
        const AMAZON_EXACT = new Set(['tag', 'linkcode', 'linkid', 'ref_', 'ref', 'qid', 'sr', 'crid',
            'sprefix', 'content-id', 'creative', 'creativeasin', 'camp']);
        const AMAZON_PREFIX = ['pd_rd_', 'pf_rd_'];

        // Facebook's own tracking parameters, only on Facebook hosts (the page itself ignores them).
        const FB_EXACT = new Set(['eav', 'paipv', 'refid', 'notif_id', 'notif_t', 'ref_notif_type', 'sfnsn']);

        const startsWithAny = (s, list) => list.some(p => s.startsWith(p));

        function isTrackingParam(name, host) {
            const n = name.toLowerCase();
            if (TRACK_EXACT.has(n) || startsWithAny(n, TRACK_PREFIX)) return true;
            if (AFF_EXACT.has(n) || AFF_REGEX.test(n)) return true;
            if (FB_EXACT.has(n) && FB_HOST.test(host)) return true;
            if (SHOP_HOST.test(host)) {
                if (SHOP_EXACT.has(n) || startsWithAny(n, SHOP_PREFIX)) return true;
                if (TIKTOK_HOST.test(host) && (TIKTOK_EXACT.has(n) || startsWithAny(n, TIKTOK_PREFIX))) return true;
                if (AMAZON_HOST.test(host) && (AMAZON_EXACT.has(n) || startsWithAny(n, AMAZON_PREFIX))) return true;
            }
            return false;
        }

        function parse(u) {
            try { return new URL(u, location.href); } catch (e) { return null; }
        }

        // Pass 1: peel redirect wrappers (up to 4 nested).
        function unwrap(u) {
            for (let i = 0; i < 4; i++) {
                const url = parse(u);
                if (!url || !/^https?:$/.test(url.protocol)) return u;
                let next = null;
                for (const [hostRe, names, pathRe] of WRAPPERS) {
                    if (!hostRe.test(url.hostname)) continue;
                    if (pathRe && !pathRe.test(url.pathname)) continue;
                    for (const name of names) {
                        let v = url.searchParams.get(name);
                        if (!v) continue;
                        if (!/^https?:\/\//i.test(v)) {
                            try { v = decodeURIComponent(v); } catch (e) {}
                        }
                        if (/^https?:\/\//i.test(v)) { next = v; break; }
                    }
                    if (next) break;
                }
                if (!next) return url.href;
                u = next;
            }
            return u;
        }

        // Pass 2: Shopee's app links (/universal-link/..., /opaanlp/shop/item) open the app or a login
        // wall; the plain /product/shop/item page is the real link.
        function normalizeShopee(u) {
            const url = parse(u);
            if (!url || !/^https?:$/.test(url.protocol) || !SHOPEE_HOST.test(url.hostname)) return u;
            const op = url.pathname.match(/^\/(?:universal-link\/)?opaanlp\/(\d+)\/(\d+)\/?$/i);
            if (op) {
                url.pathname = '/product/' + op[1] + '/' + op[2];
                return url.href;
            }
            if (/^\/universal-link\//i.test(url.pathname)) {
                url.pathname = url.pathname.replace(/^\/universal-link/i, '');
                return url.href;
            }
            return u;
        }

        // Pass 3: drop tracking and affiliate parameters, keep every other byte of the query.
        function strip(u) {
            const url = parse(u);
            if (!url || !/^https?:$/.test(url.protocol) || !url.search) return u;
            const host = url.hostname.toLowerCase();
            const parts = url.search.slice(1).split('&');
            const kept = parts.filter(part => {
                if (!part) return false;
                let name = part.split('=')[0];
                try { name = decodeURIComponent(name.replace(/\+/g, ' ')); } catch (e) {}
                return !isTrackingParam(name, host);
            });
            if (kept.length === parts.length) return u;
            url.search = kept.length ? '?' + kept.join('&') : '';
            return url.href;
        }

        function clean(u) { return strip(normalizeShopee(unwrap(u))); }
        function isShort(u) {
            const url = parse(u);
            if (!url) return false;
            return SHORT_HOST.test(url.hostname) || (TIKTOK_HOST.test(url.hostname) && /^\/t\//.test(url.pathname));
        }
        function shouldHandle(href) {
            const url = parse(href);
            if (!url || !/^https?:$/.test(url.protocol)) return false;
            return SHIM_HOST.test(url.hostname) || !FB_HOST.test(url.hostname);
        }

        // Every http(s) link inside a piece of text, with trailing punctuation left alone.
        function cleanText(text) {
            return text.replace(/https?:\/\/[^\s<>"']+/gi, m => {
                const trail = (m.match(/[),.;!?]+$/) || [''])[0];
                const core = trail ? m.slice(0, -trail.length) : m;
                return clean(core) + trail;
            });
        }

        window.__pbCleanUrl = clean;
        window.__pbIsShortUrl = isShort;
        window.__pbCleanText = cleanText;

        // "Copy link" / share buttons in the page write the link with tracking parameters to the
        // clipboard; clean what they write.
        try {
            const clip = typeof navigator !== 'undefined' && navigator.clipboard;
            if (clip && typeof clip.writeText === 'function') {
                const origWrite = clip.writeText.bind(clip);
                clip.writeText = function (text) {
                    let out = text;
                    try { if (typeof text === 'string') out = cleanText(text); } catch (e) {}
                    return origWrite(out);
                };
            }
        } catch (e) {}

        // Text copied by selection or by the page's own copy button (hidden textarea + execCommand):
        // when it holds links, put the cleaned text on the clipboard instead.
        document.addEventListener('copy', function (e) {
            try {
                let text = '';
                const ae = document.activeElement;
                if (ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT') &&
                    typeof ae.selectionStart === 'number' && ae.selectionEnd > ae.selectionStart) {
                    text = String(ae.value).slice(ae.selectionStart, ae.selectionEnd);
                } else if (window.getSelection) {
                    text = String(window.getSelection() || '');
                }
                if (!text || !/https?:\/\//i.test(text) || !e.clipboardData) return;
                const cleaned = cleanText(text);
                if (cleaned === text) return;
                e.clipboardData.setData('text/plain', cleaned);
                e.preventDefault();
            } catch (err) {}
        }, true);

        // Links to Facebook itself (the post's time stamp, "copy link address" on a long press) carry
        // tracking parameters in the href. Clean them just before the press can become a tap or a long
        // press; the page does not use them.
        function cleanFacebookAnchor(e) {
            const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            if (!a) return;
            const url = parse(a.href);
            if (!url || !FB_HOST.test(url.hostname) || SHIM_HOST.test(url.hostname)) return;
            const cleaned = strip(a.href);
            if (cleaned !== a.href) a.href = cleaned;
        }
        ['touchstart', 'mousedown', 'contextmenu'].forEach(function (type) {
            document.addEventListener(type, cleanFacebookAnchor, { capture: true, passive: true });
        });

        function processAnchor(a) {
            if (a.dataset.pbClean === '1') return;
            const href = a.href;
            if (!href || !shouldHandle(href)) { a.dataset.pbClean = '1'; return; }
            const cleaned = clean(href);
            if (cleaned !== href) {
                // Show the clean link when the visible text is the raw link itself.
                if (a.children.length === 0 && (a.textContent || '').trim() === href) a.textContent = cleaned;
                a.href = cleaned;
            }
            if (isShort(cleaned)) a.dataset.pbShort = '1';
            a.dataset.pbClean = '1';
        }

        function scan(root) {
            if (root.nodeType !== 1) return;
            if (root.tagName === 'A') processAnchor(root);
            root.querySelectorAll('a[href]:not([data-pb-clean])').forEach(processAnchor);
        }

        // Facebook swaps the href for its l.facebook.com shim on touch/mouse down, after our scan,
        // so the final cleaning happens on click, before Facebook's own handlers.
        document.addEventListener('click', function (e) {
            if (e.defaultPrevented) return;
            const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
            if (!a || !shouldHandle(a.href)) return;
            const cleaned = clean(a.href);
            if (cleaned === a.href && !SHIM_HOST.test(parse(a.href).hostname)) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            window.location.assign(cleaned);
        }, true);

        scan(document.body);
        let pending = [];
        let scheduled = false;
        new MutationObserver(mutations => {
            for (const m of mutations) for (const n of m.addedNodes) if (n.nodeType === 1) pending.push(n);
            if (scheduled || !pending.length) return;
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                const batch = pending;
                pending = [];
                batch.forEach(scan);
            });
        }).observe(document.body, { childList: true, subtree: true });
    } catch (err) {
        try { console.warn('[PureBook] link_privacy failed', err); } catch (e) {}
    }
})();

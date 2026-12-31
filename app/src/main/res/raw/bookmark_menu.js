(function () {
  if (window.__pbBookmarkMenu) return;
  window.__pbBookmarkMenu = true;

  var vi = /^vi/i.test(document.documentElement.lang || navigator.language || '');
  var T = vi
    ? {
      label: 'Lưu vào PureBook',
      noLink: 'Không tìm thấy link của bài viết',
      noLinkDebug: 'Không tìm thấy link. Đã sao chép thông tin gỡ lỗi, hãy dán gửi cho nhà phát triển',
      temp: 'Lưu tạm: chưa tìm được link bài. Đã sao chép thông tin gỡ lỗi, hãy dán gửi cho nhà phát triển',
      tempNoCopy: 'Lưu tạm: chưa tìm được link bài, bookmark này sẽ mở về trang chủ',
      opening: 'Đang mở bài để lấy link…',
      savedExact: 'Đã lưu vào PureBook (link bài chính xác)',
      fail: 'Không lưu được bookmark',
      sheetTitle: 'Lưu vào PureBook',
      folder: 'Thư mục',
      unfiled: 'Chưa phân loại',
      newFolder: 'Hoặc tạo thư mục mới…',
      tags: 'Thẻ',
      newTags: 'Thẻ mới, cách nhau bằng dấu phẩy…',
      save: 'Lưu',
      cancel: 'Hủy',
      ask: 'Luôn hỏi khi lưu'
    }
    : {
      label: 'Save to PureBook',
      noLink: 'Could not find the post link',
      noLinkDebug: 'Could not find the post link. Debug info copied, paste it to the developer',
      temp: 'Saved without a post link. Debug info copied, paste it to the developer',
      tempNoCopy: 'Saved without a post link: this bookmark will open the home page',
      opening: 'Opening the post to get its link…',
      savedExact: 'Saved to PureBook with the exact post link',
      fail: 'Could not save the bookmark',
      sheetTitle: 'Save to PureBook',
      folder: 'Folder',
      unfiled: 'Unfiled',
      newFolder: 'Or create a new folder…',
      tags: 'Tags',
      newTags: 'New tags, separated by commas…',
      save: 'Save',
      cancel: 'Cancel',
      ask: 'Always ask when saving'
    };

  var POST_SELECTOR = 'div[role="article"]';
  var POST_FALLBACK = 'div[data-tracking-duration-id]';
  var TEXT_SELECTORS = ['[data-ad-preview="message"]', '.userContent', '.story_body_container', '.native-text'];
  var PAGE_MARKERS = ['/posts/', 'permalink', 'story_fbid', '/videos/', '/reel/', '/watch', '/share/'];
  // set= is left out on purpose: on a photo address it names the gallery the photo sits in, so the bookmark
  // would open the gallery instead of the post.
  var KEEP_PARAMS = ['story_fbid', 'id', 'fbid', 'v', 'multi_permalinks'];
  var SAVE_LABELS = [
    'save post', 'unsave post', 'lưu bài viết', 'bỏ lưu bài viết',
    'save video', 'unsave video', 'lưu video', 'bỏ lưu video',
    'save reel', 'unsave reel', 'lưu thước phim', 'bỏ lưu thước phim',
    'save link', 'unsave link', 'lưu liên kết', 'bỏ lưu liên kết'
  ];
  var REPORT_LABELS = ['report post', 'báo cáo bài viết'];
  var COPY_LABELS = ['copy link', 'copy link to post', 'sao chép liên kết', 'sao chép liên kết bài viết', 'sao chép link'];
  var WAIT_MS = 10000;

  // A link that points at one post (not a profile or a group page).
  var STRONG_HREF = /\/(?:posts|permalink|videos|reels?|watch|share\/[pvr])(?:\/|\?|$)|story_fbid|story\.php|permalink\.php|pfbid/;
  var PHOTO_HREF = /\/photos?(?:\/|\.php|\?)|[?&]fbid=/;
  var FULL_URL = /https?:\/\/(?:m|www|web|mbasic|touch)\.facebook\.com\/[^\s"'<>\\]+/g;
  var SKIP_ATTRS = { 'class': 1, style: 1, d: 1, viewbox: 1, src: 1, srcset: 1, alt: 1, role: 1, dir: 1, lang: 1, width: 1, height: 1, fill: 1 };

  var lastPost = null;
  var lastMenu = null;
  var lastTextLen = 0;
  var navTrace = '';
  var navLabel = '';
  var lastAt = 0;
  var lastDump = 0;


  // What the app already has, so the save sheet can offer it (the app answers a bookmarkMeta call).
  var meta = { folders: [], tags: [] };
  var metaAt = 0;

  window.__pbMeta = function (m) {
    if (m && typeof m === 'object') meta = { folders: m.folders || [], tags: m.tags || [] };
  };

  function requestMeta() {
    if (Date.now() - metaAt < 1500) return;
    metaAt = Date.now();
    if (window.FaceboostPage && window.FaceboostPage.postMessage) {
      window.FaceboostPage.postMessage(JSON.stringify({ call: 'bookmarkMeta' }));
    }
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key) || '';
      localStorage.setItem(key, value);
    } catch (e) {}
    return '';
  }

  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text) e.textContent = text;
    return e;
  }

  function chipCss(on) {
    return 'margin:4px 6px 4px 0;padding:7px 12px;border-radius:16px;font:13px sans-serif;color:#fff;border:1px solid ' +
      (on ? '#2374e1' : '#4a4c4f') + ';background:' + (on ? '#2374e1' : 'transparent');
  }

  function field(placeholder) {
    var i = el('input', 'width:100%;box-sizing:border-box;margin:6px 0;padding:10px;border-radius:8px;border:1px solid #4a4c4f;' +
      'background:#18191a;color:#e4e6eb;font:14px sans-serif');
    i.type = 'text';
    i.placeholder = placeholder;
    ['keydown', 'keyup', 'keypress'].forEach(function (n) {
      i.addEventListener(n, function (e) { e.stopPropagation(); });
    });
    return i;
  }

  function parseTags(raw) {
    return raw.split(/[,;\n]/).map(function (t) {
      return t.replace(/^#+/, '').trim().replace(/\s+/g, '-').slice(0, 32);
    }).filter(Boolean);
  }

  function remember(list, name) {
    if (name && list.indexOf(name) === -1) list.push(name);
  }

  function commit(info, folder, tags) {
    info.folder = folder;
    info.tags = tags;
    remember(meta.folders, folder);
    tags.forEach(function (t) { remember(meta.tags, t); });
    if (!send(info)) toast(T.fail);
  }

  // Bottom sheet: pick a folder and tags that exist, or type new ones, then save.
  function ask(info, done, cancelled) {
    var folder = store('pb_last_folder');
    var picked = {};
    var overlay = el('div', 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483646;background:rgba(0,0,0,.55)');
    var sheet = el('div', 'position:absolute;left:0;right:0;bottom:0;max-height:85vh;overflow:auto;box-sizing:border-box;' +
      'padding:16px 16px 22px;border-radius:16px 16px 0 0;background:#242526;color:#e4e6eb;font:14px/1.4 sans-serif');
    var close = function () { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); };
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    sheet.addEventListener('click', function (e) { e.stopPropagation(); });

    sheet.appendChild(el('div', 'font-size:17px;font-weight:700;margin-bottom:10px', T.sheetTitle));
    sheet.appendChild(el('div', 'font-weight:600;margin:6px 0 2px', T.folder));
    var folders = [''].concat(meta.folders);
    remember(folders, folder);
    var folderChips = folders.map(function (name) {
      var b = el('button', '', name || T.unfiled);
      b.type = 'button';
      b.addEventListener('click', function () { folder = name; paintFolders(); });
      sheet.appendChild(b);
      return { b: b, name: name };
    });
    function paintFolders() {
      folderChips.forEach(function (c) { c.b.style.cssText = chipCss(c.name === folder); });
    }
    paintFolders();
    var newFolder = field(T.newFolder);
    sheet.appendChild(newFolder);

    sheet.appendChild(el('div', 'font-weight:600;margin:10px 0 2px', T.tags));
    meta.tags.forEach(function (name) {
      var b = el('button', '', '#' + name);
      b.type = 'button';
      b.style.cssText = chipCss(false);
      b.addEventListener('click', function () {
        picked[name] = !picked[name];
        b.style.cssText = chipCss(!!picked[name]);
      });
      sheet.appendChild(b);
    });
    var newTags = field(T.newTags);
    sheet.appendChild(newTags);

    var askBox = el('input');
    askBox.type = 'checkbox';
    askBox.checked = true;
    var askRow = el('label', 'display:flex;align-items:center;gap:8px;margin:10px 0');
    askRow.appendChild(askBox);
    askRow.appendChild(el('span', '', T.ask));
    sheet.appendChild(askRow);

    var row = el('div', 'display:flex;gap:10px;justify-content:flex-end');
    var cancel = el('button', 'padding:10px 18px;border-radius:8px;border:0;background:#3a3b3c;color:#e4e6eb;font:600 14px sans-serif', T.cancel);
    var save = el('button', 'padding:10px 22px;border-radius:8px;border:0;background:#2374e1;color:#fff;font:600 14px sans-serif', T.save);
    cancel.type = 'button';
    save.type = 'button';
    cancel.addEventListener('click', function () {
      close();
      if (cancelled) cancelled();
    });
    save.addEventListener('click', function () {
      var chosen = newFolder.value.trim() || folder;
      var tags = Object.keys(picked).filter(function (t) { return picked[t]; });
      parseTags(newTags.value).forEach(function (t) { remember(tags, t); });
      store('pb_last_folder', chosen);
      store('pb_ask', askBox.checked ? '1' : '0');
      close();
      commit(info, chosen, tags);
      if (done) done();
    });
    row.appendChild(cancel);
    row.appendChild(save);
    sheet.appendChild(row);
    overlay.appendChild(sheet);
    document.body.appendChild(overlay);
  }

  function norm(s) { return (s || '').trim().toLowerCase(); }

  // A node inside a post that is shared inside this post belongs to the shared one, not to this post.
  function nested(el, post) {
    var a = el.closest(POST_SELECTOR);
    return !!a && a !== post && post.contains(a);
  }

  function cleanUrl(href) {
    try {
      var u = new URL(href, location.origin);
      var keep = new URLSearchParams();
      KEEP_PARAMS.forEach(function (k) {
        if (u.searchParams.has(k)) keep.set(k, u.searchParams.get(k));
      });
      u.search = keep.toString();
      u.hash = '';
      return u.href;
    } catch (e) {
      return '';
    }
  }

  function normText(raw) {
    return String(raw).replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/\\u0025/g, '%').replace(/&amp;/g, '&');
  }

  // 1. Links in the post that point at the post itself.
  function anchorLink(post, pattern) {
    var nodes = post.querySelectorAll('a[href]');
    for (var i = 0; i < nodes.length; i++) {
      if (nested(nodes[i], post)) continue;
      var href = nodes[i].getAttribute('href');
      if (href && href.charAt(0) !== '#' && pattern.test(href)) {
        var clean = cleanUrl(href);
        if (clean) return clean;
      }
    }
    return '';
  }

  // A photo link carries the post it belongs to in set=pcb.<post id> (or gm.<post id> in a group).
  function photoToPost(href) {
    var m = String(href).match(/[?&]set=(?:pcb|gm)\.(\d{8,22})/);
    if (!m) return '';
    var g = location.pathname.match(/\/groups\/(\d{5,})/);
    return g ? 'https://www.facebook.com/groups/' + g[1] + '/permalink/' + m[1] + '/' : 'https://www.facebook.com/' + m[1];
  }

  function photoPostLink(post) {
    var nodes = post.querySelectorAll('a[href]');
    for (var i = 0; i < nodes.length; i++) {
      if (nested(nodes[i], post)) continue;
      var found = photoToPost(nodes[i].getAttribute('href') || '');
      if (found) return found;
    }
    return '';
  }

  // 2. Facebook's mobile site keeps ids and sometimes whole links in data-* attributes of the post.
  function urlFromText(raw) {
    var found = normText(raw).match(FULL_URL);
    if (!found) return '';
    for (var i = 0; i < found.length; i++) {
      if (STRONG_HREF.test(found[i])) {
        var clean = cleanUrl(found[i]);
        if (clean) return clean;
      }
    }
    return '';
  }

  function grabIds(raw, acc) {
    var s = normText(raw);
    var m;
    if (!acc.postId && (m = s.match(/top_level_post_id["'=:\s\\]+(\d{8,})/))) acc.postId = m[1];
    if (!acc.postId && (m = s.match(/mf_story_key["'=:\s\\]+(\d{8,})/))) acc.postId = m[1];
    if (!acc.postId && (m = s.match(/["']post_id["']\s*:\s*["']?(\d{8,})/))) acc.postId = m[1];
    if (!acc.storyFbid && (m = s.match(/story_fbid[=:"'\s\\]+((?:pfbid)?[0-9A-Za-z]{8,})/))) acc.storyFbid = m[1];
    if (!acc.owner && (m = s.match(/content_owner_id_new["'=:\s\\]+(\d{5,})/))) acc.owner = m[1];
    if (!acc.group && (m = s.match(/group_id["'=:\s\\]+(\d{5,})/))) acc.group = m[1];
  }

  function urlFromIds(a) {
    if (a.storyFbid && a.owner) return 'https://www.facebook.com/permalink.php?story_fbid=' + a.storyFbid + '&id=' + a.owner;
    if (a.postId && a.group) return 'https://www.facebook.com/groups/' + a.group + '/permalink/' + a.postId + '/';
    if (a.postId && a.owner) return 'https://www.facebook.com/' + a.owner + '/posts/' + a.postId;
    if (a.postId) return 'https://www.facebook.com/' + a.postId;
    return '';
  }

  function attributeLink(post) {
    var acc = {};
    var els = [post];
    var all = post.querySelectorAll('*');
    for (var i = 0; i < all.length && i < 800; i++) els.push(all[i]);
    var parent = post.parentElement;
    if (parent && parent.children.length <= 3) els.push(parent);
    for (var j = 0; j < els.length; j++) {
      var el = els[j];
      if (el !== post && el !== parent && nested(el, post)) continue;
      var attrs = el.attributes;
      for (var k = 0; k < attrs.length; k++) {
        if (SKIP_ATTRS[attrs[k].name.toLowerCase()]) continue;
        var v = attrs[k].value;
        if (!v || v.length < 8 || v.length > 6000) continue;
        var u = urlFromText(v);
        if (u) return u;
        grabIds(v, acc);
      }
    }
    return urlFromIds(acc);
  }

  // 3. React keeps the story on the post's element (same idea as the Bookmark Pro userscript).
  function fiberLink(post) {
    var el = post;
    for (var up = 0; up < 3 && el; up++, el = el.parentElement) {
      var key = null;
      var names = Object.keys(el);
      for (var n = 0; n < names.length; n++) {
        if (names[n].indexOf('__reactFiber') === 0 || names[n].indexOf('__reactInternalInstance') === 0) {
          key = names[n];
          break;
        }
      }
      if (!key) continue;
      var fiber = el[key];
      for (var d = 0; d < 25 && fiber; d++) {
        var props = fiber.memoizedProps || fiber.pendingProps;
        var story = props && (props.story || props.node || props.feedUnit);
        if (story && typeof story === 'object') {
          var url = story.wwwURL || story.url || story.permalink_url || story.permalinkUrl;
          if (typeof url === 'string' && url.indexOf('facebook.com') !== -1) return cleanUrl(url);
        }
        fiber = fiber['return'];
      }
    }
    return '';
  }


  // 4. React props: the "..." button sits inside the story's component tree, so walk the fibers up from it and
  // look through their props (bounded) for the post's link or ids.
  var URL_KEYS = { permalink_url: 1, permalinkurl: 1, wwwurl: 1, post_url: 1, posturl: 1, shareable_url: 1, share_url: 1, url: 1, uri: 1, href: 1, permalink: 1 };
  var ID_KEYS = { post_id: 'postId', top_level_post_id: 'postId', story_fbid: 'storyFbid', owner_id: 'owner', content_owner_id_new: 'owner', group_id: 'group' };

  function scanProps(root, acc) {
    var seen = [];
    var queue = [[root, 0]];
    var budget = 400;
    while (queue.length && budget-- > 0) {
      var item = queue.shift();
      var obj = item[0];
      if (!obj || typeof obj !== 'object' || seen.indexOf(obj) !== -1 || obj.nodeType || obj.$$typeof) continue;
      seen.push(obj);
      var keys;
      try { keys = Object.keys(obj); } catch (e) { continue; }
      for (var i = 0; i < keys.length && i < 60; i++) {
        var key = keys[i];
        var val;
        try { val = obj[key]; } catch (e) { continue; }
        var low = key.toLowerCase();
        if (typeof val === 'string') {
          if (val.length > 2000) continue;
          if (URL_KEYS[low]) {
            // A link component often keeps its target in props (href), with no href on the element itself.
            var abs = /^https?:\/\//.test(val) ? val : (val.charAt(0) === '/' && val.charAt(1) !== '/' ? location.origin + val : '');
            if (abs && abs.indexOf('facebook.com') !== -1 && STRONG_HREF.test(abs)) return cleanUrl(abs);
          }
          var u = val.indexOf('facebook.com') !== -1 ? urlFromText(val) : '';
          if (u) return u;
          if (ID_KEYS[low] && /^(?:pfbid)?[0-9A-Za-z]{5,}$/.test(val) && !acc[ID_KEYS[low]]) acc[ID_KEYS[low]] = val;
        } else if (typeof val === 'number' && ID_KEYS[low] && !acc[ID_KEYS[low]]) {
          acc[ID_KEYS[low]] = String(val);
        } else if (val && typeof val === 'object' && item[1] < 4) {
          queue.push([val, item[1] + 1]);
        }
      }
    }
    return '';
  }

  function deepFiberLink(start) {
    var acc = {};
    var el = start;
    for (var up = 0; up < 8 && el; up++, el = el.parentElement) {
      var key = null;
      var names = Object.keys(el);
      for (var n = 0; n < names.length; n++) {
        if (names[n].indexOf('__reactFiber') === 0 || names[n].indexOf('__reactInternalInstance') === 0) { key = names[n]; break; }
      }
      if (!key) continue;
      var fiber = el[key];
      for (var d = 0; d < 80 && fiber; d++, fiber = fiber['return']) {
        var props = fiber.memoizedProps || fiber.pendingProps;
        if (!props || typeof props !== 'object') continue;
        var found = scanProps(props, acc);
        if (found) return found;
        var fromIds = urlFromIds(acc);
        if (fromIds && (acc.storyFbid || (acc.postId && (acc.owner || acc.group)))) return fromIds;
      }
      break;
    }
    return urlFromIds(acc);
  }

  // The post's own time link ("22 phút", "20 giờ", "Hôm qua lúc 9:00"): the most exact address of the post, in any group, page or profile.
  var TIME_FULL = /^(?:\d+\s*(?:giây|phút|giờ|ngày|tuần|tháng|năm|s|m|h|d|w|y|secs?|mins?|hrs?|hours?|days?|weeks?)|hôm qua(?: lúc .*)?|vừa xong|yesterday(?: at .*)?|just now|(?:thứ [^\s]+|chủ nhật)(?: lúc .*)?|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?: at .*)?|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* \d{1,2}(?:, \d{4})?(?: at .*)?|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?: \d{4})?(?: at .*)?|\d{1,2} tháng \d{1,2}(?:, \d{4})?(?: lúc .*)?)$/i;

  function timeNodeIn(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var n;
    var seen = 0;
    while ((n = walker.nextNode()) && seen++ < 3000) {
      var s = cleanLabel((n.nodeValue || '').replace(/\s*[\u00b7\u2022].*$/, ''));
      if (s && s.length < 40 && TIME_FULL.test(s)) return n.parentElement;
    }
    return null;
  }

  // A time box: the smallest box whose own text is a time, or one that ends with a time because the author's
  // name sits in the same box ("J2TEAM Community 22 phút"). Measured on m.facebook.com: the header keeps the
  // name and the time in boxes of their own, so matching only whole text nodes missed the time entirely.
  var TIME_TAIL = /(?:\d+\s*(?:giây|phút|giờ|ngày|tuần|tháng|năm|secs?|mins?|hrs?|hours?|days?|weeks?|s|m|h|d|w|y)|hôm qua(?: lúc .*)?|vừa xong|yesterday(?: at .*)?|just now)$/i;

  // Facebook wraps names and times in invisible direction and joining marks: the header of one post reads
  // "\u200eNguy\u1ec5n Trung\u200c\u200e\u200c\u200e12 ph\u00fat\u200e". They make a time look like part of a name and stop any
  // comparison, so they are removed from every label before it is read.
  var INVISIBLE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff\u00ad]/g;

  function cleanLabel(text) {
    return String(text || '').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  }

  function timeScore(text) {
    var txt = cleanLabel(text);
    if (!txt || txt.length > 60) return -1;
    if (TIME_FULL.test(txt)) return 0;
    if (TIME_TAIL.test(txt)) return 1;
    return -1;
  }

  // The box that is most likely the post's time, and the thing to press to open the post from it.
  function timeTargetIn(root) {
    var all = null;
    try { all = root.querySelectorAll('*'); } catch (e) { return null; }
    if (!all) return null;
    var best = null;
    var bestScore = 9;
    var bestLen = 1e6;
    for (var i = 0; i < all.length && i < 800; i++) {
      var txt = (all[i].textContent || '').replace(/\s+/g, ' ').trim();
      var score = timeScore(txt);
      if (score < 0) continue;
      // A box holding only the time wins over one holding the name and the time; on a tie the deeper box.
      if (score < bestScore || (score === bestScore && txt.length <= bestLen)) {
        best = all[i];
        bestScore = score;
        bestLen = txt.length;
      }
    }
    if (!best) return null;
    var label = cleanLabel(best.textContent);
    // The time's own box is what a finger lands on, and a press there bubbles to whatever opens the post.
    // Only a real link around it is preferred: nearby role=link and focusable boxes are the author's name.
    var press = best;
    try { press = best.closest('a[href]') || best; } catch (e) {}
    return { el: press, text: label.slice(0, 40) };
  }

  function linkFromTimeElement(t) {
    var a = t.closest('a[href]');
    if (a) {
      var href = a.getAttribute('href');
      if (href && href.charAt(0) !== '#') {
        var clean = cleanUrl(href);
        if (clean) return clean;
      }
    }
    var viaProps = '';
    try { viaProps = deepFiberLink(t); } catch (e) {}
    if (viaProps) return viaProps;
    var acc = {};
    var el = t;
    for (var i = 0; i < 5 && el; i++, el = el.parentElement) {
      var attrs = el.attributes;
      for (var k = 0; attrs && k < attrs.length; k++) {
        var v = attrs[k].value;
        if (SKIP_ATTRS[attrs[k].name.toLowerCase()] || !v || v.length < 8 || v.length > 6000) continue;
        var u = urlFromText(v);
        if (u) return u;
        grabIds(v, acc);
      }
    }
    return urlFromIds(acc);
  }

  // The nearest ancestor of the tapped "..." button that holds a time: that is the post's header.
  function headerOf(start) {
    var el = start;
    for (var up = 0; up < 16 && el && el !== document.body; up++, el = el.parentElement) {
      if (el.querySelectorAll(POST_SELECTOR).length > 1) break;
      var t = timeNodeIn(el);
      if (t) return { box: el, time: t };
    }
    return null;
  }

  function timeElementLink(start) {
    var h = headerOf(start);
    return h ? linkFromTimeElement(h.time) : '';
  }

  var TIME_TEXT = /^(?:\d+\s*(?:giây|phút|giờ|ngày|tuần|tháng|năm|s|m|h|d|w|y|min|mins|hr|hrs|sec|secs|hour|hours|day|days|week|weeks)\b|hôm qua|vừa xong|yesterday|just now|now)/i;
  var lastTap = null;

  // Mobile layouts put the header (name, time, "...") outside the article node: climb from the tapped element.
  function climbLink(start) {
    var el = start;
    for (var up = 0; up < 14 && el && el !== document.body; up++, el = el.parentElement) {
      if (el.querySelectorAll(POST_SELECTOR).length > 1) break;
      var found = '';
      try { found = anchorLink(el, STRONG_HREF); } catch (e) {}
      if (found) return found;
      try { found = timeLink(el); } catch (e) {}
      if (found) return found;
      var acc = {};
      var attrs = el.attributes;
      for (var k = 0; k < attrs.length; k++) {
        var v = attrs[k].value;
        if (!SKIP_ATTRS[attrs[k].name.toLowerCase()] && v && v.length > 8 && v.length < 6000) {
          found = urlFromText(v);
          if (found) return found;
          grabIds(v, acc);
        }
      }
      found = urlFromIds(acc);
      if (found) return found;
    }
    return '';
  }

  // The "1 giờ" / "Yesterday" link under the author's name is the post's own link.
  function timeLink(root) {
    var nodes = root.querySelectorAll('a[href]');
    for (var i = 0; i < nodes.length; i++) {
      var a = nodes[i];
      var label = (a.innerText || a.textContent || '').trim();
      var href = a.getAttribute('href') || '';
      var timed = TIME_TEXT.test(label) || !!a.querySelector('abbr, time') || TIME_TEXT.test(a.getAttribute('aria-label') || '');
      if (timed && href.length > 1 && href.charAt(0) !== '#') {
        var clean = cleanUrl(href);
        if (clean) return clean;
      }
    }
    return '';
  }

  function hashOf(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // Last resort: keep the post by its author's page link plus its text, so nothing is lost.
  function profileFallback(post, who, text) {
    var nodes = post.querySelectorAll('h2 a[href], h3 a[href], h4 a[href], strong a[href]');
    var scope = lastTap ? lastTap.closest('[role="article"], div') : null;
    if (!nodes.length && scope) nodes = scope.parentElement ? scope.parentElement.querySelectorAll('h2 a[href], h3 a[href], h4 a[href], strong a[href]') : nodes;
    for (var i = 0; i < nodes.length; i++) {
      var href = nodes[i].getAttribute('href') || '';
      if (href.length < 2 || href.charAt(0) === '#') continue;
      var clean = cleanUrl(href);
      if (!clean) continue;
      var key = hashOf(text + '|' + who.author + '|' + Date.now());
      return clean + (clean.indexOf('?') === -1 ? '?' : '&') + 'pb_post=' + key;
    }
    // No author link either: the page you are on, made unique for this post.
    var page = cleanUrl(location.href);
    if (!page) return '';
    return page + (page.indexOf('?') === -1 ? '?' : '&') + 'pb_post=' + hashOf(text + '|' + Date.now());
  }

  // ---- Opening the post to read its address --------------------------------------------------------
  // A post on m.facebook.com carries no link anywhere in the page (measured: 0 anchors, no ids, and the
  // page's own data holds no post at all). The one thing that knows the address is Facebook: opening the
  // post puts it in the address bar. So the post's time is pressed, the bookmark is put aside, and the page
  // that follows saves it with the address it landed on.

  var PENDING = 'pb_pending_post';

  function pendingWrite(o) {
    try { localStorage.setItem(PENDING, JSON.stringify(o)); return true; } catch (e) { return false; }
  }

  function pendingPeek() {
    try {
      var raw = localStorage.getItem(PENDING);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return o && o.info ? o : null;
    } catch (e) { return null; }
  }

  function pendingClear() {
    try { localStorage.removeItem(PENDING); } catch (e) {}
  }

  // An address that names one post, so the page showing it is that post's page.
  function postUrlLike(href) {
    var here = String(href || '');
    if (!here) return false;
    for (var i = 0; i < PAGE_MARKERS.length; i++) {
      if (here.indexOf(PAGE_MARKERS[i]) !== -1) return true;
    }
    return false;
  }

  // On a page that shows one post, the page's own address is that post's link.
  function pageIsPost() {
    var here = (location.pathname || '') + (location.search || '');
    if (!here) here = location.href || '';
    return postUrlLike(here);
  }

  // The address Facebook itself publishes for the page. The address bar is not enough: it can carry the
  // gallery a photo belongs to, a tracking parameter, or the comment that was open, and then the bookmark
  // opens something else than the post.
  var CANON_SELECTORS = ['link[rel="canonical"]', 'meta[property="og:url"]', 'meta[name="og:url"]'];

  function canonicalLink() {
    for (var i = 0; i < CANON_SELECTORS.length; i++) {
      var node = null;
      try { node = document.querySelector(CANON_SELECTORS[i]); } catch (e) { node = null; }
      if (!node || !node.getAttribute) continue;
      var raw = node.getAttribute('href') || node.getAttribute('content') || '';
      if (!raw || !postUrlLike(raw)) continue;
      var clean = cleanUrl(raw);
      if (clean && postUrlLike(clean)) return clean;
    }
    return '';
  }

  // The address of the post being read, when the page shows one post: that address is the post's link.
  function postLinkHere() {
    try {
      if (!pageIsPost()) return '';
      var canon = canonicalLink();
      if (canon) return canon;
      return cleanUrl(location.href) || '';
    } catch (e) {
      return '';
    }
  }

  // A short form of a saved address, so the toast can show which link was kept.
  function pathOf(href) {
    try {
      var u = new URL(href, location.origin);
      var s = (u.pathname || '/') + (u.search || '');
      return s.length > 64 ? s.slice(0, 64) + '…' : s;
    } catch (e) {
      return '';
    }
  }

  // The time under the author's name: pressing it opens the post. Not the name, which opens a profile.
  function timeTarget(post) {
    navLabel = '';
    var found = null;
    var node = post;
    for (var up = 0; up < 6 && node; up++, node = node.parentElement) {
      // Never climb into a container that holds another post: its time would be pressed instead.
      try {
        if (up > 0 && node.querySelectorAll(POST_SELECTOR).length > 1) break;
      } catch (e) {
        break;
      }
      try { found = timeTargetIn(node); } catch (e) { found = null; }
      if (found) break;
    }
    if (!found) return null;
    navLabel = found.text;
    return found.el;
  }

  // False when the post cannot be opened: the caller then saves what it has.
  function openPostForLink(post, info) {
    var targets = [];
    try {
      var box = timeTarget(post);
      if (box) {
        targets.push(box);
        // Second try: the box that holds the time and handles the press, when the text itself is inert.
        var around = null;
        try { around = box.closest('[data-focusable], [role="button"], a[href]'); } catch (e) {}
        if (around && around !== box) targets.push(around);
      }
    } catch (e) {}
    if (!targets.length) {
      navTrace = 'noTimeLink';
      return false;
    }
    info.note = debugNote(post);
    info.nav = 'opening';
    if (!pendingWrite({ info: info, at: Date.now(), from: location.href })) {
      navTrace = 'noStore';
      return false;
    }
    navTrace = 'opening';
    toast(T.opening);
    closeMenu();
    var from = location.href;
    var settled = false;
    var attempt = 0;
    var candidate = '';
    // Facebook can change the address without loading a page, and then no new page runs to finish the
    // bookmark. Watching the address here catches that, as well as a press that goes to a profile.
    var watch = setInterval(function () {
      if (settled) return;
      var p = pendingPeek();
      if (!p) {
        // A page load took it: the script on that page finishes the bookmark.
        settled = true;
        clearInterval(watch);
        return;
      }
      if (location.href === from) return;
      // A photo viewer or a profile page is not the post: taking its address would save a wrong link, so
      // only an address that names a post is kept, once it has stayed the same for one more turn.
      if (!pageIsPost()) {
        candidate = '';
        return;
      }
      var next = cleanUrl(location.href);
      if (!next) return;
      if (next !== candidate) {
        candidate = next;
        return;
      }
      settled = true;
      clearInterval(watch);
      try { settlePending(p, from); } catch (e) {}
    }, 500);
    function tryNext() {
      if (settled) return;
      if (attempt >= targets.length) {
        // Nothing opened: save the post anyway, so the bookmark is not lost.
        settled = true;
        clearInterval(watch);
        if (!pendingPeek()) return; // a page took it
        pendingClear();
        navTrace = 'noUrl';
        info.nav = navTrace;
        finishSave(post, info);
        return;
      }
      var t = targets[attempt++];
      if (!t || t.isConnected === false) {
        tryNext();
        return;
      }
      press(t);
      setTimeout(function () {
        if (settled) return;
        if (!pendingPeek()) return; // a page took it
        tryNext();
      }, 4000);
    }
    setTimeout(tryNext, 300);
    return true;
  }

  // Completes the bookmark that was put aside, with the page now on screen.
  function settlePending(p, from) {
    pendingClear();
    var info = p.info;
    if (pageIsPost()) {
      var url = postLinkHere();
      if (url) {
        info.url = url;
        info.approx = false;
        delete info.note;
        delete info.nav;
        deliverSave(info, exactMessage(url), from);
        return;
      }
    }
    // Something else opened: keep the bookmark anyway, then go back to where the user was.
    info.approx = true;
    info.nav = 'otherPage';
    deliverSave(info, T.tempNoCopy, from);
  }

  function exactMessage(url) {
    var path = pathOf(url);
    return path ? T.savedExact + ' · ' + path : T.savedExact;
  }

  // Saves a bookmark whose link was worked out while its post was opened, the same way a normal save goes:
  // the folder and tag sheet is offered unless the user turned it off, and then the post is left again.
  function deliverSave(info, message, from) {
    var back = function () {
      if (!from) return;
      setTimeout(function () { try { history.back(); } catch (e) {} }, 900);
    };
    // Nothing to build a sheet on, or the user turned the sheet off: save straight away.
    if (store('pb_ask') === '0' || !document.body) {
      commit(info, store('pb_last_folder'), []);
      if (message && document.body) toast(message);
      back();
      return;
    }
    // The sheet can only offer folders and tags the app has sent, so ask for them and wait a moment.
    var start = Date.now();
    requestMeta();
    (function step() {
      var ready = (meta.folders && meta.folders.length) || (meta.tags && meta.tags.length);
      if (!ready && Date.now() - start < 900) {
        setTimeout(step, 100);
        return;
      }
      ask(info, function () { if (message) toast(message); back(); }, back);
    })();
  }

  // Runs on the page the post opened: completes the bookmark that was put aside.
  function resumePending() {
    var p = pendingPeek();
    if (!p) return;
    if (Date.now() - (p.at || 0) > 60000) { pendingClear(); return; }
    if (p.from === location.href) return; // the same page: openPostForLink is still watching it
    settlePending(p, p.from);
  }

  // The page's own data about its posts (post_payload.js): on m.facebook.com a post has no link in the page
  // at all, so this is the only place its address exists. Asked by the post's text.
  function payloadLink(text) {
    var api = window.__pbPayload;
    if (!api || !api.link) return '';
    var url = '';
    try { url = api.link(text) || ''; } catch (e) { return ''; }
    if (!url || !STRONG_HREF.test(url)) return '';
    return cleanUrl(url);
  }

  function findLink(post, text) {
    var found = '';
    try { found = timeElementLink(lastTap || post); } catch (e) {}
    if (found) return found;
    try { found = anchorLink(post, STRONG_HREF); } catch (e) {}
    if (found) return found;
    try { found = attributeLink(post); } catch (e) {}
    if (found) return found;
    try { found = fiberLink(post); } catch (e) {}
    if (found) return found;
    try { found = timeLink(post); } catch (e) {}
    if (found) return found;
    try { found = climbLink(lastTap || post); } catch (e) {}
    if (found) return found;
    try { found = deepFiberLink(lastTap || post); } catch (e) {}
    if (found) return found;
    try { found = deepFiberLink(post); } catch (e) {}
    if (found) return found;
    try { found = photoPostLink(post); } catch (e) {}
    if (found) return found;
    try { found = anchorLink(post, PHOTO_HREF); } catch (e) {}
    if (found) return found;
    try { found = payloadLink(text); } catch (e) {}
    if (found) return found;
    // Already on the post's own page: its address is the link.
    var here = location.pathname + location.search;
    var onPostPage = PAGE_MARKERS.some(function (p) { return here.indexOf(p) !== -1; });
    return onPostPage ? cleanUrl(location.href) : '';
  }

  function findText(post) {
    for (var i = 0; i < TEXT_SELECTORS.length; i++) {
      var nodes = post.querySelectorAll(TEXT_SELECTORS[i]);
      var best = '';
      for (var j = 0; j < nodes.length; j++) {
        if (nested(nodes[j], post)) continue;
        var t = (nodes[j].innerText || nodes[j].textContent || '').trim();
        if (t.length > best.length) best = t;
      }
      if (best) return best;
    }
    var leaves = post.querySelectorAll('div[dir="auto"], span[dir="auto"], p');
    var longest = '';
    for (var k = 0; k < leaves.length; k++) {
      if (leaves[k].closest('a, [role="button"]') || nested(leaves[k], post)) continue;
      var s = (leaves[k].innerText || '').trim();
      if (s.length > longest.length) longest = s;
    }
    return longest.length >= 30 ? longest : '';
  }

  function findPeople(post) {
    var out = { author: '', source: '' };
    var links = post.querySelectorAll('h2 a[href], h3 a[href], h4 a[href], strong a[href]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      if (nested(a, post)) continue;
      var name = (a.innerText || a.textContent || '').trim();
      if (name.length < 2 || name.length > 80) continue;
      var href = a.getAttribute('href') || '';
      var isGroup = href.indexOf('/groups/') !== -1 && href.indexOf('/user/') === -1 &&
        href.indexOf('/posts/') === -1 && href.indexOf('/permalink') === -1;
      if (isGroup) {
        if (!out.source) out.source = name;
      } else if (!out.author) {
        out.author = name;
      }
      if (out.author && out.source) break;
    }
    if (!out.author) out.author = headerAuthor();
    return out;
  }

  // No heading in the post: the first short name-like text before the time, in the header around the tapped button.
  function headerAuthor() {
    try {
      var h = headerOf(lastTap || lastPost || document.body);
      if (!h) return '';
      var cands = h.box.querySelectorAll('a[href], [role="link"]');
      for (var i = 0; i < cands.length; i++) {
        if (cands[i].contains(h.time) || h.time.contains(cands[i])) continue;
        var name = (cands[i].innerText || cands[i].textContent || '').trim();
        if (name.length >= 2 && name.length <= 80 && !TIME_FULL.test(name) && name.indexOf(String.fromCharCode(10)) === -1) return name;
      }
    } catch (e) {}
    return '';
  }

  function findPostedAt(post) {
    var t = post.querySelector('time[datetime]');
    if (t) {
      var ms = Date.parse(t.getAttribute('datetime'));
      if (ms) return ms;
    }
    var ab = post.querySelector('abbr[data-utime]');
    if (ab) return Number(ab.getAttribute('data-utime')) * 1000 || 0;
    return 0;
  }

  function collect(post) {
    var text = findText(post);
    lastTextLen = text.length;
    var who = findPeople(post);
    var firstLine = text.split(String.fromCharCode(10))[0].trim().slice(0, 80);
    var title = (who.author ? who.author + (firstLine ? ': ' : '') : '') + firstLine;
    var url = findLink(post, text);
    var approx = false;
    if (!url) {
      try { url = profileFallback(post, who, text); approx = !!url; } catch (e) {}
    }
    return {
      call: 'saveBookmark',
      approx: approx,
      url: url,
      title: title,
      author: who.author,
      source: who.source,
      text: text.slice(0, 4000),
      postedAt: findPostedAt(post)
    };
  }

  function send(info) {
    var json = JSON.stringify(info);
    if (window.FaceboostPage && window.FaceboostPage.postMessage) {
      window.FaceboostPage.postMessage(json);
      return true;
    }
    if (window.ClipboardBridge && window.ClipboardBridge.saveBookmark) {
      window.ClipboardBridge.saveBookmark(json);
      return true;
    }
    return false;
  }

  var toastEl = null;
  var toastTimer = 0;
  function toast(message) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:2147483647;' +
        'background:#323232;color:#fff;padding:10px 16px;border-radius:8px;font:14px sans-serif;max-width:80vw;display:none';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = message;
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.display = 'none'; }, 6000);
  }

  function legacyCopy(text) {
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}
    return ok;
  }

  function copyText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)['catch'](function () { legacyCopy(text); });
        return true;
      }
    } catch (e) {}
    return legacyCopy(text);
  }

  // The shape of a post (tags, roles, link paths, no text), to see where Facebook keeps the link.
  function skeleton(root, maxDepth, maxLen) {
    var lines = [];
    var size = 0;
    function walk(node, depth) {
      if (size > maxLen || depth > maxDepth) return;
      var s = node.tagName.toLowerCase();
      var role = node.getAttribute('role');
      if (role) s += '[role=' + role + ']';
      if (node.tagName === 'A') {
        var h = node.getAttribute('href') || '';
        var q = h.indexOf('?') === -1 ? '' : '?' + h.split('?')[1].split('#')[0].split('&').map(function (p) { return p.split('=')[0]; }).slice(0, 6).join('&');
        s += '[href=' + h.split('?')[0].split('#')[0].slice(0, 90) + q + ']';
      }
      var line = new Array(depth + 1).join(' ') + s;
      lines.push(line);
      size += line.length + 1;
      for (var i = 0; i < node.children.length && i < 14; i++) walk(node.children[i], depth + 1);
    }
    try { walk(root, 0); } catch (e) {}
    return lines.join(String.fromCharCode(10)).slice(0, maxLen);
  }

  // The short texts of the buttons in a post (Like, Comment, Share ...): UI labels, to see how the action bar is called.
  function buttonTexts(post) {
    var out = [];
    try {
      var nodes = post.querySelectorAll('[role="button"], button');
      for (var i = 0; i < nodes.length && out.length < 30; i++) {
        var t = (nodes[i].innerText || nodes[i].textContent || '').trim().replace(/\s+/g, ' ');
        var a = nodes[i].getAttribute('aria-label') || '';
        if ((t && t.length <= 24) || a) out.push((t.length <= 24 ? t : '') + (a ? '|' + a.slice(0, 30) : ''));
      }
    } catch (e) {}
    return out;
  }

  // What the post looks like to the script, without its text, for fixing the link search.
  function debugInfo(post) {
    var hrefs = [];
    var anchors = post.querySelectorAll('a[href]');
    for (var i = 0; i < anchors.length && hrefs.length < 15; i++) hrefs.push(anchors[i].getAttribute('href').slice(0, 140));
    var names = {};
    var hits = [];
    var all = post.querySelectorAll('*');
    for (var j = 0; j < all.length && j < 800; j++) {
      var at = all[j].attributes;
      for (var k = 0; k < at.length; k++) {
        var n = at[k].name;
        if (n.indexOf('data-') === 0) names[n] = (names[n] || 0) + 1;
        var v = at[k].value;
        if (hits.length < 8 && v.length > 8 && n !== 'class' && n !== 'style' && /post|story|permalink|pfbid|fbid/i.test(v)) {
          hits.push(n + '=' + v.slice(0, 120));
        }
      }
    }
    var rootAttrs = {};
    for (var r = 0; r < post.attributes.length; r++) rootAttrs[post.attributes[r].name] = post.attributes[r].value.slice(0, 120);
    var timeInfo = null;
    try {
      var head = headerOf(lastTap || post);
      if (head) {
        var ta = head.time.closest('a[href]');
        timeInfo = { text: (head.time.textContent || '').slice(0, 30), anchor: ta ? ta.getAttribute('href').slice(0, 160) : null, box: head.box.tagName };
      }
    } catch (e) {}
    return JSON.stringify({
      version: 17,
      page: location.href.slice(0, 160),
      // Which address was available for this page: the one in the address bar, and the one Facebook
      // publishes. That is what decides the link a bookmark gets.
      here: (function () { try { return cleanUrl(location.href).slice(0, 160); } catch (x) { return ''; } })(),
      canon: (function () { try { return canonicalLink().slice(0, 160); } catch (x) { return ''; } })(),
      root: post.tagName,
      rootAttrs: rootAttrs,
      tapAncestors: (function () { var o = [], e = lastTap; for (var q = 0; q < 8 && e; q++, e = e.parentElement) o.push(e.tagName + (e.getAttribute('role') ? '[' + e.getAttribute('role') + ']' : '')); return o; })(),
      fiber: (function () { try { var e = lastTap || post, out = []; for (var q = 0; q < 6 && e; q++, e = e.parentElement) { var k = Object.keys(e).filter(function (x) { return x.indexOf('__react') === 0; }); if (k.length) { var f = e[k[0]], p = f && (f.memoizedProps || f.pendingProps); out.push(q + ':' + (p ? Object.keys(p).slice(0, 12).join(',') : '-')); } } return out; } catch (x) { return String(x); } })(),
      time: timeInfo,
      payload: payloadInfo(),
      textLen: lastTextLen,
      nav: navTrace,
      navTarget: navLabel,
      linkBoxes: linkBoxes(post, 12),
      shortTexts: shortTexts(post, 30),
      buttons: buttonTexts(post),
      menu: lastMenu,
      elements: all.length,
      anchors: anchors.length,
      hrefs: hrefs,
      dataAttrs: names,
      hits: hits,
      skeleton: skeleton(post, 7, 3500),
      headerSkeleton: (function () { try { var hd = headerOf(lastTap || post); return hd ? skeleton(hd.box, 6, 2000) : ''; } catch (x) { return ''; } })()
    }, null, 1);
  }

  // What post_payload.js saw in the page's own data, for the debug note.
  function payloadInfo() {
    try {
      if (!window.__pbPayload || !window.__pbPayload.stats) return null;
      var s = window.__pbPayload.stats();
      return { scripts: s.scripts, chars: s.chars, urls: s.urls, stories: s.stories, entries: s.entries, sample: s.sample };
    } catch (e) {
      return null;
    }
  }

  // What the post's header actually shows: the short texts in it, where the time would be.
  function shortTexts(post, max) {
    var out = [];
    var seen = {};
    var all = [];
    try { all = post.querySelectorAll('*'); } catch (e) { return out; }
    for (var i = 0; i < all.length && out.length < max; i++) {
      var raw = cleanLabel(all[i].textContent);
      if (!raw || raw.length > 50 || seen[raw]) continue;
      seen[raw] = 1;
      out.push(raw);
    }
    return out;
  }

  // The boxes in the post that can be pressed to open it.
  function linkBoxes(post, max) {
    var out = [];
    var all = [];
    try { all = post.querySelectorAll('a, [role="link"], [data-focusable], [role="button"]'); } catch (e) { return out; }
    for (var i = 0; i < all.length && out.length < max; i++) {
      var el = all[i];
      out.push({
        t: el.tagName + (el.getAttribute('role') ? '[' + el.getAttribute('role') + ']' : ''),
        x: cleanLabel(el.textContent).slice(0, 40),
        a: el.getAttribute('data-action-id') || '',
        f: el.getAttribute('data-focusable') || ''
      });
    }
    return out;
  }

  // The debug info as one compact line for the bookmark's note: small enough for the app (20000 characters per save).
  function debugNote(post) {
    try {
      var o = JSON.parse(debugInfo(post));
      var s = JSON.stringify(o);
      if (s.length > 9000) {
        o.skeleton = String(o.skeleton || '').slice(0, 2500);
        o.headerSkeleton = String(o.headerSkeleton || '').slice(0, 1500);
        s = JSON.stringify(o);
      }
      return '[PB-DEBUG] ' + s.slice(0, 9500);
    } catch (e) {
      return '[PB-DEBUG] ' + String(e);
    }
  }

  function closeMenu() {
    try {
      document.body.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true
      }));
    } catch (e) {}
  }

  // Facebook's own "Copy link" gives the exact link of the post: press it while the clipboard writes are
  // caught, so nothing is changed on the phone's clipboard. beginCapture() starts the catching, end() stops it
  // and returns the link that was copied ('' when nothing was).
  function beginCapture() {
    var st = { got: '', hadWrite: false, ownWrite: null };
    var ownExec = Object.prototype.hasOwnProperty.call(document, 'execCommand');
    var realExec = document.execCommand;
    try {
      st.hadWrite = !!(navigator.clipboard && navigator.clipboard.writeText);
      if (st.hadWrite && Object.prototype.hasOwnProperty.call(navigator.clipboard, 'writeText')) st.ownWrite = navigator.clipboard.writeText;
      if (st.hadWrite) navigator.clipboard.writeText = function (t) { st.got = String(t); return Promise.resolve(); };
    } catch (e) {}
    try {
      document.execCommand = function (cmd) {
        if (String(cmd).toLowerCase() === 'copy') {
          var field = document.activeElement;
          var picked = window.getSelection ? String(window.getSelection()) : '';
          if (!picked && field && typeof field.value === 'string') picked = field.value.substring(field.selectionStart || 0, field.selectionEnd || field.value.length);
          st.got = st.got || picked;
          return true;
        }
        return realExec.apply(document, arguments);
      };
    } catch (e) {}
    return {
      end: function () {
        try { if (st.hadWrite) { if (st.ownWrite) navigator.clipboard.writeText = st.ownWrite; else delete navigator.clipboard.writeText; } } catch (e) {}
        try { if (ownExec) document.execCommand = realExec; else delete document.execCommand; } catch (e) {}
        var m = String(st.got).trim().match(/https?:\/\/\S+/);
        return m ? cleanUrl(m[0]) : '';
      }
    };
  }

  // A tap as the page sees it: the pointer and mouse events, then the click.
  function press(target) {
    try {
      ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach(function (n) {
        target.dispatchEvent(new MouseEvent(n, { bubbles: true, cancelable: true, view: window }));
      });
      target.click();
    } catch (e) {}
  }

  function captureCopiedLink(rowEl, done) {
    var cap = beginCapture();
    press(rowEl);
    setTimeout(function () { done(cap.end()); }, 400);
  }

  function savePost(post, copyRow) {
    var info = null;
    try { info = collect(post); } catch (e) {}
    // Already looking at one post: its own address is the post's link, so nothing has to be opened.
    var here = postLinkHere();
    if (info && here) {
      info.url = here;
      info.approx = false;
      delete info.note;
    }
    if (info && info.url && !info.approx) {
      finishSave(post, info);
      return;
    }
    // A "Copy link" row in the "..." menu itself gives the exact link: press it with the clipboard caught.
    if (info && info.url && info.approx && copyRow && copyRow.isConnected) {
      captureCopiedLink(copyRow, function (url) {
        if (url) {
          info.url = url;
          info.approx = false;
        }
        finishSave(post, info);
      });
      return;
    }
    // No link anywhere in this post: open the post itself, whose address is its link.
    if (info && openPostForLink(post, info)) return;
    finishSave(post, info);
  }

  function finishSave(post, info) {
    if (!info || !info.url) {
      var copied = false;
      try { copied = copyText(debugInfo(post)); } catch (e) {}
      toast(copied ? T.noLinkDebug : T.noLink);
      return;
    }
    if (info.approx) {
      // Saved with a made-up link that only opens the home page: keep what is needed to fix it in the bookmark's
      // note too (it comes out with the export), and still copy it.
      info.note = debugNote(post);
      var copiedTemp = false;
      try { copiedTemp = copyText(debugInfo(post)); } catch (e) {}
      toast(copiedTemp ? T.temp : T.tempNoCopy);
    }
    if (store('pb_ask') === '0') {
      commit(info, store('pb_last_folder'), []);
      // A save with the post's own link says which link it kept, so a wrong one is seen at once.
      if (!info.approx) toast(exactMessage(info.url));
    } else if (info.approx) {
      ask(info);
    } else {
      ask(info, function () { toast(exactMessage(info.url)); });
    }
  }

  function findLabelElement(root, labels) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (labels.indexOf(norm(node.nodeValue)) !== -1) return node.parentElement;
    }
    return null;
  }

  // The whole row around a label: the button / link, then any wrappers that only hold that row.
  function rowOf(el) {
    var row = el.closest('[role="menuitem"], [role="button"], a[href]') || el;
    while (row.parentElement && row.parentElement.children.length === 1 &&
      row.parentElement !== document.body && !row.parentElement.matches('[role="menu"], [role="dialog"]')) {
      row = row.parentElement;
    }
    return row;
  }

  function bookmarkIcon(size) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'currentColor');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M17 3H7a2 2 0 0 0-2 2v16l7-3 7 3V5a2 2 0 0 0-2-2z');
    svg.appendChild(path);
    return svg;
  }

  function makeRow(row, post, copyRow) {
    var original = row.querySelector('svg, img, i');
    var size = original ? Math.round(original.getBoundingClientRect().width) || 20 : 20;
    var clone = row.cloneNode(true);
    clone.setAttribute('data-pb-bookmark-row', '1');
    clone.removeAttribute('id');
    Array.prototype.forEach.call(clone.querySelectorAll('[id]'), function (e) { e.removeAttribute('id'); });
    var link = clone.matches('a[href]') ? clone : clone.querySelector('a[href]');
    if (link) link.removeAttribute('href');
    clone.setAttribute('aria-label', T.label);
    var walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
    var texts = [];
    var n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue.trim()) texts.push(n);
    }
    texts.forEach(function (t, i) { t.nodeValue = i === 0 ? T.label : ''; });
    var icon = clone.querySelector('svg, img, i');
    if (icon && icon.parentNode) icon.parentNode.replaceChild(bookmarkIcon(size), icon);
    clone.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      savePost(post, copyRow);
      closeMenu();
    }, true);
    return clone;
  }

  // The texts of the rows of a menu (cut short), to see what Facebook offers there.
  function rowLabels(holder) {
    var out = [];
    for (var i = 0; i < holder.children.length && i < 25; i++) {
      out.push((holder.children[i].innerText || holder.children[i].textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40));
    }
    return out;
  }

  // true when the menu has our row now (or already had it)
  function inject(root) {
    var before = false;
    var anchor = findLabelElement(root, SAVE_LABELS);
    if (!anchor) {
      anchor = findLabelElement(root, REPORT_LABELS);
      before = true;
    }
    if (!anchor) return false;
    var row = rowOf(anchor);
    var holder = row.parentElement;
    if (!holder) return false;
    if (holder.querySelector('[data-pb-bookmark-row]')) return true;
    var copyAnchor = findLabelElement(root, COPY_LABELS);
    var copyRow = copyAnchor ? rowOf(copyAnchor) : null;
    lastMenu = { labels: rowLabels(holder), copyRow: !!copyRow };
    var clone = makeRow(row, lastPost, copyRow);
    holder.insertBefore(clone, before ? row : row.nextSibling);
    return true;
  }

  function scan(root) {
    if (root.children.length > 300) return;
    if (inject(root)) return;
    var looksLikeMenu = root.matches('[role="menu"], [role="dialog"]') || root.querySelector('[role="menu"], [role="dialog"]');
    if (looksLikeMenu && Date.now() - lastDump > 5000) {
      lastDump = Date.now();
      console.warn('[PureBook bookmarks] menu without a Save row:', root.outerHTML.slice(0, 6000));
    }
  }

  function onTap(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('[data-pb-bookmark-row]')) return;
    var post = t.closest(POST_SELECTOR) || t.closest(POST_FALLBACK);
    if (!post) {
      // Post detail pages have no article node: use the header around the button (or the page) instead.
      var head = null;
      try { head = headerOf(t); } catch (err) {}
      post = head ? head.box : (t.closest('[role="main"]') || document.body);
    }
    lastPost = post;
    lastTap = t;
    lastAt = Date.now();
    requestMeta();
  }

  // A seam for the tests: the scoring of a box's text as the post's time, without a browser.
  if (window.__pbTestHooks && typeof window.__pbTestHooks === 'object') {
    window.__pbTestHooks.timeScore = timeScore;
    window.__pbTestHooks.timeTargetIn = timeTargetIn;
    window.__pbTestHooks.postLinkHere = postLinkHere;
    window.__pbTestHooks.postUrlLike = postUrlLike;
    window.__pbTestHooks.canonicalLink = canonicalLink;
    window.__pbTestHooks.pathOf = pathOf;
  }

  try { resumePending(); } catch (e) {}

  document.addEventListener('pointerdown', onTap, true);

  var observer = new MutationObserver(function (mutations) {
    if (!lastPost || Date.now() - lastAt > WAIT_MS) return;
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes;
      for (var j = 0; j < added.length; j++) {
        if (added[j].nodeType === 1) scan(added[j]);
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();

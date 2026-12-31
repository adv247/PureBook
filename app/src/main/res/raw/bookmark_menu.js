(function () {
  if (window.__pbBookmarkMenu) return;
  window.__pbBookmarkMenu = true;

  var vi = /^vi/i.test(document.documentElement.lang || navigator.language || '');
  var T = vi
    ? { label: 'Lưu vào PureBook', noLink: 'Không tìm thấy link của bài viết', fail: 'Không lưu được bookmark' }
    : { label: 'Save to PureBook', noLink: 'Could not find the post link', fail: 'Could not save the bookmark' };

  var POST_SELECTOR = 'div[role="article"]';
  var POST_FALLBACK = 'div[data-tracking-duration-id]';
  var TEXT_SELECTORS = ['[data-ad-preview="message"]', '.userContent', '.story_body_container', '.native-text'];
  var LINK_SELECTORS = [
    'a[href*="/posts/"]', 'a[href*="permalink"]', 'a[href*="story_fbid"]',
    'a[href*="/videos/"]', 'a[href*="/reel/"]', 'a[href*="/watch/"]', 'a[href*="/photo"]'
  ];
  var PAGE_MARKERS = ['/posts/', 'permalink', 'story_fbid', '/videos/', '/reel/', '/watch'];
  var KEEP_PARAMS = ['story_fbid', 'id', 'fbid', 'v', 'set', 'multi_permalinks'];
  var SAVE_LABELS = [
    'save post', 'unsave post', 'lưu bài viết', 'bỏ lưu bài viết',
    'save video', 'unsave video', 'lưu video', 'bỏ lưu video',
    'save link', 'unsave link', 'lưu liên kết', 'bỏ lưu liên kết'
  ];
  var REPORT_LABELS = ['report post', 'báo cáo bài viết'];
  var WAIT_MS = 10000;

  var lastPost = null;
  var lastAt = 0;
  var lastDump = 0;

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

  function findLink(post) {
    for (var i = 0; i < LINK_SELECTORS.length; i++) {
      var nodes = post.querySelectorAll(LINK_SELECTORS[i]);
      for (var j = 0; j < nodes.length; j++) {
        if (nested(nodes[j], post)) continue;
        var href = nodes[j].getAttribute('href');
        if (href && href.charAt(0) !== '#') return cleanUrl(href);
      }
    }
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
    return out;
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
    var who = findPeople(post);
    var firstLine = text.split(String.fromCharCode(10))[0].trim().slice(0, 80);
    var title = (who.author ? who.author + (firstLine ? ': ' : '') : '') + firstLine;
    return {
      call: 'saveBookmark',
      url: findLink(post),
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
    toastTimer = setTimeout(function () { toastEl.style.display = 'none'; }, 2500);
  }

  function closeMenu() {
    try {
      document.body.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true
      }));
    } catch (e) {}
  }

  function savePost(post) {
    var info = null;
    try { info = collect(post); } catch (e) {}
    if (!info || !info.url) { toast(T.noLink); return; }
    if (!send(info)) toast(T.fail);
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

  function makeRow(row, post) {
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
      savePost(post);
      closeMenu();
    }, true);
    return clone;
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
    var clone = makeRow(row, lastPost);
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
    lastPost = post;
    lastAt = post ? Date.now() : 0;
  }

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

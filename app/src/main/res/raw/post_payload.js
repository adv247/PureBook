// The link of a post, read out of the data Facebook puts in the page itself.
//
// On m.facebook.com a feed post is drawn from a JSON payload embedded in <script> tags: the page holds no
// <a href> to the post at all (measured: 0 anchors in a post, no React props, no data-* with an id), so that
// payload is the only place the post's own link can come from. It is found by the post's text.
//
// window.__pbPayload.link(text) gives the link of the post whose text is `text`, or '' when the payload has
// no post with that text. window.__pbPayload.stats() says what the scan saw, for the bookmark's debug note.
(function () {
  if (window.__pbPayload) return;

  // A link that points at one post, not at a profile or a group page.
  var POST_PART = /\/(?:posts|permalink|videos|reels?|watch|share\/[pvr])(?:\/|\?|$)|story_fbid|story\.php|permalink\.php|pfbid/;
  var FB_URL = /https?:\/\/(?:www|m|web|mbasic|touch)\.facebook\.com\/[A-Za-z0-9._~%\/?=&:+@!$'()*,;-]{4,400}/g;
  // Facebook's post ids in a payload: base64 of "S:_I<owner id>:<post id>".
  var STORY_ID = /Uzpf[A-Za-z0-9+/=_-]{16,240}/g;
  var MAX_SCRIPTS = 80;
  var MAX_CHARS = 8000000;
  var CTX = 2500; // characters kept around a link, to find the post's text next to it
  var MAX_ENTRIES = 400;
  var MAX_PER_SCRIPT = 300;

  var cache = { key: null, entries: [], stats: null };

  // The escapes Facebook writes inside its JSON blobs: \/ \n \" and \uXXXX (Vietnamese text may be escaped).
  function readable(s) {
    return String(s)
      .replace(/\\\//g, '/')
      .replace(/\\[nrt]/g, ' ')
      .replace(/\\u([0-9a-fA-F]{4})/g, function (m, hex) { return String.fromCharCode(parseInt(hex, 16)); })
      .replace(/\\"/g, '"');
  }

  function context(text, at, len) {
    return text.slice(Math.max(0, at - CTX), Math.min(text.length, at + len + CTX));
  }

  function addEntry(entries, url, around) {
    if (!url || entries.length >= MAX_ENTRIES) return;
    entries.push({ u: url, c: around });
  }

  // "UzpfSTYxNTg5..." -> S:_I61589513284947:122132738901317109 -> the post's own address.
  function fromStoryId(token) {
    if (typeof atob !== 'function') return '';
    var s = String(token).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var plain = '';
    try { plain = atob(s); } catch (e) { return ''; }
    var m = plain.match(/^S:_I(\d{5,25}):(\d{5,25})$/);
    if (!m) return '';
    return 'https://www.facebook.com/' + m[1] + '/posts/' + m[2];
  }

  function collect(text, entries, stats) {
    var m;
    var guard = 0;
    FB_URL.lastIndex = 0;
    while ((m = FB_URL.exec(text)) && guard++ < MAX_PER_SCRIPT) {
      if (!POST_PART.test(m[0])) continue;
      stats.urls++;
      addEntry(entries, m[0], context(text, m.index, m[0].length));
      if (stats.sample.length < 3) stats.sample.push(m[0].slice(0, 120));
    }
    guard = 0;
    STORY_ID.lastIndex = 0;
    while ((m = STORY_ID.exec(text)) && guard++ < MAX_PER_SCRIPT) {
      var built = fromStoryId(m[0]);
      if (!built) continue;
      stats.stories++;
      addEntry(entries, built, context(text, m.index, m[0].length));
      if (stats.sample.length < 3) stats.sample.push(built);
    }
  }

  function build() {
    var key = '';
    try { key = location.href; } catch (e) { key = ''; }
    if (cache.key === key && cache.stats) return cache;
    var entries = [];
    var stats = { scripts: 0, chars: 0, urls: 0, stories: 0, entries: 0, sample: [] };
    var list = [];
    try { list = document.querySelectorAll('script'); } catch (e) { list = []; }
    for (var i = 0; i < list.length; i++) {
      if (stats.scripts >= MAX_SCRIPTS || stats.chars >= MAX_CHARS) break;
      var raw = '';
      try { raw = list[i].textContent || ''; } catch (e) { raw = ''; }
      if (!raw || raw.length < 80) continue;
      if (raw.indexOf('facebook.com') === -1 && raw.indexOf('Uzpf') === -1) continue;
      stats.scripts++;
      stats.chars += raw.length;
      try { collect(readable(raw), entries, stats); } catch (e) {}
    }
    stats.entries = entries.length;
    cache = { key: key, entries: entries, stats: stats };
    return cache;
  }

  // The keys a post is looked up by: its text as one line, long enough to be unique. The first lines are
  // tried too, because the page may show the body with line breaks the payload stores differently.
  function keysOf(text) {
    var raw = String(text || '');
    var one = raw.replace(/\s+/g, ' ').trim();
    var out = [];
    [64, 40, 26].forEach(function (n) { if (one.length >= n) out.push(one.slice(0, n)); });
    var lines = raw.split(String.fromCharCode(10));
    for (var i = 0; i < lines.length && i < 3; i++) {
      var line = lines[i].replace(/\s+/g, ' ').trim();
      if (line.length >= 26) out.push(line.slice(0, 40));
    }
    return out;
  }

  function link(text) {
    var c = build();
    if (!c.entries.length) return '';
    var keys = keysOf(text);
    for (var k = 0; k < keys.length; k++) {
      for (var i = 0; i < c.entries.length; i++) {
        if (c.entries[i].c.indexOf(keys[k]) !== -1) return c.entries[i].u;
      }
    }
    return '';
  }

  window.__pbPayload = {
    link: link,
    stats: function () { return build().stats; }
  };
})();

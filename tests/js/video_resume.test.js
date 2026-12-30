'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers');

function video(over = {}) {
    return Object.assign({
        tagName: 'VIDEO', currentTime: 0, duration: 120, readyState: 4, currentSrc: '', src: '',
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }),
        closest: () => null,
    }, over);
}
function boot(loc = { pathname: '/reel/111', search: '', href: 'https://m.facebook.com/reel/111' }) {
    const document = new EventTarget();
    document.querySelectorAll = () => [];
    document.visibilityState = 'visible';
    const window = new EventTarget();
    const w = load('video_resume.js', { window, document, location: loc, innerWidth: 400, innerHeight: 800 });
    const api = window.__pbVideoResumeApi;
    const fire = (type, v) => api.onEvent({ type, target: v });
    return { w, api, fire, document };
}

test('a reel that is left at 42 s resumes at 42 s on a new element', () => {
    const { fire } = boot();
    const a = video({ currentTime: 42 });
    fire('loadstart', a); fire('timeupdate', a);
    const b = video();
    fire('loadstart', b); fire('loadedmetadata', b);
    assert.equal(b.currentTime, 42);
});

test('the position is also saved when the video is paused (Facebook pauses it when it scrolls away)', () => {
    const { fire } = boot();
    const a = video({ currentTime: 10 });
    fire('timeupdate', a);
    a.currentTime = 55;
    fire('timeupdate', a);                 // throttled: still 10
    fire('pause', a);                      // forced: 55
    const b = video();
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 55);
});

test('a video that had (almost) finished starts over', () => {
    const { fire } = boot();
    const a = video({ currentTime: 60 });
    fire('pause', a);
    a.currentTime = 119;
    fire('pause', a);
    const b = video();
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 0);
});

test('less than minSaveSec watched is not remembered', () => {
    const { fire } = boot();
    fire('pause', video({ currentTime: 2 }));
    const b = video();
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 0);
});

test('another video behind the same key (different duration) is left alone', () => {
    const { fire } = boot();
    fire('pause', video({ currentTime: 30, duration: 120 }));
    const b = video({ duration: 45 });
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 0);
});

test('an old entry is dropped, not restored', () => {
    const { fire, api } = boot();
    fire('pause', video({ currentTime: 30 }));
    for (const e of api.mem.values()) e.at -= api.cfg.maxAgeMs + 1000;
    const b = video();
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 0);
    assert.equal(api.mem.size, 0);
});

test('a video in the feed is found by the video link of its post', () => {
    const { fire } = boot({ pathname: '/', search: '', href: 'https://m.facebook.com/' });
    const small = { getBoundingClientRect: () => ({ left: 0, top: 100, right: 400, bottom: 300, width: 400, height: 200 }) };
    const post = { querySelector: () => ({ href: 'https://m.facebook.com/reel/222/?s=feed' }) };
    const a = video(Object.assign({ currentTime: 20, closest: () => post }, small));
    fire('pause', a);
    const b = video(Object.assign({ closest: () => post }, small));
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 20);
});

test('falls back to the path of the video file, but not for blob: sources', () => {
    const { fire, api } = boot({ pathname: '/', search: '', href: 'https://m.facebook.com/' });
    const small = { getBoundingClientRect: () => ({ left: 0, top: 100, right: 400, bottom: 300, width: 400, height: 200 }) };
    const a = video(Object.assign({ currentTime: 33, currentSrc: 'https://video.xx.fbcdn.net/v/t42/abc.mp4?sig=1' }, small));
    fire('pause', a);
    const b = video(Object.assign({ currentSrc: 'https://video.xx.fbcdn.net/v/t42/abc.mp4?sig=2' }, small));
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 33);
    assert.equal(api.keyOf(video(Object.assign({ currentSrc: 'blob:https://m.facebook.com/x' }, small))), null);
});

test('going back to the start on purpose forgets the position', () => {
    const { fire, api } = boot();
    fire('pause', video({ currentTime: 50 }));
    const b = video();
    fire('loadedmetadata', b);             // restored to 50
    b.currentTime = 0.5;
    fire('pause', b);
    assert.equal(api.mem.size, 0);
    const c = video();
    fire('loadedmetadata', c);
    assert.equal(c.currentTime, 0);
});

test('puts the position back once when Facebook seeks to 0 as playback starts', () => {
    const { fire } = boot();
    fire('pause', video({ currentTime: 70 }));
    const b = video();
    fire('loadedmetadata', b);
    assert.equal(b.currentTime, 70);
    b.currentTime = 0;                      // Facebook resets it
    fire('playing', b);
    assert.equal(b.currentTime, 70);
    b.currentTime = 0;
    fire('playing', b);
    assert.equal(b.currentTime, 0, 'only one retry');
});

test('listens on the document in the capture phase for the media events', () => {
    const seen = [];
    const document = new EventTarget();
    document.querySelectorAll = () => [];
    const orig = document.addEventListener.bind(document);
    document.addEventListener = (t, fn, c) => { seen.push([t, c]); return orig(t, fn, c); };
    load('video_resume.js', { window: new EventTarget(), document, location: { pathname: '/', search: '', href: 'x' }, innerWidth: 400, innerHeight: 800 });
    for (const t of ['timeupdate', 'pause', 'loadedmetadata', 'playing']) assert.ok(seen.some(([n, c]) => n === t && c === true), t);
});

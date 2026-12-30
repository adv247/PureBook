'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeDocument } = require('./helpers');

function boot(over = {}) {
    const document = makeDocument();
    const v = Object.assign({
        duration: 120, currentTime: 10,
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 800, width: 400, height: 800 }),
    }, over);
    document.querySelectorAll = sel => (sel === 'video' ? [v] : []);
    const w = load('video_seek.js', { document, innerWidth: 400, innerHeight: 800, setTimeout: () => 0, clearTimeout() {} });
    const tap = (x = 200, y = 400, target = {}) => document.fire('touchend', { target, changedTouches: [{ clientX: x, clientY: y }] });
    const pill = () => document.getElementById('mb-seek');
    const button = text => pill().children.find(c => c.textContent === text);
    return { w, v, document, tap, pill, button };
}

test('tapping a long video shows the bar, the buttons move the video 15 and 30 seconds', () => {
    const { v, tap, pill, button } = boot();
    tap();
    assert.equal(pill().style.display, 'flex');
    button('+15 s').click();
    assert.equal(v.currentTime, 25);
    button('+30 s').click();
    assert.equal(v.currentTime, 55);
    button('\u221215 s').click();
    assert.equal(v.currentTime, 40);
});

test('seeking never goes before 0 or past the end', () => {
    const { v, tap, button } = boot({ currentTime: 5 });
    tap();
    button('\u221215 s').click();
    assert.equal(v.currentTime, 0);
    v.currentTime = 110;
    button('+30 s').click();
    assert.equal(v.currentTime, 119.75);
});

test('short videos, taps outside the video and taps on buttons do not show the bar', () => {
    let b = boot({ duration: 12 });
    b.tap();
    assert.equal(b.pill(), null);
    b = boot({ getBoundingClientRect: () => ({ left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300 }) });
    b.tap(200, 600);
    assert.equal(b.pill(), null);
    b = boot();
    b.tap(200, 400, { closest: () => ({}) });
    assert.equal(b.pill(), null);
});

test('hide mode keeps the bar away', () => {
    const { document, tap, pill } = boot();
    document.documentElement.classList = { contains: c => c === 'mb-hide-reel-ui' };
    tap();
    assert.equal(pill(), null);
});

test('the time label shows position and duration', () => {
    const { tap, pill, button } = boot({ currentTime: 65 });
    tap();
    assert.equal(pill().children[0].textContent, '1:05 / 2:00');
    button('+15 s').click();
    assert.equal(pill().children[0].textContent, '1:20 / 2:00');
});

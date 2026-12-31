'use strict';
// How a box of text in a post is judged to be the post's time. That judgement decides what gets pressed to
// open the post, so it is checked on the labels Facebook actually shows, including the case that broke
// bản 12: the author's name and the time sharing one box.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeDocument } = require('./helpers');

function scorer() {
    const hooks = {};
    load('bookmark_menu.js', {
        document: makeDocument(),
        location: { href: 'https://m.facebook.com/', pathname: '/', search: '', origin: 'https://m.facebook.com' },
        navigator: { language: 'vi' },
        MutationObserver: class { observe() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        __pbTestHooks: hooks,
    });
    return hooks.timeScore;
}

const timeScore = scorer();

// A box in a post: only what the time search reads.
function box(text, opts) {
    const o = opts || {};
    return {
        textContent: text,
        tagName: o.tag || 'DIV',
        closest: () => (o.press === undefined ? null : o.press),
        getAttribute: () => null,
    };
}

function rootOf(boxes) {
    return { querySelectorAll: sel => (sel === '*' ? boxes : []) };
}

function targetIn(boxes) {
    const hooks = {};
    load('bookmark_menu.js', {
        document: makeDocument(),
        location: { href: 'https://m.facebook.com/', pathname: '/', search: '', origin: 'https://m.facebook.com' },
        navigator: { language: 'vi' },
        MutationObserver: class { observe() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        __pbTestHooks: hooks,
    });
    return hooks.timeTargetIn(rootOf(boxes));
}

test('a box holding only the time is the post time', () => {
    assert.equal(timeScore('22 phút'), 0);
    assert.equal(timeScore('20 giờ'), 0);
    assert.equal(timeScore('Hôm qua lúc 9:00'), 0);
    assert.equal(timeScore('5 tháng 12'), 0);
    assert.equal(timeScore('2 giờ'), 0);
});

test('a box holding the author name and the time counts as the post time, but behind the time alone', () => {
    assert.equal(timeScore('J2TEAM Community 22 phút'), 1);
    assert.equal(timeScore('Nguyễn Viết L 3 giờ'), 1);
    assert.equal(timeScore('J2TEAM Community 22 phút') > timeScore('22 phút'), true);
});

test('names, counters and the post text are not the post time', () => {
    assert.equal(timeScore('J2TEAM Community'), -1);
    assert.equal(timeScore('Nguyễn Viết L'), -1);
    assert.equal(timeScore('109 người đã bày tỏ cảm xúc'), -1);
    assert.equal(timeScore('16 bình luận'), -1);
    assert.equal(timeScore('Xem thêm'), -1);
    assert.equal(timeScore(''), -1);
    assert.equal(timeScore(null), -1);
});

test('a long box is never the post time', () => {
    const long = '22 phút ' + 'nội dung bài viết rất dài '.repeat(4);
    assert.equal(timeScore(long), -1);
});

test('spacing and middle dots around the time are ignored', () => {
    assert.equal(timeScore('  22   phút  '), 0);
    assert.equal(timeScore('J2TEAM Community · 22 phút'), 1);
});

test('the time box is found among the other boxes of the post', () => {
    const name = box('J2TEAM Community');
    const time = box('22 phút', { tag: 'SPAN', press: 'link' });
    const found = targetIn([box('J2TEAM Community 22 phút'), name, time, box('16 bình luận')]);
    assert.equal(found.text, '22 phút');
    assert.equal(found.el, 'link');
});

test('a post without a time box gives nothing to press', () => {
    assert.equal(targetIn([box('J2TEAM Community'), box('16 bình luận'), box('Xem thêm')]), null);
});

test('a box holding the name and the time is pressed when it is the only one', () => {
    const only = box('J2TEAM Community 22 phút', { press: null });
    const found = targetIn([only]);
    assert.equal(found.text, 'J2TEAM Community 22 phút');
    assert.equal(found.el, only);
});

test('invisible marks around a time are ignored', () => {
    // The exact labels Facebook put in the header of the failing posts.
    assert.equal(timeScore('\u200c\u200e12 phút\u200e'), 0);
    assert.equal(timeScore('\u200eHôm qua lúc 9:00\u200e'), 0);
    // A name glued to the time by those marks is still a time box, but one step behind the time alone.
    assert.equal(timeScore('\u200eNguyễn Trung\u200c\u200e\u200c\u200e12 phút\u200e'), 1);
    assert.equal(timeScore('Đặng Văn Tiến10 giờ'), 1);
});

test('the time is found next to a name carrying the same marks', () => {
    const container = box('\u200eNguyễn Trung\u200c\u200e\u200c\u200e12 phút\u200e');
    const name = box('\u200eNguyễn Trung\u200e', { tag: 'SPAN' });
    const time = box('\u200c\u200e12 phút\u200e');
    const found = targetIn([container, name, time]);
    assert.equal(found.text, '12 phút');
    assert.equal(found.el, time);
});

test('a page showing one post gives that post as the link', () => {
    const hooks = {};
    load('bookmark_menu.js', {
        document: makeDocument(),
        location: {
            href: 'https://m.facebook.com/story.php?story_fbid=2506721030127230&id=156919225107434&__tn__=%2EH-R',
            pathname: '/story.php',
            search: '?story_fbid=2506721030127230&id=156919225107434&__tn__=%2EH-R',
            origin: 'https://m.facebook.com',
        },
        navigator: { language: 'vi' },
        MutationObserver: class { observe() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        __pbTestHooks: hooks,
    });
    assert.equal(
        hooks.postLinkHere(),
        'https://m.facebook.com/story.php?story_fbid=2506721030127230&id=156919225107434',
    );
});

test('a feed or group page is not a post, so nothing is taken from the address', () => {
    const hooks = {};
    load('bookmark_menu.js', {
        document: makeDocument(),
        location: { href: 'https://m.facebook.com/', pathname: '/', search: '', origin: 'https://m.facebook.com' },
        navigator: { language: 'vi' },
        MutationObserver: class { observe() {} },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        __pbTestHooks: hooks,
    });
    assert.equal(hooks.postLinkHere(), '');
});

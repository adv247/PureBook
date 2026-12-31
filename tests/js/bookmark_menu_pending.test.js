'use strict';
// The bookmark that was put aside while the post was opened: on the page that follows, bookmark_menu.js
// completes it with the address it landed on. That is the only way to a post's link on m.facebook.com,
// where a post holds no link at all.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeDocument } = require('./helpers');

const SAVED = { posts: [] };

function storage(initial) {
    const data = Object.assign({}, initial);
    return {
        getItem: key => (key in data ? data[key] : null),
        setItem: (key, value) => { data[key] = String(value); },
        removeItem: key => { delete data[key]; },
        data,
    };
}

function pending(info, from, at) {
    return JSON.stringify({ info, at, from });
}

function boot(href, local) {
    const doc = makeDocument();
    const parsed = new URL(href);
    return load('bookmark_menu.js', {
        document: doc,
        location: { href, pathname: parsed.pathname, search: parsed.search, origin: parsed.origin },
        navigator: { language: 'vi' },
        MutationObserver: class { observe() {} },
        localStorage: local,
        FaceboostPage: { postMessage: json => SAVED.posts.push(JSON.parse(json)) },
    });
}

const INFO = {
    call: 'saveBookmark',
    approx: true,
    url: 'https://www.facebook.com/?pb_post=abc',
    title: 'Xuân Hợi Mart: bài viết',
    author: '',
    source: '',
    text: 'nội dung bài',
    postedAt: 0,
    note: '[PB-DEBUG] {...}',
    nav: 'opening',
};

test('saves the post with its own address when the post page opens', () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/groups/1/', Date.now()),
    });
    boot('https://m.facebook.com/groups/1/permalink/987654321098765/', local);

    assert.equal(SAVED.posts.length, 1);
    const saved = SAVED.posts[0];
    assert.equal(saved.url, 'https://m.facebook.com/groups/1/permalink/987654321098765/');
    assert.equal(saved.approx, false);
    assert.equal(saved.note, undefined);
    assert.equal(saved.nav, undefined);
    assert.equal(local.getItem('pb_pending_post'), null);
});

test('does not save anything when the address did not change', () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/', Date.now()),
    });
    boot('https://m.facebook.com/', local);

    assert.equal(SAVED.posts.length, 0);
    assert.notEqual(local.getItem('pb_pending_post'), null);
});

test('drops a bookmark left over from an older attempt', () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/', Date.now() - 120000),
    });
    boot('https://m.facebook.com/groups/1/permalink/987654321098765/', local);

    assert.equal(SAVED.posts.length, 0);
    assert.equal(local.getItem('pb_pending_post'), null);
});

test('keeps the bookmark when the opened page is not a post', () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/', Date.now()),
    });
    boot('https://m.facebook.com/some.page', local);

    assert.equal(SAVED.posts.length, 1);
    const saved = SAVED.posts[0];
    assert.equal(saved.url, INFO.url);
    assert.equal(saved.approx, true);
    assert.equal(local.getItem('pb_pending_post'), null);
});

test('saves nothing on a page load without a bookmark put aside', () => {
    SAVED.posts.length = 0;
    boot('https://m.facebook.com/', storage({}));
    assert.equal(SAVED.posts.length, 0);
});

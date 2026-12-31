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

function boot(href, local, doc) {
    const page = doc || makeDocument();
    const parsed = new URL(href);
    return load('bookmark_menu.js', {
        document: page,
        location: { href, pathname: parsed.pathname, search: parsed.search, origin: parsed.origin },
        navigator: { language: 'vi' },
        MutationObserver: class { observe() {} },
        localStorage: local,
        __pbTestHooks: {},
        FaceboostPage: {
            postMessage: json => {
                const message = JSON.parse(json);
                if (message.call === 'saveBookmark') SAVED.posts.push(message);
            },
        },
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

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// The save sheet is built from plain elements: find its button by the text on it.
function button(node, text) {
    if (!node) return null;
    if (node.textContent === text) return node;
    for (const child of node.children || []) {
        const hit = button(child, text);
        if (hit) return hit;
    }
    return null;
}

// Facebook's own address for the page, as the script reads it.
function canonical(doc, href) {
    doc.querySelector = selector =>
        selector === 'link[rel="canonical"]' ? { getAttribute: name => (name === 'href' ? href : null) } : null;
    return doc;
}

test('saves the post with its own address when the post page opens', async () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/groups/1/', Date.now()),
    });
    const page = boot('https://m.facebook.com/groups/1/permalink/987654321098765/', local);

    // The folder and tag sheet comes first, the save happens when it is confirmed.
    assert.equal(SAVED.posts.length, 0);
    await wait(1100);
    button(page.document.body, 'Lưu').click();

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

test('keeps the bookmark when the opened page is not a post', async () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/', Date.now()),
    });
    const page = boot('https://m.facebook.com/some.page', local);

    await wait(1100);
    button(page.document.body, 'Lưu').click();

    assert.equal(SAVED.posts.length, 1);
    const saved = SAVED.posts[0];
    assert.equal(saved.url, INFO.url);
    assert.equal(saved.approx, true);
    assert.equal(local.getItem('pb_pending_post'), null);
});

test('takes the address Facebook publishes over the one in the address bar', async () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/', Date.now()),
    });
    const doc = canonical(makeDocument(), 'https://www.facebook.com/CodexVN/posts/122132738901317109/');
    const page = boot('https://m.facebook.com/story.php?story_fbid=1&id=2&set=a.3&comment_id=9', local, doc);

    await wait(1100);
    button(page.document.body, 'Lưu').click();

    assert.equal(SAVED.posts.length, 1);
    assert.equal(SAVED.posts[0].url, 'https://www.facebook.com/CodexVN/posts/122132738901317109/');
    assert.equal(SAVED.posts[0].approx, false);
});

test('drops the gallery and the open comment from the address', async () => {
    SAVED.posts.length = 0;
    const local = storage({
        pb_pending_post: pending(INFO, 'https://m.facebook.com/', Date.now()),
    });
    const page = boot('https://m.facebook.com/story.php?story_fbid=1&id=2&set=a.3&comment_id=9&__tn__=abc', local);

    await wait(1100);
    button(page.document.body, 'Lưu').click();

    assert.equal(SAVED.posts.length, 1);
    assert.equal(SAVED.posts[0].url, 'https://m.facebook.com/story.php?story_fbid=1&id=2');
});

test('a photo viewer or a profile page is not taken for a post', () => {
    const page = boot('https://m.facebook.com/', storage({}));
    const hooks = page.__pbTestHooks;

    assert.equal(hooks.postUrlLike('/photo.php?fbid=111&set=a.222'), false);
    assert.equal(hooks.postUrlLike('/CodexVN'), false);
    assert.equal(hooks.postUrlLike('/groups/1/permalink/987654321098765/'), true);
    assert.equal(hooks.postUrlLike('/reel/1234'), true);
    assert.equal(hooks.postUrlLike('/story.php?story_fbid=1&id=2'), true);
});

test('saves nothing on a page load without a bookmark put aside', () => {
    SAVED.posts.length = 0;
    boot('https://m.facebook.com/', storage({}));
    assert.equal(SAVED.posts.length, 0);
});

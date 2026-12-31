'use strict';
// post_payload.js reads a post's link out of the data Facebook embeds in the page itself. On m.facebook.com
// that data is the only place a post's address exists, so these cases pin down how it is found.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = path.join(__dirname, '..', '..', 'app', 'src', 'main', 'res', 'raw', 'post_payload.js');

// The payload Facebook writes inside a <script> tag: slashes and quotes escaped the way JSON does it.
function scriptOf(value) {
    return { textContent: JSON.stringify(value) };
}

function boot(scripts, href = 'https://m.facebook.com/') {
    const seen = { scans: 0 };
    const sandbox = {
        console, atob, URL, URLSearchParams, Date, setTimeout, clearTimeout, TextDecoder, TextEncoder,
        location: { href },
        document: {
            querySelectorAll(selector) {
                if (selector !== 'script') return [];
                seen.scans++;
                return scripts;
            },
        },
    };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(SRC, 'utf8'), sandbox, { filename: 'post_payload.js' });
    sandbox.seen = seen;
    return sandbox;
}

const TEXT = 'Tweak này anh em Jailbreak dùng ổn định trên iOS 18';
const POST = 'https://www.facebook.com/61589513284947/posts/122132738901317109';

test('finds the link of the post whose text sits next to it', () => {
    const page = boot([scriptOf({ story: { message: { text: TEXT }, url: POST } })]);
    assert.equal(page.__pbPayload.link(TEXT), POST);
});

test('reads a link the payload holds with escaped slashes', () => {
    // JSON.stringify escapes nothing here, so build the raw shape Facebook sends.
    const raw = '{"story":{"url":"https:\\/\\/www.facebook.com\\/groups\\/123456789012345\\/permalink\\/987654321098765\\/","message":{"text":"' + TEXT + '"}}}';
    const page = boot([{ textContent: raw }]);
    assert.equal(page.__pbPayload.link(TEXT), 'https://www.facebook.com/groups/123456789012345/permalink/987654321098765/');
});

test('builds the link from the base64 post id when the payload has no link', () => {
    const token = Buffer.from('S:_I61589513284947:122132738901317109').toString('base64');
    const page = boot([scriptOf({ story: { id: token, message: { text: TEXT } } })]);
    assert.equal(page.__pbPayload.link(TEXT), POST);
    assert.equal(page.__pbPayload.stats().stories, 1);
});

test('keeps a reel link', () => {
    const reel = 'https://www.facebook.com/reel/1234567890123456';
    const page = boot([scriptOf({ story: { message: { text: TEXT }, url: reel } })]);
    assert.equal(page.__pbPayload.link(TEXT), reel);
});

test('does not take a profile link for a post link', () => {
    const page = boot([scriptOf({ story: { message: { text: TEXT }, url: 'https://www.facebook.com/some.page' } })]);
    assert.equal(page.__pbPayload.link(TEXT), '');
    assert.equal(page.__pbPayload.stats().urls, 0);
});

test('returns nothing when no post in the payload has that text', () => {
    const page = boot([scriptOf({ story: { message: { text: 'Một bài khác hoàn toàn' }, url: POST } })]);
    assert.equal(page.__pbPayload.link(TEXT), '');
    assert.equal(page.__pbPayload.stats().entries, 1);
});

test('matches text that the payload stores with escaped newlines and accents', () => {
    const raw = '{"story":{"url":"' + POST + '","message":{"text":"Tweak n\\u00e0y anh em Jailbreak\\nd\\u00f9ng \\u1ed5n \\u0111\\u1ecbnh tr\\u00ean iOS 18"}}}';
    const page = boot([{ textContent: raw }]);
    assert.equal(page.__pbPayload.link(TEXT), POST);
});

test('scans the page once and reuses the result', () => {
    const page = boot([scriptOf({ story: { message: { text: TEXT }, url: POST } })]);
    page.__pbPayload.link(TEXT);
    const first = page.__pbPayload.stats();
    page.__pbPayload.link(TEXT);
    assert.equal(page.seen.scans, 1);
    assert.deepEqual(page.__pbPayload.stats(), first);
});

test('ignores scripts with nothing about Facebook posts', () => {
    const page = boot([{ textContent: 'window.__x = 1;'.repeat(30) }, scriptOf({ story: { message: { text: TEXT }, url: POST } })]);
    assert.equal(page.__pbPayload.link(TEXT), POST);
    assert.equal(page.__pbPayload.stats().scripts, 1);
});

test('reports what it saw even when nothing matched', () => {
    const page = boot([scriptOf({ story: { message: { text: 'Không liên quan' }, url: POST } })]);
    assert.equal(page.__pbPayload.link(TEXT), '');
    const stats = page.__pbPayload.stats();
    assert.equal(stats.urls, 1);
    assert.equal(stats.sample.length, 1);
    assert.ok(stats.chars > 0);
});

test('finds the post when the page text starts with a line the payload does not have', () => {
    // The page can show a heading above the body ("Đã chia sẻ"), so the whole text matches nothing; the body
    // line is what the payload holds.
    const pageText = 'Đã chia sẻ\nTweak này anh em Jailbreak dùng ổn định trên iOS 18';
    const page = boot([scriptOf({ story: { message: { text: TEXT }, url: POST } })]);
    assert.equal(page.__pbPayload.link(pageText), POST);
});

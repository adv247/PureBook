'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, makeDocument } = require('./helpers');

function boot(extra = {}) {
    return load('link_privacy.js', Object.assign({
        document: makeDocument(),
        location: { href: 'https://m.facebook.com/' },
        MutationObserver: class { observe() {} },
        requestAnimationFrame: fn => fn(),
    }, extra));
}

const CASES = [
    ['https://l.facebook.com/l.php?u=https%3A%2F%2Fshopee.vn%2Fproduct%2F123%2F456%3Futm_source%3Dan_1%26smtt%3D0.0.9%26sp_atk%3Dabc%26xptdk%3Dxyz%26spm%3Da.b%26id%3D7&h=AT0&__tn__=x',
        'https://shopee.vn/product/123/456?id=7'],
    ['https://www.tiktok.com/@a/video/123?_t=8abc&_r=1&is_from_webapp=1&sender_device=pc&lang=vi',
        'https://www.tiktok.com/@a/video/123?lang=vi'],
    ['https://www.amazon.com/dp/B000?tag=foo-20&linkCode=ll1&th=1&psc=1&pd_rd_r=x',
        'https://www.amazon.com/dp/B000?th=1&psc=1'],
    ['https://example.com/page?id=5&fbclid=IwAR&utm_medium=x&ref=home', 'https://example.com/page?id=5&ref=home'],
    ['https://www.lazada.vn/products/x.html?laz_trackid=1&mkttid=2&exlaz=3&sub_id1=a&q=giay',
        'https://www.lazada.vn/products/x.html?q=giay'],
    ['https://www.google.com/url?q=https://example.com/a?aff_id=9&sa=t', 'https://example.com/a'],
    ['https://l.facebook.com/l.php?u=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Fexample.org%252F%253Futm_x%253D1',
        'https://example.org/'],
    // Shopee wrappers and app links
    ['https://shopee.vn/an_redir?origin_link=https%3A%2F%2Fshopee.vn%2Fproduct%2F1%2F2%3Fsmtt%3D9&affiliate_id=x',
        'https://shopee.vn/product/1/2'],
    ['https://shopee.vn/universal-link/product/1/2?smtt=0.0.9&utm_source=an_1', 'https://shopee.vn/product/1/2'],
    ['https://shopee.vn/opaanlp/1/2?smtt=1&id=7', 'https://shopee.vn/product/1/2?id=7'],
    ['https://shopee.vn/buyer/login?next=https%3A%2F%2Fshopee.vn%2Fproduct%2F1%2F2%3Fsp_atk%3Dz&from=x',
        'https://shopee.vn/product/1/2'],
    ['https://shopee.vn/verify/traffic/error?next=https%3A%2F%2Fshopee.vn%2Fproduct%2F1%2F2%3Fxptdk%3Dz',
        'https://shopee.vn/product/1/2'],
    // Lazada tracking
    ['https://www.lazada.vn/products/x-i1.html?clickTrackInfo=abc&trafficFrom=1&dsource=share&spm=a.b&q=giay',
        'https://www.lazada.vn/products/x-i1.html?q=giay'],
];

test('removes tracking and affiliate parameters in two passes', () => {
    const w = boot();
    for (const [input, expected] of CASES) assert.equal(w.__pbCleanUrl(input), expected, input);
});

test('keeps functional parameters of non-shopping sites', () => {
    const w = boot();
    const url = 'https://example.com/search?q=a&spm=1&ref=home&tag=x';
    assert.equal(w.__pbCleanUrl(url), url, 'spm / tag are only tracking on shopping hosts');
});

test("Shopee's next parameter is only unwrapped on the login wall", () => {
    const w = boot();
    const url = 'https://shopee.vn/search?keyword=a&next=https%3A%2F%2Fexample.com%2F';
    assert.equal(w.__pbCleanUrl(url), url);
    const other = 'https://example.com/buyer/login?next=https%3A%2F%2Fexample.org%2F';
    assert.equal(w.__pbCleanUrl(other), other);
});

test('recognises short links', () => {
    const w = boot();
    for (const u of ['https://shope.ee/abc', 'https://vt.tiktok.com/ZS1/', 'https://bit.ly/x', 'https://www.tiktok.com/t/ZT1/',
        'https://c.lazada.vn/abc', 'https://shopee.ee/abc', 'https://go.masoffer.net/x']) {
        assert.equal(w.__pbIsShortUrl(u), true, u);
    }
    for (const u of ['https://example.com/', 'https://shopee.vn/product/1']) assert.equal(w.__pbIsShortUrl(u), false, u);
});

test('cleans links in copied text and leaves the rest and trailing punctuation alone', () => {
    const w = boot();
    assert.equal(
        w.__pbCleanText('xem https://shopee.vn/product/1/2?smtt=0.0.9&id=3, nhe'),
        'xem https://shopee.vn/product/1/2?id=3, nhe');
    assert.equal(w.__pbCleanText('no link here'), 'no link here');
    assert.equal(
        w.__pbCleanText('https://www.facebook.com/story.php?story_fbid=1&id=2&__cft__[0]=AZ&mibextid=x'),
        'https://www.facebook.com/story.php?story_fbid=1&id=2');
});

test('navigator.clipboard.writeText writes the cleaned text', async () => {
    const written = [];
    const navigator = { clipboard: { writeText(t) { written.push(t); return Promise.resolve(); } } };
    const w = boot({ navigator });
    await w.navigator.clipboard.writeText('https://lazada.vn/products/a.html?laz_trackid=1&q=2');
    assert.deepEqual(written, ['https://lazada.vn/products/a.html?q=2']);
});

const USER_LINK = 'https://l.facebook.com/l.php?u=https%3A%2F%2Fremovelayer.pages.dev%2F%3Ffbclid%3DIwZXh0bgNhZW0CMTAAcGRvZgFicmlkETEyaU0xZTh4c3p1N0VQQTFCc3J0YwZhcHBfaWQQMjIyMDM5MTc4ODIwMDg5MgABH1Iruj22Nz1qWa1yGXRtMUMRQi6PwL2l3OUR46Rw-Ro9z41IxmaHEdLw_4kx_aem_z5sneBC9O1Tgy90F_BMQBQ&h=AUC0Tj2eh77mzHHp8YYj1lSFFXkA8Ukng7_CjCOTLBxnDfQ7N6OXoux9obd5AST6Q4AU&__tn__=-UK-R&c[0]=AUCZG3X_NhVSCJtbe7vsmD5mMcMBXL35&c[1]=AUDjcgUCQBHSDno6Lw4FADyEvzJAPUidXJalwEtQu8Gj';

test('a Facebook link-card URL is cleaned down to the original address', () => {
    const w = boot();
    assert.equal(w.__pbCleanUrl(USER_LINK), 'https://removelayer.pages.dev/');
    assert.equal(w.__pbCleanText(USER_LINK), 'https://removelayer.pages.dev/');
});

test('Facebook post links lose their tracking parameters', () => {
    const w = boot();
    assert.equal(
        w.__pbCleanUrl('https://www.facebook.com/user/posts/123?__cft__[0]=AZ&__tn__=%2CO%2CP-R&mibextid=abc&notif_id=1&comment_id=9'),
        'https://www.facebook.com/user/posts/123?comment_id=9');
    assert.equal(
        w.__pbCleanUrl('https://m.facebook.com/story.php?story_fbid=1&id=2&eav=Afx&paipv=0&refid=52'),
        'https://m.facebook.com/story.php?story_fbid=1&id=2');
});

test('the copy event puts the cleaned text on the clipboard', () => {
    const document = makeDocument();
    const selection = 'xem ' + USER_LINK;
    const w = boot({ document, getSelection: () => selection });
    let stored = null;
    let prevented = false;
    document.fire('copy', {
        clipboardData: { setData: (type, text) => { stored = [type, text]; } },
        preventDefault: () => { prevented = true; },
    });
    assert.deepEqual(stored, ['text/plain', 'xem https://removelayer.pages.dev/']);
    assert.equal(prevented, true);
    assert.ok(w.__pbCleanUrl);
});

test('the copy event leaves text without tracking alone', () => {
    const document = makeDocument();
    const w = boot({ document, getSelection: () => 'https://example.com/a?id=1 va chu thuong' });
    let touched = false;
    document.fire('copy', {
        clipboardData: { setData: () => { touched = true; } },
        preventDefault: () => { touched = true; },
    });
    assert.equal(touched, false);
    assert.ok(w.__pbCleanUrl);
});

test('pressing a Facebook post link cleans its href', () => {
    const document = makeDocument();
    boot({ document });
    const a = { href: 'https://m.facebook.com/user/posts/1?__cft__[0]=AZ&mibextid=x&id=2' };
    const press = { target: { closest: () => a } };
    document.fire('touchstart', press);
    assert.equal(a.href, 'https://m.facebook.com/user/posts/1?id=2');
    const other = { href: 'https://example.com/?fbclid=1' };
    document.fire('touchstart', { target: { closest: () => other } });
    assert.equal(other.href, 'https://example.com/?fbclid=1');
});

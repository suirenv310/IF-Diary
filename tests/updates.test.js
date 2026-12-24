import test from 'node:test';
import assert from 'node:assert/strict';
import { folderOf, installation, gitAction, mountUpdates } from '../src/updates.js';

const response = (value) => ({ ok: true, json: async () => value });
const root = 'https://st.invalid/scripts/extensions/third-party/';
const local = { extensionName: 'IF Diary', global: false };

test('use the exact loaded folder and local/global scope', async () => {
    assert.equal(folderOf(root + 'IF%20Diary/src/updates.js?x=1'), 'IF Diary');
    assert.equal(folderOf(root + 'bad%2Ffolder/src/updates.js'), null);
    assert.equal(folderOf('https://st.invalid/src/updates.js'), null);
    const request = async (url) => {
        assert.equal(url, '/api/extensions/discover');
        return response([
            { type: 'local', name: 'third-party/IF Diary' },
            { type: 'global', name: 'third-party/IF-Diary-test' },
        ]);
    };
    assert.deepEqual(await installation('IF Diary', request), local);
    assert.deepEqual(await installation('IF-Diary-test', request), {
        extensionName: 'IF-Diary-test',
        global: true,
    });
    assert.equal(await installation('Diary', request), null);
});
test('distinguish a ZIP, a current checkout and a pending Git update', async () => {
    const calls = [];
    const headers = { 'Content-Type': 'application/json' };
    const send = (data) => async (url, options) => {
        calls.push(url);
        assert.equal(options.method, 'POST');
        assert.equal(options.headers, headers);
        assert.deepEqual(JSON.parse(options.body), local);
        return response(data);
    };
    const repo = { currentCommitHash: '0123456', remoteUrl: 'https://example.invalid/sample.git' };
    assert.equal(
        await gitAction(
            'version',
            local,
            headers,
            send({ isUpToDate: true, remoteUrl: '', currentCommitHash: '' }),
        ),
        'manual',
    );
    assert.equal(await gitAction('version', local, headers, send({ ...repo, isUpToDate: true })), 'current');
    assert.equal(
        await gitAction('version', local, headers, send({ ...repo, isUpToDate: false })),
        'available',
    );
    assert(calls.every((path) => path === '/api/extensions/version'));
    assert.equal(await gitAction('update', local, headers, send({ isUpToDate: false })), 'installed');
    assert.equal(calls.at(-1), '/api/extensions/update');
});
test('permission issues or malformed responses cannot report a successful update', async () => {
    await assert.rejects(
        gitAction('update', local, {}, async () => ({ ok: false, status: 403 })),
        /permission/,
    );
    await assert.rejects(
        gitAction('update', local, {}, async () => response({})),
        /invalid/,
    );
    await assert.rejects(
        gitAction('version', local, {}, async () => ({ ok: false, status: 500 })),
        /reach/,
    );
});

test('mountUpdates transitions idle -> checking -> available -> updating -> installed and handles failures', async () => {
    const attrs = {};
    const span = { textContent: '' };
    let clickHandler = null;
    const button = {
        dataset: {},
        title: '',
        setAttribute(k, v) {
            attrs[k] = v;
        },
        querySelector() {
            return span;
        },
        addEventListener(ev, fn) {
            if (ev === 'click') clickHandler = fn;
        },
    };
    const previews = [];
    const preview = (title, body, yesLabel, onYes) => previews.push({ title, body, yesLabel, onYes });

    const prevFetch = globalThis.fetch;
    const prevST = globalThis.SillyTavern;
    const prevIO = globalThis.IntersectionObserver;
    try {
        delete globalThis.IntersectionObserver;
        globalThis.SillyTavern = { getContext: () => ({ getRequestHeaders: () => ({}) }) };
        let mode = 'available';
        globalThis.fetch = async (url) => {
            if (url === '/api/extensions/discover') {
                return response([{ type: 'local', name: 'third-party/IF-Diary' }]);
            }
            if (url === '/api/extensions/version') {
                if (mode === 'fail') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
                return response({
                    currentCommitHash: 'abc',
                    remoteUrl: 'https://example.invalid/repo.git',
                    isUpToDate: mode === 'current',
                });
            }
            if (url === '/api/extensions/update') {
                return response({ isUpToDate: false });
            }
            return { ok: false, status: 404 };
        };

        const handle = mountUpdates(button, preview, 'IF-Diary');
        assert.equal(button.dataset.state, 'idle');
        assert.equal(attrs['aria-busy'], 'false');

        // Click -> checks version -> transitions to available and prompts to update
        clickHandler({ stopPropagation() {} });
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(button.dataset.state, 'available');
        assert.equal(previews.length, 1);
        assert.equal(typeof previews[0].onYes, 'function');

        // Confirm update -> transitions updating -> installed
        await previews[0].onYes();
        assert.equal(button.dataset.state, 'installed');

        // refresh() re-applies labels cleanly
        handle.refresh();
        assert.equal(button.dataset.state, 'installed');

        // Separate mount with null folder -> manual
        const manualBtn = {
            dataset: {},
            title: '',
            setAttribute() {},
            querySelector: () => ({ textContent: '' }),
            addEventListener(ev, fn) {
                if (ev === 'click') this._click = fn;
            },
        };
        mountUpdates(manualBtn, preview, null);
        manualBtn._click({ stopPropagation() {} });
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(manualBtn.dataset.state, 'manual');

        // Timeout failure -> failed
        mode = 'fail';
        const failBtn = {
            dataset: {},
            title: '',
            setAttribute() {},
            querySelector: () => ({ textContent: '' }),
            addEventListener(ev, fn) {
                if (ev === 'click') this._click = fn;
            },
        };
        mountUpdates(failBtn, preview, 'IF-Diary');
        failBtn._click({ stopPropagation() {} });
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(failBtn.dataset.state, 'failed');
    } finally {
        globalThis.fetch = prevFetch;
        if (prevST === undefined) delete globalThis.SillyTavern;
        else globalThis.SillyTavern = prevST;
        if (prevIO === undefined) delete globalThis.IntersectionObserver;
        else globalThis.IntersectionObserver = prevIO;
    }
});

// Integration test for a disposable, local SillyTavern only. The real host
// supplies extension loading, prompt assembly, persistence and branching.
// Playwright supplies only the completion response. No API key is needed.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = process.env.IF_DIARY_TEST_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+\/?$/.test(url || ''))
    throw Error('Set IF_DIARY_TEST_URL to a disposable loopback test instance.');
const diary = `[Day 1 | Today] Outside the market
I waited for her under the awning.
Current story time:
Day 1, evening, market.
Things still on my mind:
I wonder when she will return.
What I owe and what is owed to me:
Promised: None known.
Must do: None known.
Want to do: Ask her name.
Off the page:
An hid a letter in the shop.`;
const gm = `[GM]
Now: Day 2, An waits in the shop.
Off the page: The letter is in the shop.
[/GM]

[NPC T001]
Identity: An, florist.
Memory: Saw Linh at the market.
With P0: Grateful but cautious.
[/NPC]

[NPC T002]
Identity: Bình, doctor.
Memory: Waiting for a package.
[/NPC]`;

(async () => {
    const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM || undefined,
        args: ['--disable-dev-shm-usage'],
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 960 }, hasTouch: true });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
        if (
            m.type() === 'error' ||
            (process.env.IF_DEBUG && /[Ii][Ff].?[dD]iary|[Pp]rompt.ready/.test(m.text()))
        )
            console.log(m.text().slice(0, 230));
    });
    const calls = [];
    let response = diary,
        stop = 'stop';
    await page.route('**/api/backends/chat-completions/generate', async (route) => {
        calls.push(route.request().postDataJSON());
        await route.fulfill({
            json: { choices: [{ message: { role: 'assistant', content: response }, finish_reason: stop }] },
        });
    });
    const root = page.locator('#ifd-overlay');
    const q = (id) => root.locator('#' + id);
    const click = async (id) => q(id).click();
    const wait = async (fn) => page.waitForFunction(fn);
    const status = () =>
        page.evaluate(() => {
            const c = SillyTavern.getContext(),
                book = c.chatMetadata.ifDiary;
            return {
                chat: c.chatId,
                count: c.chat.length,
                hidden: c.chat.filter((m) => m.is_system).length,
                manual: c.chat[70]?.is_system,
                active: book?.active?.number,
                archive: book?.history.length,
                content: book?.active?.text,
            };
        });
    const display = async () => page.evaluate(() => document.getElementById('ifd-wand').click());
    async function snap(name) {
        if (process.env.IF_SCREEN_DIR)
            await page.screenshot({ path: process.env.IF_SCREEN_DIR + '/' + name + '.png' });
    }
    async function seed(size) {
        await page.evaluate(async (n) => {
            const get = () => SillyTavern.getContext();
            await get().openCharacterChat('IF-Diary-smoke-' + crypto.randomUUID());
            const c = get();
            if (c.chat.length > 1 || c.chatMetadata.ifDiary) throw Error('Expected a scratch chat');
            c.chat.splice(
                0,
                c.chat.length,
                ...Array.from({ length: n }, (_, i) => ({
                    name: i % 2 ? 'An' : 'Linh',
                    is_user: i % 2 === 0,
                    is_system: i === 70,
                    send_date: Date.now() + i,
                    mes: 'Event ' + i + ' on the road.',
                    extra: {},
                })),
            );
            await c.saveChat();
            await c.eventSource.emit(c.eventTypes.CHAT_CHANGED, c.chatId);
        }, size);
    }
    try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForFunction(
            () =>
                globalThis.SillyTavern?.getContext()?.characters?.length &&
                document.querySelector('#ifd-wand') &&
                !document.querySelector('dialog[open]'),
            null,
            { timeout: 40000 },
        );
        await page.evaluate(async () => {
            const c = SillyTavern.getContext();
            if (
                c.mainApi !== 'openai' ||
                c.ConnectionManagerRequestService.getSupportedProfiles().every((p) => p.id !== 'if-test')
            )
                throw Error('Use a disposable CC instance with the test profile if-test');
            await c.selectCharacterById(0, { switchMenu: false });
            window.observed = [];
            c.eventSource.on(c.eventTypes.CHAT_COMPLETION_PROMPT_READY, (d) => {
                window.observed = d.chat;
            });
        });
        await seed(150);
        await display();
        const setup = await q('setup').isVisible();
        await click(setup ? 'setup' : 'nav-settings');
        await q('profile').selectOption('if-test');
        await q('output').fill('10.000');
        await click('done');
        await click('select');
        await page.waitForFunction(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#go').disabled,
        );
        await snap('desktop');
        for (const w of [430, 390, 320]) {
            await page.setViewportSize({ width: w, height: 844 });
            await snap('mobile' + w);
            assert(await root.locator('.desk').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
            for (const tab of ['journal', 'archive', 'settings', 'write']) {
                await click('nav-' + tab);
                assert.equal(await q('nav-' + tab).getAttribute('aria-current'), 'page');
                assert(await q(tab).isVisible());
                assert(await q('scroll').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
            }
        }
        assert.equal(
            await q('hero').evaluate((el) => getComputedStyle(el).backgroundColor),
            'rgb(253, 252, 247)',
        );
        await click('nav-settings');
        await q('appearance').selectOption('dark');
        assert.equal(await root.getAttribute('data-appearance'), 'dark');
        await q('appearance').selectOption('light');
        await click('done');
        await page.setViewportSize({ width: 390, height: 445 });
        await q('to').focus();
        await q('to').scrollIntoViewIfNeeded();
        assert(await q('to').evaluate((el) => el.getBoundingClientRect().bottom < innerHeight));
        await page.setViewportSize({ width: 1280, height: 960 });
        await click('go');
        await q('body').waitFor({ state: 'visible' });
        assert.equal(calls.length, 1);
        assert.equal(calls[0].max_tokens, 10000);
        assert.match(calls[0].messages[0].content, /Output length: \[10000\] tokens\.$/);
        assert.equal((await status()).hidden, 1);
        await click('nav-archive');
        await q('diff').locator('summary').click();
        await q('comparison').filter({ hasText: 'awning' }).waitFor();
        await click('nav-write');
        await click('expand');
        await q('body').fill(diary.replace('awning', 'blue awning'));
        await page.keyboard.press('Escape');
        await q('anchor').locator('textarea').waitFor();
        assert.match(await q('body').inputValue(), /blue awning/);
        await click('apply');
        await wait(() => SillyTavern.getContext().chatMetadata.ifDiary?.active?.number === 1);
        await wait(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#enabled').disabled,
        );
        console.log('APPLY', await q('status').textContent());
        assert.equal((await status()).hidden, 57);
        const seen = await page.evaluate(() => window.observed.map((x) => x.content));
        const at = seen.findIndex((x) => x?.includes?.('blue awning'));
        assert(at >= 0 && seen.filter((x) => x?.includes?.('blue awning')).length === 1);
        assert.match(seen[at], /Off the page:/);
        assert.match(seen[at + 1], /Start a new Chat/i);
        console.log('Prompt placed immediately before chat history');
        await q('from').fill('51');
        await q('to').fill('100');
        await click('select');
        response = diary.replace('her name', 'Abby');
        await click('go');
        await q('body').waitFor();
        assert.match(calls[1].messages[0].content, /blue awning/);
        assert.match(calls[1].messages[0].content, /Event 56 /);
        assert.doesNotMatch(calls[1].messages[0].content, /Event 55 /);
        await snap('draft');
        await click('apply');
        await wait(() => SillyTavern.getContext().chatMetadata.ifDiary?.active?.number === 2);
        await wait(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#enabled').disabled,
        );
        assert.equal((await status()).hidden, 101);
        await click('closeDesk');
        const original = (await status()).chat;
        await page.evaluate(async () => {
            const mod = await import('/scripts/bookmarks.js');
            const fileName = await mod.createBranch(98);
            await SillyTavern.getContext().openCharacterChat(fileName);
        });
        const fork = await status();
        assert.equal(fork.count, 99);
        assert.equal(fork.active, 1);
        assert.equal(fork.hidden, 57);
        assert.equal(fork.archive, 0);
        assert(fork.manual);
        assert(!fork.content.includes('Abby'));
        await page.evaluate((name) => SillyTavern.getContext().openCharacterChat(name), original);
        assert.equal((await status()).active, 2);
        assert.equal((await status()).hidden, 101);
        console.log('PASS Character v1, v2, branch 98, manual hide, source unchanged');
        await display();
        await click('nav-archive');
        assert.equal(await q('versions').locator('.plate').count(), 2);
        await q('versions').locator('button').last().click();
        await root.locator('.inspect').getByText('Compare', { exact: true }).click();
        await q('comparison').filter({ hasText: 'Abby' }).waitFor();
        await q('versions').locator('button').last().click();
        await root.locator('.inspect').getByText('Restore', { exact: true }).click();
        await root.locator('.inspect .primary').click();
        await wait(() => SillyTavern.getContext().chatMetadata.ifDiary?.active?.number === 3);
        await wait(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#enabled').disabled,
        );
        const restored = await status();
        assert.equal(restored.hidden, 57);
        assert.equal(restored.archive, 2);
        assert(restored.manual);
        assert(!restored.content.includes('Abby'));
        await click('nav-journal');
        await click('clearBook');
        assert.match(await root.locator('.inspect pre').innerText(), /3 versions/);
        await page.keyboard.press('Escape');
        assert.equal((await status()).active, 3);
        await click('clearBook');
        await root.locator('.inspect .danger').click();
        await q('status').filter({ hasText: 'Deleted the book' }).waitFor();
        const cleared = await status();
        assert.equal(cleared.active, undefined);
        assert.equal(cleared.archive, 0);
        assert.equal(cleared.hidden, 1);
        assert(cleared.manual);
        assert.equal(cleared.count, 150);
        assert.equal(await q('from').inputValue(), '0');
        assert.equal(await q('profile').inputValue(), 'if-test');
        assert(
            !(await page.evaluate(() =>
                SillyTavern.getContext().extensionPrompts.ifDiary.value.includes('awning'),
            )),
        );
        console.log('PASS cancel and clear book, archive, manual visibility, profile and injection');
        await click('closeDesk');
        await seed(8);
        await display();
        assert(!(await status()).active);
        await click('gm');
        await click('select');
        response = gm;
        stop = 'length';
        await click('go');
        await page.waitForFunction(() =>
            document
                .querySelector('#ifd-overlay')
                .shadowRoot.querySelector('#status')
                .textContent.includes('limit'),
        );
        assert.equal((await status()).hidden, 0);
        stop = 'stop';
        await click('go');
        await q('body').waitFor({ state: 'visible' });
        await click('apply');
        await wait(() => SillyTavern.getContext().chatMetadata.ifDiary?.active?.number === 1);
        await wait(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#enabled').disabled,
        );
        assert.match((await status()).content, /\[NPC N001\]/);
        assert.equal((await status()).hidden, 8);
        await click('nav-journal');
        await q('people').locator('summary').click();
        await snap('gm');
        assert.equal(await q('npc').locator('input').count(), 2);
        await q('npc').locator('input').nth(1).check();
        await wait(() => SillyTavern.getContext().chatMetadata.ifDiary?.pins.includes('N002'));
        await wait(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#enabled').disabled,
        );
        await click('injection');
        assert.match(await root.locator('.inspect pre').textContent(), /Waiting for a package/);
        await page.keyboard.press('Escape');
        await click('nav-settings');
        await click('enabled');
        await wait(
            () => !document.querySelector('#ifd-overlay').shadowRoot.querySelector('#enabled').disabled,
        );
        assert.equal((await status()).hidden, 0);
        assert.equal(await page.evaluate(() => SillyTavern.getContext().extensionPrompts.ifDiary.value), '');
        await click('closeDesk');
        await page.setViewportSize({ width: 390, height: 844 });
        const drawer = page.locator('#rm_extensions_block.openDrawer');
        const dock = page.locator('#ifd-dock');
        await page.locator('#extensions-settings-button .drawer-toggle').click();
        await drawer.waitFor();
        await page.locator('#ifd-shell .inline-drawer-toggle b').click();
        await dock.locator('.panel').waitFor();
        await dock.locator('#nav-write').click();
        await dock.locator('#prompt').tap();
        await root.locator('.inspect .link').tap();
        assert((await drawer.isVisible()) && (await dock.isVisible()));
        await dock.locator('#prompt').click();
        await page.keyboard.press('Escape');
        await root.locator('.inspect').waitFor({ state: 'hidden' });
        assert((await drawer.isVisible()) && (await dock.isVisible()));
        await dock.locator('#pop').tap();
        await click('prompt');
        await root.locator('.inspect .link').click();
        await q('closeDesk').tap();
        await dock.locator('.panel').waitFor();
        assert((await drawer.isVisible()) && (await dock.isVisible()));
        await snap('drawer');
        console.log(
            'PASS unpinned extension drawer stays open after touch, click, Escape and nested dialogs',
        );
        assert.equal(calls.length, 4);
        assert.deepEqual(errors, []);
        console.log('PASS new chat, GM, truncated result, stable IDs, mobile, no extra API calls');
    } catch (e) {
        console.log(e, errors);
        console.log(
            'Last state',
            await root
                .locator('.panel')
                .innerText({ timeout: 800 })
                .catch(() => null),
        );
        await snap('failure');
        process.exitCode = 1;
    } finally {
        await browser.close();
    }
})();

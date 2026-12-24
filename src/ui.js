import { describe, ranges, diffLines, covered, valid, restore, toReveal } from './book.js';
import { prepareText, readGM, scene } from './prompts.js';
import { customModelId } from './st.js';
import { mountUpdates } from './updates.js';
import { avatar, icon, kofi, discord, pencil, plate, quill, ribbon, underline, wave } from './drawings.js';
import { getLanguage, getLocale, t } from './i18n.js';

const fmt = (n) => Number(n).toLocaleString(getLocale());
const spanText = (indices) => describe(ranges(indices));
const label = (v) => 'v' + v.number + ' · ' + describe(v.ranges);
const element = (type, text, cls = '') => {
    const el = document.createElement(type);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
};
function button(text, click, cls = 'link') {
    const el = element('button', text, cls);
    el.type = 'button';
    el.onclick = click;
    return el;
}
function surface(host) {
    const root = host.attachShadow({ mode: 'open' });
    const style = element('link');
    style.rel = 'stylesheet';
    style.href = new URL('../src/panel.css', import.meta.url).href;
    root.append(style);
    return root;
}
const pageIds = ['write', 'journal', 'archive', 'settings'];
const template = () => `
<header>
    ${avatar}
    <div class="grow"><div class="caps" id="imprint">${t('app.imprint')}</div><h2 id="heading">IF Diary</h2></div>
    <button class="key" id="pop" title="${t('header.pop')}" aria-label="${t('header.pop')}" data-i18n-title="header.pop" data-i18n-aria="header.pop">${icon('expand')}</button>
    <button class="key" id="closeDesk" title="${t('header.close')}" aria-label="${t('header.close')}" data-i18n-title="header.close" data-i18n-aria="header.close" hidden>${icon('close')}</button>
</header>
<main id="scroll">
    <div id="status" class="notice" role="status" hidden></div>
    <div id="empty" class="note" hidden>${pencil}<div class="caps" data-i18n="empty.title">${t('empty.title')}</div>
        <p data-i18n="empty.body">${t('empty.body')}</p>${underline(8)}
    </div>
    <button id="retryOpen" class="primary" hidden data-i18n="empty.retry">${t('empty.retry')}</button>
    <div id="work">
        <section id="write" aria-label="${t('write.aria')}" data-i18n-aria="write.aria">
            <div id="compose">
                <button id="hero" class="sticker" title="${t('write.hero')}">
                    <span id="cover"></span>
                    <span class="hero-info">
                        <span class="caps" id="live"></span>
                        <strong id="characterName"></strong>
                        <span class="sub chat" id="chat"></span>
                        <span class="hero-progress">
                            <span class="row"><span id="recorded" class="caps"></span><strong id="percent"></strong></span>
                            <span class="track"><span id="completion"></span></span>
                        </span>
                    </span>
                    ${ribbon}
                </button>
                <div class="pen-heading">
                    <h3 id="writeTitle">${t('write.title.character')}</h3>
                    <div class="modes" role="group" aria-label="${t('write.modes.aria')}" data-i18n-aria="write.modes.aria">
                        <button id="character" title="${t('write.character.title')}" data-i18n-title="write.character.title">Character${underline(8)}</button>
                        <button id="gm" title="${t('write.gm.title')}" data-i18n-title="write.gm.title">Game Master${underline(10)}</button>
                    </div>
                    ${quill}
                </div>
                <div class="range-heading row"><strong data-i18n="write.range">${t('write.range')}</strong><span class="caps" id="total"></span></div>
                <div class="grid pair">
                    <label><span data-i18n="write.from">${t('write.from')}</span><input type="number" min="0" inputmode="numeric" id="from" placeholder="…"></label>
                    <label><span data-i18n="write.to">${t('write.to')}</span><input type="number" min="0" inputmode="numeric" id="to" placeholder="…"></label>
                </div>
                <div class="row" id="meter"><strong id="count"></strong><span id="portion" class="sub"></span></div>
                <div class="track" id="bar" aria-hidden="true"></div>
                <div class="row sub"><span data-i18n="write.totalInput">${t('write.totalInput')}</span><span id="tokens"></span></div>
                <div class="sub" id="overlap" hidden></div>
            </div>
            <div class="row" id="autoRow"><label class="checkbox"><input id="auto" type="checkbox"><span data-i18n="write.auto">${t('write.auto')}</span></label><span id="hide" class="sub"></span></div>
            <div role="alert" id="error" hidden></div>
            <button id="setup" class="primary" hidden data-i18n="write.setup">${t('write.setup')}</button>
            <button id="select" class="primary"></button>
            <button id="go" class="primary" hidden data-i18n="write.draft">${t('write.draft')}</button>
            <button id="stop" class="danger full" hidden data-i18n="write.stop">${t('write.stop')}</button>
            <div id="anchor"></div>
            <div class="links">
                <button class="link" id="prompt" data-i18n="write.prompt">${t('write.prompt')}</button>
                <button class="link" id="editPrompt" data-i18n="prompt.edit">${t('prompt.edit')}</button>
                <button class="profile-link" id="changeProfile">${icon('settings')}<span id="profileName"></span></button>
            </div>
        </section>
        <section id="journal" aria-label="${t('journal.aria')}" data-i18n-aria="journal.aria" hidden>
            <div class="detail">
                <div id="detailCover"></div>
                <div class="grow">
                    <div class="caps" id="bookMode"></div>
                    <h3 id="journalName"></h3>
                    <p class="sub" id="journalChat"></p>
                </div>
            </div>
            <div class="figures">
                <div><strong id="seen"></strong><span class="caps" data-i18n="journal.recorded">${t('journal.recorded')}</span></div>
                <div><strong id="unseen"></strong><span class="caps" data-i18n="journal.unseen">${t('journal.unseen')}</span></div>
                <div><strong id="numHidden"></strong><span class="caps" data-i18n="journal.hidden">${t('journal.hidden')}</span></div>
            </div>
            <div class="book-tools"><button id="clearBook" class="link danger" hidden>${icon('trash')}<span data-i18n="journal.clear">${t('journal.clear')}</span></button></div>
            <details id="people" hidden>
                <summary><span data-i18n="journal.people">${t('journal.people')}</span><span id="numPeople" class="aside"></span>${icon('down')}</summary>
                <div class="body"><p class="sub" data-i18n="journal.people.hint">${t('journal.people.hint')}</p><div id="npc"></div></div>
            </details>
            <details id="coverage">
                <summary><span data-i18n="journal.coverage">${t('journal.coverage')}</span><span class="aside" id="progress"></span>${icon('down')}</summary>
                <div class="body">
                    <div id="written"></div><div id="hidden"></div><div id="remain"></div>
                    <button class="link" id="reveal" data-i18n="journal.reveal">${t('journal.reveal')}</button>
                </div>
            </details>
            <details id="current" open>
                <summary><span data-i18n="journal.current">${t('journal.current')}</span><span id="currentName" class="aside"></span>${icon('down')}</summary>
                <div class="body">
                    <div class="row" id="reader"><span class="sub" id="bookLabel"></span><button class="link" id="read" data-i18n="journal.read">${t('journal.read')}</button></div>
                    <div id="currentText" class="page"></div>
                    <div id="blankBook" class="note" hidden>${pencil}<div class="caps" data-i18n="journal.blank.title">${t('journal.blank.title')}</div><p data-i18n="journal.blank.body">${t('journal.blank.body')}</p>${underline(8)}</div>
                    <div class="row"><button id="start" class="link"></button><button id="edit" class="link" data-i18n="journal.edit">${t('journal.edit')}</button><button id="injection" class="link" data-i18n="journal.injection">${t('journal.injection')}</button></div>
                </div>
            </details>
        </section>
        <section id="archive" aria-label="${t('archive.aria')}" data-i18n-aria="archive.aria" hidden>
            <details id="history" open>
                <summary><span data-i18n="archive.versions">${t('archive.versions')}</span><span class="aside" id="numVersions"></span>${icon('down')}</summary>
                <div class="body" id="versions"></div>
            </details>
            <details id="diff">
                <summary><span data-i18n="archive.diff">${t('archive.diff')}</span><span id="diffCount" class="aside"></span>${icon('down')}</summary>
                <div class="body"><div class="grid pair"><label><span data-i18n="archive.left">${t('archive.left')}</span><select id="left"></select></label><label><span data-i18n="archive.right">${t('archive.right')}</span><select id="right"></select></label></div><div class="page" id="comparison"></div></div>
            </details>
        </section>
        <button id="retry" class="link" hidden></button>
    </div>
    <section id="settings" aria-label="${t('settings.aria')}" data-i18n-aria="settings.aria" hidden>
        <div id="defaults">
            <div class="pen-heading"><h3 data-i18n="settings.write">${t('settings.write')}</h3><p class="sub" data-i18n="settings.write.sub">${t('settings.write.sub')}</p>${quill}</div>
            <div class="grid config">
                <label><span data-i18n="settings.profile">${t('settings.profile')}</span><select id="profile"></select></label>
                <label><span data-i18n="settings.modelId">${t('settings.modelId')}</span>
                    <input id="modelId" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="modelHint">
                </label>
                <label><span data-i18n="settings.context">${t('settings.context')}</span><input inputmode="numeric" type="text" id="input" autocomplete="off"></label>
                <label><span data-i18n="settings.size">${t('settings.size')}</span><input inputmode="numeric" type="text" id="output" autocomplete="off"></label>
            </div>
            <div class="sub" id="capacity"></div>
            <p class="sub" id="modelHint" data-i18n="settings.modelHint">${t('settings.modelHint')}</p>
            <button class="link" id="promptSettings" data-i18n="prompt.edit">${t('prompt.edit')}</button>
        </div>
        <h3 data-i18n="settings.chat">${t('settings.chat')}</h3>
        <label class="checkbox"><input type="checkbox" id="enabled"><span data-i18n="settings.enabled">${t('settings.enabled')}</span></label>
        <p class="sub" data-i18n="settings.enabled.hint">${t('settings.enabled.hint')}</p>
        <h3 data-i18n="settings.appearance">${t('settings.appearance')}</h3>
        <label><span data-i18n="settings.paper">${t('settings.paper')}</span><select id="appearance">
            <option value="light" data-i18n="settings.light">${t('settings.light')}</option><option value="dark" data-i18n="settings.dark">${t('settings.dark')}</option><option value="auto" data-i18n="settings.auto">${t('settings.auto')}</option>
        </select></label>
        <label><span data-i18n="settings.language">${t('settings.language')}</span><select id="language">
            <option value="en">English</option><option value="vi">Tiếng Việt</option>
        </select></label>
        <button class="primary" id="done" data-i18n="settings.done">${t('settings.done')}</button>
    </section>
    <footer class="signature">
        <span>venoverse${underline(7)}</span>
        <a id="kofi" href="https://ko-fi.com/holimo" target="_blank" rel="noopener noreferrer" aria-label="Ko-fi" title="Ko-fi">${kofi}</a>
        <a id="discord" href="https://discord.com/users/1148686772281278585" target="_blank" rel="noopener noreferrer" aria-label="${t('signature.discord')}" data-i18n-aria="signature.discord" title="Discord · 1148686772281278585">${discord}</a>
    </footer>
</main>
<nav aria-label="IF Diary">${wave}
    ${pageIds
        .map(
            (id) => `<button id="nav-${id}" aria-controls="${id}">
        ${icon(id)}<span data-i18n="nav.${id}">${t('nav.' + id)}</span>${underline(2)}</button>`,
        )
        .join('')}
</nav>`;

const editorHTML = () => `<div class="row"><h3 id="title">${t('editor.title')}</h3><button class="link" id="expand">${icon('expand')}<span id="sizeLabel">${t('editor.expand')}</span></button></div>
<textarea id="body" rows="9" spellcheck="false" aria-labelledby="title"></textarea>
<div class="row sub"><span id="size"></span><span id="draftRange"></span></div>
<div class="sub changes" id="changed"></div>
<div id="validation" role="alert"></div>
<div class="buttons"><button id="apply" class="primary"><span id="applyText">${t('editor.apply')}</span></button>
<div class="actions"><button id="again" class="link">${icon('redo')}<span id="againText">${t('editor.rewrite')}</span></button><button id="remove" class="link danger">${t('editor.remove')}</button></div></div>
<div id="editorStatus" role="status" hidden></div>`;

export function mount(app) {
    const shell = element('div', undefined, 'extension_container');
    shell.id = 'ifd-shell';
    shell.innerHTML = `<div class="inline-drawer">
        <div class="inline-drawer-toggle inline-drawer-header">
            <b><i class="fa-solid fa-book-bookmark"></i> IF Diary</b>
            <button type="button" id="ifd-update">${icon('redo')}<span></span></button>
            <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
        </div>
        <div class="inline-drawer-content"><div id="ifd-dock"></div></div>
    </div>`;
    (
        document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings')
    ).append(shell);
    const host = element('div');
    host.id = 'ifd-overlay';
    document.body.append(host);
    const dock = surface(shell.querySelector('#ifd-dock')),
        overlay = surface(host);
    // ST closes unpinned drawers on outside touches and Escape. Shadow DOM
    // retargets dialog input to the overlay host, which is outside the drawer.
    // Let the native dialog handle dismissal, and leave the rest of ST alone.
    for (const event of ['mousedown', 'touchstart', 'keydown']) {
        overlay.addEventListener(event, (e) => e.stopPropagation(), { passive: true });
    }
    function theme() {
        let appearance = app.config.appearance || 'light';
        if (appearance === 'auto') {
            const [r, g, b] = getComputedStyle(document.body).color.match(/\d+/g).map(Number);
            appearance = r * 0.3 + g * 0.59 + b * 0.11 > 140 ? 'dark' : 'light';
        }
        for (const s of [dock, overlay]) s.host.dataset.appearance = appearance;
    }
    theme();
    new MutationObserver(theme).observe(document.body, {
        attributes: true,
        attributeFilter: ['style', 'class'],
    });
    const panel = element('div', undefined, 'panel');
    const editor = element('div', undefined, 'editor');
    panel.innerHTML = template();
    editor.innerHTML = editorHTML();
    dock.append(panel);
    panel.querySelector('#anchor').append(editor);
    const $ = (id) => panel.querySelector('#' + id) || editor.querySelector('#' + id);
    const text = (id, s) => {
        $(id).textContent = s;
    };
    const show = (id, v) => {
        $(id).hidden = !v;
    };
    const bind = (id, fn) => {
        $(id).onclick = fn;
    };
    let currentPage = 'write',
        updates;
    function navigate(id) {
        currentPage = id;
        for (const key of pageIds) {
            show(key, key === id);
            const nav = $('nav-' + key);
            if (key === id) nav.setAttribute('aria-current', 'page');
            else nav.removeAttribute('aria-current');
        }
        if (!app.busy && !$('status').classList.contains('bad')) status('');
        text('heading', id === 'write' ? 'IF Diary' : t('nav.' + id));
        text('imprint', id === 'write' ? t('app.imprint') : 'IF Diary');
        show('empty', id !== 'settings' && !app.book && !app.failed);
        $('scroll').scrollTop = 0;
    }
    for (const key of pageIds) bind('nav-' + key, () => navigate(key));
    bind('hero', () => navigate('journal'));
    bind('start', () => navigate('write'));
    bind('done', () => navigate('write'));
    bind('changeProfile', () => navigate('settings'));
    bind('setup', () => {
        navigate('settings');
        $('profile').focus({ preventScroll: true });
    });
    bind('read', () => readVersion(app.book.active));
    $('appearance').onchange = () => {
        app.configure('appearance', $('appearance').value);
        theme();
    };
    $('language').onchange = () => app.configure('language', $('language').value);
    function modal(name, cls) {
        const d = element('dialog', undefined, cls);
        d.lang = getLanguage();
        d.setAttribute('aria-label', name);
        overlay.append(d);
        return d;
    }
    const desk = modal('IF Diary', 'desk'),
        big = modal(t('modal.review'), 'wide'),
        inspect = modal(t('modal.detail'), 'wide inspect');
    const promptEditor = modal(t('prompt.edit'), 'wide');
    function openPromptEditor() {
        if (promptEditor.open) return;
        const names = {
            character: t('prompt.character'),
            gm: t('prompt.gm'),
            'character-inject': t('prompt.characterInject'),
            'gm-inject': t('prompt.gmInject'),
        };
        const drafts = {};
        const header = element('div', undefined, 'row');
        header.append(element('strong', t('prompt.edit')), button(t('header.close'), () => promptEditor.close()));
        const label = element('label', t('prompt.template'));
        const select = element('select');
        for (const [key, name] of Object.entries(names)) select.append(new Option(name, key));
        label.append(select);
        const input = element('textarea');
        input.setAttribute('aria-label', t('prompt.content'));
        input.spellcheck = false;
        const feedback = element('div', '', 'sub');
        feedback.setAttribute('role', 'status');
        const actions = element('div', undefined, 'row');
        const load = () => {
            input.value = drafts[select.value] ?? app.templates[select.value];
            feedback.textContent = '';
        };
        select.onchange = load;
        input.oninput = () => {
            drafts[select.value] = input.value;
            feedback.textContent = '';
        };
        actions.append(
            button(t('prompt.reset'), () => {
                drafts[select.value] = app.defaultTemplates[select.value];
                load();
                feedback.textContent = t('prompt.resetHint');
            }),
            button(t('prompt.save'), () => {
                try {
                    app.setPromptTemplate(select.value, input.value);
                    delete drafts[select.value];
                    load();
                    feedback.textContent = t('prompt.saved');
                } catch (e) {
                    feedback.textContent = e.message;
                }
            }, 'primary'),
        );
        promptEditor.replaceChildren(
            header, label,
            element('p', t('prompt.hint'), 'sub'),
            input, actions, feedback,
        );
        select.value = app.mode === 'gm' ? 'gm' : 'character';
        load();
        promptEditor.showModal();
    }
    bind('editPrompt', openPromptEditor);
    bind('promptSettings', openPromptEditor);
    function openDesk() {
        if (desk.open) return;
        desk.append(panel);
        show('closeDesk', true);
        show('pop', false);
        desk.showModal();
        app.refresh();
    }
    desk.onclose = () => {
        if (!desk.open) {
            dock.append(panel);
            show('closeDesk', false);
            show('pop', true);
        }
    };
    bind('pop', openDesk);
    bind('closeDesk', () => desk.close());
    function launcher() {
        const menu = document.getElementById('extensionsMenu');
        if (!menu || document.getElementById('ifd-wand')) return;
        const item = element('div', undefined, 'list-group-item flex-container flexGap5');
        item.id = 'ifd-wand';
        item.tabIndex = 0;
        item.setAttribute('role', 'button');
        item.innerHTML =
            '<div class="fa-solid fa-book-bookmark extensionsMenuExtensionButton"></div><span>IF Diary</span>';
        item.onclick = openDesk;
        item.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') openDesk();
        };
        menu.append(item);
    }
    launcher();
    function closeEditor() {
        if (big.open) big.close();
        $('anchor').append(editor);
        text('sizeLabel', t('editor.expand'));
    }
    function openEditor() {
        if (!app.draft || big.open) return;
        big.append(editor);
        text('sizeLabel', t('editor.collapse'));
        big.showModal();
        $('body').focus({ preventScroll: true });
    }
    big.onclose = () => {
        if (!big.open) closeEditor();
    };
    function preview(title, body, yes, fn, destructive = false) {
        const head = element('div', undefined, 'row');
        head.append(
            element('strong', title),
            button(t('preview.close'), () => inspect.close()),
        );
        const pre = element('pre', body);
        inspect.replaceChildren(head, pre);
        if (yes)
            inspect.append(
                button(
                    yes,
                    () => {
                        inspect.close();
                        fn();
                    },
                    destructive ? 'danger full' : 'primary full',
                ),
            );
        inspect.setAttribute('aria-label', title);
        if (!inspect.open) inspect.showModal();
        else head.querySelector('button').focus();
        inspect.scrollTop = 0;
    }
    function applyStatic() {
        const lang = getLanguage();
        panel.lang = editor.lang = lang;
        desk.lang = big.lang = inspect.lang = promptEditor.lang = lang;
        big.setAttribute('aria-label', t('modal.review'));
        inspect.setAttribute('aria-label', t('modal.detail'));
        promptEditor.setAttribute('aria-label', t('prompt.edit'));
        for (const root of [panel, editor]) {
            for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
            for (const el of root.querySelectorAll('[data-i18n-title]'))
                el.title = t(el.dataset.i18nTitle);
            for (const el of root.querySelectorAll('[data-i18n-aria]'))
                el.setAttribute('aria-label', t(el.dataset.i18nAria));
        }
        $('heading').textContent = currentPage === 'write' ? 'IF Diary' : t('nav.' + currentPage);
        $('imprint').textContent = currentPage === 'write' ? t('app.imprint') : 'IF Diary';
        updates?.refresh();
    }
    updates = mountUpdates(shell.querySelector('#ifd-update'), preview);
    applyStatic();
    navigate('write');
    bind('expand', () => (big.open ? closeEditor() : openEditor()));
    bind('select', () => {
        app.confirmed = true;
        meter();
        if (!$('go').disabled) $('go').focus({ preventScroll: true });
    });
    bind('go', () => app.write());
    bind('again', () => (app.request ? app.request.abort() : app.write(true)));
    bind('stop', () => app.request?.abort());
    bind('apply', () => app.apply());
    bind('remove', () =>
        preview(t('discard.title'), t('discard.body'), t('discard.yes'), () => app.discard()),
    );
    bind('edit', () => {
        navigate('write');
        app.edit();
    });
    bind('retryOpen', () => app.open());
    bind('retry', () => app.retryHide());
    bind('reveal', () => app.unhide());
    bind('clearBook', () => {
        if (!app.book || app.busy) return;
        const book = app.book;
        const versions = book.history.length + Number(!!book.active);
        const lost = [
            versions && t('clear.versions', { n: versions }),
            app.draft && t('clear.draft'),
            book.pins.length && t('clear.pins'),
        ].filter(Boolean);
        const consequence = lost.length
            ? t('clear.consequence', { items: lost.join(', ') })
            : t('clear.empty');
        const reveal = app.hidden.length ? t('clear.reveal', { n: app.hidden.length }) : '';
        preview(
            t('clear.title'),
            app.chatName + '\n\n' + consequence + reveal + '\n\n' + t('clear.body'),
            t('clear.yes'),
            () => app.clearBook(book),
            true,
        );
    });
    bind('injection', () =>
        preview(
            t('injection.title'),
            app.injection || (app.book.enabled ? t('injection.empty') : t('injection.off')),
        ),
    );
    bind('prompt', () =>
        preview(
            t('prompt.title'),
            app.prepared?.prompt ||
                app.templates[app.mode].replace('{{outputLimit}}', String(app.config.output)),
        ),
    );
    for (const mode of ['character', 'gm']) bind(mode, () => app.setMode(mode));
    $('enabled').onchange = () => app.enable($('enabled').checked);
    $('profile').onchange = () => app.configure('profile', $('profile').value);
    $('modelId').onchange = () => {
        const id = $('modelId').value.trim();
        $('modelId').value = id;
        app.setModelOverride(id);
    };
    $('auto').onchange = () => app.configure('auto', $('auto').checked);
    for (const id of ['input', 'output']) {
        $(id).oninput = () => {
            const n = $(id)
                .value.trim()
                .replace(/[.,\s]/g, '');
            app.configure(id, /^\d+$/.test(n) && Number.isSafeInteger(Number(n)) ? Number(n) : 0);
        };
        $(id).onblur = () => {
            $(id).value = fmt(app.config[id]);
        };
    }
    for (const id of ['from', 'to']) $(id).oninput = () => app.setRange($('from').value, $('to').value);
    $('body').oninput = () => {
        if (!app.draft) return;
        app.draft.text = $('body').value;
        checkEditor();
        if ($('diff').open) compare();
    };
    $('left').onchange = $('right').onchange = compare;
    $('diff').ontoggle = compare;

    function profiles() {
        const list = app.offered || [];
        $('profile').replaceChildren(new Option(t('profiles.choose'), ''));
        for (const p of list) $('profile').add(new Option(p.name, p.id));
        $('profile').value = app.config.profile;
        if (!list.length) text('capacity', t('profiles.create'));
    }
    function status(message, error = false) {
        for (const id of ['status', 'editorStatus']) {
            show(id, !!message);
            text(id, message);
            $(id).className = 'notice' + (error ? ' bad' : '');
        }
    }
    function reset() {
        closeEditor();
        if (inspect.open) inspect.close();
        for (const id of ['people', 'coverage', 'diff']) $(id).open = false;
        $('history').open = $('current').open = true;
        editor.hidden = true;
        $('body').value = '';
        for (const id of ['currentText', 'versions', 'npc', 'comparison']) $(id).replaceChildren();
        show('work', false);
        navigate('write');
        status('');
        profiles();
    }
    function meter() {
        const c = app.config,
            b = app.book,
            p = app.prepared;
        const profile = app.offered.find((s) => s.id === c.profile);
        const modelId = $('modelId');
        modelId.disabled = !profile || app.busy;
        modelId.placeholder = profile?.model || '';
        if (panel.getRootNode().activeElement !== modelId) modelId.value = customModelId(c);
        text('profileName', profile?.name || t('profiles.chooseApi'));
        $('changeProfile').title = profile?.name || t('profiles.chooseApi');
        if (app.offered.length)
            text(
                'capacity',
                p?.capacity
                    ? t('capacity.window', { n: fmt(p.capacity) })
                    : t('capacity.estimate'),
            );
        if (!b) return;
        let sel = { indices: [], spans: [], overlap: 0 };
        try {
            sel = app.selected;
        } catch {
            /* app.problem contains the message */
        }
        const n = sel.indices.length;
        const choosing = !app.draft && !app.request && !app.confirmed;
        show('setup', !profile && !app.request && !app.draft);
        show('changeProfile', !!profile || !!app.draft);
        show('select', choosing && !!profile);
        show('go', !!profile && !app.draft && !app.request && app.confirmed);
        text('select', n ? t('meter.select', { n: fmt(n) }) : t('meter.selectRange'));
        $('select').disabled = app.busy || !n || !profile;
        text(
            'count',
            app.confirmed ? t('meter.countSelected', { n: fmt(n) }) : t('meter.count', { n: fmt(n) }),
        );
        text('portion', p ? '≈ ' + fmt(p.portion) + ' token' : '');
        text(
            'tokens',
            (p ? '≈ ' + fmt(p.total) : n && !app.problem ? '…' : '0') + ' / ' + fmt(p?.available ?? c.input),
        );
        const hidden = sel.indices.filter((i) => !app.chat[i]?.is_system);
        text('hide', app.auto && b.enabled && hidden.length ? spanText(hidden) : '');
        const notes = [];
        if (sel.overlap)
            notes.push(t('meter.overlap', { n: sel.overlap, ranges: describe(sel.spans) }));
        if (n > hidden.length)
            notes.push(t('meter.hiddenNote', { n: n - hidden.length }));
        show('overlap', notes.length > 0);
        text('overlap', notes.join(' '));
        const old = new Set(covered(b.active)),
            next = new Set(sel.indices);
        const bar = $('bar');
        bar.replaceChildren();
        let prev;
        for (let i = 0; i < app.chat.length; i++) {
            const cls = old.has(i) ? 'done' : next.has(i) ? 'next' : 'left';
            if (prev !== cls) {
                bar.append(element('i', undefined, cls));
                prev = cls;
            }
            const node = bar.lastChild;
            node.style.flexGrow = 1 + Number(node.style.flexGrow);
        }
        let err = app.problem;
        const complete = !n && app.inputs[0] === '' && b.active && old.size === app.chat.length;
        if (complete) err = t('meter.complete');
        if (!profile && !complete && app.draft) err = t('meter.chooseProfile');
        if (b.active && app.mode !== b.active.mode)
            err = t('meter.modeMismatch', {
                mode: b.active.mode === 'gm' ? 'Game Master' : 'Character',
            });
        show('error', !!err && !app.draft?.editing);
        text('error', err);
        $('error').classList.toggle('ok', !!complete && app.mode === b.active.mode);
        $('go').disabled = app.busy || !app.confirmed || !p || !!err;
        $('again').disabled = app.request ? false : app.busy || !profile || !!err;
        text('againText', app.request ? t('write.stop') : t('editor.rewrite'));
    }
    function checkEditor() {
        const d = app.draft;
        if (!d) return;
        let err = '',
            changed = '';
        try {
            const result = prepareText(d.text, d.mode, app.book.active);
            if (result.changes.length)
                changed = t('editor.changed', { changes: result.changes.join(' · ') });
        } catch (e) {
            err = e.message;
        }
        text('changed', changed);
        text('validation', err);
        text(
            'size',
            t('editor.size', {
                chars: fmt(d.text.length),
                limit: fmt(d.editing ? app.config.output : d.limit),
            }),
        );
        $('apply').disabled = app.busy || !!err;
    }

    let choices = new Map();
    function compare() {
        if (!$('diff').open) return;
        const before = choices.get($('left').value)?.text ?? '',
            after = choices.get($('right').value)?.text ?? '';
        const lines = diffLines(before, after);
        const a = lines.filter((l) => l.op === '+').length,
            r = lines.filter((l) => l.op === '-').length;
        text('diffCount', '+' + a + '  −' + r);
        const box = $('comparison');
        box.replaceChildren();
        if (!a && !r) {
            box.textContent = t('compare.none');
            return;
        }
        for (const { op, line } of lines)
            box.append(element(op === '+' ? 'ins' : op === '-' ? 'del' : 'div', op + ' ' + line));
    }
    function history() {
        const b = app.book,
            active = b.active,
            versions = [active, ...[...b.history].reverse()].filter(Boolean);
        choices = new Map([['empty', { text: '' }], ...versions.map((v) => [v.id, v])]);
        if (app.draft) choices.set('draft', app.draft);
        for (const id of ['left', 'right']) {
            $(id).replaceChildren(new Option(t('compare.emptyBook'), 'empty'));
            for (const v of versions) $(id).add(new Option(label(v), v.id));
            if (app.draft) $(id).add(new Option(t('compare.draft'), 'draft'));
        }
        $('left').value = (app.draft ? active?.id : active?.parent) || 'empty';
        $('right').value = app.draft ? 'draft' : active?.id || 'empty';
        text('diffCount', '');
        compare();
        const list = $('versions');
        list.replaceChildren();
        text('numVersions', versions.length ? t('versions.count', { n: versions.length }) : t('versions.none'));
        if (!versions.length) {
            const message = element('div', undefined, 'note');
            message.innerHTML =
                pencil +
                '<div class="caps">' +
                t('versions.emptyTitle') +
                '</div><p>' +
                t('versions.emptyBody') +
                '</p>' +
                underline(8);
            list.append(message);
            return;
        }
        list.append(element('p', t('versions.hint'), 'sub'));
        const shelf = element('div', undefined, 'shelf');
        for (const v of versions) {
            const current = v === active;
            const tile = button('', () => readVersion(v), 'version');
            tile.setAttribute('aria-label', (current ? t('versions.inUse') : t('versions.view')) + label(v));
            tile.innerHTML = plate(v.number, v.mode, !current) + (current ? ribbon : '');
            tile.append(
                element('strong', label(v)),
                element('span', new Date(v.at).toLocaleDateString(getLocale()), 'caps'),
            );
            shelf.append(tile);
        }
        list.append(shelf);
    }
    function readVersion(v) {
        const current = v.id === app.book.active?.id;
        preview(label(v), v.text);
        const stamp =
            (current ? t('versions.inUseStamp') : t('versions.savedStamp')) +
            ' · ' +
            new Date(v.at).toLocaleString(getLocale());
        inspect.querySelector('pre').before(element('div', stamp, 'sub'));
        if (current) return;
        const actions = element('div', undefined, 'actions');
        const roll = button(t('versions.restore'), () => {
            const restored = restore(app.book, v.id, app.chat);
            const indices = toReveal(restored, app.chat);
            preview(
                t('versions.restoreTitle'),
                t('versions.restoreBody', {
                    label: label(v),
                    n: indices.length,
                    range: indices.length ? ' · ' + spanText(indices) : '',
                }),
                t('versions.restore'),
                () => app.rollback(v.id),
            );
        });
        roll.disabled = app.busy || !!app.draft || !valid(v, app.chat);
        actions.append(
            button(t('versions.compare'), () => {
                inspect.close();
                $('diff').open = true;
                $('left').value = v.id;
                $('right').value = app.book.active?.id || 'empty';
                compare();
                $('diff').scrollIntoView({ block: 'start' });
            }),
            roll,
        );
        inspect.append(actions);
    }
    function people() {
        const a = app.book.active;
        show('people', a?.mode === 'gm');
        $('npc').replaceChildren();
        if (a?.mode !== 'gm') return;
        const gm = readGM(a.text),
            shown = scene(gm, app.chat, app.book.pins);
        text('numPeople', t('people.count', { shown: shown.length, total: gm.npcs.size }));
        for (const n of gm.npcs.values()) {
            const row = element('div', undefined, 'row'),
                label = element('label', undefined, 'checkbox');
            const cb = element('input');
            cb.type = 'checkbox';
            cb.checked = app.book.pins.includes(n.id);
            cb.disabled = app.busy;
            cb.onchange = () => app.pin(n.id, cb.checked);
            label.append(cb, document.createTextNode(n.name + ' · ' + n.id));
            row.append(
                label,
                button(shown.includes(n) ? t('people.injecting') : t('people.view'), () =>
                    preview(n.name, n.block),
                ),
            );
            $('npc').append(row);
        }
    }
    function render(force = false) {
        const b = app.book,
            c = app.config,
            d = app.draft;
        applyStatic();
        for (const id of ['input', 'output'])
            if (panel.getRootNode().activeElement !== $(id)) $(id).value = fmt(c[id]);
        $('enabled').checked = !!b?.enabled;
        $('enabled').disabled = !b || app.busy;
        $('appearance').value = c.appearance || 'light';
        $('language').value = getLanguage();
        theme();
        const name = app.characterName;
        const title = app.chatName.startsWith(name + ' · ')
            ? app.chatName.slice(name.length + 3)
            : app.chatName;
        text('characterName', name);
        text('journalName', name);
        text('chat', title);
        text('journalChat', title);
        $('chat').title = app.chatName;
        $('hero').title = t('hero.title', { chat: app.chatName });
        show('work', !!b);
        show('empty', $('settings').hidden && !b && !app.failed);
        show('retryOpen', app.failed);
        if (!b) {
            meter();
            return;
        }
        const a = b.active;
        const mode = a?.mode || app.mode;
        const edition = a?.number || 1;
        const cover = plate(edition, mode);
        $('cover').innerHTML = cover;
        $('detailCover').innerHTML = cover;
        text('bookMode', mode === 'gm' ? 'Game Master' : 'Character');
        text('live', b.enabled ? t('status.on') : t('status.off'));
        $('live').classList.toggle('on', b.enabled);
        for (const id of ['character', 'gm']) {
            $(id).setAttribute('aria-pressed', String(id === app.mode));
            $(id).disabled = app.busy || !!d;
        }
        text(
            'total',
            app.chat.length
                ? t('render.totalRange', { n: fmt(app.chat.length), last: app.chat.length - 1 })
                : t('render.total', { n: 0 }),
        );
        text('writeTitle', app.mode === 'gm' ? t('write.title.gm') : t('write.title.character'));
        for (const [k, id] of ['from', 'to'].entries()) {
            $(id).max = app.chat.length - 1;
            $(id).value = app.inputs[k];
            $(id).disabled = app.busy || !!d;
        }
        $('auto').checked = c.auto;
        $('auto').disabled = !b.enabled || app.saving;
        show('compose', !d);
        show('autoRow', !d?.editing);
        show('stop', !d && !!app.request);
        if (d && editor.hidden) $('scroll').scrollTop = 0;
        editor.hidden = !d;
        if (d) {
            text('title', d.editing ? t('editor.editCurrent') : t('editor.title'));
            text('draftRange', t('editor.range', { ranges: describe(d.ranges) }));
            text('applyText', d.editing ? t('editor.save') : t('editor.apply'));
            text('remove', d.editing ? t('editor.cancelEdit') : t('editor.remove'));
            show('again', !d.editing);
            $('remove').disabled = app.busy;
            $('body').readOnly = app.busy;
            if (force || $('body').value !== d.text) $('body').value = d.text;
            checkEditor();
        }
        text('currentName', a ? label(a) : t('render.currentNone'));
        text(
            'bookLabel',
            a
                ? (a.mode === 'gm' ? 'Game Master' : 'Character') +
                      ' · ' +
                      t('render.chars', { n: fmt(a.text.length) })
                : '',
        );
        text('currentText', a?.text || t('render.noApproved'));
        show('blankBook', !a);
        show('currentText', !!a);
        show('reader', !!a);
        show('start', !a);
        text('start', d ? t('render.viewDraft') : t('journal.start'));
        show('edit', !!a);
        $('edit').disabled = !!d || app.busy;
        const used = covered(a),
            seen = new Set(used);
        const total = app.chat.length;
        const percent = total ? Math.floor((100 * used.length) / total) : 0;
        text('recorded', t('render.recorded', { n: fmt(used.length), total: fmt(total) }));
        text('percent', percent + '%');
        $('completion').style.width = percent + '%';
        text('seen', fmt(used.length));
        text('unseen', fmt(total - used.length));
        text('numHidden', fmt(app.hidden.length));
        show('clearBook', !!(a || b.history.length || d || b.pins.length || app.hidden.length));
        $('clearBook').disabled = app.busy;
        text('progress', t('render.progress', { n: used.length, total: app.chat.length }));
        text('written', t('render.written', { ranges: describe(a?.ranges) }));
        text('hidden', t('render.hidden', { ranges: spanText(app.hidden) }));
        text(
            'remain',
            t('render.remain', {
                ranges: spanText(app.chat.flatMap((_, i) => (seen.has(i) ? [] : [i]))),
            }),
        );
        show('reveal', app.hidden.length > 0);
        $('reveal').disabled = app.busy;
        show('retry', b.enabled && !!app.pendingHide.length);
        $('retry').disabled = app.busy;
        text('retry', t('render.retry', { ranges: describe(app.pendingHide) }));
        people();
        history();
        meter();
    }
    return { launcher, profiles, status, reset, render, meter, editor: openEditor, closeEditor };
}

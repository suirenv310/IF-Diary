import { describe, ranges, diffLines, covered, valid, restore, toReveal } from './book.js';
import { prepareText, readGM, scene } from './prompts.js';
import { mountUpdates } from './updates.js';
import { avatar, icon, kofi, discord, pencil, plate, quill, ribbon, underline, wave } from './drawings.js';

const fmt = (n) => Number(n).toLocaleString('vi-VN');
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
const pages = {
    write: ['Viết sổ', 'IF Diary'],
    journal: ['Sổ tay', 'Sổ tay'],
    archive: ['Lịch sử', 'Lịch sử'],
    settings: ['Cài đặt', 'Cài đặt'],
};
const template = `
<header>
    ${avatar}
    <div class="grow"><div class="caps" id="imprint">Imaginary Friend</div><h2 id="heading">IF Diary</h2></div>
    <button class="key" id="pop" title="Mở cửa sổ riêng" aria-label="Mở cửa sổ riêng">${icon('expand')}</button>
    <button class="key" id="closeDesk" title="Đóng" aria-label="Đóng" hidden>${icon('close')}</button>
</header>
<main id="scroll">
    <div id="status" class="notice" role="status" hidden></div>
    <div id="empty" class="note" hidden>${pencil}<div class="caps">Trang đầu tiên</div>
        <p>Mở một cuộc trò chuyện để bắt đầu viết sổ.</p>${underline(8)}
    </div>
    <button id="retryOpen" class="primary" hidden>Thử nạp lại sổ</button>
    <div id="work">
        <section id="write" aria-label="Viết sổ">
            <div id="compose">
                <button id="hero" class="sticker" title="Mở sổ tay">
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
                    <h3 id="writeTitle">Viết nhật ký</h3>
                    <div class="modes" role="group" aria-label="Chế độ viết">
                        <button id="character" title="Nhật ký ngôi thứ nhất">Character${underline(8)}</button>
                        <button id="gm" title="Biên niên sử và hồ sơ NPC">Game Master${underline(10)}</button>
                    </div>
                    ${quill}
                </div>
                <div class="range-heading row"><strong>Khoảng tin</strong><span class="caps" id="total"></span></div>
                <div class="grid pair">
                    <label>Từ tin<input type="number" min="0" inputmode="numeric" id="from" placeholder="…"></label>
                    <label>Đến tin<input type="number" min="0" inputmode="numeric" id="to" placeholder="…"></label>
                </div>
                <div class="row" id="meter"><strong id="count"></strong><span id="portion" class="sub"></span></div>
                <div class="track" id="bar" aria-hidden="true"></div>
                <div class="row sub"><span>Tổng đầu vào</span><span id="tokens"></span></div>
                <div class="sub" id="overlap" hidden></div>
            </div>
            <div class="row" id="autoRow"><label class="checkbox"><input id="auto" type="checkbox">Ẩn tin sau khi áp dụng</label><span id="hide" class="sub"></span></div>
            <div role="alert" id="error" hidden></div>
            <button id="setup" class="primary" hidden>Chọn API Profile</button>
            <button id="select" class="primary"></button>
            <button id="go" class="primary" hidden>Viết bản nháp</button>
            <button id="stop" class="danger full" hidden>Dừng viết</button>
            <div id="anchor"></div>
            <div class="links">
                <button class="link" id="prompt">Xem prompt</button>
                <button class="link" id="editPrompt">Sửa prompt</button>
                <button class="profile-link" id="changeProfile">${icon('settings')}<span id="profileName"></span></button>
            </div>
        </section>
        <section id="journal" aria-label="Sổ tay" hidden>
            <div class="detail">
                <div id="detailCover"></div>
                <div class="grow">
                    <div class="caps" id="bookMode"></div>
                    <h3 id="journalName"></h3>
                    <p class="sub" id="journalChat"></p>
                </div>
            </div>
            <div class="figures">
                <div><strong id="seen"></strong><span class="caps">Đã ghi</span></div>
                <div><strong id="unseen"></strong><span class="caps">Chưa ghi</span></div>
                <div><strong id="numHidden"></strong><span class="caps">Đã ẩn</span></div>
            </div>
            <div class="book-tools"><button id="clearBook" class="link danger" hidden>${icon('trash')}Xóa sổ</button></div>
            <details id="people" hidden>
                <summary>Nhân vật<span id="numPeople" class="aside"></span>${icon('down')}</summary>
                <div class="body"><p class="sub">Tự chọn theo cảnh và 12 tin gần nhất. Đánh dấu để luôn chèn thêm một hồ sơ trong chat này.</p><div id="npc"></div></div>
            </details>
            <details id="coverage">
                <summary>Phạm vi đã ghi<span class="aside" id="progress"></span>${icon('down')}</summary>
                <div class="body">
                    <div id="written"></div><div id="hidden"></div><div id="remain"></div>
                    <button class="link" id="reveal">Hiện lại tin IF Diary đã ẩn</button>
                </div>
            </details>
            <details id="current" open>
                <summary>Sổ hiện tại<span id="currentName" class="aside"></span>${icon('down')}</summary>
                <div class="body">
                    <div class="row" id="reader"><span class="sub" id="bookLabel"></span><button class="link" id="read">Đọc toàn trang</button></div>
                    <div id="currentText" class="page"></div>
                    <div id="blankBook" class="note" hidden>${pencil}<div class="caps">Sổ trống</div><p>Trang đầu tiên vẫn đang chờ bạn.</p>${underline(8)}</div>
                    <div class="row"><button id="start" class="link">Viết trang đầu</button><button id="edit" class="link">Sửa sổ</button><button id="injection" class="link">Xem phần chèn</button></div>
                </div>
            </details>
        </section>
        <section id="archive" aria-label="Lịch sử" hidden>
            <details id="history" open>
                <summary>Lịch sử phiên bản<span class="aside" id="numVersions"></span>${icon('down')}</summary>
                <div class="body" id="versions"></div>
            </details>
            <details id="diff">
                <summary>So sánh thay đổi<span id="diffCount" class="aside"></span>${icon('down')}</summary>
                <div class="body"><div class="grid pair"><label>Bản trước<select id="left"></select></label><label>So với<select id="right"></select></label></div><div class="page" id="comparison"></div></div>
            </details>
        </section>
        <button id="retry" class="link" hidden></button>
    </div>
    <section id="settings" aria-label="Cài đặt" hidden>
        <div id="defaults">
            <div class="pen-heading"><h3>Viết sổ</h3><p class="sub">Mặc định cho mọi chat</p>${quill}</div>
            <div class="grid config">
                <label>API Profile<select id="profile"></select></label>
                <label>Context<input inputmode="numeric" type="text" id="input" autocomplete="off"></label>
                <label>Dung lượng sổ<input inputmode="numeric" type="text" id="output" autocomplete="off"></label>
            </div>
            <div class="sub" id="capacity"></div>
            <button class="link" id="promptSettings">Sửa prompt</button>
        </div>
        <h3>Chat hiện tại</h3>
        <label class="checkbox"><input type="checkbox" id="enabled">Dùng IF Diary trong chat này</label>
        <p class="sub">Khi tắt, IF Diary ngừng chèn sổ và hiện lại các tin mà sổ đã ẩn.</p>
        <h3>Giao diện</h3>
        <label>Giấy và mực<select id="appearance">
            <option value="light">Sáng</option><option value="dark">Tối</option><option value="auto">Theo SillyTavern</option>
        </select></label>
        <button class="primary" id="done">Quay lại viết sổ</button>
    </section>
    <footer class="signature">
        <span>venoverse${underline(7)}</span>
        <a id="kofi" href="https://ko-fi.com/holimo" target="_blank" rel="noopener noreferrer" aria-label="Ko-fi" title="Ko-fi">${kofi}</a>
        <a id="discord" href="https://discord.com/users/1148686772281278585" target="_blank" rel="noopener noreferrer" aria-label="Liên hệ venoverse trên Discord" title="Discord · 1148686772281278585">${discord}</a>
    </footer>
</main>
<nav aria-label="IF Diary">${wave}
    ${Object.entries(pages)
        .map(
            ([id, [name]]) => `<button id="nav-${id}" aria-controls="${id}">
        ${icon(id)}<span>${name}</span>${underline(2)}</button>`,
        )
        .join('')}
</nav>`;

const editorHTML = `<div class="row"><h3 id="title">Bản nháp</h3><button class="link" id="expand">${icon('expand')}<span id="sizeLabel">Mở rộng</span></button></div>
<textarea id="body" rows="9" spellcheck="false" aria-labelledby="title"></textarea>
<div class="row sub"><span id="size"></span><span id="draftRange"></span></div>
<div class="sub changes" id="changed"></div>
<div id="validation" role="alert"></div>
<div class="buttons"><button id="apply" class="primary"><span id="applyText">Áp dụng</span></button>
<div class="actions"><button id="again" class="link">${icon('redo')}Viết lại</button><button id="remove" class="link danger">Xóa nháp</button></div></div>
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
    panel.lang = editor.lang = 'vi';
    panel.innerHTML = template;
    editor.innerHTML = editorHTML;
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
    function navigate(id) {
        for (const key of Object.keys(pages)) {
            show(key, key === id);
            const nav = $('nav-' + key);
            if (key === id) nav.setAttribute('aria-current', 'page');
            else nav.removeAttribute('aria-current');
        }
        if (!app.busy && !$('status').classList.contains('bad')) status('');
        text('heading', pages[id][1]);
        text('imprint', id === 'write' ? 'Imaginary Friend' : 'IF Diary');
        show('empty', id !== 'settings' && !app.book && !app.failed);
        $('scroll').scrollTop = 0;
    }
    for (const key of Object.keys(pages)) bind('nav-' + key, () => navigate(key));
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
    navigate('write');
    function modal(name, cls) {
        const d = element('dialog', undefined, cls);
        d.lang = 'vi';
        d.setAttribute('aria-label', name);
        overlay.append(d);
        return d;
    }
    const desk = modal('IF Diary', 'desk'),
        big = modal('Duyệt sổ', 'wide'),
        inspect = modal('Chi tiết', 'wide inspect');
    const promptEditor = modal('Sửa prompt', 'wide');
    function openPromptEditor() {
        if (promptEditor.open) return;
        const names = {
            character: 'Viết sổ nhân vật',
            gm: 'Viết sổ GM',
            'character-inject': 'Chèn sổ nhân vật vào chat',
            'gm-inject': 'Chèn sổ GM vào chat',
        };
        const drafts = {};
        const header = element('div', undefined, 'row');
        header.append(element('strong', 'Sửa prompt'), button('Đóng', () => promptEditor.close()));
        const label = element('label', 'Mẫu prompt');
        const select = element('select');
        for (const [key, name] of Object.entries(names)) select.append(new Option(name, key));
        label.append(select);
        const input = element('textarea');
        input.setAttribute('aria-label', 'Nội dung prompt');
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
            button('Nạp mặc định', () => {
                drafts[select.value] = app.defaultTemplates[select.value];
                load();
                feedback.textContent = 'Bấm Lưu prompt để áp dụng.';
            }),
            button('Lưu prompt', () => {
                try {
                    app.setPromptTemplate(select.value, input.value);
                    delete drafts[select.value];
                    load();
                    feedback.textContent = 'Đã lưu prompt.';
                } catch (e) {
                    feedback.textContent = e.message;
                }
            }, 'primary'),
        );
        promptEditor.replaceChildren(
            header, label,
            element('p', 'Áp dụng cho mọi chat của tài khoản này. Giữ các biến {{…}}, tiêu đề sổ và thẻ cấu trúc.', 'sub'),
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
        text('sizeLabel', 'Mở rộng');
    }
    function openEditor() {
        if (!app.draft || big.open) return;
        big.append(editor);
        text('sizeLabel', 'Thu gọn');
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
            button('Đóng', () => inspect.close()),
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
    mountUpdates(shell.querySelector('#ifd-update'), preview);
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
        preview('Bỏ chỉnh sửa?', 'Bản đang dùng và tin gốc sẽ được giữ nguyên.', 'Bỏ bản nháp', () =>
            app.discard(),
        ),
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
            versions && versions + ' phiên bản',
            app.draft && 'bản nháp',
            book.pins.length && 'các ghim NPC',
        ].filter(Boolean);
        const consequence = lost.length ? 'Xóa vĩnh viễn ' + lost.join(', ') + '.' : 'Xóa sổ trống.';
        const reveal = app.hidden.length ? ' Hiện lại ' + app.hidden.length + ' tin IF Diary đã ẩn.' : '';
        preview(
            'Xóa sổ của chat này?',
            app.chatName +
                '\n\n' +
                consequence +
                reveal +
                '\n\nTin nhắn, tin ẩn thủ công, cài đặt và các chat khác vẫn được giữ. Bạn có thể viết lại từ đầu.',
            'Xóa sổ và viết lại từ đầu',
            () => app.clearBook(book),
            true,
        );
    });
    bind('injection', () =>
        preview(
            'Nội dung chèn trước Chat History',
            app.injection || (app.book.enabled ? 'Chưa có bản đã duyệt để chèn.' : 'Chèn sổ đang tắt.'),
        ),
    );
    bind('prompt', () =>
        preview(
            'Prompt viết sổ',
            app.prepared?.prompt ||
                app.templates[app.mode].replace('{{outputLimit}}', String(app.config.output)),
        ),
    );
    for (const mode of ['character', 'gm']) bind(mode, () => app.setMode(mode));
    $('enabled').onchange = () => app.enable($('enabled').checked);
    $('profile').onchange = () => app.configure('profile', $('profile').value);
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
        $('profile').replaceChildren(new Option('Chọn profile', ''));
        for (const p of list) $('profile').add(new Option(p.name, p.id));
        $('profile').value = app.config.profile;
        if (!list.length)
            text('capacity', 'Tạo Connection Profile trong mục API Connections của SillyTavern để viết sổ.');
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
        text('profileName', profile?.name || 'Chọn API Profile');
        $('changeProfile').title = profile?.name || 'Chọn API Profile';
        if (app.offered.length)
            text(
                'capacity',
                p?.capacity
                    ? 'Cửa sổ profile · ' + fmt(p.capacity) + ' token'
                    : 'Đơn vị token · Số đếm là ước tính theo model.',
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
        text('select', n ? 'Chọn ' + fmt(n) + ' tin' : 'Chọn khoảng tin');
        $('select').disabled = app.busy || !n || !profile;
        text('count', (app.confirmed ? 'Đã chọn ' : '') + fmt(n) + ' tin');
        text('portion', p ? '≈ ' + fmt(p.portion) + ' token' : '');
        text(
            'tokens',
            (p ? '≈ ' + fmt(p.total) : n && !app.problem ? '…' : '0') + ' / ' + fmt(p?.available ?? c.input),
        );
        const hidden = sel.indices.filter((i) => !app.chat[i]?.is_system);
        text('hide', app.auto && b.enabled && hidden.length ? spanText(hidden) : '');
        const notes = [];
        if (sel.overlap)
            notes.push('Bỏ qua ' + sel.overlap + ' tin đã ghi. Đọc ' + describe(sel.spans) + '.');
        if (n > hidden.length)
            notes.push(
                'Prompt viết sổ vẫn gồm ' + (n - hidden.length) + ' tin đang ẩn trong khoảng đã chọn.',
            );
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
        if (complete) err = 'Đã ghi hết tin hiện có.';
        if (!profile && !complete && app.draft) err = 'Chọn API Profile trong Cài đặt để viết lại.';
        if (b.active && app.mode !== b.active.mode)
            err =
                'Sổ đang dùng chế độ ' +
                (b.active.mode === 'gm' ? 'Game Master' : 'Character') +
                '. Hãy quay về chế độ này hoặc mở chat mới.';
        show('error', !!err && !app.draft?.editing);
        text('error', err);
        $('error').classList.toggle('ok', !!complete && app.mode === b.active.mode);
        $('go').disabled = app.busy || !app.confirmed || !p || !!err;
        $('again').disabled = app.request ? false : app.busy || !profile || !!err;
        $('again').lastChild.textContent = app.request ? 'Dừng viết' : 'Viết lại';
    }
    function checkEditor() {
        const d = app.draft;
        if (!d) return;
        let err = '',
            changed = '';
        try {
            const result = prepareText(d.text, d.mode, app.book.active);
            if (result.changes.length) changed = 'NPC cập nhật · ' + result.changes.join(' · ');
        } catch (e) {
            err = e.message;
        }
        text('changed', changed);
        text('validation', err);
        text(
            'size',
            fmt(d.text.length) +
                ' ký tự · Giới hạn ' +
                fmt(d.editing ? app.config.output : d.limit) +
                ' token',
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
            box.textContent = 'Không có thay đổi.';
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
            $(id).replaceChildren(new Option('Sổ trống', 'empty'));
            for (const v of versions) $(id).add(new Option(label(v), v.id));
            if (app.draft) $(id).add(new Option('Bản nháp', 'draft'));
        }
        $('left').value = (app.draft ? active?.id : active?.parent) || 'empty';
        $('right').value = app.draft ? 'draft' : active?.id || 'empty';
        text('diffCount', '');
        compare();
        const list = $('versions');
        list.replaceChildren();
        text('numVersions', versions.length ? versions.length + ' bản' : 'Chưa có');
        if (!versions.length) {
            const message = element('div', undefined, 'note');
            message.innerHTML =
                pencil +
                '<div class="caps">Chưa có phiên bản</div><p>Các bản đã duyệt sẽ xuất hiện ở đây.</p>' +
                underline(8);
            list.append(message);
            return;
        }
        list.append(element('p', 'Mở một bản để đọc, so sánh hoặc khôi phục.', 'sub'));
        const shelf = element('div', undefined, 'shelf');
        for (const v of versions) {
            const current = v === active;
            const tile = button('', () => readVersion(v), 'version');
            tile.setAttribute('aria-label', (current ? 'Đang dùng · ' : 'Xem · ') + label(v));
            tile.innerHTML = plate(v.number, v.mode, !current) + (current ? ribbon : '');
            tile.append(
                element('strong', label(v)),
                element('span', new Date(v.at).toLocaleDateString('vi-VN'), 'caps'),
            );
            shelf.append(tile);
        }
        list.append(shelf);
    }
    function readVersion(v) {
        const current = v.id === app.book.active?.id;
        preview(label(v), v.text);
        const stamp =
            (current ? 'Đang dùng' : 'Đã lưu · Chỉ đọc') + ' · ' + new Date(v.at).toLocaleString('vi-VN');
        inspect.querySelector('pre').before(element('div', stamp, 'sub'));
        if (current) return;
        const actions = element('div', undefined, 'actions');
        const roll = button('Khôi phục', () => {
            const restored = restore(app.book, v.id, app.chat);
            const indices = toReveal(restored, app.chat);
            preview(
                'Khôi phục thành bản mới?',
                'Dùng lại ' +
                    label(v) +
                    '.\nHiện lại ' +
                    indices.length +
                    ' tin' +
                    (indices.length ? ' · ' + spanText(indices) : '') +
                    '.\nCác bản lưu vẫn được giữ nguyên.',
                'Khôi phục',
                () => app.rollback(v.id),
            );
        });
        roll.disabled = app.busy || !!app.draft || !valid(v, app.chat);
        actions.append(
            button('So sánh', () => {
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
        text('numPeople', shown.length + ' / ' + gm.npcs.size + ' hồ sơ');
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
                button(shown.includes(n) ? 'Đang chèn' : 'Xem', () => preview(n.name, n.block)),
            );
            $('npc').append(row);
        }
    }
    function render(force = false) {
        const b = app.book,
            c = app.config,
            d = app.draft;
        for (const id of ['input', 'output'])
            if (panel.getRootNode().activeElement !== $(id)) $(id).value = fmt(c[id]);
        $('enabled').checked = !!b?.enabled;
        $('enabled').disabled = !b || app.busy;
        $('appearance').value = c.appearance || 'light';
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
        $('hero').title = 'Mở sổ tay · ' + app.chatName;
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
        text('live', b.enabled ? 'Đang bật' : 'Đã tắt');
        $('live').classList.toggle('on', b.enabled);
        for (const id of ['character', 'gm']) {
            $(id).setAttribute('aria-pressed', String(id === app.mode));
            $(id).disabled = app.busy || !!d;
        }
        text(
            'total',
            fmt(app.chat.length) + ' tin' + (app.chat.length ? ' · 0–' + (app.chat.length - 1) : ''),
        );
        text('writeTitle', app.mode === 'gm' ? 'Biên niên sử' : 'Viết nhật ký');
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
            text('title', d.editing ? 'Sửa sổ hiện tại' : 'Bản nháp');
            text('draftRange', 'Tin ' + describe(d.ranges));
            text('applyText', d.editing ? 'Lưu sửa' : 'Áp dụng');
            text('remove', d.editing ? 'Hủy sửa' : 'Xóa nháp');
            show('again', !d.editing);
            $('remove').disabled = app.busy;
            $('body').readOnly = app.busy;
            if (force || $('body').value !== d.text) $('body').value = d.text;
            checkEditor();
        }
        text('currentName', a ? label(a) : 'Chưa có');
        text(
            'bookLabel',
            a ? (a.mode === 'gm' ? 'Game Master' : 'Character') + ' · ' + fmt(a.text.length) + ' ký tự' : '',
        );
        text('currentText', a?.text || 'Chưa có bản đã duyệt.');
        show('blankBook', !a);
        show('currentText', !!a);
        show('reader', !!a);
        show('start', !a);
        text('start', d ? 'Xem bản nháp' : 'Viết trang đầu');
        show('edit', !!a);
        $('edit').disabled = !!d || app.busy;
        const used = covered(a),
            seen = new Set(used);
        const total = app.chat.length;
        const percent = total ? Math.floor((100 * used.length) / total) : 0;
        text('recorded', 'Đã ghi ' + fmt(used.length) + '/' + fmt(total) + ' tin');
        text('percent', percent + '%');
        $('completion').style.width = percent + '%';
        text('seen', fmt(used.length));
        text('unseen', fmt(total - used.length));
        text('numHidden', fmt(app.hidden.length));
        show('clearBook', !!(a || b.history.length || d || b.pins.length || app.hidden.length));
        $('clearBook').disabled = app.busy;
        text('progress', used.length + ' / ' + app.chat.length + ' tin');
        text('written', 'Đã ghi · ' + describe(a?.ranges));
        text('hidden', 'IF Diary đã ẩn · ' + spanText(app.hidden));
        text('remain', 'Chưa ghi · ' + spanText(app.chat.flatMap((_, i) => (seen.has(i) ? [] : [i]))));
        show('reveal', app.hidden.length > 0);
        $('reveal').disabled = app.busy;
        show('retry', b.enabled && !!app.pendingHide.length);
        $('retry').disabled = app.busy;
        text('retry', 'Thử ẩn lại tin ' + describe(app.pendingHide));
        people();
        history();
        meter();
    }
    return { launcher, profiles, status, reset, render, meter, editor: openEditor, closeEditor };
}

import {
    KEY,
    approve,
    checkDraft,
    covered,
    describe,
    editCurrent,
    expand,
    makeSource,
    owned,
    ranges,
    reconcile,
    resetBook,
    restore,
    selection,
    suggest,
    toReveal,
    valid,
} from './src/book.js';
import { inject, loadTemplates, prepareText, resolveTemplates, validateTemplate } from './src/prompts.js';
import {
    caption,
    commit,
    compose,
    context,
    count,
    generate,
    guard,
    installInjection,
    ownerOf,
    profileInfo,
    profiles,
    settings,
} from './src/st.js';
import { mount } from './src/ui.js';

let installed = false;
export async function init() {
    if (installed) return;
    installed = true;
    try {
        const [templates, openAI] = await Promise.all([loadTemplates(), import('/scripts/openai.js')]);
        const controller = new Diary(templates, openAI);
        controller.connect();
        await controller.open();
    } catch (e) {
        installed = false;
        console.error('[IF Diary]', e);
        globalThis.toastr?.error('Không khởi động được IF Diary. ' + e.message);
    }
}

export class Diary {
    constructor(templates, openAI) {
        this.config = settings(context());
        this.defaultTemplates = templates;
        this.templates = resolveTemplates(templates, this.config.promptOverrides);
        this.book = null;
        this.epoch = 0;
        this.sessionDrafts = new Map();
        this.placement = installInjection(
            this.templates,
            () => this.book,
            openAI,
            (m, e) => this.notify(m, e),
        );
        this.view = mount(this);
    }

    connect() {
        const { eventSource: bus, eventTypes: t } = context();
        const listen = (names, fn) =>
            names.forEach((name) => {
                if (t[name]) bus.on(t[name], fn);
            });
        listen(['CHAT_CHANGED', 'CHAT_RENAMED'], () => this.open());
        listen(
            [
                'CONNECTION_PROFILE_CREATED',
                'CONNECTION_PROFILE_UPDATED',
                'CONNECTION_PROFILE_DELETED',
                'CONNECTION_PROFILE_LOADED',
            ],
            () => {
                this.view.profiles();
                this.refresh();
            },
        );
        listen(
            [
                'MESSAGE_DELETED',
                'MESSAGE_SWIPED',
                'MESSAGE_SWIPE_DELETED',
                'MESSAGE_EDITED',
                'MESSAGE_UPDATED',
                'MESSAGE_RECEIVED',
                'MESSAGE_SENT',
                'GENERATION_ENDED',
            ],
            () => this.changed(),
        );
        listen(['APP_READY'], () => {
            this.view.launcher();
            this.view.profiles();
        });
        // SillyTavern's /unhide changes is_system directly. Relinquish our tag
        // when a visible message is restored outside IF Diary.
        const chatNode = document.getElementById('chat');
        if (chatNode)
            new MutationObserver((records) => {
                if (this.saving || !this.book || this.book.owner !== ownerOf(context())) return;
                let removed = false;
                for (const { target } of records) {
                    const index = target.getAttribute('mesid');
                    if (index === null) continue;
                    const message = context().chat[index];
                    if (message?.extra?.[KEY]?.hidden && !message.is_system) {
                        delete message.extra[KEY];
                        removed = true;
                    }
                }
                if (removed) {
                    context().saveMetadataDebounced();
                    this.view.render();
                }
            }).observe(chatNode, { subtree: true, attributes: true, attributeFilter: ['is_system'] });
        // A new user message can mention a returning NPC after GENERATION_STARTED.
        globalThis.ifDiaryBeforeGeneration = async (_chat, _size, abort) => {
            const c = context();
            if (!c.chatId) return;
            if (
                this.saving ||
                this.failed ||
                ownerOf(c) !== this.book?.owner ||
                (this.book.active && !valid(this.book.active, c.chat))
            ) {
                if (owned(c.chat).length) {
                    abort(true);
                    this.notify('Chưa kiểm tra xong tin đã ẩn. Mở IF Diary và kiểm tra lại chat.', true);
                }
                return;
            }
            this.placement.sync();
        };
    }

    notify(message, error = false, toast = false) {
        this.view.status(message, error);
        if (toast) globalThis.toastr?.[error ? 'warning' : 'success'](message, 'IF Diary');
    }

    async open() {
        const epoch = ++this.epoch;
        this.request?.abort();
        this.request = null;
        this.book = null;
        this.failed = false;
        this.saving = false;
        this.draft = null;
        this.prepared = null;
        this.confirmed = false;
        this.inputs = ['', ''];
        this.placement.sync();
        this.view.reset();
        const c = context(),
            owner = ownerOf(c);
        this.config = settings(c);
        if (!owner) {
            this.mode = 'character';
            this.view.render();
            return;
        }
        try {
            const state = reconcile(c.chatMetadata[KEY], owner, c.chat);
            let book = state.book;
            if (state.changed || state.reveal.length) {
                this.saving = true;
                book = await commit(book, { reveal: state.reveal });
                if (epoch !== this.epoch) return;
                const used = book.active
                    ? 'Dùng lại sổ ' + describe(book.active.ranges)
                    : 'Bắt đầu với sổ trống';
                this.notify(used + ' · Hiện lại ' + state.reveal.length + ' tin.', false, true);
            }
            if (epoch !== this.epoch) return;
            this.book = book;
            this.mode = book.active?.mode ?? book.mode;
            this.inputs = suggest(c.chat, book.active);
            const d = this.sessionDrafts.get(owner);
            if (d && !state.changed) {
                if (!c.chatMetadata[KEY] && !d.parent) book.id = d.owner;
                try {
                    checkDraft(book, d, c.chat);
                    this.draft = d;
                    this.mode = d.mode;
                    this.inputs = [d.ranges[0][0], d.ranges.at(-1)[1]];
                    this.confirmed = true;
                } catch {
                    this.sessionDrafts.delete(owner);
                }
            }
            this.placement.sync();
        } catch (e) {
            if (epoch !== this.epoch) return;
            this.failed = true;
            this.book = null;
            this.notify('Chưa thể nạp sổ. ' + e.message, true, true);
        } finally {
            if (epoch === this.epoch) {
                this.saving = false;
                this.view.render();
                this.refresh();
            }
        }
    }

    async changed() {
        const c = context(),
            book = this.book;
        if (this.saving || !book || ownerOf(c) !== book.owner) return;
        if (book.active && !valid(book.active, c.chat)) return this.open();
        if (this.prepared && !valid(this.prepared.source, c.chat)) this.confirmed = false;
        if (this.draft && !valid(this.draft, c.chat)) {
            this.setDraft(null);
            this.notify('Tin nguồn vừa thay đổi. Hãy chọn lại khoảng tin.', true);
            this.confirmed = false;
        }
        if (!this.draft && (this.inputs[0] === '' || this.inputs[1] >= c.chat.length)) {
            this.inputs = suggest(c.chat, book.active);
            this.confirmed = false;
        }
        this.placement.sync();
        this.view.render();
        this.refresh();
    }

    get offered() {
        return profiles(context());
    }
    get busy() {
        return this.saving || !!this.request;
    }
    get chat() {
        return context().chat;
    }
    get chatName() {
        return context().chatId || 'Chưa mở cuộc trò chuyện';
    }
    get characterName() {
        const c = context();
        const group = c.groupId && c.groups?.find((entry) => String(entry.id) === String(c.groupId));
        return group?.name || c.name2 || 'Sổ tay';
    }
    get injection() {
        return this.book ? inject(this.templates, context(), this.book) : '';
    }
    get pendingHide() {
        return this.book?.active?.pendingHide ?? [];
    }
    get hidden() {
        return owned(this.chat);
    }
    get auto() {
        return this.config.auto;
    }
    get selected() {
        const [a, b] = this.inputs;
        return selection(
            this.chat,
            this.book?.active,
            a === '' ? NaN : Number(a),
            b === '' ? NaN : Number(b),
        );
    }

    configure(key, value) {
        this.config[key] = value;
        context().saveSettingsDebounced();
        if (key !== 'appearance') this.refresh();
    }
    setPromptTemplate(key, value) {
        if (this.busy) throw Error('Chờ thao tác hiện tại kết thúc rồi lưu prompt.');
        const text = validateTemplate(this.defaultTemplates, key, value);
        const overrides = { ...this.config.promptOverrides };
        if (text === this.defaultTemplates[key]) delete overrides[key];
        else overrides[key] = text;
        this.config.promptOverrides = overrides;
        this.templates[key] = text;
        context().saveSettingsDebounced();
        this.placement.sync();
        this.refresh();
    }
    setRange(a, b) {
        this.inputs = [a, b];
        this.confirmed = false;
        this.refresh();
    }
    setMode(mode) {
        if (this.busy || this.draft) return;
        this.mode = mode;
        if (this.book && !this.book.active) {
            this.book = { ...this.book, mode };
            this.placement.sync();
        }
        this.view.render();
        this.refresh();
    }
    setDraft(d) {
        this.draft = d;
        if (this.book) {
            if (d) this.sessionDrafts.set(this.book.owner, d);
            else this.sessionDrafts.delete(this.book.owner);
        }
    }
    refresh(now = false) {
        clearTimeout(this.timer);
        const seq = (this.seq = (this.seq || 0) + 1);
        this.prepared = null;
        this.problem = '';
        let source;
        try {
            if (!this.book) {
                this.view.meter();
                return;
            }
            const { indices } = this.selected;
            if (!indices.length) throw Error('Khoảng đã ghi đủ. Hãy chọn các tin mới.');
            source = makeSource(this.book, this.chat, indices, this.mode);
            profileInfo(context(), this.config);
        } catch (e) {
            this.problem = e.message;
            this.view.meter();
            return;
        }
        this.view.meter();
        this.timer = setTimeout(
            async () => {
                try {
                    const result = await compose(this.templates, this.book, source, { ...this.config });
                    if (seq !== this.seq) return;
                    this.prepared = { ...result, source };
                    if (result.total > result.available)
                        this.problem =
                            'Vượt ' +
                            (result.total - result.available).toLocaleString('vi-VN') +
                            ' token. Thu hẹp khoảng tin hoặc tăng context.';
                } catch (e) {
                    if (seq === this.seq) this.problem = e.message;
                }
                if (seq === this.seq) this.view.meter();
            },
            now ? 0 : 350,
        );
    }

    async write(rewrite = false) {
        if (this.busy || !this.confirmed || !this.book) return;
        const epoch = this.epoch,
            book = this.book,
            config = { ...this.config };
        const controller = (this.request = new AbortController());
        this.notify('Đang viết sổ… Bạn có thể tiếp tục xem bản hiện hành.');
        this.view.render();
        try {
            const source = rewrite ? this.draft : this.prepared?.source;
            checkDraft(book, source, this.chat);
            const info = rewrite ? await compose(this.templates, book, source, config) : this.prepared;
            if (!info || controller.signal.aborted) return;
            checkDraft(this.book, source, this.chat);
            const text = await generate(book, info, config.output, controller.signal);
            if (epoch !== this.epoch || controller.signal.aborted) return;
            checkDraft(this.book, source, this.chat);
            this.setDraft({ ...source, text, limit: config.output, profile: config.profile, editing: false });
            this.notify('Bản nháp đã sẵn sàng. Chưa có tin nào bị ẩn.');
            this.view.render(true);
        } catch (e) {
            if (epoch === this.epoch)
                this.notify(
                    controller.signal.aborted ? 'Đã dừng viết.' : e.cause?.message || e.message,
                    !controller.signal.aborted,
                );
        } finally {
            if (epoch === this.epoch) {
                this.request = null;
                this.view.render();
            }
        }
    }
    discard() {
        if (this.busy) return;
        this.setDraft(null);
        this.view.closeEditor();
        this.view.render(true);
        this.notify('Đã bỏ bản nháp.');
    }
    edit() {
        const b = this.book;
        if (!b.active || this.busy || this.draft) return;
        this.mode = b.active.mode;
        this.setDraft({
            ...makeSource(b, this.chat, covered(b.active), b.active.mode),
            text: b.active.text,
            editing: true,
            limit: this.config.output,
        });
        this.view.render(true);
        this.view.editor();
    }

    async transaction(fn) {
        if (this.busy || !this.book) return;
        const epoch = this.epoch,
            b = this.book;
        this.saving = true;
        this.view.render();
        const update = async (next, changes = {}) => {
            if (epoch !== this.epoch) throw Error('Chat đã thay đổi.');
            if (next.active && !valid(next.active, guard(next.owner).chat))
                throw Error('Tin gốc vừa thay đổi. Hãy nạp lại sổ.');
            const saved = await commit(next, changes);
            if (epoch !== this.epoch) throw Error('Chat đã thay đổi.');
            this.book = saved;
            this.placement.sync();
            return saved;
        };
        try {
            guard(b.owner);
            if (this.placement.busy) throw Error('Chờ SillyTavern trả lời xong trước khi lưu sổ.');
            if (b.active && !valid(b.active, this.chat)) throw Error('Sổ đã lệch tin gốc. Hãy nạp lại chat.');
            await fn(b, update);
        } catch (e) {
            if (epoch === this.epoch) this.notify(e.message, true, true);
        } finally {
            if (epoch === this.epoch) {
                this.saving = false;
                this.view.render(true);
                this.refresh();
            }
        }
    }

    async hideAfterSave(b, indices, update) {
        const pending = indices.filter((i) => !this.chat[i]?.is_system);
        try {
            if (!b.enabled || !(await this.placement.verify())) {
                throw Error(
                    'Chưa xác minh vị trí chèn. Kiểm tra Main Prompt và Chat History rồi thử ẩn lại.',
                );
            }
            const c = guard(b.owner);
            if (!valid(b.active, c.chat)) throw Error('Tin nguồn vừa thay đổi.');
            await update({ ...b, active: { ...b.active, pendingHide: [] } }, { hide: pending });
            this.notify(
                pending.length ? 'Đã lưu sổ và ẩn tin ' + caption(pending) + '.' : 'Đã lưu sổ.',
                false,
                true,
            );
        } catch (e) {
            if (this.book?.id === b.id) this.notify('Sổ đã lưu. ' + e.message, true, true);
        }
    }
    apply() {
        return this.transaction(async (b, update) => {
            const d = this.draft;
            checkDraft(b, d, this.chat);
            const { text } = prepareText(d.text, d.mode, b.active);
            const limit = d.editing ? this.config.output : d.limit;
            const size = await count(
                context(),
                text,
                this.offered.find((p) => p.id === d.profile),
            );
            guard(b.owner);
            if (size > limit)
                throw Error('Sổ vượt dung lượng. Rút gọn nội dung hoặc tăng giới hạn trước khi viết lại.');
            checkDraft(b, d, this.chat);
            let next = d.editing ? editCurrent(b, d.parent, text, this.chat) : approve(b, d, this.chat, text);
            const pending =
                !d.editing && this.auto && b.enabled
                    ? expand(d.ranges).filter((i) => !this.chat[i]?.is_system)
                    : [];
            if (!d.editing) next.active.pendingHide = ranges(pending);
            next = await update(next);
            this.setDraft(null);
            this.mode = next.mode;
            this.view.closeEditor();
            this.inputs = suggest(this.chat, next.active);
            this.confirmed = false;
            this.notify('Đã lưu sổ v' + next.active.number + '.', false, !pending.length);
            if (pending.length) await this.hideAfterSave(next, pending, update);
        });
    }
    retryHide() {
        return this.transaction((b, update) => this.hideAfterSave(b, expand(this.pendingHide), update));
    }
    unhide() {
        return this.transaction(async (b, update) => {
            const reveal = this.hidden;
            await update(b, { reveal });
            this.notify('Đã hiện lại ' + reveal.length + ' tin. Sổ vẫn được giữ.');
        });
    }
    clearBook(confirmedBook) {
        return this.transaction(async (b, update) => {
            if (b !== confirmedBook) throw Error('Sổ đã thay đổi. Hãy kiểm tra lại trước khi xóa.');
            const reveal = this.hidden;
            // Clear the in-memory draft only after the empty book and visibility are verified.
            const next = await update(resetBook(b), { reveal });
            this.setDraft(null);
            this.mode = next.mode;
            this.inputs = suggest(this.chat, null);
            this.prepared = null;
            this.confirmed = false;
            this.view.reset();
            this.notify('Đã xóa sổ của chat này.' + (reveal.length ? ' Đã hiện lại ' + reveal.length + ' tin.' : ''));
        });
    }
    enable(enabled) {
        return this.transaction(async (b, update) => {
            const next = { ...b, enabled };
            await update(next, { reveal: toReveal(next, this.chat) });
            this.notify(
                enabled ? 'Đã bật IF Diary cho chat này.' : 'Đã tắt chèn sổ và hiện lại tin do IF Diary ẩn.',
            );
        });
    }
    pin(id, checked) {
        return this.transaction(async (b, update) => {
            const pins = new Set(b.pins);
            if (checked) pins.add(id);
            else pins.delete(id);
            await update({ ...b, pins: [...pins] });
        });
    }
    rollback(id) {
        return this.transaction(async (b, update) => {
            const next = restore(b, id, this.chat);
            next.active.pendingHide = [];
            const reveal = toReveal(next, this.chat);
            await update(next, { reveal });
            this.setDraft(null);
            this.mode = next.mode;
            this.inputs = suggest(this.chat, next.active);
            this.confirmed = false;
            this.notify(
                'Đã khôi phục thành v' + next.active.number + ' · Hiện lại ' + reveal.length + ' tin.',
                false,
                true,
            );
        });
    }
}

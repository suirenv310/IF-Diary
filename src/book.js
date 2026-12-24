// Pure state transitions. Neither archived entries nor the host's chat are mutated here.
import { t } from './i18n.js';

export const KEY = 'ifDiary';
export const uid = () =>
    globalThis.crypto?.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('-');

export function newBook(owner, mode = 'character') {
    return { schema: 1, owner, id: uid(), enabled: true, mode, active: null, history: [], pins: [], next: 1 };
}

// An empty, fresh lineage prevents branches from resurrecting discarded versions.
export function resetBook(book) {
    return { ...newBook(book.owner, book.mode), enabled: book.enabled };
}

export function ranges(indices) {
    const result = [];
    for (const i of [...new Set(indices)].sort((a, b) => a - b)) {
        const last = result.at(-1);
        if (last && i === last[1] + 1) last[1] = i;
        else result.push([i, i]);
    }
    return result;
}
export const describe = (spans) =>
    spans?.map(([a, b]) => (a === b ? String(a) : a + '–' + b)).join(', ') || '—';
export const expand = (spans) =>
    (spans || []).flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, k) => a + k));
export const covered = (entry) => expand(entry?.ranges);

export function selection(chat, entry, start, end) {
    if (![start, end].every(Number.isSafeInteger) || start < 0 || start > end || end >= chat.length) {
        throw Error(
            chat.length
                ? t('error.rangeOrder', { last: chat.length - 1 })
                : t('error.needChat'),
        );
    }
    const seen = new Set(covered(entry));
    const indices = expand([[start, end]]).filter((i) => !seen.has(i));
    return { indices, overlap: end - start + 1 - indices.length, spans: ranges(indices) };
}

export function suggest(chat, entry) {
    const seen = new Set(covered(entry));
    const start = chat.findIndex((_, i) => !seen.has(i));
    if (start < 0) return ['', ''];
    let end = start;
    while (end + 1 < chat.length && !seen.has(end + 1) && end < start + 55) end++;
    return [start, end];
}

// A fast, non-security fingerprint. Ignore visibility, rendering metadata and our own tag.
export function fingerprint(chat, spans) {
    let a = 0x811c9dc5,
        b = 0x9e3779b9;
    for (const [start, end] of spans) {
        if (start < 0 || end >= chat.length || end < start) return null;
        for (let i = start; i <= end; i++) {
            const m = chat[i];
            if (!m) return null;
            const line = JSON.stringify([i, m.name, !!m.is_user, m.mes, m.swipe_id ?? 0]);
            for (let j = 0; j < line.length; j++) {
                const c = line.charCodeAt(j);
                a = Math.imul(a ^ c, 16777619);
                b = Math.imul(b ^ c, 2246822519);
            }
        }
    }
    return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
}
export const valid = (entry, chat) => !!entry?.hash && fingerprint(chat, entry.ranges) === entry.hash;
export const owned = (chat) => chat.flatMap((m, i) => (m?.extra?.[KEY]?.hidden && m.is_system ? [i] : []));

export function checkDraft(book, draft, chat) {
    if (
        !draft ||
        draft.owner !== book.id ||
        draft.parent !== (book.active?.id ?? null) ||
        draft.base !== (book.active?.text ?? '') ||
        !valid(draft, chat) ||
        (book.active && !valid(book.active, chat))
    ) {
        throw Error(t('error.draftChanged'));
    }
}

export function makeSource(book, chat, indices, mode) {
    if (!indices.length) throw Error(t('error.noNewMessages'));
    const spans = ranges(indices);
    return {
        owner: book.id,
        parent: book.active?.id ?? null,
        base: book.active?.text ?? '',
        mode,
        ranges: spans,
        hash: fingerprint(chat, spans),
    };
}

function publish(book, entry) {
    return {
        ...book,
        history: book.active ? [...book.history, book.active] : [...book.history],
        next: book.next + 1,
        active: { ...entry, id: uid(), number: book.next, at: Date.now() },
        pins: entry.mode === 'gm' ? book.pins : [],
        mode: entry.mode,
    };
}

export function approve(book, draft, chat, text) {
    checkDraft(book, draft, chat);
    const spans = ranges([...covered(book.active), ...covered(draft)]);
    return publish(book, {
        mode: draft.mode,
        text,
        parent: draft.parent,
        ranges: spans,
        hash: fingerprint(chat, spans),
    });
}

export function editCurrent(book, id, text, chat) {
    if (!book.active || book.active.id !== id || !valid(book.active, chat))
        throw Error(t('error.editCurrentOnly'));
    return { ...book, active: { ...book.active, text, edited: Date.now() } };
}

export function restore(book, id, chat) {
    const previous = book.history.find((v) => v.id === id);
    if (!valid(previous, chat)) throw Error(t('error.versionMismatch'));
    return { ...publish(book, { ...previous, parent: previous.id }), pins: [] };
}

export function toReveal(book, chat) {
    const still = new Set(book.enabled ? covered(book.active) : []);
    return owned(chat).filter((i) => !still.has(i));
}

// Branches receive a copy of the lineage of the active version only. An abandoned
// future must not reappear when a branch grows to the same message count later.
export function reconcile(saved, owner, chat) {
    if (!saved) return { book: newBook(owner), changed: false, reveal: owned(chat) };
    if (saved.schema !== 1) throw Error(t('error.schema'));
    const branch = saved.owner !== owner;
    if (!branch && (!saved.active || valid(saved.active, chat))) {
        return { book: saved, changed: false, reveal: toReveal(saved, chat) };
    }
    const archive = new Map(saved.history.map((v) => [v.id, v]));
    const lineage = [],
        seen = new Set();
    let v = saved.active;
    while (v && !seen.has(v.id)) {
        if (valid(v, chat)) lineage.push(v);
        seen.add(v.id);
        v = archive.get(v.parent);
        if (v && !branch && lineage.length) break;
    }
    const head = lineage[0];
    let book;
    if (branch) {
        book = newBook(owner, head?.mode ?? saved.mode);
        book.enabled = saved.enabled;
        book.active = head ? structuredClone(head) : null;
        book.history = structuredClone(lineage.slice(1).reverse());
        book.next = (head?.number ?? 0) + 1;
    } else {
        book = head
            ? publish(saved, { ...head, parent: head.id })
            : {
                  ...saved,
                  history: [...saved.history, saved.active],
                  active: null,
              };
        book.pins = [];
    }
    return { book, changed: true, branch, reveal: toReveal(book, chat) };
}

export function budget(input, output, windowSize) {
    if (![input, output].every((x) => Number.isSafeInteger(x) && x > 0))
        throw Error(t('error.budgetPositive'));
    return windowSize > 0 ? Math.max(0, Math.min(input, windowSize - output)) : input;
}

export function diffLines(before, after) {
    const a = before ? before.split('\n') : [],
        b = after ? after.split('\n') : [];
    const out = [];
    const add = (op, line) => out.push({ op, line });
    // Keep the comparison responsive for pathological one-word-per-line outputs.
    if ((a.length + 1) * (b.length + 1) > 1500000) {
        a.forEach((line) => add('-', line));
        b.forEach((line) => add('+', line));
        return out;
    }
    const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--)
        for (let j = b.length - 1; j >= 0; j--) {
            dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    let i = 0,
        j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            add(' ', a[i++]);
            j++;
        } else if (i < a.length && (j === b.length || dp[i + 1][j] >= dp[i][j + 1])) add('-', a[i++]);
        else add('+', b[j++]);
    }
    return out;
}

import { expand } from './book.js';
import { t } from './i18n.js';

const templateKeys = ['character', 'character-inject', 'gm', 'gm-inject'];

export async function loadTemplates() {
    return Object.fromEntries(
        await Promise.all(
            templateKeys.map(async (name) => {
                const response = await fetch(new URL('../prompts/' + name + '.txt', import.meta.url), {
                    cache: 'no-cache',
                });
                if (!response.ok) throw Error(t('error.loadTemplate', { name }));
                return [name, (await response.text()).trim()];
            }),
        ),
    );
}

const macroNames = (text) => new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]));

export function validateTemplate(defaults, key, value) {
    if (!templateKeys.includes(key) || typeof value !== 'string' || !value.trim())
        throw Error(t('error.promptEmpty'));
    const text = value.trim();
    const required = macroNames(defaults[key]);
    const actual = macroNames(text);
    for (const name of required)
        if (!actual.has(name)) throw Error(t('error.promptMissingMacro', { macro: '{{' + name + '}}' }));
    for (const name of actual)
        if (!required.has(name)) throw Error(t('error.promptUnknownMacro', { macro: '{{' + name + '}}' }));
    if (key.endsWith('-inject')) {
        const isGM = key === 'gm-inject';
        const wrapper = isGM ? 'gm_memory' : 'roleplay_memory';
        const block = text.match(new RegExp('<' + wrapper + '>[\\s\\S]*?</' + wrapper + '>'))?.[0];
        if (!block) throw Error(t('error.promptTags', { tag: wrapper }));
        const inside = macroNames(block);
        const outside = macroNames(text.replace(block, ''));
        const memory = isGM ? ['npcRoster', 'gmWorld', 'sceneNPCs'] : ['visibleDiary', 'offThePage'];
        for (const name of memory)
            if (!inside.has(name) || outside.has(name))
                throw Error(t('error.promptMacroInside', { macro: '{{' + name + '}}', tag: wrapper }));
        if (!isGM) {
            const secret = block.match(/<narrator_context>[\s\S]*?<\/narrator_context>/)?.[0];
            if (!secret?.includes('{{offThePage}}') || block.replace(secret, '').includes('{{offThePage}}') ||
                secret.includes('{{visibleDiary}}'))
                throw Error(t('error.promptOffPage'));
        }
    }
    return text;
}

export function resolveTemplates(defaults, overrides) {
    return Object.fromEntries(templateKeys.map((key) => {
        try {
            return [key, validateTemplate(defaults, key, overrides?.[key])];
        } catch {
            return [key, defaults[key]];
        }
    }));
}

// One pass only. A macro in the story must remain plain text.
export const fill = (template, values) =>
    template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        if (!Object.hasOwn(values, key)) throw Error(t('error.missingValue', { key }));
        return String(values[key] ?? '');
    });

const headings = [
    'Current story time',
    'Things still on my mind',
    'What changed between us',
    'What changed in me',
    'What I owe and what is owed to me',
    'Off the page',
];

export function splitDiary(text) {
    const lines = text.trim().replace(/\r\n?/g, '\n').split('\n');
    let prev = -1;
    const positions = headings.map((heading, k) => {
        const index = lines.findIndex((x) => x.trim() === heading + ':');
        if (index < 0 && [0, 1, 4].includes(k))
            throw Error(t('error.missingHeading', { heading }));
        if (index >= 0) {
            if (index <= prev || lines.slice(index + 1).some((x) => x.trim() === heading + ':'))
                throw Error(t('error.headingOrder'));
            prev = index;
        }
        return index;
    });
    if (
        lines.some((l) => {
            const trimmed = l.trim();
            if (trimmed === 'Off the page:') return false;
            return /^(?:[#*-]+\s*off\s+the\s+page\b|off\s+the\s+page\s*(?::|$))/i.test(trimmed);
        })
    ) {
        throw Error(t('error.offThePageLine'));
    }
    const secret = positions[5];
    const stop = secret < 0 ? lines.length : secret;
    for (const [k, at] of positions.entries()) {
        if (at < 0) continue;
        const next = positions.slice(k + 1).find((i) => i >= 0) ?? lines.length;
        if (
            !lines
                .slice(at + 1, next)
                .join('')
                .trim()
        )
            throw Error(t('error.emptySection', { heading: headings[k] }));
    }
    const obligations = lines.slice(positions[4] + 1, stop).join('\n');
    if (
        !['Promised', 'Must do', 'Want to do'].every((l) =>
            new RegExp('^' + l + ':\\s*\\S', 'm').test(obligations),
        )
    ) {
        throw Error(t('error.obligations'));
    }
    return {
        visibleDiary: lines.slice(0, stop).join('\n').trim(),
        offThePage: lines.slice(stop).join('\n').trim(),
    };
}

export function readGM(input) {
    const text = input.trim().replace(/\r\n?/g, '\n');
    if (!text.startsWith('[GM]\n'))
        throw Error(t('error.gmFirstLine'));
    const gm = text.match(/^\[GM\]\n([\s\S]*?)\n\[\/GM\](?=\n|$)/);
    if (!gm || /^\[\/?(?:NPC|GM)\b/m.test(gm[1]))
        throw Error(t('error.gmClosingLine'));
    if (!/^Now:[ \t]*\S/m.test(gm[1]))
        throw Error(t('error.gmNowLine'));
    const npcs = new Map();
    let rest = text.slice(gm[0].length).trim();
    while (rest) {
        const match = rest.match(/^\[NPC ([NT]\d+)\]\n([\s\S]*?)\n\[\/NPC\](?=\n|$)/);
        if (!match || /^\[\/?(?:NPC|GM)\b/m.test(match[2]))
            throw Error(t('error.npcPairs'));
        const [, id, body] = match;
        if (npcs.has(id)) throw Error(t('error.duplicateId', { id }));
        const identity = body.match(/^Identity:[ \t]*(.+)$/m)?.[1]?.trim();
        if (!identity || (body.match(/^Identity:/gm) || []).length !== 1)
            throw Error(t('error.identityLine', { id }));
        const head = identity.split(/[,|(]/)[0].trim();
        const name = head
            .replace(
                /(?<!\b(?:[Dd]r|[Mm]rs?|[Mm][sx]|[Pp]rof|[Ss][tr]|[Jj]r|[Rr]ev|[Gg]en|[Cc]ol|[Cc]apt|[Ll]t|[Ss]gt|[A-Z]))\.\s+[\s\S]*$/,
                '',
            )
            .replace(/\.$/, '')
            .trim();
        const aliases = (body.match(/^Aliases:[ \t]*(.+)$/m)?.[1] ?? '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        const afterHead = identity.slice(identity.indexOf(head) + head.length);
        const roleMatch = afterHead.match(/^\s*[,|]\s*([^,|!?]+?)(?:\.(?:\s|$)|[!?]|$)/);
        const role = roleMatch ? roleMatch[1].trim() : '';
        npcs.set(id, { id, body, block: match[0], name, aliases, role });
        rest = rest.slice(match[0].length).trim();
    }
    return { world: gm[0], npcs };
}

export function prepareText(text, mode, previous) {
    text = text.trim();
    if (!text) throw Error(t('error.emptyBook'));
    if (mode !== 'gm') {
        splitDiary(text);
        return { text, changes: [] };
    }
    // Some models wrap an otherwise complete plain-text book in one code fence.
    // Keep the inner block validation and save only the book.
    text = text.replace(/\r\n?/g, '\n');
    const fence = text.match(/^(`{3,}|~{3,})(?:[\w+-]+)?[ \t]*\n([\s\S]*?)\n\1$/);
    if (fence) text = fence[2].trim();
    const gm = readGM(text);
    const old = previous?.mode === 'gm' ? readGM(previous.text).npcs : new Map();
    const changes = [];
    for (const [id, npc] of old) {
        const now = gm.npcs.get(id);
        if (!now) throw Error(t('error.missingProfile', { id, name: npc.name }));
        if (npc.body !== now.body)
            changes.push(id + ' · ' + (npc.name === now.name ? now.name : npc.name + ' → ' + now.name));
    }
    const ids = new Map();
    let max = Math.max(0, ...[...old.keys()].map((id) => Number(id.slice(1))));
    for (const [id, npc] of gm.npcs) {
        if (old.has(id)) continue;
        if (!id.startsWith('T')) throw Error(t('error.tempId', { id }));
        const stable = 'N' + String(++max).padStart(3, '0');
        ids.set(id, stable);
        changes.push(id + ' → ' + stable + ' · ' + npc.name);
    }
    if (ids.size) {
        text = text.replace(/\[NPC (T\d+)\]/g, (_m, id) => {
            if (!ids.has(id)) throw Error(t('error.missingId', { id }));
            return '[NPC ' + ids.get(id) + ']';
        });
        text = text.replace(/\b(T\d+)\b/g, (id) => (ids.has(id) ? ids.get(id) : id));
    }
    readGM(text);
    return { text, changes };
}

export function roster(npcs) {
    return [...npcs.values()]
        .map((n) => n.id + ' | ' + [n.name, ...n.aliases].join(' / ') + (n.role ? ' | ' + n.role : ''))
        .join('\n');
}
export function scene(gm, chat, pins = []) {
    const recent = chat
        .filter((m) => !m.is_system)
        .slice(-12)
        .map((m) => m.name + ' ' + m.mes)
        .join('\n');
    const context = (gm.world.match(/^Now:.*$/m)?.[0] + '\n' + recent).normalize('NFC').toLowerCase();
    const names = new Map();
    for (const n of gm.npcs.values())
        for (const name of new Set([n.name, ...n.aliases])) {
            const key = name.normalize('NFC').toLowerCase();
            if (!names.has(key)) names.set(key, new Set());
            names.get(key).add(n.id);
        }
    const selected = new Set(pins);
    for (const [name, ids] of names) {
        if (!name || ids.size !== 1) continue;
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp('(?:^|[^\\p{L}\\p{N}_])' + escaped + '(?=$|[^\\p{L}\\p{N}_])', 'u').test(context))
            selected.add([...ids][0]);
    }
    return [...gm.npcs.values()].filter((n) => selected.has(n.id));
}

export function binding(c) {
    const group = c.groupId && c.groups?.find((g) => String(g.id) === String(c.groupId));
    return {
        char: group?.name || c.name2 || 'GM',
        user: c.name1 || 'User',
    };
}
export function messages(c, indices) {
    return indices.map((i) => {
        const m = c.chat[i];
        return (m.name || (m.is_user ? c.name1 : c.name2) || 'Narrator') + ': ' + m.mes;
    });
}
export function writer(templates, c, book, source, card, worldInfo, limit) {
    const old = book.active;
    const lines = messages(c, expand(source.ranges));
    const content = lines.join('\n\n');
    const npcRoster = old?.mode === 'gm' ? roster(readGM(old.text).npcs) : '';
    const values = {
        ...binding(c),
        description: card.description ?? '',
        personality: card.personality ?? '',
        mesExamples: card.mesExamples ?? '',
        worldInfo,
        previousSummary: old?.text ?? '',
        content,
        outputLimit: limit,
        npcRoster,
    };
    return { prompt: fill(templates[source.mode], values), content };
}
export function inject(templates, c, book) {
    if (!book.enabled) return '';
    const mode = book.active?.mode || book.mode;
    const args = binding(c);
    let template = templates[mode + '-inject'];
    if (!book.active) {
        template = template.replace(/<(roleplay_memory|gm_memory)>[\s\S]*?<\/\1>/, '').trim();
    } else if (mode === 'gm') {
        const gm = readGM(book.active.text);
        args.npcRoster = roster(gm.npcs);
        args.gmWorld = gm.world;
        args.sceneNPCs = scene(gm, c.chat, book.pins)
            .map((n) => n.block)
            .join('\n\n');
    } else {
        Object.assign(args, splitDiary(book.active.text));
        if (!args.offThePage)
            template = template.replace(/<narrator_context>[\s\S]*?<\/narrator_context>\s*/, '');
    }
    return fill(template, args);
}

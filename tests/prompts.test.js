import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fill, inject, prepareText, readGM, resolveTemplates, scene, splitDiary, validateTemplate, writer } from '../src/prompts.js';
import { historyIndex, relocate, commit } from '../src/st.js';
import { makeSource, newBook } from '../src/book.js';

const templates = Object.fromEntries(
    ['character', 'character-inject', 'gm', 'gm-inject'].map((key) => [
        key,
        readFileSync(new URL('../prompts/' + key + '.txt', import.meta.url), 'utf8').trim(),
    ]),
);
const c = {
    name1: 'Linh',
    name2: 'An',
    chat: [
        { name: 'Linh', mes: 'a {{outputLimit}} of 12,000' },
        { name: 'An', mes: 'Later' },
    ],
};
const plain = `[Day 1 | Today] A note
I read the note.
Current story time:
Day 1
Things still on my mind:
I wonder why.
What I owe and what is owed to me:
Promised: Nothing.
Must do: None known.
Want to do: None known.`;
const diary = plain + '\nOff the page:\nThe driver stole the key.';
const gm = `[GM]
Now: Day 5 at the pharmacy.
Off the page: An accepted money for medicine.
[/GM]

[NPC T001]
Identity: An, florist.
Aliases: Annie
Memory: Linh paid for the medicine.
With P0: Previously wary, now grateful.
[/NPC]

[NPC T002]
Identity: Bình, inspector.
Memory: Saw an envelope.
With P0: Suspects a bribe.
[/NPC]`;

test('saved prompt overrides feed both writing and injection; other templates keep their defaults', () => {
    const edited = resolveTemplates(templates, {
        character: 'Write compact prose.\n' + templates.character,
        'character-inject': templates['character-inject'] + '\nKeep the dialogue brief.',
    });
    const book = newBook('chat', 'character');
    const source = makeSource(book, c.chat, [0], 'character');
    assert.match(writer(edited, c, book, source, {}, '', 12000).prompt, /^Write compact prose/);
    assert.match(inject(edited, c, book), /Keep the dialogue brief/);
    assert.equal(edited.gm, templates.gm);
    assert.deepEqual(resolveTemplates(templates), templates);
});

test('reject invalid custom variables and preserve the empty-book and hidden-memory boundaries', () => {
    const diaryTemplate = templates['character-inject'];
    assert.throws(() => validateTemplate(templates, 'character', templates.character.replace('{{content}}', '')), /content/);
    assert.throws(() => validateTemplate(templates, 'gm', templates.gm + '{{typo}}'), /typo/);
    assert.throws(() => validateTemplate(templates, 'character-inject',
        diaryTemplate.replace('{{offThePage}}', '') + '{{offThePage}}'), /roleplay_memory/);
    assert.throws(() => validateTemplate(templates, 'character-inject',
        diaryTemplate.replace('{{offThePage}}', '').replace('{{visibleDiary}}', '{{visibleDiary}}{{offThePage}}')),
        /narrator_context/);
    assert.throws(() => validateTemplate(templates, 'gm-inject', templates['gm-inject'].replace('</gm_memory>', '')), /gm_memory/);
    assert.equal(resolveTemplates(templates, { character: 'broken' }).character, templates.character);
});

test('templates keep token ceiling, proper names and input macros intact', () => {
    for (const mode of ['character', 'gm'])
        for (const limit of [8000, 10000, 12000]) {
            const b = newBook('chat', mode),
                source = makeSource(b, c.chat, [0], mode);
            const result = writer(templates, c, b, source, {}, 'A town', limit).prompt;
            assert(result.endsWith('Output length: [' + limit + '] tokens.'));
            assert(result.includes('Linh: a {{outputLimit}} of 12,000'));
            assert(!result.includes('An: Later'));
            assert(!result.includes('{{previousSummary}}'));
        }
    assert.throws(() => fill('{{missing}}', {}));
});
test('empty books only include static roleplay rules', () => {
    const char = inject(templates, c, newBook('x'));
    assert.match(char, /relationship_continuity/);
    assert(!char.includes('<roleplay_memory>'));
    const master = inject(templates, c, newBook('x', 'gm'));
    assert.match(master, /gm_roleplay/);
    assert(!master.includes('<gm_memory>'));
    assert.equal(inject(templates, c, { enabled: false }), '');
});
test('secret section is isolated, omitted if empty, malformed headers are rejected', () => {
    assert.equal(splitDiary(diary).visibleDiary, plain);
    const b = { ...newBook('chat'), active: { mode: 'character', text: diary } };
    const prompt = inject(templates, c, b);
    assert.equal(prompt.split('driver stole').length, 2);
    assert(!prompt.split('</character_diary>')[0].includes('driver stole'));
    b.active.text = plain;
    assert(!inject(templates, c, b).includes('<narrator_context>'));
    for (const text of [
        diary.replace('Off the page:', 'OFF THE PAGE:'),
        diary.replace('Off the page:\n', 'Off the page: '),
        diary + '\nOff the page:\nAgain',
        diary.replace('Must do:', 'Oops:'),
    ])
        assert.throws(() => splitDiary(text));
});
test('GM allocates stable IDs and rejects duplicates, missing NPCs and partial blocks', () => {
    const a = prepareText(gm, 'gm', null);
    assert.match(a.text, /NPC N001/);
    assert.match(a.text, /NPC N002/);
    const old = { mode: 'gm', text: a.text };
    assert.equal(prepareText(a.text, 'gm', old).text, old.text);
    for (const invalid of [
        gm.replace('T002', 'T001'),
        gm.slice(0, -6),
        gm.replace('[GM]', ''),
        gm.replace('Identity: An', 'Name: An'),
    ])
        assert.throws(() => readGM(invalid));
    assert.throws(() => prepareText(a.text.split('[NPC N002]')[0], 'gm', old));
});
test('GM accepts one enclosing fence and distinguishes missing structure from incomplete output', () => {
    const result = prepareText(gm, 'gm', null);
    assert.deepEqual(prepareText('```text\r\n' + gm.replace(/\n/g, '\r\n') + '\r\n```', 'gm', null), result);
    assert.throws(() => readGM('Here is the book.\n' + gm), /Dòng đầu/);
    assert.throws(() => readGM(gm.replace('[/GM]', '')), /Thiếu dòng/);
    assert.throws(() => readGM(gm.replace('Now: Day 5 at the pharmacy.', 'Now:')), /Now:/);
    assert.throws(() => prepareText('```\n' + gm.slice(0, -6) + '\n```', 'gm', null), /NPC/);
});
test('include narrator truth, filter individual memories, allow pins and distinguish aliases', () => {
    const text = prepareText(gm, 'gm', null).text;
    const book = { ...newBook('chat', 'gm'), active: { mode: 'gm', text } };
    const ctx = { ...c, chat: [{ name: 'Linh', mes: 'Bình!' }] };
    const prompt = inject(templates, ctx, book);
    assert.match(prompt, /accepted money/);
    const personal = prompt.split('<individual_memories>')[1].split('</individual_memories>')[0];
    assert.match(personal, /envelope/);
    assert(!personal.includes('medicine'));
    book.pins = ['N001'];
    assert.match(inject(templates, ctx, book), /paid for the medicine/);
    const data = readGM(text);
    assert.equal(scene(data, [{ name: 'Annie', mes: 'Hi' }])[0].id, 'N001');
    assert.equal(scene(data, [{ name: 'Anh', mes: 'Hi' }]).length, 0);
    assert.equal(
        scene(readGM(text.replace('Bình, inspector', 'An, inspector')), [{ name: 'An', mes: 'Hi' }]).length,
        0,
    );
});
test('prompt boundary works when hidden empty system message or squashed prompt exists', () => {
    const i = historyIndex({
        getCollection: () => [{ content: '' }, { content: 'x' }, { identifier: 'chatHistory' }],
    });
    assert.equal(i, 1);
    const rows = [
        { role: 'system', content: 'Important\n<id>reserved</id>' },
        { role: 'user', content: 'Story' },
    ];
    assert(relocate(rows, i, '<id>', '</id>', 'Diary'));
    assert.deepEqual(
        rows.map((x) => x.content),
        ['Important', 'Diary', 'Story'],
    );
    assert(!relocate(rows, i, '<id>', '</id>', 'Diary'));
    assert(!relocate(rows, -1, '<id>', '</id>', 'Diary'));
});
test('failed save readback leaves old book and message visibility intact', async () => {
    const old = { revision: 'before' };
    const ctx = {
        chatId: 'x',
        chatMetadata: { integrity: 'x', ifDiary: old },
        chat: [{ is_system: false, extra: { other: 1 } }],
        characters: [{ avatar: 'a.png' }],
        characterId: 0,
        getRequestHeaders: () => ({}),
        saveChat: async () => {},
    };
    const original = globalThis.fetch;
    try {
        globalThis.SillyTavern = { getContext: () => ctx };
        globalThis.document = { querySelector: () => null };
        globalThis.fetch = async () => ({
            ok: true,
            json: async () => [{ chat_metadata: { ifDiary: old } }],
        });
        await assert.rejects(commit(newBook('x'), { hide: [0] }));
        assert.deepEqual(ctx.chat, [{ is_system: false, extra: { other: 1 } }]);
        assert.equal(ctx.chatMetadata.ifDiary, old);
    } finally {
        globalThis.fetch = original;
        delete globalThis.document;
        delete globalThis.SillyTavern;
    }
});

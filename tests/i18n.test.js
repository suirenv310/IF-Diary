import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getLocale, setLanguage, t } from '../src/i18n.js';
import { selection } from '../src/book.js';

const files = ['../index.js', '../src/ui.js', '../src/book.js', '../src/st.js', '../src/prompts.js', '../src/updates.js'];

test('English is the default and Vietnamese can be selected', () => {
    setLanguage('en');
    assert.equal(getLocale(), 'en-US');
    assert.equal(t('nav.write'), 'Write');
    assert.equal(t('meter.select', { n: 56 }), 'Select 56 messages');
    assert.equal(t('meter.select', { n: 1 }), 'Select 1 message');
    assert.equal(t('meter.select', { n: '1' }), 'Select 1 message');
    assert.equal(t('versions.restoreBody', { label: 'v1', n: 2, range: '' }), 'Reuse v1.\nShow 2 messages.\nSaved versions stay unchanged.');
    assert.equal(t('missing.key'), 'missing.key');
    assert.match(t('error.forbidden'), /permission/);
    setLanguage('vi');
    assert.equal(getLocale(), 'vi-VN');
    assert.equal(t('nav.write'), 'Viết sổ');
    assert.equal(t('meter.select', { n: 56 }), 'Chọn 56 tin');
    assert.match(t('error.forbidden'), /quyền/);
    assert.throws(() => selection([], null, 0, 0), /Mở một chat/);
    setLanguage('en');
    assert.throws(() => selection([], null, 0, 0), /Open a chat/);
});

test('every used translation key exists in both languages', () => {
    const en = new Set(),
        vi = new Set();
    for (const file of files) {
        const source = readFileSync(new URL(file, import.meta.url), 'utf8');
        for (const match of source.matchAll(/\bt\(\s*['"]([\w.]+)['"]/g))
            if (!match[1].endsWith('.')) en.add(match[1]);
    }
    const dictionary = readFileSync(new URL('../src/i18n.js', import.meta.url), 'utf8');
    const [, enBlock, viBlock] = dictionary.match(/const en = \{([\s\S]*?)\};\s*const vi = \{([\s\S]*?)\};/);
    const keys = (block) => new Set([...block.matchAll(/'([\w.]+)':/g)].map((m) => m[1]));
    const enKeys = keys(enBlock),
        viKeys = keys(viBlock);
    for (const key of en) {
        assert(enKeys.has(key), 'missing English key ' + key);
        assert(viKeys.has(key), 'missing Vietnamese key ' + key);
    }
    for (const key of enKeys) if (!key.endsWith('.one')) assert(viKeys.has(key), 'unused Vietnamese key ' + key);
    for (const key of viKeys) assert(enKeys.has(key), 'unused English key ' + key);
    assert(enKeys.has('nav.write') && enKeys.has('nav.journal') && enKeys.has('nav.archive') && enKeys.has('nav.settings'));
});

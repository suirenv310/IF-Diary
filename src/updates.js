// Use ST's own Git installation and its current origin/branch. A ZIP copy
// has no upstream. No repository URL or credential is supplied by IF Diary.
import { context } from './st.js';
import { t } from './i18n.js';

export function folderOf(moduleUrl) {
    const path = new URL('../', moduleUrl).pathname;
    const match = path.match(/\/third-party\/([^/]+)\/$/);
    if (!match) return null;
    const name = decodeURIComponent(match[1]);
    return !name || /[\\/]/.test(name) || name === '.' || name === '..' ? null : name;
}

export async function installation(folder, request = fetch) {
    if (!folder) return null;
    const response = await request('/api/extensions/discover', { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error(t('error.installFolder'));
    const entries = await response.json();
    const info = entries.find((e) => e.name === 'third-party/' + folder);
    if (!info || !['global', 'local'].includes(info.type)) return null;
    return { extensionName: folder, global: info.type === 'global' };
}

export async function gitAction(action, target, headers, request = fetch) {
    if (action !== 'update' && action !== 'version') throw Error(t('error.invalidAction'));
    const response = await request('/api/extensions/' + action, {
        method: 'POST',
        headers,
        body: JSON.stringify(target),
        signal: AbortSignal.timeout(action === 'version' ? 20000 : 90000),
    });
    if (response.status === 403) throw Error(t('error.forbidden'));
    if (!response.ok) throw Error(t('error.gitUnreachable'));
    const data = await response.json();
    if (typeof data.isUpToDate !== 'boolean') throw Error(t('error.invalidStatus'));
    if (action === 'update') return data.isUpToDate ? 'current' : 'installed';
    if (!data.currentCommitHash || !data.remoteUrl) return 'manual';
    return data.isUpToDate ? 'current' : 'available';
}

export function mountUpdates(button, preview, folder = folderOf(import.meta.url)) {
    let state,
        target,
        lastCheck = 0;
    const set = (next) => {
        state = button.dataset.state = next;
        const label = t('update.' + next);
        button.title = label;
        button.setAttribute('aria-label', label);
        button.setAttribute('aria-busy', String(next === 'checking' || next === 'updating'));
        button.querySelector('span').textContent = next === 'available' ? t('update.button') : '';
    };
    const notice = (body) => preview(t('update.noticeTitle'), body);
    const ask = () =>
        preview(
            t('update.askTitle'),
            t('update.askBody', {
                scope: t(target.global ? 'update.scopeAll' : 'update.scopeOne'),
            }),
            t('update.askYes'),
            update,
        );
    const check = async (interactive) => {
        if (state === 'checking' || state === 'updating') return;
        if (state === 'installed') {
            if (interactive) notice(t('update.installedBody'));
            return;
        }
        if (!interactive && Date.now() - lastCheck < 3600000) return;
        lastCheck = Date.now();
        set('checking');
        try {
            target = await installation(folder);
            set(target ? await gitAction('version', target, context().getRequestHeaders()) : 'manual');
            if (!interactive) return;
            if (state === 'available') ask();
            else notice(state === 'manual' ? t('update.manualBody') : t('update.latest'));
        } catch (err) {
            set('failed');
            if (interactive)
                notice(err.name === 'TimeoutError' ? t('update.timeout') : err.message);
        }
    };
    async function update() {
        if (state !== 'available') return;
        set('updating');
        try {
            set(await gitAction('update', target, context().getRequestHeaders()));
            notice(state === 'installed' ? t('update.installedBody') : t('update.latest'));
        } catch (err) {
            set('failed');
            notice(
                err.name === 'TimeoutError' ? t('update.confirmTimeout') : err.message,
            );
        }
    }
    set('idle');
    button.addEventListener('click', (event) => {
        // This button is inside ST's delegated inline-drawer-toggle.
        event.stopPropagation();
        if (state === 'available') ask();
        else void check(true);
    });
    // Do not fetch on every page load or on each chat change.
    if (typeof IntersectionObserver !== 'undefined') {
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) void check(false);
        });
        observer.observe(button);
    }
    return { refresh: () => state && set(state) };
}

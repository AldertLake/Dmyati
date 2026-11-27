import { state } from './state.js';
import { $, esc, showToast } from './utils.js';
import { fetchModules, fetchExercises, fetchLessons, patchExerciseProgress } from './api.js';
import { openExercise, viewExerciseResults } from './exercise.js';
import { openLesson } from './lesson.js';

export async function loadExerciseList(isRefresh) {
    const listContainer = $('exercise-list');
    const empty = $('empty-state');
    const loading = $('loading-state');

    if (listContainer) listContainer.innerHTML = '';
    if (empty) empty.classList.add('hidden');
    if (loading) loading.classList.remove('hidden');

    try {
        const data = await fetchModules();
        const modules = data.modules || [];
        state.modules = modules;

        const allExercises = [];
        const allLessons = [];

        await Promise.all(modules.map(async (mod) => {
            let exercises = Array.isArray(mod.exercises) ? mod.exercises : null;
            let lessons = Array.isArray(mod.lessons) ? mod.lessons : null;

            if (!exercises || !lessons) {
                const [exRes, lsRes] = await Promise.all([
                    exercises ? Promise.resolve({ exercises }) : fetchExercises(mod.folder).catch(() => ({ exercises: [] })),
                    lessons ? Promise.resolve({ lessons }) : fetchLessons(mod.folder).catch(() => ({ lessons: [] }))
                ]);
                exercises = exRes.exercises || [];
                lessons = lsRes.lessons || lsRes.exercises || [];
            }

            exercises.forEach((ex) => {
                const item = {
                    ...ex,
                    moduleFolder: mod.folder,
                    moduleName: mod.name,
                    moduleIcon: mod.icon || '📝',
                    sourceCount: mod.sourceCount || 0,
                    type: 'exercice',
                    subject: ex.subject || mod.name,
                };
                allExercises.push(item);
            });

            lessons.forEach((ls) => {
                const item = {
                    ...ls,
                    moduleFolder: mod.folder,
                    moduleName: mod.name,
                    moduleIcon: mod.icon || '📚',
                    sourceCount: mod.sourceCount || 0,
                    type: 'cours',
                    subject: ls.subject || mod.name,
                };
                allLessons.push(item);
            });
        }));

        state.exerciseList = allExercises;
        state.lessonList = allLessons;
        if (loading) loading.classList.add('hidden');

        if (state.modules.length === 0 && empty) {
            empty.innerHTML = `
                <div class="empty-icon">📂</div>
                <h2>Aucun module trouvé</h2>
                <p>Cliquez sur "Nouveau Module" pour commencer votre bibliothèque.</p>
            `;
            empty.classList.remove('hidden');
            if (listContainer) listContainer.innerHTML = '';
        } else {
            if (empty) empty.classList.add('hidden');
            const searchVal = $('search-input')?.value?.trim() || '';
            if (searchVal) {
                filterExercises(searchVal);
            } else {
                renderModules(allExercises, allLessons, false);
            }
            if (isRefresh) showToast('Liste actualisée', 'success');
        }
    } catch (e) {
        console.error(e);
        if (loading) loading.classList.add('hidden');
        if (empty) empty.classList.remove('hidden');
        if (isRefresh) showToast('Erreur de chargement', 'error');
    }
}

export function filterExercises(q) {
    const query = (q || '').toLowerCase().trim();
    const filteredEx = state.exerciseList.filter((ex) =>
        (ex.title || '').toLowerCase().includes(query) ||
        (ex.subject || '').toLowerCase().includes(query) ||
        (ex.moduleName || '').toLowerCase().includes(query)
    );
    const filteredLs = state.lessonList.filter((ls) =>
        (ls.title || '').toLowerCase().includes(query) ||
        (ls.subject || '').toLowerCase().includes(query) ||
        (ls.moduleName || '').toLowerCase().includes(query)
    );

    const empty = $('empty-state');
    const listContainer = $('exercise-list');
    if (filteredEx.length === 0 && filteredLs.length === 0 && query && empty) {
        if (listContainer) listContainer.innerHTML = '';
        empty.innerHTML = `
            <div class="empty-icon">🔍</div>
            <h2>Aucun résultat</h2>
            <p>Aucun contenu ne correspond à "${esc(q.trim())}".</p>
        `;
        empty.classList.remove('hidden');
    } else {
        if (empty) empty.classList.add('hidden');
        renderModules(filteredEx, filteredLs, !!query);
    }
}

function openCompletedExerciseModal(ex, exKey, itemEl) {
    const modal = $('modal-restart-exercise');
    if (!modal) {
        openExercise(ex);
        return;
    }

    modal.classList.remove('hidden');

    const btnCancel = $('btn-cancel-restart');
    const btnClose = $('btn-close-restart-modal');
    const btnViewResults = $('btn-view-results');
    const btnConfirm = $('btn-confirm-restart');

    const cleanup = () => {
        btnCancel?.removeEventListener('click', onCancel);
        btnClose?.removeEventListener('click', onCancel);
        btnViewResults?.removeEventListener('click', onViewResults);
        btnConfirm?.removeEventListener('click', onConfirm);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onEscape);
    };

    const onCancel = () => {
        modal.classList.add('hidden');
        cleanup();
    };

    const onEscape = (e) => {
        if (e.key === 'Escape') onCancel();
    };

    const onBackdrop = (e) => {
        if (e.target === modal) onCancel();
    };

    const onViewResults = () => {
        modal.classList.add('hidden');
        cleanup();
        viewExerciseResults(ex);
    };

    const onConfirm = async () => {
        modal.classList.add('hidden');
        cleanup();
        delete state.progress[exKey];
        try {
            await patchExerciseProgress(exKey, null);
        } catch (err) {
            console.error(err);
        }
        itemEl.querySelector('.ex-status')?.remove();
        openExercise(ex);
    };

    btnCancel?.addEventListener('click', onCancel);
    btnClose?.addEventListener('click', onCancel);
    btnViewResults?.addEventListener('click', onViewResults);
    btnConfirm?.addEventListener('click', onConfirm);
    modal.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onEscape);
}

export function renderModules(exercises, lessons, autoExpand = false) {
    const listContainer = $('exercise-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    const groups = {};

    const sortedModules = [...state.modules].sort((a, b) => {
        const pa = Number.isFinite(Number(a.priority)) ? Math.trunc(Number(a.priority)) : -1;
        const pb = Number.isFinite(Number(b.priority)) ? Math.trunc(Number(b.priority)) : -1;
        const aRanked = pa >= 0;
        const bRanked = pb >= 0;
        if (aRanked && bRanked) return pa - pb;
        if (aRanked !== bRanked) return aRanked ? -1 : 1;
        return 0;
    });

    sortedModules.forEach((mod) => {
        groups[mod.name] = {
            folder: mod.folder,
            icon: mod.icon || '📝',
            priority: Number.isFinite(Number(mod.priority)) ? Math.trunc(Number(mod.priority)) : -1,
            sourceCount: mod.sourceCount || 0,
            folderExists: mod.folderExists !== false,
            hasAgents: mod.hasAgents !== false,
            exercises: [],
            lessons: []
        };
    });

    exercises.forEach((ex) => {
        const mName = ex.moduleName || 'Autres';
        if (!groups[mName]) groups[mName] = { icon: ex.moduleIcon || '📝', sourceCount: ex.sourceCount || 0, exercises: [], lessons: [] };
        groups[mName].exercises.push(ex);
    });

    lessons.forEach((ls) => {
        const mName = ls.moduleName || 'Autres';
        if (!groups[mName]) groups[mName] = { icon: ls.moduleIcon || '📚', sourceCount: ls.sourceCount || 0, exercises: [], lessons: [] };
        groups[mName].lessons.push(ls);
    });

    Object.keys(groups).forEach((mName) => {
        const grp = groups[mName];

        if (autoExpand && grp.exercises.length === 0 && grp.lessons.length === 0) {
            return;
        }

        const section = document.createElement('div');
        section.className = 'module-accordion';

        const header = document.createElement('div');
        header.className = 'module-accordion-header';

        const left = document.createElement('div');
        left.className = 'module-accordion-left';
        left.innerHTML = `<span class="module-icon">${esc(grp.icon)}</span> <span class="module-name">${esc(mName)}</span>`;

        const right = document.createElement('div');
        right.className = 'module-accordion-right';

        let badgesHtml = '';
        if (!grp.folderExists) {
            badgesHtml += `<span class="badge badge-error">⚠️ Dossier Manquant</span>`;
        } else if (!grp.hasAgents) {
            badgesHtml += `<span class="badge badge-warning" title="Instructions IA non configurées">⚠️ Pas d'IA</span>`;
        }

        if (grp.lessons.length > 0) badgesHtml += `<span class="badge badge-lesson">${grp.lessons.length} Cours</span>`;
        if (grp.exercises.length > 0) badgesHtml += `<span class="badge badge-exercise">${grp.exercises.length} Exercices</span>`;
        if (grp.sourceCount > 0) badgesHtml += `<span class="badge badge-source">📄 ${grp.sourceCount} Source(s)</span>`;

        right.innerHTML = `
            <div class="module-badges">${badgesHtml}</div>
            <svg class="chevron-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>
        `;

        header.appendChild(left);
        header.appendChild(right);

        const content = document.createElement('div');
        content.className = 'module-accordion-content';

        const isOpen = autoExpand || (grp.folder && state.openModules.has(grp.folder));
        if (isOpen) {
            header.classList.add('open');
            content.style.display = 'block';
        }

        header.addEventListener('click', () => {
            const nowOpen = header.classList.toggle('open');
            content.style.display = nowOpen ? 'block' : 'none';
            if (grp.folder && !autoExpand) {
                if (nowOpen) state.openModules.add(grp.folder);
                else state.openModules.delete(grp.folder);
            }
        });

        header.addEventListener('contextmenu', (e) => {
            if (grp.folder) {
                e.preventDefault();
                document.dispatchEvent(new CustomEvent('moduleContextMenu', {
                    detail: { x: e.pageX, y: e.pageY, folder: grp.folder, name: mName, icon: grp.icon, priority: grp.priority ?? -1 }
                }));
            }
        });

        // Render lessons list
        if (grp.lessons.length > 0) {
            const lsTitle = document.createElement('h4');
            lsTitle.className = 'list-title';
            lsTitle.textContent = '📚 Cours';
            content.appendChild(lsTitle);

            const lsList = document.createElement('div');
            lsList.className = 'item-list';
            grp.lessons.forEach((ls) => {
                const item = document.createElement('div');
                item.className = 'list-item';
                item.innerHTML = `<div class="item-subject">${esc(ls.subject || 'Général')}</div><div class="item-title">${esc(ls.title || '')}</div>`;
                item.addEventListener('click', () => openLesson(ls));
                item.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    document.dispatchEvent(new CustomEvent('contentContextMenu', {
                        detail: { x: e.pageX, y: e.pageY, moduleFolder: ls.moduleFolder, file: ls.file, type: 'Cour' }
                    }));
                });
                lsList.appendChild(item);
            });
            content.appendChild(lsList);
        }

        // Render exercises list
        if (grp.exercises.length > 0) {
            const exTitle = document.createElement('h4');
            exTitle.className = 'list-title';
            exTitle.textContent = '📝 Exercices';
            content.appendChild(exTitle);

            const exList = document.createElement('div');
            exList.className = 'item-list';
            grp.exercises.forEach((ex) => {
                const item = document.createElement('div');
                item.className = 'list-item';

                const exKey = ex.moduleFolder + '/' + ex.file;
                const prog = state.progress[exKey];
                let statusHtml = '';
                if (prog) {
                    if (prog.status === 'passed') statusHtml = '<span class="ex-status status-passed" title="Réussi">✔</span>';
                    else if (prog.status === 'failed') statusHtml = '<span class="ex-status status-failed" title="Échoué">✖</span>';
                    else if (prog.status === 'incomplete') statusHtml = '<span class="ex-status status-incomplete" title="En cours"></span>';
                }

                item.innerHTML = `<div class="item-subject">${esc(ex.subject || 'Général')}</div><div class="item-title">${esc(ex.title || '')}${statusHtml}</div>`;

                item.addEventListener('click', () => {
                    const currentProg = state.progress[exKey];
                    if (currentProg && (currentProg.status === 'passed' || currentProg.status === 'failed')) {
                        openCompletedExerciseModal(ex, exKey, item);
                    } else {
                        openExercise(ex);
                    }
                });

                item.addEventListener('contextmenu', (e) => {
                    e.preventDefault();
                    document.dispatchEvent(new CustomEvent('contentContextMenu', {
                        detail: { x: e.pageX, y: e.pageY, moduleFolder: ex.moduleFolder, file: ex.file, type: 'exercices' }
                    }));
                });
                exList.appendChild(item);
            });
            content.appendChild(exList);
        }

        if (grp.lessons.length === 0 && grp.exercises.length === 0) {
            content.innerHTML = '<div class="empty-module">Aucun contenu dans ce module.</div>';
        }

        section.appendChild(header);
        section.appendChild(content);
        listContainer.appendChild(section);
    });
}

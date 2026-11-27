const express = require('express');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const { exec } = require('child_process');
const cors = require('cors');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '127.0.0.1';

const projectRoot = path.join(__dirname, '..');
const modulesBase = path.join(projectRoot, 'Modules');
const modulesFilePath = path.join(modulesBase, 'modules.json');
const progressFilePath = path.join(__dirname, 'progress.json');
const settingsFilePath = path.join(__dirname, 'settings.json');
const objectivesFilePath = path.join(__dirname, 'objectives.json');

app.use(cors({
    origin: (origin, cb) => {
        if (!origin || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
            return cb(null, true);
        }
        return cb(new Error('Not allowed by CORS'));
    }
}));
app.use(express.json({ limit: '2mb' }));

// --- STATIC ROUTES (RESTRICTED) ---
app.get(['/', '/index.html'], (req, res) => {
    res.sendFile(path.join(projectRoot, 'index.html'));
});
app.get('/System/style.css', (req, res) => {
    res.sendFile(path.join(__dirname, 'style.css'));
});
app.use('/System/js', express.static(path.join(__dirname, 'js')));
app.use('/System/images', express.static(path.join(__dirname, 'images')));
app.use('/vendor/katex', express.static(path.join(__dirname, 'node_modules', 'katex', 'dist')));
app.use('/vendor/marked', express.static(path.join(__dirname, 'node_modules', 'marked', 'lib')));
app.use('/vendor/dompurify', express.static(path.join(__dirname, 'node_modules', 'dompurify', 'dist')));
app.use('/vendor/chartjs', express.static(path.join(__dirname, 'node_modules', 'chart.js', 'dist')));
app.use('/vendor/mermaid', express.static(path.join(__dirname, 'node_modules', 'mermaid', 'dist')));
app.use('/Music', express.static(path.join(projectRoot, 'Music'), { dotfiles: 'ignore' }));
app.use('/Modules', express.static(modulesBase, { dotfiles: 'ignore' }));

// --- HELPERS ---
function sanitizeFolderName(name) {
    return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '');
}

/**
 * Safely resolve path segments under baseDir, preventing traversal.
 */
function safeResolve(baseDir, ...segments) {
    for (const seg of segments) {
        if (typeof seg !== 'string' || seg.length === 0 || seg.includes('\0')) {
            return null;
        }
    }
    const resolvedBase = path.resolve(baseDir);
    const target = path.resolve(resolvedBase, ...segments);
    if (target === resolvedBase || target.startsWith(resolvedBase + path.sep)) {
        return target;
    }
    return null;
}

/**
 * Resolve a direct child module folder under Modules/.
 */
function resolveModuleFolder(folder) {
    if (typeof folder !== 'string' || !folder || folder.includes('/') || folder.includes('\\') || folder === '.' || folder === '..') {
        return null;
    }
    const target = safeResolve(modulesBase, folder);
    if (!target || path.dirname(target) !== path.resolve(modulesBase)) {
        return null;
    }
    return target;
}

const fileQueues = new Map();

function enqueueFileOp(filePath, fn) {
    const key = path.resolve(filePath);
    const prev = fileQueues.get(key) || Promise.resolve();
    const next = prev.then(fn, fn);
    const cleanup = next.then(
        () => { if (fileQueues.get(key) === cleanup) fileQueues.delete(key); },
        () => { if (fileQueues.get(key) === cleanup) fileQueues.delete(key); }
    );
    fileQueues.set(key, cleanup);
    return next;
}

async function writeTextAtomic(filePath, text) {
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(tmpPath, text, 'utf8');
    await fsp.rename(tmpPath, filePath);
}

function writeJsonAtomic(filePath, obj, spaces = 2) {
    return enqueueFileOp(filePath, () => writeTextAtomic(filePath, JSON.stringify(obj, null, spaces)));
}

async function readJsonSafe(filePath, fallback) {
    try {
        const raw = await fsp.readFile(filePath, 'utf8');
        return JSON.parse(raw);
    } catch (err) {
        if (err.code === 'ENOENT') return fallback;
        throw err;
    }
}

async function pathExists(p) {
    try {
        await fsp.access(p);
        return true;
    } catch {
        return false;
    }
}

function updateProgressSerialized(mutator) {
    return enqueueFileOp(progressFilePath, async () => {
        const progress = await readJsonSafe(progressFilePath, {});
        const updated = mutator(progress) || progress;
        await writeTextAtomic(progressFilePath, JSON.stringify(updated, null, 2));
        return updated;
    });
}

async function syncAgentTemplatesToModule(modPath) {
    const templateRoot = path.join(__dirname, 'agent_templates');
    const templateAgentsMd = path.join(templateRoot, 'AGENTS.md');
    const templateSkillsDir = path.join(templateRoot, '.agents', 'skills');

    if (await pathExists(templateAgentsMd)) {
        await fsp.copyFile(templateAgentsMd, path.join(modPath, 'AGENTS.md'));
    }

    if (await pathExists(templateSkillsDir)) {
        const destSkillsDir = path.join(modPath, '.agents', 'skills');
        await fsp.mkdir(destSkillsDir, { recursive: true });
        await fsp.cp(templateSkillsDir, destSkillsDir, { recursive: true, force: true });
    }

    // Remove legacy template artifacts if present
    const legacyPaths = [
        path.join(modPath, '.agents', 'AGENTS.md'),
        path.join(modPath, '.agents', 'skills', 'example_skill'),
        path.join(modPath, '.agents', 'skills', 'generate_exercise'),
        path.join(modPath, '.agents', 'skills', 'generate_lesson')
    ];
    await Promise.all(legacyPaths.map(p => fsp.rm(p, { recursive: true, force: true }).catch(() => {})));
}

// --- HEALTH ---
app.get('/api/health', (req, res) => {
    res.json({ ok: true });
});

// --- MODULES ---
function normalizePriority(val) {
    if (val === undefined || val === null || val === '') return -1;
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : -1;
}

app.get('/api/modules', async (req, res) => {
    try {
        const data = await readJsonSafe(modulesFilePath, { modules: [] });
        const modules = Array.isArray(data.modules) ? data.modules : [];

        await Promise.all(modules.map(async (mod) => {
            mod.priority = normalizePriority(mod.priority);
            mod.sourceCount = 0;
            mod.folderExists = false;
            mod.hasAgents = false;
            mod.exercises = [];
            mod.lessons = [];

            const modPath = resolveModuleFolder(mod.folder);
            if (!modPath || !(await pathExists(modPath))) {
                return;
            }

            mod.folderExists = true;
            const sourcePath = path.join(modPath, 'source');
            const agentsPath = path.join(modPath, 'AGENTS.md');
            const exIndexPath = path.join(modPath, 'exercices', 'index.json');
            const courIndexPath = path.join(modPath, 'Cour', 'index.json');

            const [sourceEntries, hasAgents, exData, courData] = await Promise.all([
                fsp.readdir(sourcePath, { withFileTypes: true }).catch(() => []),
                pathExists(agentsPath),
                readJsonSafe(exIndexPath, { exercises: [] }).catch(() => ({ exercises: [] })),
                readJsonSafe(courIndexPath, { lessons: [] }).catch(() => ({ lessons: [] }))
            ]);

            mod.sourceCount = sourceEntries.filter(d =>
                d.isFile() || (d.isDirectory() && !d.name.startsWith('.') && d.name !== 'temp_extraction' && d.name !== 'cache')
            ).length;
            mod.hasAgents = hasAgents;
            mod.exercises = Array.isArray(exData.exercises) ? exData.exercises : [];
            mod.lessons = Array.isArray(courData.lessons)
                ? courData.lessons
                : (Array.isArray(courData.exercises) ? courData.exercises : []);
        }));

        res.json({ modules });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to read modules' });
    }
});

// GET /api/music
app.get('/api/music', async (req, res) => {
    try {
        const musicPath = path.join(projectRoot, 'Music');
        if (!(await pathExists(musicPath))) {
            await fsp.mkdir(musicPath, { recursive: true });
            return res.json({ songs: [] });
        }
        const files = await fsp.readdir(musicPath);
        const songs = files.filter(f => /\.(mp3|wav|ogg)$/i.test(f));
        res.json({ songs });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to read music folder' });
    }
});

// POST /api/modules
app.post('/api/modules', async (req, res) => {
    try {
        const { name, icon, info, priority } = req.body;
        if (!name || typeof name !== 'string' || !name.trim()) {
            return res.status(400).json({ error: 'Name is required' });
        }

        const cleanName = name.trim();
        const folderName = sanitizeFolderName(cleanName) || 'NouveauModule';
        let uniqueFolder = folderName;
        let counter = 1;

        while (await pathExists(path.join(modulesBase, uniqueFolder))) {
            uniqueFolder = `${folderName}${counter}`;
            counter++;
        }

        const modPath = resolveModuleFolder(uniqueFolder);
        if (!modPath) {
            return res.status(400).json({ error: 'Invalid module folder name' });
        }

        const id = uniqueFolder.toLowerCase();
        const newModule = {
            id,
            name: cleanName,
            icon: (typeof icon === 'string' && icon.trim()) ? icon.trim() : '📘',
            folder: uniqueFolder,
            priority: normalizePriority(priority)
        };

        await enqueueFileOp(modulesFilePath, async () => {
            const data = await readJsonSafe(modulesFilePath, { modules: [] });
            if (!Array.isArray(data.modules)) data.modules = [];
            data.modules.push(newModule);
            await writeTextAtomic(modulesFilePath, JSON.stringify(data, null, 2));
        });

        const exercicesPath = path.join(modPath, 'exercices');
        const courPath = path.join(modPath, 'Cour');
        const sourcePath = path.join(modPath, 'source');

        await Promise.all([
            fsp.mkdir(exercicesPath, { recursive: true }),
            fsp.mkdir(courPath, { recursive: true }),
            fsp.mkdir(sourcePath, { recursive: true })
        ]);

        await Promise.all([
            writeTextAtomic(path.join(exercicesPath, 'index.json'), JSON.stringify({ exercises: [] }, null, 2)),
            writeTextAtomic(path.join(courPath, 'index.json'), JSON.stringify({ lessons: [] }, null, 2))
        ]);

        await syncAgentTemplatesToModule(modPath);

        if (typeof info === 'string' && info.trim().length > 0) {
            await writeTextAtomic(path.join(modPath, 'info.txt'), info.trim());
        }

        res.json({ success: true, module: newModule });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to create module' });
    }
});

// GET /api/update/check
app.get('/api/update/check', async (req, res) => {
    if (!(await pathExists(path.join(projectRoot, '.git')))) {
        return res.json({ isRepo: false, updateAvailable: false });
    }

    exec('git fetch origin', { cwd: projectRoot }, (error) => {
        if (error) {
            return res.json({ isRepo: true, updateAvailable: false, error: 'Git fetch failed' });
        }
        exec('git status -sb', { cwd: projectRoot }, (err, stdout) => {
            if (err) {
                return res.json({ isRepo: true, updateAvailable: false, error: 'Git status failed' });
            }
            if (stdout.includes('[behind')) {
                return res.json({ isRepo: true, updateAvailable: true });
            }
            res.json({ isRepo: true, updateAvailable: false });
        });
    });
});

// POST /api/update/apply
app.post('/api/update/apply', (req, res) => {
    exec('git pull origin main', { cwd: projectRoot }, async (error) => {
        if (error) {
            return res.status(500).json({ error: 'Git pull failed', details: error.message });
        }

        try {
            if (await pathExists(modulesBase)) {
                const entries = await fsp.readdir(modulesBase, { withFileTypes: true });
                const folders = entries.filter(d => d.isDirectory()).map(d => d.name);

                await Promise.all(folders.map(folder => syncAgentTemplatesToModule(path.join(modulesBase, folder))));
                console.log('Successfully synced agent templates to all modules.');
            }
        } catch (e) {
            console.error('Failed to sync agent templates during update', e);
        }

        res.json({ success: true, message: 'Update applied. Restarting server...' });

        setTimeout(() => {
            console.log('Update applied, exiting process with code 42 to trigger restart.');
            process.exit(42);
        }, 1000);
    });
});

// PUT /api/modules/:folder
app.put('/api/modules/:folder', async (req, res) => {
    try {
        const { folder } = req.params;
        if (!resolveModuleFolder(folder)) {
            return res.status(400).json({ error: 'Invalid module folder' });
        }
        const { name, icon, priority } = req.body;

        let updatedModule = null;
        let notFound = false;

        await enqueueFileOp(modulesFilePath, async () => {
            const data = await readJsonSafe(modulesFilePath, { modules: [] });
            const moduleIndex = (data.modules || []).findIndex(m => m.folder === folder);
            if (moduleIndex === -1) {
                notFound = true;
                return;
            }
            if (typeof name === 'string' && name.trim()) data.modules[moduleIndex].name = name.trim();
            if (typeof icon === 'string') data.modules[moduleIndex].icon = icon.trim() || '📘';
            if (priority !== undefined) data.modules[moduleIndex].priority = normalizePriority(priority);
            updatedModule = data.modules[moduleIndex];
            await writeTextAtomic(modulesFilePath, JSON.stringify(data, null, 2));
        });

        if (notFound) return res.status(404).json({ error: 'Module not found' });
        res.json({ success: true, module: updatedModule });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update module' });
    }
});

// DELETE /api/modules/:folder
app.delete('/api/modules/:folder', async (req, res) => {
    try {
        const { folder } = req.params;
        const modPath = resolveModuleFolder(folder);
        if (!modPath) {
            return res.status(400).json({ error: 'Invalid module folder' });
        }

        let notFound = false;
        await enqueueFileOp(modulesFilePath, async () => {
            const data = await readJsonSafe(modulesFilePath, { modules: [] });
            const list = data.modules || [];
            const filtered = list.filter(m => m.folder !== folder);
            if (filtered.length === list.length) {
                notFound = true;
                return;
            }
            data.modules = filtered;
            await writeTextAtomic(modulesFilePath, JSON.stringify(data, null, 2));
        });

        if (notFound) return res.status(404).json({ error: 'Module not found' });

        if (await pathExists(modPath)) {
            await fsp.rm(modPath, { recursive: true, force: true });
        }

        // Clean orphaned progress entries for this module
        const prefix = `${folder}/`;
        await updateProgressSerialized((progress) => {
            for (const key of Object.keys(progress)) {
                if (key.startsWith(prefix)) delete progress[key];
            }
            return progress;
        });

        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete module' });
    }
});

// GET /api/progress
app.get('/api/progress', async (req, res) => {
    try {
        const data = await readJsonSafe(progressFilePath, {});
        res.json(data);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to load progress' });
    }
});

// POST /api/progress
app.post('/api/progress', async (req, res) => {
    try {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({ error: 'Invalid progress payload' });
        }
        await writeJsonAtomic(progressFilePath, req.body, 2);
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to save progress' });
    }
});

// PATCH /api/progress
app.patch('/api/progress', async (req, res) => {
    try {
        const { key, value } = req.body || {};
        if (!key || typeof key !== 'string') {
            return res.status(400).json({ error: 'Progress key is required' });
        }
        await updateProgressSerialized((progress) => {
            if (value === null || value === undefined) {
                delete progress[key];
            } else {
                progress[key] = value;
            }
            return progress;
        });
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Failed to patch progress' });
    }
});

// DELETE /api/modules/:folder/content/:type/:file
app.delete('/api/modules/:folder/content/:type/:file', async (req, res) => {
    try {
        const { folder, type, file } = req.params;
        const validTypes = ['Cour', 'exercices'];
        if (!validTypes.includes(type)) {
            return res.status(400).json({ error: 'Invalid type' });
        }

        const modPath = resolveModuleFolder(folder);
        if (!modPath) {
            return res.status(400).json({ error: 'Invalid module folder' });
        }

        if (typeof file !== 'string' || !file || path.basename(file) !== file || file === 'index.json') {
            return res.status(400).json({ error: 'Invalid file name' });
        }

        const dirPath = path.join(modPath, type);
        const filePath = safeResolve(dirPath, file);
        const indexPath = path.join(dirPath, 'index.json');
        if (!filePath || filePath === dirPath) {
            return res.status(400).json({ error: 'Invalid file path' });
        }

        if (await pathExists(filePath)) {
            await fsp.unlink(filePath);
        }

        if (await pathExists(indexPath)) {
            await enqueueFileOp(indexPath, async () => {
                const data = await readJsonSafe(indexPath, {});
                const key = type === 'Cour' ? 'lessons' : 'exercises';
                if (Array.isArray(data[key])) {
                    data[key] = data[key].filter(item => item.file !== file);
                    await writeTextAtomic(indexPath, JSON.stringify(data, null, 2));
                }
            });
        }

        if (type === 'exercices') {
            const exKey = `${folder}/${file}`;
            await updateProgressSerialized((progress) => {
                delete progress[exKey];
                return progress;
            });
        }

        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to delete content' });
    }
});

// GET /api/modules/:folder/info
app.get('/api/modules/:folder/info', async (req, res) => {
    try {
        const modPath = resolveModuleFolder(req.params.folder);
        if (!modPath) return res.status(400).json({ error: 'Invalid module folder' });

        const infoPath = safeResolve(modPath, 'info.txt');
        if (!infoPath) return res.status(400).json({ error: 'Invalid path' });

        if (await pathExists(infoPath)) {
            const info = await fsp.readFile(infoPath, 'utf8');
            res.json({ info });
        } else {
            res.json({ info: '' });
        }
    } catch (err) {
        res.status(500).json({ error: 'Failed to read info' });
    }
});

// PUT /api/modules/:folder/info
app.put('/api/modules/:folder/info', async (req, res) => {
    try {
        const modPath = resolveModuleFolder(req.params.folder);
        if (!modPath) return res.status(400).json({ error: 'Invalid module folder' });
        if (!(await pathExists(modPath))) return res.status(404).json({ error: 'Module not found' });

        const infoPath = safeResolve(modPath, 'info.txt');
        if (!infoPath) return res.status(400).json({ error: 'Invalid path' });

        const { info } = req.body || {};
        await enqueueFileOp(infoPath, async () => {
            if (typeof info === 'string' && info.trim().length > 0) {
                await writeTextAtomic(infoPath, info.trim());
            } else if (await pathExists(infoPath)) {
                await fsp.unlink(infoPath);
            }
        });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to write info' });
    }
});

// GET /api/settings
app.get('/api/settings', async (req, res) => {
    try {
        const data = await readJsonSafe(settingsFilePath, {});
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: 'Failed to read settings' });
    }
});

// POST /api/settings
app.post('/api/settings', async (req, res) => {
    try {
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            return res.status(400).json({ error: 'Invalid settings payload' });
        }
        await writeJsonAtomic(settingsFilePath, req.body, 4);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save settings' });
    }
});

// GET /api/objectives
app.get('/api/objectives', async (req, res) => {
    try {
        const data = await readJsonSafe(objectivesFilePath, []);
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: 'Failed to read objectives' });
    }
});

// POST /api/objectives
app.post('/api/objectives', async (req, res) => {
    try {
        if (!Array.isArray(req.body)) {
            return res.status(400).json({ error: 'Objectives must be an array' });
        }
        await writeJsonAtomic(objectivesFilePath, req.body, 4);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to save objectives' });
    }
});

// --- HOT RELOADING (SSE) ---
let sseClients = [];

app.get('/api/sse', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    sseClients.push(res);
    req.on('close', () => {
        sseClients = sseClients.filter(client => client !== res);
    });
});

app.post('/api/refresh', (req, res) => {
    const payload = `data: ${JSON.stringify({ type: 'refresh' })}\n\n`;
    const alive = [];
    for (const client of sseClients) {
        try {
            if (!client.writableEnded && !client.destroyed) {
                client.write(payload);
                alive.push(client);
            }
        } catch (err) {
            console.error('SSE write failed, dropping client', err.message);
        }
    }
    sseClients = alive;
    res.json({ success: true, notified: sseClients.length });
});

app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
});

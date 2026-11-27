import { state } from './state.js';
import { parseMd } from './utils.js';

const scriptPromises = new Map();

function loadScriptOnce(src) {
    if (scriptPromises.has(src)) return scriptPromises.get(src);
    const promise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            scriptPromises.delete(src);
            reject(new Error(`Failed to load script: ${src}`));
        };
        document.head.appendChild(script);
    });
    scriptPromises.set(src, promise);
    return promise;
}

async function ensureMermaid() {
    if (typeof mermaid !== 'undefined') return;
    await loadScriptOnce('/vendor/mermaid/mermaid.min.js');
}

async function ensureChartJS() {
    if (typeof Chart !== 'undefined') return;
    await loadScriptOnce('/vendor/chartjs/chart.umd.min.js');
}

/* ==================== CONTENT BLOCKS ==================== */
export function renderContentBlock(block) {
    const el = document.createElement('div');
    switch (block.type) {
        case 'text':
            el.className = 'content-text';
            el.innerHTML = parseMd(block.content || '');
            break;
        case 'latex':
            el.className = 'content-latex';
            el.textContent = '$$' + (block.content || '') + '$$';
            break;
        case 'table': {
            el.className = 'content-table-wrapper';
            let h = '<table class="content-table">';
            if (block.headers) {
                h += '<thead><tr>' + block.headers.map((c) => '<th>' + parseMd(String(c), true) + '</th>').join('') + '</tr></thead>';
            }
            if (block.rows) {
                h += '<tbody>' + block.rows.map((row) =>
                    '<tr>' + row.map((c) => '<td>' + parseMd(String(c), true) + '</td>').join('') + '</tr>'
                ).join('') + '</tbody>';
            }
            h += '</table>';
            el.innerHTML = h;
            break;
        }
        case 'list': {
            const ul = document.createElement('ul');
            ul.className = 'content-list';
            (block.items || []).forEach((item) => {
                const li = document.createElement('li');
                li.innerHTML = parseMd(item);
                ul.appendChild(li);
            });
            el.appendChild(ul);
            break;
        }
        case 'image': {
            const img = document.createElement('img');
            const src = typeof block.src === 'string' ? block.src.trim() : '';
            if (src && !/^\s*javascript:/i.test(src)) {
                img.src = src;
            }
            img.alt = block.alt || '';
            img.loading = 'lazy';
            img.style.maxWidth = '100%';
            img.style.borderRadius = 'var(--r-md)';
            img.style.margin = '12px 0';
            el.appendChild(img);
            break;
        }
        case 'mermaid': {
            el.className = 'content-mermaid';
            el.dataset.mermaidCode = block.content || '';
            el.textContent = 'Chargement du diagramme...';
            break;
        }
        case 'chart': {
            el.className = 'content-chart';
            const canvas = document.createElement('canvas');
            canvas.id = 'chart-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
            el.appendChild(canvas);
            el.dataset.chartConfig = JSON.stringify(block);
            break;
        }
        default:
            el.className = 'content-text';
            el.innerHTML = parseMd(block.content || JSON.stringify(block));
    }
    return el;
}

/* ==================== MATH ==================== */
export function renderAllMath(container) {
    if (typeof renderMathInElement === 'function') {
        renderMathInElement(container, {
            delimiters: [
                { left: '$$', right: '$$', display: true },
                { left: '$', right: '$', display: false },
                { left: '\\(', right: '\\)', display: false },
                { left: '\\[', right: '\\]', display: true },
            ],
            throwOnError: false,
            trust: false,
        });
    }
}

/* ==================== MERMAID ==================== */
let mermaidCounter = 0;

export function initMermaid() {
    if (typeof mermaid !== 'undefined') {
        const theme = (document.documentElement.getAttribute('data-theme') || 'dark') === 'dark' ? 'dark' : 'default';
        mermaid.initialize({ startOnLoad: false, theme, securityLevel: 'strict' });
    }
}

export async function renderMermaidBlocks(container) {
    if (!container) return;
    const blocks = container.querySelectorAll('.content-mermaid[data-mermaid-code]');
    if (blocks.length === 0) return;

    try {
        await ensureMermaid();
    } catch (e) {
        console.error('Mermaid load error:', e);
        blocks.forEach((b) => { b.innerHTML = '<em style="color:var(--error)">Erreur de chargement du diagramme</em>'; });
        return;
    }

    initMermaid();
    for (const block of blocks) {
        const code = block.dataset.mermaidCode;
        if (!code) continue;
        try {
            mermaidCounter++;
            const id = 'mermaid-' + mermaidCounter;
            const { svg } = await mermaid.render(id, code);
            block.innerHTML = svg;
        } catch (e) {
            console.error('Mermaid render error:', e);
            block.innerHTML = '<em style="color:var(--error)">Erreur de diagramme</em>';
        }
    }
}

/* ==================== CHARTS ==================== */
export async function renderCharts(container) {
    if (!container) return;

    // Destroy chart instances attached to this container or detached from DOM
    const remaining = [];
    for (const chart of state.chartInstances) {
        if (!chart.canvas || !document.body.contains(chart.canvas) || container.contains(chart.canvas)) {
            chart.destroy();
        } else {
            remaining.push(chart);
        }
    }
    state.chartInstances = remaining;

    const blocks = container.querySelectorAll('.content-chart[data-chart-config]');
    if (blocks.length === 0) return;

    try {
        await ensureChartJS();
    } catch (e) {
        console.error('Chart.js load error:', e);
        blocks.forEach((b) => { b.innerHTML = '<em style="color:var(--error)">Erreur de chargement du graphique</em>'; });
        return;
    }

    const isDark = (document.documentElement.getAttribute('data-theme') || 'dark') === 'dark';
    const textColor = isDark ? '#e8e8f0' : '#1a1a2e';
    const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    const defaultColors = ['#7b6cf6', '#f472b6', '#34d399', '#fbbf24', '#60a5fa', '#fb7185', '#a78bfa', '#38bdf8'];

    blocks.forEach((block) => {
        try {
            const config = JSON.parse(block.dataset.chartConfig);
            let canvas = block.querySelector('canvas');
            if (!canvas) {
                canvas = document.createElement('canvas');
                block.innerHTML = '';
                block.appendChild(canvas);
            }

            const dataObj = config.data || { labels: config.labels, datasets: config.datasets };
            const datasets = (dataObj.datasets || []).map((ds, i) => ({
                ...ds,
                backgroundColor: ds.backgroundColor || defaultColors[i % defaultColors.length] + '99',
                borderColor: ds.borderColor || defaultColors[i % defaultColors.length],
                borderWidth: ds.borderWidth || 2,
            }));

            const chart = new Chart(canvas, {
                type: config.chartType || 'bar',
                data: { labels: dataObj.labels || [], datasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: true,
                    plugins: {
                        legend: { labels: { color: textColor, font: { family: 'Inter' } } },
                        title: config.title ? { display: true, text: config.title, color: textColor, font: { family: 'Inter', size: 14 } } : undefined,
                    },
                    scales: {
                        x: { ticks: { color: textColor }, grid: { color: gridColor } },
                        y: { ticks: { color: textColor }, grid: { color: gridColor } },
                    },
                    ...(config.options || {}),
                },
            });
            state.chartInstances.push(chart);
        } catch (e) {
            console.error('Chart render error:', e);
            block.innerHTML = '<em style="color:var(--error)">Erreur de graphique</em>';
        }
    });
}

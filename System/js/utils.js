export const $ = (id) => document.getElementById(id);

const ESC_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function esc(str) {
    if (str == null) return '';
    return String(str).replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
}

export function debounce(fn, delay = 150) {
    let timer = null;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
}

export function isValidHexColor(color) {
    return typeof color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(color.trim());
}

export function arrEq(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

export function showToast(msg, type) {
    const t = $('toast');
    if (!t) return;
    clearTimeout(t._t);
    clearTimeout(t._hideT);
    t.textContent = msg;
    t.className = 'toast visible' + (type ? ' toast-' + type : '');
    t._t = setTimeout(() => {
        t.classList.remove('visible');
        t._hideT = setTimeout(() => {
            t.className = 'toast hidden';
        }, 300);
    }, 2500);
}

let markedConfigured = false;
const MATH_PLACEHOLDER_RE = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\s)([^$\n]+?)(?<!\s)\$)/g;

export function parseMd(text, inline = false) {
    if (text == null) return '';
    const src = String(text);

    if (typeof marked !== 'undefined') {
        if (!markedConfigured) {
            marked.setOptions({ breaks: true, gfm: true });
            markedConfigured = true;
        }

        // Protect Math blocks (including inline $...$) from marked parsing
        const mathBlocks = [];
        const processedText = src.replace(MATH_PLACEHOLDER_RE, (match) => {
            mathBlocks.push(match);
            return `@@MATH_BLOCK_${mathBlocks.length - 1}@@`;
        });

        let html = '';
        if (inline && marked.parseInline) {
            html = marked.parseInline(processedText);
        } else if (marked.parse) {
            html = marked.parse(processedText);
        } else {
            html = esc(processedText).replace(/\n/g, '<br>');
        }

        // Wrap tables natively
        html = html.replace(/<table(.*?)>/g, '<div class="content-table-wrapper"><table class="content-table"$1>');
        html = html.replace(/<\/table>/g, '</table></div>');

        // Parse GitHub Alerts
        html = html.replace(/<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br>|\n|\s*)([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi, (match, type, contentP, contentRest) => {
            const t = type.toUpperCase();
            const content = (contentP + contentRest).trim();
            return `<div class="github-alert github-alert-${t.toLowerCase()}"><div class="github-alert-title">${t}</div><div class="github-alert-content">${content}</div></div>`;
        });

        // Sanitize rendered HTML before restoring protected math expressions
        if (typeof DOMPurify !== 'undefined') {
            html = DOMPurify.sanitize(html);
        }

        // Restore Math blocks with < and > escaped so raw HTML cannot sneak through math delimiters
        html = html.replace(/@@MATH_BLOCK_(\d+)@@/g, (match, i) => {
            const rawMath = mathBlocks[Number(i)];
            return rawMath ? rawMath.replace(/</g, '&lt;').replace(/>/g, '&gt;') : '';
        });

        return html;
    }

    return esc(src).replace(/\n/g, '<br>');
}

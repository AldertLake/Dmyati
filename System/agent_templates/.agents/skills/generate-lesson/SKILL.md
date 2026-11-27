---
name: generate-lesson
description: Generates structured JSON lessons and study summaries (Cours) for the Dmyati platform. Use this skill when the user asks to create a course summary, chapter lesson, revision sheet, or study guide from module source materials.
---

# Generate Lesson — Dmyati Platform

Create clean, structured JSON lesson files rendered by Dmyati's Lesson View (`System/js/lesson.js` + `System/js/renderer.js`).

## Output Location & Registration

- **Lesson files**: Save to `Cour/<slug>.json` inside the active module (or `Modules/<ModuleFolder>/Cour/<slug>.json` if working from the Dmyati project root).
- **Index file**: Register every lesson in `Cour/index.json` (array under `"lessons"`).

### `Cour/index.json` Schema

```json
{
  "lessons": [
    {
      "file": "chapitre-1.json",
      "title": "Chapitre 1 : Espaces Vectoriels",
      "subject": "Algèbre Linéaire",
      "icon": "📚"
    }
  ]
}
```

Include `"subject"` in index entries because both the Home list and the Lesson sidebar display it (falls back to the module name if omitted).

---

## Lesson JSON Schema

```json
{
  "id": "chapitre-1",
  "title": "Chapitre 1 : Espaces Vectoriels",
  "subject": "Algèbre Linéaire",
  "content": [
    {
      "type": "text",
      "content": "## 1. Définition\nUn **espace vectoriel** est un ensemble muni d'une addition et d'une multiplication par un scalaire.\n\n> [!NOTE]\n> Vérifiez toujours les 8 axiomes ou le critère de sous-espace vectoriel."
    },
    {
      "type": "latex",
      "content": "E = \\{ (x, y) \\in \\mathbb{R}^2 \\mid x + 2y = 0 \\}"
    }
  ]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique slug identifier (e.g. `"chapitre-1"`) |
| `title` | string | Yes | Lesson title shown in header, topbar, and sidebar |
| `subject` | string | No | Sub-subject badge (defaults to `"Matière"` in header) |
| `content` | array | Yes | Ordered array of content blocks (see below) |

---

## Supported Content Block Types (`content`)

The renderer supports **7 block types** (`System/js/renderer.js`):

### 1. `text` — Rich Markdown, LaTeX & GitHub Alerts
Supports GFM Markdown (`#`, `##`, `###`, bold, italic, code, ordered/unordered lists, links, Markdown tables), inline/display KaTeX (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`), and **GitHub Alerts**:
- `> [!NOTE]`
- `> [!TIP]`
- `> [!IMPORTANT]`
- `> [!WARNING]`
- `> [!CAUTION]`

> Note: HTML output is sanitized by DOMPurify—use Markdown syntax instead of raw HTML tags.

```json
{
  "type": "text",
  "content": "## Propriété clé\nPour tout $x \\in \\mathbb{R}$, on a $x^2 \\ge 0$.\n\n> [!TIP]\n> Pensez à factoriser avant de dériver."
}
```

### 2. `latex` — Centered Display Math Block
Standalone display-mode KaTeX block (do **not** wrap with `$$`, the renderer adds them). KaTeX runs with `trust: false` (standard LaTeX math only; no custom `\def`/`\newcommand` or HTML extensions). Remember to double-escape backslashes (`\\`) in JSON.

```json
{ "type": "latex", "content": "\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)" }
```

### 3. `table` — Structured Data Table
Requires `headers` (array of strings) and `rows` (array of string arrays). Cell values support inline Markdown and LaTeX (`$...$`).

```json
{
  "type": "table",
  "headers": ["Concept", "Formule"],
  "rows": [
    ["Moyenne", "$\\bar{x} = \\frac{1}{n}\\sum x_i$"],
    ["Variance", "$\\sigma^2 = \\frac{1}{n}\\sum (x_i - \\bar{x})^2$"]
  ]
}
```

### 4. `list` — Unordered Bullet List
Renders a `<ul>` list. Each item supports Markdown and inline LaTeX. *(For numbered/ordered lists, use Markdown `1. ...` inside a `text` block.)*

```json
{
  "type": "list",
  "items": [
    "Condition 1 : $0_E \\in F$",
    "Condition 2 : Stabilité par **combinaison linéaire**"
  ]
}
```

### 5. `image` — Image
Uses `src` and `alt` (note: relative `src` paths resolve from the Dmyati web root, e.g. `Modules/<ModuleFolder>/source/diagram.png`).

```json
{ "type": "image", "src": "Modules/Microeconomie/source/courbe.png", "alt": "Courbe d'offre et de demande" }
```

### 6. `mermaid` — Diagram (Mermaid.js v11)
Lazy-loaded on demand and rendered in `securityLevel: 'strict'`. Always quote node labels containing parentheses, brackets, or special characters (e.g. `A["Coût marginal (Cm)"]`), and avoid HTML tags inside labels.

```json
{
  "type": "mermaid",
  "content": "flowchart TD\n  A[\"Marché\"] --> B[\"Concurrence pure et parfaite\"]\n  A --> C[\"Monopole\"]"
}
```

### 7. `chart` — Interactive Chart (Chart.js)
Lazy-loaded on demand and auto-themed for Dark/Light mode.
Supported `chartType` values: `bar`, `line`, `pie`, `doughnut`, `radar`, `polarArea`, `scatter`, `bubble`.
Supports `title`, `data` (`labels` + `datasets`), and optional `options` (for custom Chart.js config). Optional `backgroundColor`, `borderColor`, and `borderWidth` on datasets override the default palette.

```json
{
  "type": "chart",
  "chartType": "line",
  "title": "Évolution du coût marginal",
  "data": {
    "labels": ["1", "2", "3", "4"],
    "datasets": [
      { "label": "Cm(q)", "data": [10, 8, 12, 18] }
    ]
  }
}
```

---

## Best Practices & Checklist

- Organize lessons with clear `##` / `###` headings in `text` blocks, GitHub alerts for key definitions/pitfalls, and `mermaid` / `chart` blocks for visual summaries.
- Chunk text blocks reasonably instead of putting an entire chapter into one giant string.
- Before finishing:
  - [ ] Valid JSON (properly escaped `\\` for LaTeX, no trailing commas)
  - [ ] `image` blocks use `src` (not `url`)
  - [ ] Mermaid labels with special chars are quoted and contain no HTML
  - [ ] Registered in `Cour/index.json` with `file`, `title`, `subject`, `icon`
  - [ ] Triggered hot-reload: `Invoke-RestMethod -Uri "http://localhost:3000/api/refresh" -Method Post`

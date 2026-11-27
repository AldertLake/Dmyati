---
name: generate-exercise
description: Generates interactive exam-style QCU/QCM exercise JSON files for the Dmyati platform. Use this skill when the user asks to create practice exercises, quizzes, mock exams, or TD/exam questions from module source materials.
---

# Generate Exercise — Dmyati Platform

Create structured JSON exercise files rendered by Dmyati's Exercise & Results Views (`System/js/exercise.js` + `System/js/renderer.js`).

## Output Location & Registration

- **Exercise files**: Save to `exercices/<slug>.json` inside the active module (or `Modules/<ModuleFolder>/exercices/<slug>.json` if working from the Dmyati project root).
- **Index file**: Register every exercise in `exercices/index.json` (array under `"exercises"`).

### `exercices/index.json` Schema

```json
{
  "exercises": [
    {
      "file": "exercice-1.json",
      "title": "TD 1 : Calcul de probabilités",
      "subject": "Statistique Descriptive",
      "icon": "📐"
    }
  ]
}
```

Suggested icons: `📐` Math, `📒` Comptabilité, `📊` Économie, `⚖️` Droit, `📋` Management, `💻` Informatique, `📈` Statistiques, `💰` Finance, `📣` Marketing.

---

## Root JSON Schema

```json
{
  "id": "unique-slug-id",
  "title": "Human-readable title",
  "subject": "Subject name",
  "session": "Optional session info",
  "duration": "Optional duration (e.g., 1h30)",
  "professor": "Optional professor name(s)",
  "institution": "Optional institution name",
  "instructions": "Optional instructions text",
  "enonce": [],
  "questions": []
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique slug identifier |
| `title` | string | Yes | Title shown in topbar and Home list |
| `subject` | string | Yes | Subject name |
| `questions` | array | Yes | Non-empty array of question objects |
| `enonce` | array | No | Shared reading blocks for left split-pane (for single-context exercises) |
| `cases` | array | No | Multi-case cards for left split-pane (use instead of `enonce` for multi-scenario exams) |
| `session` / `duration` / `professor` / `institution` / `instructions` | string | No | Optional metadata |

---

## `enonce` vs. `cases` vs. No Left Panel

1. **Independent questions (no shared context)**:
   - Omit `enonce` and `cases` (or leave `"enonce": []`) -> renders the clean full-width centered question view.
   - **NEVER** put trivial intros ("Bon courage", "Voici l'exercice") into `enonce`.
2. **Single shared context (`enonce`)**:
   - Use `"enonce": [ ...contentBlocks ]` when multiple questions share one problem statement, table, or diagram.
3. **Multiple scenarios (`cases`)**:
   - Use `"cases": [ ... ]` at the root (instead of `enonce`) when an exercise/exam has distinct cases or parts.
   - Each case renders as an elevated card with colored badges.
   - **CRITICAL**: Assign each case a **unique** valid hex color (`#RRGGBB`) using distinct cool tones (e.g. `#2563eb`, `#0891b2`, `#10b981`, `#8b5cf6`, `#64748b`). Never reuse the same color on two cases.
   - Link each question belonging to a case via `"caseId": "cas1"` (colors the question badge, navigation dot, and Results review card). Omit `caseId` for standalone questions.

```json
"cases": [
  {
    "id": "cas1",
    "title": "Cas 1 : Fonction de production",
    "color": "#2563eb",
    "content": [
      { "type": "text", "content": "Soit $Q(K,L) = 10 K^{0.5} L^{0.5}$..." }
    ]
  },
  {
    "id": "cas2",
    "title": "Cas 2 : Équilibre du marché",
    "color": "#10b981",
    "content": [
      { "type": "text", "content": "> [!WARNING]\n> Attention aux unités." }
    ]
  }
]
```

---

## Supported Content Block Types (`enonce` and `cases[].content`)

1. **`text`**: GFM Markdown + inline/display LaTeX (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`) + **GitHub Alerts** (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`). *(Sanitized by DOMPurify—avoid raw HTML.)*
2. **`latex`**: `{ "type": "latex", "content": "..." }` — centered display equation (no outer `$$`; KaTeX `trust: false`).
3. **`table`**: `{ "type": "table", "headers": [...], "rows": [[...]] }` — cells support Markdown & inline LaTeX.
4. **`list`**: `{ "type": "list", "items": [...] }` — unordered bullet list (use Markdown `1. ...` inside `text` for numbered lists).
5. **`image`**: `{ "type": "image", "src": "...", "alt": "..." }` — `src` resolves from the Dmyati web root (e.g. `Modules/<ModuleFolder>/source/fig1.png`).
6. **`mermaid`**: `{ "type": "mermaid", "content": "..." }` — lazy-loaded Mermaid v11 (`securityLevel: 'strict'`; quote node labels containing parentheses/brackets and avoid HTML tags).
7. **`chart`**: `{ "type": "chart", "chartType": "bar|line|pie|doughnut|radar|polarArea|scatter|bubble", "title": "...", "data": { "labels": [...], "datasets": [...] }, "options": {} }` — lazy-loaded Chart.js, auto-themed for Dark/Light mode.

---

## Question Object Schema

```json
{
  "id": 1,
  "caseId": "cas1",
  "type": "QCU",
  "text": "Quelle est la valeur de $\\frac{d}{dx}(x^3)$ en $x = 2$ ?",
  "hint": "Rappel : $(x^n)' = n x^{n-1}$.",
  "explanation": "On a $f'(x) = 3x^2$, donc $f'(2) = 3 \\times 4 = 12$.",
  "options": [
    { "label": "A", "text": "$6$" },
    { "label": "B", "text": "$12$" },
    { "label": "C", "text": "$8$" },
    { "label": "D", "text": "Aucune réponse n'est correcte" }
  ],
  "answer": ["B"]
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | number | Yes | Unique question number (`1, 2, 3, ...`) |
| `caseId` | string | No | Links question to a case `id` in `cases` |
| `type` | string | Yes | `"QCU"` (1 correct answer, radio) or `"QCM"` (2+ correct answers, checkbox) |
| `text` | string | Yes | Question prompt (Markdown + LaTeX) |
| `hint` | string | No | Hidden clue toggled by button or `H` key (Markdown + LaTeX) |
| `explanation` | string | No | Detailed correction shown on the Results view after submission (Markdown + LaTeX) |
| `options` | array | Yes | 3–6 options with uppercase `label` (`A`–`F`) and `text` (Markdown + LaTeX) |
| `answer` | array | Yes | Exact array of correct `label` strings (`["B"]` for QCU, `["A", "C"]` for QCM) |

---

## LaTeX & JSON Escaping

- Always double-escape backslashes in JSON strings: `$\\frac{1}{2}$`, `$\\mathbb{R}^n$`, `$$\\begin{cases} 2x + y = 5 \\\\ x - 3y = 1 \\end{cases}$$`.
- Passing threshold in Dmyati is **70%** (`passed` >= 70%, `failed` < 70%).

---

## Checklist Before Saving

- [ ] Valid JSON (no trailing commas, LaTeX backslashes escaped as `\\`)
- [ ] All question `id` values are unique; `answer` labels exist in `options`
- [ ] `QCU` has 1 answer; `QCM` has 2+ answers
- [ ] If using `cases`, every case has a unique valid `#RRGGBB` `color` and questions link via `caseId`
- [ ] `explanation` provided for calculation/tricky questions so the Results review teaches why
- [ ] `exercices/index.json` updated with `{ file, title, subject, icon }`
- [ ] Triggered hot-reload: `Invoke-RestMethod -Uri "http://localhost:3000/api/refresh" -Method Post`

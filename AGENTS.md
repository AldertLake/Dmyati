# Dmyati Agent Playbook

You are building **Dmyati**, a local learning and study platform that loads "Modules" (subjects) containing JSON-based lessons (Cours) and exercises.

## 1. Core Directives

- **Source Materials First**: Always check `Modules/<ModuleName>/source/` before generating content. Sources may be individual files (text-readable PDFs, markdown, text) or dedicated image folders (`source/<SourceFolder>/`). Base your generated JSON files strictly on these sources. If no sources are provided, default to French content unless specified otherwise.
- **Image Caching & Unreadable PDFs**:
  - Inside every image source folder (`source/<SourceFolder>/`), create a `cache/` subfolder (`source/<SourceFolder>/cache/`) and transcribe each page image once into a matching `.md` file (`page_01.jpg` -> `cache/page_01.md`) while preserving all original images for media and visual verification. Read from `cache/` first on subsequent tasks.
  - If a PDF in `source/` has no readable text (scanned/image-based PDF), create a folder in `source/` with the PDF's name (keeping its suffix), move the PDF inside it, convert its pages to numbered images via a Python script (`pypdfium2`, `pdf2image`, `pymupdf`, etc.), and process them using the same `cache/` workflow.
- **Hot-Reloading (CRITICAL)**: Dmyati uses Server-Sent Events (SSE) to hot-reload the UI. Whenever you modify *any* file (JSON, HTML, CSS, JS), you **MUST** run this PowerShell command before ending your turn:
  `Invoke-RestMethod -Uri "http://localhost:3000/api/refresh" -Method Post`
  Failing to do this means the user won't see your changes.
- **Aesthetics Matter**: The user loves modern, clean, minimalist interfaces with smooth gradients, sleek UI, and visually impressive UX.

## 2. Platform Architecture & State

- **Stack**: Vanilla JS (ES6 modules), HTML, CSS on the frontend. Node.js/Express (`server.js`) on the backend. No React/Vue.
- **State Management**: `System/js/state.js` holds the global state (modules, lists, `userAnswers`).
- **Progress Tracking**: Exercises track progress persistently (`/api/progress`). The UI dynamically displays Passed/Failed/Incomplete badges based on a 70% passing threshold. Users can hit "Restart" on completed exercises, which automatically resets their saved progress.

## 3. Exercise JSON Schema & Capabilities

When generating exercises (`Modules/<ModuleName>/exercices/*.json`), use the following structural rules to ensure maximum flexibility:

### Enoncé vs. Cases
You have two ways to structure the left-panel reading material for an exercise:

1. **Simple Exercises (`enonce`)**: For single-topic exercises, provide an `enonce` array containing content blocks (text, mermaid, katex).
2. **Complex Exercises (`cases`)**: For exercises with multiple scenarios, use a `cases` array at the root instead of `enonce`.
   - The UI natively renders each case inside a clean, elevated white card with distinct colored badges.
   - **CRITICAL**: When generating `cases`, you MUST explicitly assign a unique, distinct cold color (e.g. hex codes for shades of Deep Blue, Emerald Green, Bright Cyan, Vivid Violet, Slate Gray) to each case via the `color` property. Never use the same color for two different cases!

**Case Schema Example**:
```json
"cases": [
  {
    "id": "cas1",
    "title": "Cas 1: Introduction au Modèle",
    "color": "#2563eb",
    "content": [
      { "type": "text", "content": "Contenu formaté en Markdown..." }
    ]
  }
]
```

### Questions & Case Linking
- Questions are listed in the `questions` array.
- Support for `QCM` (multiple choice, checkboxes) and `QCU` (single choice, radio buttons).
- **Linking to Cases**: If using the `cases` system, you must link questions to their specific case by setting `"caseId": "cas1"`. The UI will automatically render a matching colored badge above the question and apply the color to the navigation dots.
- If a question is independent and not tied to a case, simply omit the `caseId`.

**Question Schema Example**:
```json
"questions": [
  {
    "id": 1,
    "caseId": "cas1",
    "type": "QCU",
    "text": "Quelle est la valeur de...",
    "hint": "Optionnel: Indice en markdown caché sous un bouton",
    "explanation": "Optionnel: Explication détaillée affichée dans la correction après soumission",
    "options": [
      { "label": "A", "text": "100" },
      { "label": "B", "text": "200" }
    ],
    "answer": ["A"]
  }
]
```

## 4. UI Modals & Shortcuts
- `Shift + O`: Opens the Objectives 'Todo-List' modal (`System/objectives.json`).
- `Shift + C`: Toggles a temporary Study Chronometer in the topbar.
- `Shift + P`: Pauses/Resumes the Study Chronometer.
- The Settings Modal (accessible via context menu on modules) displays dynamic shortcuts.


## 5. Rich Markdown & GitHub Alerts
The platform natively supports GitHub Flavored Markdown alerts. You are highly encouraged to use them within `text` blocks to highlight important notes, tips, or warnings in both lessons and exercises.
Supported syntaxes:
- `> [!NOTE]`
- `> [!TIP]`
- `> [!IMPORTANT]`
- `> [!WARNING]`
- `> [!CAUTION]`

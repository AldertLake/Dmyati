# Dmyati Module Agent Instructions

You are working inside a **Module** for the **Dmyati** study platform. Each module keeps its sources, lessons, and exercises isolated from other modules.

## 1. Source Materials First (Ground Truth)

- **Always inspect `source/` first.** Sources may be **files** or **folders** inside `source/`. When asked to create **Cours** (lessons/summaries) or **Exercices**, base your content strictly on these sources.
- Do **not** invent generic content when source materials exist in `source/`. Only fall back to general knowledge if `source/` is empty.

### How Sources Are Organized
- **Individual files** (`source/<name>.pdf`, `.txt`, `.md`, etc.): Digital/text-readable PDFs and standalone text documents are placed directly inside `source/`.
- **Image folders** (`source/<SourceFolder>/`): Sources packed as images are always grouped inside their own dedicated folder containing the page images.

### Per-Page Image Caching Rule
- Inside every image source folder (`source/<SourceFolder>/`), create a `cache/` subfolder (`source/<SourceFolder>/cache/`).
- Transcribe each page image once into a matching Markdown file inside `cache/` (e.g., `page_01.jpg` -> `cache/page_01.md`), capturing all text, exact LaTeX formulas, Markdown tables, and concise descriptions of diagrams/charts.
- **Preserve all original images** untouched inside `source/<SourceFolder>/` as the visual ground truth and reusable media assets.
- On subsequent tasks, read from `cache/<page>.md` first to save time and tokens; re-open the original image only when a cache file is missing or when direct visual verification of a complex diagram, chart, or formula is needed.

### Unreadable / Image-Only PDFs
If a PDF in `source/` has no readable text (scanned/image-based PDF, e.g., `source/MyDoc_C.pdf`), do **not** skip it:
1. Create a folder in `source/` named after the PDF (keeping its naming suffix, e.g., `source/MyDoc_C/`).
2. Move the original PDF inside that folder (`source/MyDoc_C/MyDoc_C.pdf`).
3. Convert its pages into numbered images inside that folder (e.g., `page_01.png`, `page_02.png`, ...) using a Python script (`pypdfium2`, `pdf2image`, `pymupdf`, etc.).
4. Process those images using the standard image-folder workflow above, creating `source/MyDoc_C/cache/page_01.md`, etc., while preserving the original PDF and images.

## 2. Source Naming Conventions (Files & Folders)

Pay close attention to suffixes on **both individual source files and source folders** in `source/` (e.g., `Cour_Math_C.pdf` or `Chapitre1_C/`):

- **`_C` (Main Lesson / Cours)**: Official course material provided by the professor. Covers the core syllabus and is the primary baseline standard.
- **`_TD` (Travaux Dirigés / Applied Exercises)**: Official practice sheets for direct application of the course. Prioritize these when generating `exercices/`.
- **`_E` (Exam Example)**: Structural and stylistic reference for how an exam looks (the upcoming exam may differ in content).
- **`_EN` (Exam Normal)**: Normal-session exam from this year. High priority for exam preparation, though omitting a topic from `_EN` does not exclude it if it appears in `_C`.
- **`_IN` (Info)**: Scope updates or professor announcements (e.g., excluded chapters or emphasis areas). Follow these strictly.

## 3. Custom User Instructions (`info.txt`)

If an `info.txt` file exists in the root of this module, read it **first** and follow all module-specific preferences or constraints it defines.

## 4. Skills & Output Locations

Use the local skills in `.agents/skills/` when generating content:
- **Lessons / Summaries (`Cours`)**: Follow the `generate-lesson` skill (`.agents/skills/generate-lesson/SKILL.md`), write JSON files to `Cour/`, and register every lesson in `Cour/index.json`.
- **Exercises / Mock Exams (`Exercices`)**: Follow the `generate-exercise` skill (`.agents/skills/generate-exercise/SKILL.md`), write JSON files to `exercices/`, and register every exercise in `exercices/index.json`.

*(If your workspace root is the main `Dmyati/` directory rather than this module folder, resolve paths under `Modules/<ModuleFolder>/`.)*

## 5. Language Rule

Always generate content in the **language of the `source/` materials**. If no sources are present or the language is ambiguous, default to **French**.

## 6. Hot-Reloading (Mandatory After Any Edit)

Whenever you create, edit, or delete any JSON or content file in this module, run this PowerShell command before ending your turn so the Dmyati UI refreshes immediately:

```powershell
Invoke-RestMethod -Uri "http://localhost:3000/api/refresh" -Method Post
```

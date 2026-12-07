# TypeFoundry — Font Design Studio

A local-first font creation and typography engineering studio. Design vector glyphs with cubic Bézier curves, configure OpenType metrics and kerning pairs, preview compiled typefaces live, validate outlines, generate specimen sheets, and export usable `.otf`, `.ttf`, `.woff`, `.svg`, and UFO-structured font files.

## Zero-Database Local Architecture

TypeFoundry stores all projects directly on the local filesystem with **no database** and **no external APIs**:

```
TypeFoundryProjects/
  aurelia-sans/
    project.json        # Family metadata, metrics, styles, contours, kerning, versions
    glyphs/*.svg        # Individual vector glyph outlines synced on save
    exports/*.otf|ttf|woff
    backups/*.json      # Automatic rolling recovery snapshots
  vesper-serif/
    project.json
    glyphs/
    exports/
    backups/
```

Unsaved workspace edits are also buffered in browser `localStorage` for crash recovery.

## Included Modules

1. **Font Dashboard** — Local project library, specimen previews, and foundry statistics.
2. **Font Project Manager** — Create, rename, duplicate, delete, JSON import/export, version history, and backup recovery.
3. **Glyph Editor** — Interactive SVG cubic Bézier editor with Pen tool, anchor/handle editing, exact de Casteljau curve subdivision, primitives, undo/redo, zoom/pan, snapping grid, draggable advance width, SVG import, and resizable inspector.
4. **Character Map** — Searchable Unicode blocks, designed/missing filtering, and custom codepoint creation.
5. **Font Family Manager** — OpenType naming table metadata, style weights/italics, and automated style derivation.
6. **Spacing & Kerning Studio** — Live vector typesetting strip, side bearings, advance widths, and interactive kerning pair editor.
7. **Typography Preview** — Live text & waterfall rendered with the compiled `FontFace` binary.
8. **Font Metrics Editor** — Visual UPM, ascender, cap height, x-height, baseline, descender, and line-gap calibration.
9. **Variable Font Studio** — Parametric Weight/Width/Slant outline preview, custom axis metadata, and static instance extraction.
10. **Font Pairing Lab** — Side-by-side live dual-typeface comparison with saved editorial presets.
11. **Font Specimen Generator** — Printable proof sheets with high-DPI PNG, vector SVG, and print-to-PDF export.
12. **Import & Export Studio** — Real `.otf`, `.ttf`, `.woff`, `.svg`, and `.ufo.json` compilation plus `.ttf`/`.otf`/`.woff` binary import.
13. **Font Validation** — Outline topology, coverage, metrics, metadata, and round-trip OpenType binary verification.
14. **Documentation** — Interactive Cubic Bézier de Casteljau playground, glyph anatomy explorer, and font format reference.

## Running the Live Studio (Node.js + Vite + Express)

```bash
npm install
npm run dev       # Starts TypeFoundry Studio on http://localhost:3000
npm test          # Runs automated font engine, Bézier, binary export, and persistence tests
npm run build     # Builds production bundle
```

## Optional Standalone Python / Django + FontTools Backend

A zero-database Django implementation (`DATABASES = {}`) reading and writing the exact same `TypeFoundryProjects/` directory structure is provided in `django_backend/`:

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 django_backend/manage.py runserver 0.0.0.0:8000
```

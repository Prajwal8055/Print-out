# Sticker Sheet Printer

Print-ready web app for a customizable precut sticker sheet (default **21 × 30 cm**, **10 × 4.5 cm** stickers).

## Open

Open `index.html` in a browser, or from this folder:

```bash
python3 -m http.server 5173
```

Then visit `http://localhost:5173`.

## How to use

1. Open **Sizes** and pick a saved sheet/sticker size (built-in sizes are fixed). Add a custom size if you need one.
2. Optional: **Export format** downloads a CSV template (`Name,Address,Phone`). Fill it (or Excel with the same headers), then **Import**. The app builds multiple sheets and shrinks font from 14 pt as needed.
3. Click a sticker and type or edit a label.
4. Set font style, size, alignment, Bold, and Italic (sheet default; imported stickers may use a smaller fitted size).
5. Click **Print sheet** (prints all imported sheets when more than one page).
6. In the print dialog: scale **100%**, turn off **fit to page**, match your sheet size.

No login and no server storage. Settings stay in this browser only (`localStorage`), with size and text limits so the cache stays small. Sticker text is plain text only.

## Default layout

| Measure | Value |
|---------|-------|
| Sheet | 21 cm × 30 cm (fixed preset) |
| Sticker | 10 cm × 4.5 cm (fixed preset) |
| Gap between stickers | 0.2 cm horizontal · 0.3 cm vertical |
| Top margin | 0.9 cm |
| Side margins | 0.4 cm left and right |
| Bottom | remaining space after the grid |

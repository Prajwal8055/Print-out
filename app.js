(() => {
  const STORAGE_KEY = "sticker-sheet-v3";
  const LOGO_STORAGE_KEY = "sticker-sheet-logo-v1";
  const LEGACY_KEYS = ["sticker-sheet-v2", "sticker-sheet-v1"];
  const GAP_X_CM = 0.2;
  const GAP_Y_CM = 0.3;
  const TOP_CM = 0.9;
  const SIDE_CM = 0.4;
  const LOGO_W_CM = 3.4;
  const LOGO_H_CM = 1.2;
  const LOGO_PX_W = 408;
  const LOGO_PX_H = 144;
  const MAX_LOGO_CHARS = 120000;
  const MAX_TEXT_LEN = 500;
  const MAX_STICKERS = 120;
  const MAX_CUSTOM_SIZES = 8;
  const MAX_STORAGE_CHARS = 48000;
  const MAX_HISTORY = 40;
  const HISTORY_IDLE_MS = 450;
  const IMPORT_FONT_START = 14;
  const IMPORT_FONT_MIN = 8;
  const MAX_IMPORT_ROWS = 5000;
  const ALLOWED_LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
  const NAME_HEADERS = new Set([
    "customer name",
    "name",
    "full name",
    "contact name",
    "client name",
  ]);
  const ADDRESS_HEADERS = new Set(["address", "addr", "full address", "location"]);
  const PHONE_HEADERS = new Set([
    "mobile",
    "phone",
    "phone number",
    "phonenumber",
    "contact",
    "contact number",
    "mobile number",
  ]);
  const SHEET_MIN = 1;
  const SHEET_MAX = 100;
  const STICKER_MIN = 0.5;
  const STICKER_MAX = 100;

  const BUILTIN_SIZES = Object.freeze([
    Object.freeze({
      id: "default",
      label: "Default A4-ish",
      sheetW: 21,
      sheetH: 30,
      stickerW: 10,
      stickerH: 4.5,
      locked: true,
    }),
  ]);

  const ALLOWED_FONTS = new Set([
    '"Outfit", system-ui, sans-serif',
    '"DM Sans", system-ui, sans-serif',
    '"Libre Baskerville", Georgia, serif',
    '"Source Serif 4", Georgia, serif',
    "Georgia, 'Times New Roman', serif",
    "'Courier New', Courier, monospace",
    "system-ui, -apple-system, sans-serif",
  ]);

  const ALLOWED_ALIGN = new Set(["left", "center", "right"]);
  const ALLOWED_VALIGN = new Set(["flex-start", "center", "flex-end"]);

  const guide = document.getElementById("guide");
  const guideDismiss = document.getElementById("guide-dismiss");
  const showGuide = document.getElementById("show-guide");
  const sheet = document.getElementById("sheet");
  const grid = document.getElementById("sheet-grid");
  const layoutMeta = document.getElementById("layout-meta");
  const layoutError = document.getElementById("layout-error");
  const sizeToggle = document.getElementById("size-toggle");
  const sizePanel = document.getElementById("size-panel");
  const sizeList = document.getElementById("size-list");
  const sizeSummary = document.getElementById("size-summary");
  const addSizeBtn = document.getElementById("add-size");
  const pageStyle = document.createElement("style");
  pageStyle.id = "dynamic-page-size";
  document.head.appendChild(pageStyle);

  const sheetWInput = document.getElementById("sheet-w");
  const sheetHInput = document.getElementById("sheet-h");
  const stickerWInput = document.getElementById("sticker-w");
  const stickerHInput = document.getElementById("sticker-h");

  const fontFamily = document.getElementById("font-family");
  const fontSize = document.getElementById("font-size");
  const fontBold = document.getElementById("font-bold");
  const fontItalic = document.getElementById("font-italic");
  const alignHButtons = Array.from(document.querySelectorAll("[data-align]"));
  const alignVButtons = Array.from(document.querySelectorAll("[data-valign]"));
  const printBtn = document.getElementById("print-btn");
  const clearAll = document.getElementById("clear-all");
  const undoBtn = document.getElementById("undo-btn");
  const redoBtn = document.getElementById("redo-btn");
  const dataToggle = document.getElementById("data-toggle");
  const dataPanel = document.getElementById("data-panel");
  const dataSummary = document.getElementById("data-summary");
  const dataMenu = dataToggle.closest(".data-menu");
  const logoSummary = document.getElementById("logo-summary");
  const logoEnabledInput = document.getElementById("logo-enabled");
  const logoFileInput = document.getElementById("logo-file");
  const logoUploadBtn = document.getElementById("logo-upload");
  const logoRemoveBtn = document.getElementById("logo-remove");
  const importBtn = document.getElementById("import-btn");
  const exportFormatBtn = document.getElementById("export-format-btn");
  const importFileInput = document.getElementById("import-file");
  const importProgress = document.getElementById("import-progress");
  const importProgressBar = document.getElementById("import-progress-bar");
  const importProgressLabel = document.getElementById("import-progress-label");
  const importProgressTitle = document.getElementById("import-progress-title");
  const sheetNav = document.getElementById("sheet-nav");
  const sheetPrev = document.getElementById("sheet-prev");
  const sheetNext = document.getElementById("sheet-next");
  const sheetPageLabel = document.getElementById("sheet-page-label");
  const printBundle = document.getElementById("print-bundle");
  const workspace = document.querySelector(".workspace");

  let textAlign = "center";
  let verticalAlign = "center";
  let textsData = Array(12).fill("");
  let fontSizesData = Array(12).fill(null);
  let stickers = [];
  let texts = [];
  let customSizes = [];
  let activeSizeId = BUILTIN_SIZES[0].id;
  let activeSize = { ...BUILTIN_SIZES[0] };
  let history = [];
  let historyIndex = -1;
  let muteHistory = false;
  let historyTimer = null;
  let logoEnabled = false;
  let logoDataUrl = "";
  let contacts = [];
  let sheetPage = 0;

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
  }

  function sanitizePlainText(value) {
    return String(value ?? "")
      .replace(/\u0000/g, "")
      .replace(/[\u2028\u2029]/g, "\n")
      .slice(0, MAX_TEXT_LEN);
  }

  function sanitizeSizeRecord(raw, { locked = false, id } = {}) {
    if (!raw || typeof raw !== "object") return null;
    const sheetW = clampNumber(raw.sheetW, SHEET_MIN, SHEET_MAX, NaN);
    const sheetH = clampNumber(raw.sheetH, SHEET_MIN, SHEET_MAX, NaN);
    const stickerW = clampNumber(raw.stickerW, STICKER_MIN, STICKER_MAX, NaN);
    const stickerH = clampNumber(raw.stickerH, STICKER_MIN, STICKER_MAX, NaN);
    if (![sheetW, sheetH, stickerW, stickerH].every(Number.isFinite)) return null;
    const safeId =
      typeof id === "string" && /^[a-z0-9-]{1,40}$/i.test(id)
        ? id
        : `custom-${Date.now().toString(36)}`;
    return {
      id: safeId,
      label: locked ? String(raw.label || "Preset") : "Custom",
      sheetW,
      sheetH,
      stickerW,
      stickerH,
      locked: Boolean(locked),
    };
  }

  function allSizes() {
    return [...BUILTIN_SIZES, ...customSizes];
  }

  function findSize(id) {
    return allSizes().find((s) => s.id === id) || BUILTIN_SIZES[0];
  }

  function formatSize(size) {
    return `${size.sheetW}×${size.sheetH} · ${size.stickerW}×${size.stickerH} cm`;
  }

  function captureSnapshot() {
    syncTextsFromDom();
    return {
      texts: textsData.map(sanitizePlainText),
      fontFamily: fontFamily.value,
      fontSize: Number(fontSize.value),
      bold: isPressed(fontBold),
      italic: isPressed(fontItalic),
      textAlign,
      verticalAlign,
      activeSizeId,
      logoEnabled,
      customSizes: customSizes.map(({ id, sheetW, sheetH, stickerW, stickerH }) => ({
        id,
        sheetW,
        sheetH,
        stickerW,
        stickerH,
      })),
    };
  }

  function snapshotsEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function updateUndoRedoButtons() {
    undoBtn.disabled = historyIndex <= 0;
    redoBtn.disabled = historyIndex < 0 || historyIndex >= history.length - 1;
  }

  function commitHistory() {
    if (muteHistory) return;
    const snap = captureSnapshot();
    if (historyIndex >= 0 && snapshotsEqual(history[historyIndex], snap)) {
      updateUndoRedoButtons();
      return;
    }
    history = history.slice(0, historyIndex + 1);
    history.push(snap);
    if (history.length > MAX_HISTORY) {
      history.shift();
    }
    historyIndex = history.length - 1;
    updateUndoRedoButtons();
  }

  function scheduleHistoryCommit() {
    if (muteHistory) return;
    clearTimeout(historyTimer);
    historyTimer = setTimeout(commitHistory, HISTORY_IDLE_MS);
  }

  function seedHistory() {
    clearTimeout(historyTimer);
    history = [captureSnapshot()];
    historyIndex = 0;
    updateUndoRedoButtons();
  }

  function applySnapshot(snap) {
    muteHistory = true;
    clearTimeout(historyTimer);

    customSizes = (snap.customSizes || [])
      .slice(0, MAX_CUSTOM_SIZES)
      .map((raw, i) =>
        sanitizeSizeRecord(raw, {
          locked: false,
          id: typeof raw?.id === "string" ? raw.id : `custom-${i}`,
        })
      )
      .filter(Boolean);

    activeSizeId = findSize(snap.activeSizeId).id;
    activeSize = { ...findSize(activeSizeId) };
    textsData = Array.isArray(snap.texts)
      ? snap.texts.slice(0, MAX_STICKERS).map(sanitizePlainText)
      : Array(12).fill("");

    if (ALLOWED_FONTS.has(snap.fontFamily)) fontFamily.value = snap.fontFamily;
    if (snap.fontSize != null) fontSize.value = String(clampNumber(snap.fontSize, 10, 48, 18));
    setPressed(fontBold, Boolean(snap.bold));
    setPressed(fontItalic, Boolean(snap.italic));
    if (ALLOWED_ALIGN.has(snap.textAlign)) textAlign = snap.textAlign;
    if (ALLOWED_VALIGN.has(snap.verticalAlign)) verticalAlign = snap.verticalAlign;
    logoEnabled = Boolean(snap.logoEnabled) && Boolean(logoDataUrl);
    logoEnabledInput.checked = logoEnabled;

    sheetWInput.value = String(activeSize.sheetW);
    sheetHInput.value = String(activeSize.sheetH);
    stickerWInput.value = String(activeSize.stickerW);
    stickerHInput.value = String(activeSize.stickerH);

    renderSizeList();
    applyLayout();
    texts.forEach((el, i) => {
      writeTextValue(el, textsData[i] || "");
    });
    syncLogoOnStickers();
    applyTypography();
    writeState();

    muteHistory = false;
    updateUndoRedoButtons();
  }

  function undo() {
    clearTimeout(historyTimer);
    commitHistory();
    if (historyIndex <= 0) return;
    historyIndex -= 1;
    applySnapshot(history[historyIndex]);
  }

  function redo() {
    clearTimeout(historyTimer);
    if (historyIndex >= history.length - 1) return;
    historyIndex += 1;
    applySnapshot(history[historyIndex]);
  }

  function readState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw && raw.length <= MAX_STORAGE_CHARS) return JSON.parse(raw);
      for (const key of LEGACY_KEYS) {
        const legacy = localStorage.getItem(key);
        if (legacy && legacy.length <= MAX_STORAGE_CHARS) return JSON.parse(legacy);
      }
      return null;
    } catch {
      return null;
    }
  }

  function collectTexts() {
    return texts.map((el) => readTextValue(el));
  }

  function isSafeLogoDataUrl(value) {
    return (
      typeof value === "string" &&
      value.length > 0 &&
      value.length <= MAX_LOGO_CHARS &&
      /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)
    );
  }

  function readLogoState() {
    try {
      const raw = localStorage.getItem(LOGO_STORAGE_KEY);
      if (!raw || raw.length > MAX_LOGO_CHARS + 64) return "";
      const parsed = JSON.parse(raw);
      return isSafeLogoDataUrl(parsed?.dataUrl) ? parsed.dataUrl : "";
    } catch {
      return "";
    }
  }

  function writeLogoState() {
    try {
      if (!isSafeLogoDataUrl(logoDataUrl)) {
        localStorage.removeItem(LOGO_STORAGE_KEY);
        return;
      }
      localStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify({ dataUrl: logoDataUrl }));
    } catch {
      /* ignore quota / private mode — logo stays in memory for this session */
    }
  }

  function writeState() {
    syncTextsFromDom();
    const state = {
      guideDismissed: guide.classList.contains("is-hidden"),
      activeSizeId,
      customSizes: customSizes.map(({ id, sheetW, sheetH, stickerW, stickerH }) => ({
        id,
        sheetW,
        sheetH,
        stickerW,
        stickerH,
      })),
      fontFamily: fontFamily.value,
      fontSize: Number(fontSize.value),
      bold: isPressed(fontBold),
      italic: isPressed(fontItalic),
      textAlign,
      verticalAlign,
      logoEnabled: Boolean(logoEnabled && logoDataUrl),
      texts: textsData.map(sanitizePlainText).slice(0, MAX_STICKERS),
    };
    try {
      const payload = JSON.stringify(state);
      if (payload.length > MAX_STORAGE_CHARS) {
        state.texts = state.texts.map((t) => t.slice(0, 80));
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      LEGACY_KEYS.forEach((key) => localStorage.removeItem(key));
    } catch {
      /* ignore quota / private mode */
    }
    writeLogoState();
  }

  function isPressed(btn) {
    return btn.getAttribute("aria-pressed") === "true";
  }

  function setPressed(btn, on) {
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
  }

  function setToggleGroup(buttons, attr, value) {
    buttons.forEach((btn) => {
      setPressed(btn, btn.getAttribute(attr) === value);
    });
  }

  function applyTypography() {
    const size = clampNumber(fontSize.value, 10, 48, 18);
    fontSize.value = String(size);
    if (!ALLOWED_FONTS.has(fontFamily.value)) {
      fontFamily.value = '"Outfit", system-ui, sans-serif';
    }
    if (!ALLOWED_ALIGN.has(textAlign)) textAlign = "center";
    if (!ALLOWED_VALIGN.has(verticalAlign)) verticalAlign = "center";

    const root = document.documentElement.style;
    root.setProperty("--sticker-font", fontFamily.value);
    root.setProperty("--sticker-size", `${size}pt`);
    root.setProperty("--sticker-weight", isPressed(fontBold) ? "700" : "400");
    root.setProperty("--sticker-style", isPressed(fontItalic) ? "italic" : "normal");
    root.setProperty("--sticker-align", textAlign);
    root.setProperty("--sticker-valign", verticalAlign);
    setToggleGroup(alignHButtons, "data-align", textAlign);
    setToggleGroup(alignVButtons, "data-valign", verticalAlign);
    texts.forEach((el) => autosizeText(el));
  }

  function fitCount(available, size, gap) {
    if (size > available) return 0;
    return Math.floor((available + gap) / (size + gap));
  }

  function roundCm(n) {
    return Math.round(n * 1000) / 1000;
  }

  function readTextValue(el) {
    return sanitizePlainText(el.value);
  }

  function writeTextValue(el, value, caret = null) {
    const clean = sanitizePlainText(value);
    const start = caret?.start ?? el.selectionStart;
    const end = caret?.end ?? el.selectionEnd;
    el.value = clean;
    autosizeText(el);
    if (document.activeElement === el && Number.isFinite(start)) {
      const max = clean.length;
      const nextStart = Math.max(0, Math.min(start, max));
      const nextEnd = Math.max(0, Math.min(end, max));
      el.setSelectionRange(nextStart, nextEnd);
    }
  }

  function autosizeText(el) {
    el.style.height = "auto";
    const sticker = el.closest(".sticker");
    const maxH = sticker
      ? Math.max(24, sticker.clientHeight - 8)
      : Number.POSITIVE_INFINITY;
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 24), maxH)}px`;
  }

  function setStickerFontSize(el, pt) {
    const size = clampNumber(pt, IMPORT_FONT_MIN, 48, IMPORT_FONT_START);
    el.style.fontSize = `${size}pt`;
    const index = Number(el.closest(".sticker")?.dataset.index);
    if (Number.isFinite(index) && index >= 0) fontSizesData[index] = size;
    return size;
  }

  function fitStickerFont(el) {
    if (!el.value.trim()) {
      el.style.fontSize = "";
      const index = Number(el.closest(".sticker")?.dataset.index);
      if (Number.isFinite(index) && index >= 0) fontSizesData[index] = null;
      autosizeText(el);
      return null;
    }
    const sticker = el.closest(".sticker");
    if (!sticker) return null;
    const cs = getComputedStyle(sticker);
    const availH =
      sticker.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const availW =
      sticker.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    let size = IMPORT_FONT_START;
    while (size >= IMPORT_FONT_MIN) {
      setStickerFontSize(el, size);
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
      const fitsHeight = el.scrollHeight <= availH + 0.5;
      const fitsWidth = el.scrollWidth <= availW + 0.5;
      if (fitsHeight && fitsWidth) {
        autosizeText(el);
        break;
      }
      size -= 1;
    }
    if (size < IMPORT_FONT_MIN) {
      setStickerFontSize(el, IMPORT_FONT_MIN);
      autosizeText(el);
    }
    return Math.max(size, IMPORT_FONT_MIN);
  }

  function formatContact(contact) {
    return [contact.name, contact.address, contact.phone]
      .map((part) => sanitizePlainText(part).trim())
      .filter(Boolean)
      .join("\n");
  }

  function stickersPerPage() {
    return Math.max(1, stickers.length || 12);
  }

  function totalSheets() {
    if (!contacts.length) return 1;
    return Math.max(1, Math.ceil(contacts.length / stickersPerPage()));
  }

  function updateSheetNav() {
    const pages = totalSheets();
    const hasPages = contacts.length > stickersPerPage();
    sheetNav.hidden = !hasPages;
    sheetPage = Math.min(Math.max(0, sheetPage), pages - 1);
    sheetPageLabel.textContent = `Sheet ${sheetPage + 1} / ${pages}`;
    sheetPrev.disabled = sheetPage <= 0;
    sheetNext.disabled = sheetPage >= pages - 1;
  }

  function setProgress(percent, label, title) {
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    importProgress.hidden = false;
    importProgressBar.style.width = `${value}%`;
    importProgressLabel.textContent = label || `${value}%`;
    if (title) importProgressTitle.textContent = title;
  }

  function hideProgress() {
    importProgress.hidden = true;
    importProgressBar.style.width = "0%";
  }

  function yieldFrame() {
    return new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }

  function normalizeHeader(value) {
    return String(value || "")
      .replace(/^\uFEFF/, "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ");
  }

  function findColumnIndex(headers, aliases) {
    return headers.findIndex((header) => aliases.has(normalizeHeader(header)));
  }

  function rowsToContacts(rows) {
    if (!rows.length) return [];
    const headers = rows[0].map((cell) => String(cell ?? ""));
    const nameIdx = findColumnIndex(headers, NAME_HEADERS);
    const addressIdx = findColumnIndex(headers, ADDRESS_HEADERS);
    const phoneIdx = findColumnIndex(headers, PHONE_HEADERS);
    if (nameIdx < 0 && addressIdx < 0 && phoneIdx < 0) {
      throw new Error(
        "Could not find Name, Address, or Phone columns. Check the header row."
      );
    }

    const list = [];
    for (let i = 1; i < rows.length && list.length < MAX_IMPORT_ROWS; i += 1) {
      const row = rows[i] || [];
      const name = sanitizePlainText(row[nameIdx] ?? "");
      const address = sanitizePlainText(row[addressIdx] ?? "");
      const phone = sanitizePlainText(row[phoneIdx] ?? "");
      if (!name && !address && !phone) continue;
      list.push({ name, address, phone });
    }
    return list;
  }

  function parseCsvText(text) {
    const input = String(text || "").replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;

    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      const next = input[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
        continue;
      }
      if (ch === '"') {
        inQuotes = true;
        continue;
      }
      if (ch === ",") {
        row.push(cell);
        cell = "";
        continue;
      }
      if (ch === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        continue;
      }
      if (ch === "\r") continue;
      cell += ch;
    }
    if (cell.length || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter((r) => r.some((value) => String(value).trim() !== ""));
  }

  async function parseImportFile(file) {
    const name = String(file.name || "").toLowerCase();
    const isExcel =
      name.endsWith(".xlsx") ||
      name.endsWith(".xls") ||
      file.type.includes("sheet") ||
      file.type.includes("excel");

    if (isExcel) {
      if (typeof XLSX === "undefined") {
        throw new Error("Excel support failed to load. Try CSV, or refresh the page.");
      }
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", raw: false });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) throw new Error("That Excel file has no sheets.");
      const sheet = workbook.Sheets[firstSheet];
      return XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: "",
        blankrows: false,
      });
    }

    const text = await file.text();
    return parseCsvText(text);
  }

  async function fillCurrentSheet({ withProgress = false } = {}) {
    const perPage = stickersPerPage();
    const start = sheetPage * perPage;
    fontSizesData = Array(perPage).fill(null);

    for (let i = 0; i < perPage; i += 1) {
      const contact = contacts[start + i];
      const value = contact ? formatContact(contact) : "";
      textsData[i] = value;
      if (texts[i]) {
        writeTextValue(texts[i], value);
        if (value) fitStickerFont(texts[i]);
        else {
          texts[i].style.fontSize = "";
          autosizeText(texts[i]);
        }
      }
      if (withProgress && i % 2 === 0) {
        const local = ((i + 1) / perPage) * 100;
        setProgress(local, `Fitting sheet ${sheetPage + 1}… ${i + 1}/${perPage}`);
        await yieldFrame();
      }
    }

    while (textsData.length < perPage) textsData.push("");
    textsData = textsData.slice(0, perPage);
    updateSheetNav();
    syncLogoOnStickers();
  }

  async function loadContacts(list) {
    contacts = list.slice(0, MAX_IMPORT_ROWS);
    sheetPage = 0;
    textAlign = "left";
    verticalAlign = "flex-start";
    applyTypography();
    applyLayout();
    await fillCurrentSheet({ withProgress: true });
    updateLogoControls();
    writeState();
    commitHistory();
  }

  async function goToSheet(page) {
    const pages = totalSheets();
    sheetPage = Math.min(Math.max(0, page), pages - 1);
    await fillCurrentSheet();
    writeState();
  }

  function updateLogoControls() {
    const hasLogo = Boolean(logoDataUrl);
    const show = Boolean(logoEnabled && hasLogo);
    logoEnabledInput.checked = show || (logoEnabled && !hasLogo);
    logoUploadBtn.disabled = !logoEnabledInput.checked;
    logoRemoveBtn.hidden = !hasLogo;
    const logoState = show ? "On" : hasLogo ? "Ready" : "Off";
    logoSummary.textContent = logoState;
    if (dataSummary) {
      const contactBit = contacts.length ? `${contacts.length} contacts` : "Import";
      dataSummary.textContent = `${contactBit} · Logo ${logoState}`;
    }
  }

  function openDataPanel() {
    dataPanel.hidden = false;
    dataToggle.setAttribute("aria-expanded", "true");
    dataToggle.classList.add("is-open");
  }

  function closeDataPanel() {
    dataPanel.hidden = true;
    dataToggle.setAttribute("aria-expanded", "false");
    dataToggle.classList.remove("is-open");
  }

  function toggleDataPanel() {
    if (dataPanel.hidden) openDataPanel();
    else closeDataPanel();
  }

  function syncLogoOnStickers() {
    const show = Boolean(logoEnabled && logoDataUrl);
    stickers.forEach((sticker) => {
      sticker.classList.toggle("has-logo", show);
      let img = sticker.querySelector(".sticker__logo");
      if (!show) {
        if (img) img.remove();
        return;
      }
      if (!img) {
        img = document.createElement("img");
        img.className = "sticker__logo";
        img.alt = "";
        img.decoding = "async";
        sticker.appendChild(img);
      }
      if (img.getAttribute("src") !== logoDataUrl) img.src = logoDataUrl;
    });
    texts.forEach((el) => autosizeText(el));
    updateLogoControls();
  }

  function compressLogoFile(file) {
    return new Promise((resolve, reject) => {
      if (!ALLOWED_LOGO_TYPES.has(file.type)) {
        reject(new Error("Use a PNG, JPEG, WebP, or GIF image."));
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        reject(new Error("Logo file is too large (max 4 MB)."));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read that file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("That file is not a valid image."));
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = LOGO_PX_W;
          canvas.height = LOGO_PX_H;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Could not process the logo."));
            return;
          }
          ctx.clearRect(0, 0, LOGO_PX_W, LOGO_PX_H);
          const scale = Math.min(LOGO_PX_W / img.width, LOGO_PX_H / img.height);
          const drawW = Math.max(1, Math.round(img.width * scale));
          const drawH = Math.max(1, Math.round(img.height * scale));
          const dx = LOGO_PX_W - drawW;
          const dy = 0;
          ctx.drawImage(img, dx, dy, drawW, drawH);
          let dataUrl = canvas.toDataURL("image/png");
          if (dataUrl.length > MAX_LOGO_CHARS) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.82);
          }
          if (!isSafeLogoDataUrl(dataUrl)) {
            reject(new Error("Logo is still too large after compression."));
            return;
          }
          resolve(dataUrl);
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function bindSticker(sticker) {
    sticker.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".sticker__text")) {
        selectSticker(sticker, false);
        return;
      }
      selectSticker(sticker);
    });
    sticker.addEventListener("keydown", (event) => {
      if (event.target !== sticker) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectSticker(sticker);
      }
    });

    const text = sticker.querySelector(".sticker__text");
    text.addEventListener("focus", () => selectSticker(sticker, false));
    text.addEventListener("paste", (event) => {
      event.preventDefault();
      const pasted = sanitizePlainText(event.clipboardData?.getData("text/plain") || "");
      const start = text.selectionStart ?? text.value.length;
      const end = text.selectionEnd ?? start;
      const next = `${text.value.slice(0, start)}${pasted}${text.value.slice(end)}`;
      writeTextValue(text, next, { start: start + pasted.length, end: start + pasted.length });
      writeState();
      scheduleHistoryCommit();
    });
    text.addEventListener("input", () => {
      const start = text.selectionStart;
      const end = text.selectionEnd;
      writeTextValue(text, text.value, { start, end });
      writeState();
      scheduleHistoryCommit();
    });
    text.addEventListener("blur", () => {
      writeTextValue(text, text.value);
      writeState();
      commitHistory();
    });
  }

  function syncTextsFromDom() {
    texts.forEach((el, i) => {
      textsData[i] = readTextValue(el);
    });
  }

  function renderStickers(count) {
    const safeCount = Math.min(MAX_STICKERS, Math.max(0, count | 0));
    if (!muteHistory) syncTextsFromDom();
    while (textsData.length < safeCount) textsData.push("");
    textsData = textsData.slice(0, safeCount).map(sanitizePlainText);
    while (fontSizesData.length < safeCount) fontSizesData.push(null);
    fontSizesData = fontSizesData.slice(0, safeCount);

    grid.replaceChildren();
    stickers = [];
    texts = [];

    for (let i = 0; i < safeCount; i += 1) {
      const sticker = document.createElement("div");
      sticker.className = "sticker";
      sticker.dataset.index = String(i);
      sticker.tabIndex = 0;
      sticker.setAttribute("role", "group");
      sticker.setAttribute("aria-label", `Sticker ${i + 1}`);

      const text = document.createElement("textarea");
      text.className = "sticker__text";
      text.spellcheck = false;
      text.rows = 1;
      text.setAttribute("aria-label", `Sticker ${i + 1} text`);
      text.placeholder = "Type here";
      writeTextValue(text, textsData[i] || "");
      if (fontSizesData[i]) setStickerFontSize(text, fontSizesData[i]);

      sticker.appendChild(text);
      grid.appendChild(sticker);
      bindSticker(sticker);
      stickers.push(sticker);
      texts.push(text);
    }
    syncLogoOnStickers();
    updateSheetNav();
  }

  function applyLayout() {
    const sheetW = activeSize.sheetW;
    const sheetH = activeSize.sheetH;
    const stickerW = activeSize.stickerW;
    const stickerH = activeSize.stickerH;

    const usableW = sheetW - SIDE_CM * 2;
    const usableH = sheetH - TOP_CM;
    const cols = fitCount(usableW, stickerW, GAP_X_CM);
    const rows = fitCount(usableH, stickerH, GAP_Y_CM);

    if (cols < 1 || rows < 1) {
      layoutError.hidden = false;
      layoutError.textContent =
        "Sticker is too large for this sheet. Choose another size or add a smaller custom size.";
      layoutMeta.textContent = "0 precut";
      sizeSummary.textContent = formatSize(activeSize);
      return false;
    }

    layoutError.hidden = true;
    layoutError.textContent = "";

    const gridW = cols * stickerW + (cols - 1) * GAP_X_CM;
    const gridH = rows * stickerH + (rows - 1) * GAP_Y_CM;
    const marginBottom = roundCm(sheetH - TOP_CM - gridH);
    const count = Math.min(MAX_STICKERS, cols * rows);

    const root = document.documentElement.style;
    root.setProperty("--sheet-w", `${sheetW}cm`);
    root.setProperty("--sheet-h", `${sheetH}cm`);
    root.setProperty("--sticker-w", `${stickerW}cm`);
    root.setProperty("--sticker-h", `${stickerH}cm`);
    root.setProperty("--gap-x", `${GAP_X_CM}cm`);
    root.setProperty("--gap-y", `${GAP_Y_CM}cm`);
    root.setProperty("--margin-top", `${TOP_CM}cm`);
    root.setProperty("--margin-x", `${SIDE_CM}cm`);
    root.setProperty("--margin-bottom", `${marginBottom}cm`);
    root.setProperty("--logo-w", `${LOGO_W_CM}cm`);
    root.setProperty("--logo-h", `${LOGO_H_CM}cm`);
    root.setProperty("--cols", String(cols));
    root.setProperty("--rows", String(rows));
    root.setProperty("--grid-w", `${roundCm(gridW)}cm`);
    root.setProperty("--grid-h", `${roundCm(gridH)}cm`);

    pageStyle.textContent = `@page { size: ${sheetW * 10}mm ${sheetH * 10}mm; margin: 0; }`;
    sheet.setAttribute(
      "aria-label",
      `Sticker sheet preview, ${sheetW} by ${sheetH} centimeters, ${count} stickers`
    );
    layoutMeta.textContent = `${count} precut · ${cols}×${rows}`;
    sizeSummary.textContent = formatSize(activeSize);

    if (stickers.length !== count) {
      renderStickers(count);
      if (contacts.length) {
        sheetPage = Math.min(sheetPage, totalSheets() - 1);
        fillCurrentSheet();
      }
    } else {
      updateSheetNav();
    }

    return true;
  }

  function renderSizeList() {
    sizeList.replaceChildren();
    allSizes().forEach((size) => {
      const li = document.createElement("li");
      li.className = "size-list__item";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", size.id === activeSizeId ? "true" : "false");

      const selectBtn = document.createElement("button");
      selectBtn.type = "button";
      selectBtn.className = `size-list__btn${size.id === activeSizeId ? " is-active" : ""}`;
      selectBtn.dataset.sizeId = size.id;

      const title = document.createElement("span");
      title.className = "size-list__name";
      title.textContent = size.locked ? size.label : "Custom";

      const dims = document.createElement("span");
      dims.className = "size-list__dims";
      dims.textContent = formatSize(size);

      const badge = document.createElement("span");
      badge.className = "size-list__badge";
      badge.textContent = size.locked ? "Fixed" : "Saved";

      selectBtn.append(title, dims, badge);
      selectBtn.addEventListener("click", () => {
        selectSize(size.id);
        closeSizePanel();
      });

      li.appendChild(selectBtn);

      if (!size.locked) {
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "size-list__remove";
        removeBtn.setAttribute("aria-label", `Remove custom size ${formatSize(size)}`);
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", () => removeCustomSize(size.id));
        li.appendChild(removeBtn);
      }

      sizeList.appendChild(li);
    });
  }

  function selectSize(id) {
    const size = findSize(id);
    activeSizeId = size.id;
    activeSize = { ...size };
    renderSizeList();
    applyLayout();
    writeState();
    commitHistory();
  }

  function removeCustomSize(id) {
    customSizes = customSizes.filter((s) => s.id !== id);
    if (activeSizeId === id) {
      activeSizeId = BUILTIN_SIZES[0].id;
      activeSize = { ...BUILTIN_SIZES[0] };
    }
    renderSizeList();
    applyLayout();
    writeState();
    commitHistory();
  }

  function readCustomDraft() {
    return sanitizeSizeRecord(
      {
        sheetW: sheetWInput.value,
        sheetH: sheetHInput.value,
        stickerW: stickerWInput.value,
        stickerH: stickerHInput.value,
      },
      { locked: false, id: `custom-${Date.now().toString(36)}` }
    );
  }

  function addCustomSize() {
    const draft = readCustomDraft();
    if (!draft) {
      layoutError.hidden = false;
      layoutError.textContent = "Enter valid sizes between the allowed ranges.";
      return;
    }

    const usableW = draft.sheetW - SIDE_CM * 2;
    const usableH = draft.sheetH - TOP_CM;
    if (
      fitCount(usableW, draft.stickerW, GAP_X_CM) < 1 ||
      fitCount(usableH, draft.stickerH, GAP_Y_CM) < 1
    ) {
      layoutError.hidden = false;
      layoutError.textContent =
        "That custom size does not fit any stickers. Adjust the numbers and try again.";
      return;
    }

    const duplicate = allSizes().find(
      (s) =>
        s.sheetW === draft.sheetW &&
        s.sheetH === draft.sheetH &&
        s.stickerW === draft.stickerW &&
        s.stickerH === draft.stickerH
    );
    if (duplicate) {
      selectSize(duplicate.id);
      closeSizePanel();
      return;
    }

    if (customSizes.length >= MAX_CUSTOM_SIZES) {
      layoutError.hidden = false;
      layoutError.textContent = `You can save up to ${MAX_CUSTOM_SIZES} custom sizes. Remove one first.`;
      return;
    }

    customSizes.push(draft);
    selectSize(draft.id);
    closeSizePanel();
  }

  function openSizePanel() {
    sizePanel.hidden = false;
    sizeToggle.setAttribute("aria-expanded", "true");
    sizeToggle.classList.add("is-open");
  }

  function closeSizePanel() {
    sizePanel.hidden = true;
    sizeToggle.setAttribute("aria-expanded", "false");
    sizeToggle.classList.remove("is-open");
  }

  function toggleSizePanel() {
    if (sizePanel.hidden) openSizePanel();
    else closeSizePanel();
  }

  function selectSticker(sticker, focusText = true) {
    stickers.forEach((el) => el.classList.toggle("is-selected", el === sticker));
    if (focusText) {
      sticker.querySelector(".sticker__text").focus();
    }
  }

  function hideGuide() {
    guide.classList.add("is-hidden");
    guide.setAttribute("hidden", "");
    guide.setAttribute("aria-hidden", "true");
    writeState();
    const firstEmpty = texts.find((el) => !el.value.trim()) || texts[0];
    if (firstEmpty) selectSticker(firstEmpty.closest(".sticker"));
  }

  function openGuide() {
    guide.classList.remove("is-hidden");
    guide.removeAttribute("hidden");
    guide.setAttribute("aria-hidden", "false");
    guideDismiss.focus();
  }

  function restore() {
    logoDataUrl = readLogoState();
    const state = readState();
    if (!state || typeof state !== "object") {
      renderSizeList();
      renderStickers(12);
      applyLayout();
      updateLogoControls();
      return;
    }

    if (Array.isArray(state.customSizes)) {
      customSizes = state.customSizes
        .slice(0, MAX_CUSTOM_SIZES)
        .map((raw, i) =>
          sanitizeSizeRecord(raw, {
            locked: false,
            id: typeof raw?.id === "string" ? raw.id : `custom-${i}`,
          })
        )
        .filter(Boolean);
    }

    if (typeof state.activeSizeId === "string") {
      activeSizeId = findSize(state.activeSizeId).id;
    } else if (state.sheetW || state.stickerW) {
      const migrated = sanitizeSizeRecord(state, {
        locked: false,
        id: "custom-migrated",
      });
      if (migrated) {
        const match = allSizes().find(
          (s) =>
            s.sheetW === migrated.sheetW &&
            s.sheetH === migrated.sheetH &&
            s.stickerW === migrated.stickerW &&
            s.stickerH === migrated.stickerH
        );
        if (match) {
          activeSizeId = match.id;
        } else {
          customSizes.push(migrated);
          activeSizeId = migrated.id;
        }
      }
    }

    activeSize = { ...findSize(activeSizeId) };

    if (ALLOWED_FONTS.has(state.fontFamily)) fontFamily.value = state.fontFamily;
    if (state.fontSize != null) fontSize.value = String(clampNumber(state.fontSize, 10, 48, 18));
    setPressed(fontBold, Boolean(state.bold));
    setPressed(fontItalic, Boolean(state.italic));
    if (ALLOWED_ALIGN.has(state.textAlign)) textAlign = state.textAlign;
    if (ALLOWED_VALIGN.has(state.verticalAlign)) verticalAlign = state.verticalAlign;
    logoEnabled = Boolean(state.logoEnabled) && Boolean(logoDataUrl);
    logoEnabledInput.checked = logoEnabled;
    if (Array.isArray(state.texts)) {
      textsData = state.texts.slice(0, MAX_STICKERS).map(sanitizePlainText);
    }

    sheetWInput.value = String(activeSize.sheetW);
    sheetHInput.value = String(activeSize.sheetH);
    stickerWInput.value = String(activeSize.stickerW);
    stickerHInput.value = String(activeSize.stickerH);

    renderSizeList();
    renderStickers(Math.max(1, textsData.length || 12));
    applyLayout();
    applyTypography();

    if (state.guideDismissed) {
      guide.classList.add("is-hidden");
      guide.setAttribute("hidden", "");
      guide.setAttribute("aria-hidden", "true");
    }
  }

  const sizeMenu = sizeToggle.closest(".size-menu");

  sizeToggle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!dataPanel.hidden) closeDataPanel();
    toggleSizePanel();
  });

  document.addEventListener("pointerdown", (event) => {
    if (!sizePanel.hidden && !sizeMenu.contains(event.target)) closeSizePanel();
    if (!dataPanel.hidden && !dataMenu.contains(event.target)) closeDataPanel();
  });

  dataToggle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!sizePanel.hidden) closeSizePanel();
    toggleDataPanel();
  });

  addSizeBtn.addEventListener("click", addCustomSize);

  fontFamily.addEventListener("change", () => {
    applyTypography();
    writeState();
    commitHistory();
  });

  fontSize.addEventListener("change", () => {
    applyTypography();
    writeState();
    commitHistory();
  });

  fontSize.addEventListener("input", () => {
    applyTypography();
    writeState();
    scheduleHistoryCommit();
  });

  fontSize.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    fontSize.blur();
  });

  fontBold.addEventListener("click", () => {
    setPressed(fontBold, !isPressed(fontBold));
    applyTypography();
    writeState();
    commitHistory();
  });

  fontItalic.addEventListener("click", () => {
    setPressed(fontItalic, !isPressed(fontItalic));
    applyTypography();
    writeState();
    commitHistory();
  });

  alignHButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      textAlign = btn.getAttribute("data-align");
      applyTypography();
      writeState();
      commitHistory();
    });
  });

  alignVButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      verticalAlign = btn.getAttribute("data-valign");
      applyTypography();
      writeState();
      commitHistory();
    });
  });

  guideDismiss.addEventListener("click", hideGuide);
  showGuide.addEventListener("click", openGuide);

  undoBtn.addEventListener("click", undo);
  redoBtn.addEventListener("click", redo);

  logoEnabledInput.addEventListener("change", () => {
    logoEnabled = logoEnabledInput.checked;
    if (logoEnabled && !logoDataUrl) {
      logoFileInput.click();
    }
    if (!logoEnabled) {
      syncLogoOnStickers();
      writeState();
      commitHistory();
      return;
    }
    syncLogoOnStickers();
    writeState();
    commitHistory();
  });

  logoUploadBtn.addEventListener("click", () => {
    logoFileInput.click();
  });

  logoRemoveBtn.addEventListener("click", () => {
    logoDataUrl = "";
    logoEnabled = false;
    logoEnabledInput.checked = false;
    logoFileInput.value = "";
    syncLogoOnStickers();
    writeState();
    commitHistory();
  });

  logoFileInput.addEventListener("change", async () => {
    const file = logoFileInput.files && logoFileInput.files[0];
    logoFileInput.value = "";
    if (!file) {
      if (!logoDataUrl) {
        logoEnabled = false;
        logoEnabledInput.checked = false;
        updateLogoControls();
      }
      return;
    }
    try {
      logoDataUrl = await compressLogoFile(file);
      logoEnabled = true;
      logoEnabledInput.checked = true;
      syncLogoOnStickers();
      writeState();
      commitHistory();
    } catch (error) {
      window.alert(error?.message || "Could not use that logo.");
      if (!logoDataUrl) {
        logoEnabled = false;
        logoEnabledInput.checked = false;
        updateLogoControls();
      }
    }
  });

  async function buildPrintBundle() {
    printBundle.replaceChildren();
    const pages = totalSheets();
    const originalPage = sheetPage;
    for (let page = 0; page < pages; page += 1) {
      sheetPage = page;
      await fillCurrentSheet();
      const clone = sheet.cloneNode(true);
      clone.removeAttribute("id");
      clone.querySelectorAll(".sticker__text").forEach((el, index) => {
        if (texts[index]) {
          el.value = texts[index].value;
          el.style.fontSize = texts[index].style.fontSize;
        }
      });
      printBundle.appendChild(clone);
      setProgress(((page + 1) / pages) * 100, `Preparing print ${page + 1}/${pages}`, "Preparing print");
      await yieldFrame();
    }
    sheetPage = originalPage;
    await fillCurrentSheet();
  }

  printBtn.addEventListener("click", async () => {
    if (!applyLayout()) return;
    writeState();
    if (contacts.length > stickersPerPage()) {
      setProgress(0, "Preparing sheets…", "Preparing print");
      workspace.classList.add("has-print-bundle");
      printBundle.hidden = false;
      try {
        await buildPrintBundle();
        hideProgress();
        window.print();
      } finally {
        printBundle.replaceChildren();
        printBundle.hidden = true;
        workspace.classList.remove("has-print-bundle");
        hideProgress();
      }
      return;
    }
    window.print();
  });

  clearAll.addEventListener("click", () => {
    const hasContent = texts.some((el) => el.value.trim()) || contacts.length;
    if (hasContent && !window.confirm("Clear text from all stickers?")) return;
    contacts = [];
    sheetPage = 0;
    fontSizesData = texts.map(() => null);
    texts.forEach((el) => {
      el.style.fontSize = "";
      writeTextValue(el, "");
    });
    textsData = texts.map(() => "");
    updateSheetNav();
    updateLogoControls();
    writeState();
    commitHistory();
  });

  function csvEscape(value) {
    const text = String(value ?? "");
    if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function downloadImportTemplate() {
    const lines = [
      ["Name", "Address", "Phone"].map(csvEscape).join(","),
      ["Basavaraju M", "Dodda Kavalande Hobli, Nanjangudu Talluku, Nerale, Mysore - 571312.", "9844705537"]
        .map(csvEscape)
        .join(","),
      ["Chethan Kumar S", "#39, 1st cross, Mahadeshwara Badavane, Mysore - 570016.", "9739340759"]
        .map(csvEscape)
        .join(","),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\n")}\n`], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sticker-import-format.csv";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  importBtn.addEventListener("click", () => importFileInput.click());
  exportFormatBtn.addEventListener("click", downloadImportTemplate);

  importFileInput.addEventListener("change", async () => {
    const file = importFileInput.files && importFileInput.files[0];
    importFileInput.value = "";
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      window.alert("File is too large (max 8 MB).");
      return;
    }

    setProgress(2, "Reading file…", "Importing contacts");
    try {
      const rows = await parseImportFile(file);
      setProgress(20, "Reading rows…");
      await yieldFrame();
      const list = rowsToContacts(rows);
      if (!list.length) throw new Error("No contacts found in that file.");

      setProgress(35, `Loaded ${list.length} contacts…`);
      await yieldFrame();
      await loadContacts(list);
      setProgress(100, `Done — ${list.length} contacts, ${totalSheets()} sheets`);
      await yieldFrame();
    } catch (error) {
      window.alert(error?.message || "Could not import that file.");
    } finally {
      hideProgress();
    }
  });

  sheetPrev.addEventListener("click", () => {
    if (sheetPage <= 0) return;
    goToSheet(sheetPage - 1);
  });

  sheetNext.addEventListener("click", () => {
    if (sheetPage >= totalSheets() - 1) return;
    goToSheet(sheetPage + 1);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!dataPanel.hidden) {
        closeDataPanel();
        dataToggle.focus();
        return;
      }
      if (!sizePanel.hidden) {
        closeSizePanel();
        sizeToggle.focus();
        return;
      }
      if (!guide.classList.contains("is-hidden")) hideGuide();
      return;
    }

    const mod = event.metaKey || event.ctrlKey;
    if (!mod) return;
    const key = event.key.toLowerCase();
    if (key === "z" && event.shiftKey) {
      event.preventDefault();
      redo();
      return;
    }
    if (key === "z") {
      event.preventDefault();
      undo();
      return;
    }
    if (key === "y") {
      event.preventDefault();
      redo();
    }
  });

  restore();
  applyTypography();
  applyLayout();
  syncLogoOnStickers();
  seedHistory();

  if (!guide.classList.contains("is-hidden")) {
    guideDismiss.focus();
  }
})();

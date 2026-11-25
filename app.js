(() => {
  const STORAGE_KEY = "sticker-sheet-v3";
  const LEGACY_KEYS = ["sticker-sheet-v2", "sticker-sheet-v1"];
  const GAP_X_CM = 0.2;
  const GAP_Y_CM = 0.3;
  const TOP_CM = 0.9;
  const SIDE_CM = 0.4;
  const MAX_TEXT_LEN = 500;
  const MAX_STICKERS = 120;
  const MAX_CUSTOM_SIZES = 8;
  const MAX_STORAGE_CHARS = 48000;
  const MAX_HISTORY = 40;
  const HISTORY_IDLE_MS = 450;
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
  const fontSizeValue = document.getElementById("font-size-value");
  const fontBold = document.getElementById("font-bold");
  const fontItalic = document.getElementById("font-italic");
  const alignHButtons = Array.from(document.querySelectorAll("[data-align]"));
  const alignVButtons = Array.from(document.querySelectorAll("[data-valign]"));
  const printBtn = document.getElementById("print-btn");
  const clearAll = document.getElementById("clear-all");
  const undoBtn = document.getElementById("undo-btn");
  const redoBtn = document.getElementById("redo-btn");

  let textAlign = "center";
  let verticalAlign = "center";
  let textsData = Array(12).fill("");
  let stickers = [];
  let texts = [];
  let customSizes = [];
  let activeSizeId = BUILTIN_SIZES[0].id;
  let activeSize = { ...BUILTIN_SIZES[0] };
  let history = [];
  let historyIndex = -1;
  let muteHistory = false;
  let historyTimer = null;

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
      bold: fontBold.checked,
      italic: fontItalic.checked,
      textAlign,
      verticalAlign,
      activeSizeId,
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
    fontBold.checked = Boolean(snap.bold);
    fontItalic.checked = Boolean(snap.italic);
    if (ALLOWED_ALIGN.has(snap.textAlign)) textAlign = snap.textAlign;
    if (ALLOWED_VALIGN.has(snap.verticalAlign)) verticalAlign = snap.verticalAlign;

    sheetWInput.value = String(activeSize.sheetW);
    sheetHInput.value = String(activeSize.sheetH);
    stickerWInput.value = String(activeSize.stickerW);
    stickerHInput.value = String(activeSize.stickerH);

    renderSizeList();
    applyLayout();
    texts.forEach((el, i) => {
      el.textContent = textsData[i] || "";
    });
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
    return texts.map((el) => sanitizePlainText(el.textContent));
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
      bold: fontBold.checked,
      italic: fontItalic.checked,
      textAlign,
      verticalAlign,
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
  }

  function setToggleGroup(buttons, attr, value) {
    buttons.forEach((btn) => {
      const active = btn.getAttribute(attr) === value;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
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
    root.setProperty("--sticker-weight", fontBold.checked ? "700" : "400");
    root.setProperty("--sticker-style", fontItalic.checked ? "italic" : "normal");
    root.setProperty("--sticker-align", textAlign);
    root.setProperty("--sticker-valign", verticalAlign);
    fontSizeValue.textContent = `${size} pt`;
    setToggleGroup(alignHButtons, "data-align", textAlign);
    setToggleGroup(alignVButtons, "data-valign", verticalAlign);
  }

  function fitCount(available, size, gap) {
    if (size > available) return 0;
    return Math.floor((available + gap) / (size + gap));
  }

  function roundCm(n) {
    return Math.round(n * 1000) / 1000;
  }

  function sanitizeEditable(el) {
    const clean = sanitizePlainText(el.textContent);
    if (el.textContent !== clean) el.textContent = clean;
    if (el.querySelector("*")) el.textContent = clean;
  }

  function bindSticker(sticker) {
    sticker.addEventListener("pointerdown", () => selectSticker(sticker));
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
      const selection = window.getSelection();
      if (!selection || !selection.rangeCount) return;
      selection.deleteFromDocument();
      selection.getRangeAt(0).insertNode(document.createTextNode(pasted));
      selection.collapseToEnd();
      sanitizeEditable(text);
      writeState();
      scheduleHistoryCommit();
    });
    text.addEventListener("input", () => {
      sanitizeEditable(text);
      writeState();
      scheduleHistoryCommit();
    });
    text.addEventListener("blur", () => {
      sanitizeEditable(text);
      writeState();
      commitHistory();
    });
  }

  function syncTextsFromDom() {
    collectTexts().forEach((value, i) => {
      textsData[i] = value;
    });
  }

  function renderStickers(count) {
    const safeCount = Math.min(MAX_STICKERS, Math.max(0, count | 0));
    if (!muteHistory) syncTextsFromDom();
    while (textsData.length < safeCount) textsData.push("");
    textsData = textsData.slice(0, safeCount).map(sanitizePlainText);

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

      const text = document.createElement("div");
      text.className = "sticker__text";
      text.contentEditable = "true";
      text.spellcheck = false;
      text.setAttribute("role", "textbox");
      text.setAttribute("aria-multiline", "true");
      text.setAttribute("aria-label", `Sticker ${i + 1} text`);
      text.dataset.placeholder = "Type here";
      text.textContent = textsData[i] || "";

      sticker.appendChild(text);
      grid.appendChild(sticker);
      bindSticker(sticker);
      stickers.push(sticker);
      texts.push(text);
    }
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
    const firstEmpty = texts.find((el) => !el.textContent.trim()) || texts[0];
    if (firstEmpty) selectSticker(firstEmpty.closest(".sticker"));
  }

  function openGuide() {
    guide.classList.remove("is-hidden");
    guide.removeAttribute("hidden");
    guide.setAttribute("aria-hidden", "false");
    guideDismiss.focus();
  }

  function restore() {
    const state = readState();
    if (!state || typeof state !== "object") {
      renderSizeList();
      renderStickers(12);
      applyLayout();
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
    fontBold.checked = Boolean(state.bold);
    fontItalic.checked = Boolean(state.italic);
    if (ALLOWED_ALIGN.has(state.textAlign)) textAlign = state.textAlign;
    if (ALLOWED_VALIGN.has(state.verticalAlign)) verticalAlign = state.verticalAlign;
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
    toggleSizePanel();
  });

  document.addEventListener("pointerdown", (event) => {
    if (sizePanel.hidden) return;
    if (sizeMenu.contains(event.target)) return;
    closeSizePanel();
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

  fontBold.addEventListener("change", () => {
    applyTypography();
    writeState();
    commitHistory();
  });

  fontItalic.addEventListener("change", () => {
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

  printBtn.addEventListener("click", () => {
    if (!applyLayout()) return;
    writeState();
    window.print();
  });

  clearAll.addEventListener("click", () => {
    const hasContent = texts.some((el) => el.textContent.trim());
    if (hasContent && !window.confirm("Clear text from all stickers?")) return;
    texts.forEach((el) => {
      el.textContent = "";
    });
    textsData = texts.map(() => "");
    writeState();
    commitHistory();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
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
  seedHistory();

  if (!guide.classList.contains("is-hidden")) {
    guideDismiss.focus();
  }
})();

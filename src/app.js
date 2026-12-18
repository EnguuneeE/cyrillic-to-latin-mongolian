import {
  latinToCyrillicTokens,
  cyrillicToLatinTokens,
} from "./transliterator.js";
import {
  parseGoogleDocId,
  loadSavedDocsConfig,
  saveDocsConfig,
  isSignedIn,
  signInWithGoogle,
  signOutGoogle,
  appendToGoogleDoc,
  createGoogleDocWithText,
  importFromGoogleDoc,
  downloadAsDocFile,
} from "./googleDocs.js";

const HISTORY_KEY = "mn_galig_history_v1";
const THEME_KEY = "mn_galig_theme_v1";
const MAX_HISTORY = 12;

// DOM Elements
const sourceInput = document.getElementById("sourceInput");
const outputDisplay = document.getElementById("outputDisplay");
const statsText = document.getElementById("statsText");
const variantHint = document.getElementById("variantHint");
const variantPopover = document.getElementById("variantPopover");
const toastEl = document.getElementById("toast");

const swapDirectionBtn = document.getElementById("swapDirectionBtn");
const sourceLangBadge = document.getElementById("sourceLangBadge");
const targetLangBadge = document.getElementById("targetLangBadge");
const inputLabel = document.getElementById("inputLabel");
const outputLabel = document.getElementById("outputLabel");
const quickKeys = document.getElementById("quickKeys");
const mobileKeysBar = document.getElementById("mobileKeysBar");
const mobileOutputLabel = document.getElementById("mobileOutputLabel");
const mobileVariantHint = document.getElementById("mobileVariantHint");

const typoFixWrap = document.getElementById("typoFixWrap");
const typoFixToggle = document.getElementById("typoFixToggle");
const shorthandWrap = document.getElementById("shorthandWrap");
const shorthandToggle = document.getElementById("shorthandToggle");
const plainAsciiWrap = document.getElementById("plainAsciiWrap");
const plainAsciiToggle = document.getElementById("plainAsciiToggle");

const pasteBtn = document.getElementById("pasteBtn");
const clearBtn = document.getElementById("clearBtn");
const copyBtn = document.getElementById("copyBtn");
const copyBtnText = document.getElementById("copyBtnText");
const saveHistoryBtn = document.getElementById("saveHistoryBtn");
const sendToDocsBtn = document.getElementById("sendToDocsBtn");
const sendToDocsText = document.getElementById("sendToDocsText");

const docsToggleBtn = document.getElementById("docsToggleBtn");
const docsDrawer = document.getElementById("docsDrawer");
const docsStatusDot = document.getElementById("docsStatusDot");
const openConnectedDocLink = document.getElementById("openConnectedDocLink");
const quickOpenDocsBtn = document.getElementById("quickOpenDocsBtn");
const downloadDocBtn = document.getElementById("downloadDocBtn");
const docsUrlInput = document.getElementById("docsUrlInput");
const docsClientIdInput = document.getElementById("docsClientIdInput");
const docsConnectBtn = document.getElementById("docsConnectBtn");
const docsDisconnectBtn = document.getElementById("docsDisconnectBtn");
const docsImportBtn = document.getElementById("docsImportBtn");
const docsPushBtn = document.getElementById("docsPushBtn");
const docsStatusMsg = document.getElementById("docsStatusMsg");
const currentOriginCode = document.getElementById("currentOriginCode");

const exampleChips = document.getElementById("exampleChips");
const guideToggleBtn = document.getElementById("guideToggleBtn");
const guideDrawer = document.getElementById("guideDrawer");
const guideGrid = document.getElementById("guideGrid");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeIconSun = document.getElementById("themeIconSun");
const themeIconMoon = document.getElementById("themeIconMoon");

const historySection = document.getElementById("historySection");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

// App State
const state = {
  direction: "latin-to-cyrillic", // or "cyrillic-to-latin"
  tokens: [],
  // Preserve manual word picks by token index + source word
  selectedOverrides: new Map(),
  activeTokenIndex: null,
  history: loadHistory(),
};

let toastTimer = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2000);
}

// Theme Handling
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark =
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem(THEME_KEY, theme);
  const isDark = theme === "dark";
  themeIconSun.hidden = !isDark;
  themeIconMoon.hidden = isDark;
}

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

// Guide Drawer
guideToggleBtn.addEventListener("click", () => {
  const isHidden = guideDrawer.hidden;
  guideDrawer.hidden = !isHidden;
  guideToggleBtn.setAttribute("aria-expanded", String(isHidden));
});

// History persistence
function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function persistHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state.history));
  } catch {
    // Ignore storage quota errors
  }
}

function addToHistory(input, output, direction) {
  const trimmedIn = input.trim();
  const trimmedOut = output.trim();
  if (!trimmedIn || !trimmedOut) return;

  // Deduplicate existing entry with same input & direction
  state.history = state.history.filter(
    (item) => !(item.input === trimmedIn && item.direction === direction)
  );
  state.history.unshift({
    input: trimmedIn,
    output: trimmedOut,
    direction,
    timestamp: Date.now(),
  });
  state.history = state.history.slice(0, MAX_HISTORY);
  persistHistory();
  renderHistory();
}

function renderHistory() {
  if (!state.history.length) {
    historySection.hidden = true;
    return;
  }

  historySection.hidden = false;
  historyList.innerHTML = "";

  for (const item of state.history) {
    const li = document.createElement("li");
    li.className = "history-item";

    const texts = document.createElement("div");
    texts.className = "history-texts";

    const outDiv = document.createElement("div");
    outDiv.className = "history-output";
    outDiv.textContent = item.output;

    const inDiv = document.createElement("div");
    inDiv.className = "history-input";
    inDiv.textContent = item.input;

    texts.append(outDiv, inDiv);

    const copyBtnItem = document.createElement("button");
    copyBtnItem.type = "button";
    copyBtnItem.className = "history-copy-btn";
    copyBtnItem.textContent = "Copy";
    copyBtnItem.addEventListener("click", (e) => {
      e.stopPropagation();
      copyTextToClipboard(item.output);
    });

    li.addEventListener("click", () => {
      if (state.direction !== item.direction) {
        setDirection(item.direction, false);
      }
      sourceInput.value = item.input;
      state.selectedOverrides.clear();
      convertAndRender();
      sourceInput.focus();
    });

    li.append(texts, copyBtnItem);
    historyList.appendChild(li);
  }
}

clearHistoryBtn.addEventListener("click", () => {
  state.history = [];
  persistHistory();
  renderHistory();
  showToast("History cleared");
});

// Conversion & Rendering
function getOutputText() {
  return state.tokens.map((t) => t.text).join("");
}

function updateStats(text) {
  const chars = text.length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  statsText.textContent = `${words} ${words === 1 ? "word" : "words"} · ${chars} ${chars === 1 ? "char" : "chars"}`;
}

function syncHint(text, hidden) {
  variantHint.textContent = text;
  variantHint.hidden = hidden;
  if (mobileVariantHint) {
    mobileVariantHint.textContent = text;
    mobileVariantHint.hidden = hidden;
  }
}

function autoResizeTextarea() {
  if (window.innerWidth > 780) {
    sourceInput.style.height = "";
    return;
  }
  sourceInput.style.height = "auto";
  const nextHeight = Math.min(280, Math.max(128, sourceInput.scrollHeight));
  sourceInput.style.height = `${nextHeight}px`;
}

function convertAndRender() {
  const text = sourceInput.value;
  updateStats(text);
  autoResizeTextarea();
  closePopover();

  if (!text) {
    state.tokens = [];
    outputDisplay.innerHTML = "";
    const placeholder = document.createElement("span");
    placeholder.className = "output-placeholder";
    placeholder.textContent =
      state.direction === "latin-to-cyrillic"
        ? "Кирилл үсгээр энд харагдана..."
        : "Latin transliteration will appear here...";
    outputDisplay.appendChild(placeholder);
    syncHint("", true);
    return;
  }

  if (state.direction === "latin-to-cyrillic") {
    state.tokens = latinToCyrillicTokens(text, {
      shorthand: shorthandToggle.checked,
      fixTypos: typoFixToggle.checked,
    });
  } else {
    state.tokens = cyrillicToLatinTokens(text, {
      plainAscii: plainAsciiToggle.checked,
    });
  }

  // Re-apply manual overrides if token index + source still match
  let hasAmbiguous = false;
  let fixedCount = 0;
  state.tokens.forEach((token, idx) => {
    const key = `${idx}:${token.source}`;
    const savedPick = state.selectedOverrides.get(key);
    if (savedPick && token.alternatives.includes(savedPick)) {
      token.text = savedPick;
    }
    if (token.type === "word" && token.alternatives.length > 1) {
      hasAmbiguous = true;
    }
    if (token.autoFixed) {
      fixedCount += 1;
    }
  });

  if (fixedCount > 0) {
    syncHint(
      `Fixed ${fixedCount} ${fixedCount === 1 ? "typo" : "typos"} · tap to change`,
      false
    );
  } else if (hasAmbiguous) {
    syncHint("Tap underlined words for ө/ү", false);
  } else {
    syncHint("", true);
  }
  renderOutputTokens();
}

function renderOutputTokens() {
  outputDisplay.innerHTML = "";
  const fragment = document.createDocumentFragment();

  // Group tokens into lines so users can click any line to copy it directly
  const lines = [[]];
  state.tokens.forEach((token, idx) => {
    if (token.type === "other" && token.text.includes("\n")) {
      const parts = token.text.split("\n");
      parts.forEach((part, partIdx) => {
        if (part) {
          lines[lines.length - 1].push({ token, idx, overrideText: part });
        }
        if (partIdx < parts.length - 1) {
          lines.push([]);
        }
      });
    } else {
      lines[lines.length - 1].push({ token, idx, overrideText: null });
    }
  });

  const signedIn = isSignedIn();

  lines.forEach((lineItems) => {
    const lineText = lineItems
      .map((item) => (item.overrideText !== null ? item.overrideText : item.token.text))
      .join("");

    const lineDiv = document.createElement("div");
    lineDiv.className = lineText.trim() ? "output-line output-line--copyable" : "output-line output-line--empty";

    if (!lineItems.length) {
      lineDiv.appendChild(document.createElement("br"));
      fragment.appendChild(lineDiv);
      return;
    }

    const textWrap = document.createElement("span");
    textWrap.className = "output-line-text";

    lineItems.forEach(({ token, idx, overrideText }) => {
      if (overrideText === null && token.type === "word" && token.alternatives.length > 1) {
        const span = document.createElement("span");
        span.className = "word-token word-token--ambiguous";
        span.textContent = token.text;
        span.tabIndex = 0;
        span.role = "button";
        span.title = token.autoFixed
          ? `Auto-fixed from "${token.source}" · Click to pick: ${token.alternatives.join(" / ")}`
          : `Variants: ${token.alternatives.join(" / ")}`;
        span.dataset.tokenIndex = String(idx);

        span.addEventListener("click", (e) => {
          e.stopPropagation();
          openPopover(idx, span);
        });

        span.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            openPopover(idx, span);
          }
        });

        textWrap.appendChild(span);
      } else {
        textWrap.appendChild(
          document.createTextNode(overrideText !== null ? overrideText : token.text)
        );
      }
    });

    lineDiv.appendChild(textWrap);

    if (lineText.trim()) {
      const actionsSpan = document.createElement("span");
      actionsSpan.className = "line-actions";

      const copyTag = document.createElement("span");
      copyTag.className = "line-copy-tag";
      copyTag.textContent = "Copy";
      actionsSpan.appendChild(copyTag);

      if (signedIn) {
        const sendLineBtn = document.createElement("button");
        sendLineBtn.type = "button";
        sendLineBtn.className = "line-send-btn";
        sendLineBtn.title = "Insert this line into your Google Doc";
        sendLineBtn.textContent = "Docs ↗";
        sendLineBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          sendTextToConnectedDoc(lineText.trim());
        });
        actionsSpan.appendChild(sendLineBtn);
      }

      lineDiv.appendChild(actionsSpan);
      lineDiv.title = "Click line to copy";

      lineDiv.addEventListener("click", async () => {
        // Do not hijack click if user is dragging to highlight text
        const selection = window.getSelection()?.toString();
        if (selection && selection.length > 0) return;

        await copyTextToClipboard(lineText.trim());
        lineDiv.classList.add("output-line--copied");
        copyTag.textContent = "Copied";
        setTimeout(() => {
          lineDiv.classList.remove("output-line--copied");
          copyTag.textContent = "Copy";
        }, 900);
      });
    }

    fragment.appendChild(lineDiv);
  });

  outputDisplay.appendChild(fragment);
}

// Variant Picker Popover
function openPopover(tokenIndex, anchorEl) {
  const token = state.tokens[tokenIndex];
  if (!token || token.alternatives.length < 2) return;

  // Clear previous highlight
  document
    .querySelectorAll(".word-token--active")
    .forEach((el) => el.classList.remove("word-token--active"));

  state.activeTokenIndex = tokenIndex;
  anchorEl.classList.add("word-token--active");

  variantPopover.innerHTML = "";
  for (const alt of token.alternatives) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "variant-option" +
      (alt === token.text ? " variant-option--selected" : "");
    btn.textContent = alt;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      token.text = alt;
      state.selectedOverrides.set(`${tokenIndex}:${token.source}`, alt);
      closePopover();
      renderOutputTokens();
    });
    variantPopover.appendChild(btn);
  }

  variantPopover.hidden = false;

  const rect = anchorEl.getBoundingClientRect();
  const popRect = variantPopover.getBoundingClientRect();
  const fitsAbove = rect.top - popRect.height - 10 >= 8;
  const top = fitsAbove
    ? rect.top - popRect.height - 8
    : Math.min(window.innerHeight - popRect.height - 10, rect.bottom + 8);
  const left = Math.min(
    window.innerWidth - popRect.width - 10,
    Math.max(10, rect.left + rect.width / 2 - popRect.width / 2)
  );

  variantPopover.style.top = `${top}px`;
  variantPopover.style.left = `${left}px`;
}

function closePopover() {
  variantPopover.hidden = true;
  state.activeTokenIndex = null;
  document
    .querySelectorAll(".word-token--active")
    .forEach((el) => el.classList.remove("word-token--active"));
}

document.addEventListener("click", (e) => {
  if (!variantPopover.hidden && !variantPopover.contains(e.target)) {
    closePopover();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closePopover();
  }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    handleCopy();
  }
});

// Direction Switching
function setDirection(newDirection, carryOutput = true) {
  const previousOutput = getOutputText();
  state.direction = newDirection;
  state.selectedOverrides.clear();

  const isL2C = newDirection === "latin-to-cyrillic";
  sourceLangBadge.textContent = isL2C
    ? "English Letters (Latin)"
    : "Монгол Кирилл (Cyrillic)";
  targetLangBadge.textContent = isL2C
    ? "Монгол Кирилл (Cyrillic)"
    : "English Letters (Latin)";

  inputLabel.textContent = isL2C ? "Latin Input" : "Cyrillic Input";
  outputLabel.textContent = isL2C ? "Cyrillic Output" : "Latin Output";
  if (mobileOutputLabel) {
    mobileOutputLabel.textContent = isL2C ? "Монгол Кирилл" : "Latin";
  }
  quickKeys.hidden = !isL2C;
  if (mobileKeysBar) {
    mobileKeysBar.hidden = !isL2C;
  }
  typoFixWrap.hidden = !isL2C;
  shorthandWrap.hidden = !isL2C;
  plainAsciiWrap.hidden = isL2C;

  sourceInput.placeholder = isL2C
    ? "Type Mongolian in English letters...\ne.g. Sain baina uu? Bi mongol hun."
    : "Монгол кириллээр бичнэ үү...\nж.нь: Сайн байна уу? Би монгол хүн.";

  if (carryOutput && previousOutput) {
    sourceInput.value = previousOutput;
  }

  convertAndRender();
}

swapDirectionBtn.addEventListener("click", () => {
  const next =
    state.direction === "latin-to-cyrillic"
      ? "cyrillic-to-latin"
      : "latin-to-cyrillic";
  setDirection(next, true);
});

// Insert snippet at cursor helper (used by quick keys & interactive letter guide)
function insertAtCursor(snippet) {
  if (state.direction !== "latin-to-cyrillic") {
    setDirection("latin-to-cyrillic", false);
  }
  const start = sourceInput.selectionStart ?? sourceInput.value.length;
  const end = sourceInput.selectionEnd ?? sourceInput.value.length;
  const before = sourceInput.value.slice(0, start);
  const after = sourceInput.value.slice(end);
  sourceInput.value = before + snippet + after;
  const newPos = start + snippet.length;
  sourceInput.focus();
  sourceInput.setSelectionRange(newPos, newPos);
  convertAndRender();
}

quickKeys.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-insert]");
  if (!btn) return;
  insertAtCursor(btn.dataset.insert);
});

if (mobileKeysBar) {
  mobileKeysBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-insert]");
    if (!btn) return;
    insertAtCursor(btn.dataset.insert);
  });
}

window.addEventListener("resize", () => {
  autoResizeTextarea();
  closePopover();
});

guideGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-insert]");
  if (!btn) return;
  insertAtCursor(btn.dataset.insert);
});

// Copy, Paste, Clear, Save
async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    showToast("Copied to clipboard");
    return true;
  } catch {
    // Fallback for environments without navigator.clipboard
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
    showToast("Copied to clipboard");
    return true;
  }
}

async function handleCopy() {
  const output = getOutputText();
  if (!output) {
    showToast("Nothing to copy yet");
    return;
  }
  const ok = await copyTextToClipboard(output);
  if (ok) {
    addToHistory(sourceInput.value, output, state.direction);
    copyBtnText.textContent = "Copied!";
    copyBtn.classList.remove("primary-btn--copied");
    void copyBtn.offsetWidth;
    copyBtn.classList.add("primary-btn--copied");
    setTimeout(() => {
      copyBtnText.textContent = "Copy";
    }, 1500);
  }
}

copyBtn.addEventListener("click", handleCopy);

saveHistoryBtn.addEventListener("click", () => {
  const output = getOutputText();
  if (!output) {
    showToast("Type something to save");
    return;
  }
  addToHistory(sourceInput.value, output, state.direction);
  showToast("Saved to history");
});

pasteBtn.addEventListener("click", async () => {
  try {
    const clip = await navigator.clipboard.readText();
    if (clip) {
      sourceInput.value = clip;
      state.selectedOverrides.clear();
      convertAndRender();
      sourceInput.focus();
    }
  } catch {
    showToast("Clipboard paste blocked — press Ctrl+V");
    sourceInput.focus();
  }
});

clearBtn.addEventListener("click", () => {
  sourceInput.value = "";
  state.selectedOverrides.clear();
  convertAndRender();
  sourceInput.focus();
});

// Example chips
exampleChips.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-text]");
  if (!chip) return;
  if (state.direction !== "latin-to-cyrillic") {
    setDirection("latin-to-cyrillic", false);
  }
  sourceInput.value = chip.dataset.text;
  state.selectedOverrides.clear();
  convertAndRender();
  sourceInput.focus();
});

// Live input & option listeners
sourceInput.addEventListener("input", convertAndRender);
typoFixToggle.addEventListener("change", convertAndRender);
shorthandToggle.addEventListener("change", convertAndRender);
plainAsciiToggle.addEventListener("change", convertAndRender);

// Google Docs Integration
function setDocsStatus(message, isError = false) {
  if (!message) {
    docsStatusMsg.hidden = true;
    return;
  }
  docsStatusMsg.textContent = message;
  docsStatusMsg.classList.toggle("docs-status--error", isError);
  docsStatusMsg.hidden = false;
}

function updateDocsUiState() {
  const connected = isSignedIn();
  docsStatusDot.hidden = !connected;
  docsDisconnectBtn.hidden = !connected;
  docsConnectBtn.textContent = connected ? "Reconnect" : "Connect Google";
  docsPushBtn.disabled = !connected;
  docsImportBtn.disabled = !connected || !parseGoogleDocId(docsUrlInput.value);
  sendToDocsText.textContent = connected ? "Insert to Doc" : "Send to Docs";

  const docId = parseGoogleDocId(docsUrlInput.value);
  if (docId) {
    openConnectedDocLink.href = `https://docs.google.com/document/d/${docId}/edit`;
    openConnectedDocLink.hidden = false;
  } else {
    openConnectedDocLink.hidden = true;
  }
}

async function sendTextToConnectedDoc(textToSend) {
  const output = (textToSend ?? getOutputText()).trim();
  if (!output) {
    showToast("Type something first");
    return;
  }

  if (!isSignedIn()) {
    await copyTextToClipboard(output);
    docsDrawer.hidden = false;
    docsToggleBtn.setAttribute("aria-expanded", "true");
    docsDrawer.scrollIntoView({ behavior: "smooth", block: "nearest" });
    showToast("Copied — open a Doc or connect Google below");
    return;
  }

  const prevLabel = sendToDocsText.textContent;
  sendToDocsBtn.disabled = true;
  docsPushBtn.disabled = true;
  sendToDocsText.textContent = "Sending...";

  try {
    const existingDocId = parseGoogleDocId(docsUrlInput.value);
    let result;
    if (existingDocId) {
      result = await appendToGoogleDoc(existingDocId, output);
      setDocsStatus(`Inserted into "${result.title}".`);
    } else {
      result = await createGoogleDocWithText("", output);
      docsUrlInput.value = result.url;
      saveDocsConfig({ docUrl: result.url });
      setDocsStatus(`Created "${result.title}" and inserted your text.`);
    }

    addToHistory(sourceInput.value, getOutputText(), state.direction);
    updateDocsUiState();
    sendToDocsText.textContent = "Sent ✓";
    showToast("Inserted into Google Doc");
    setTimeout(() => {
      sendToDocsText.textContent = isSignedIn() ? "Insert to Doc" : prevLabel;
    }, 1600);
  } catch (err) {
    setDocsStatus(err.message || "Failed to send to Google Docs.", true);
    showToast("Google Docs error");
    updateDocsUiState();
  } finally {
    sendToDocsBtn.disabled = false;
    docsPushBtn.disabled = !isSignedIn();
  }
}

docsToggleBtn.addEventListener("click", () => {
  const isHidden = docsDrawer.hidden;
  docsDrawer.hidden = !isHidden;
  docsToggleBtn.setAttribute("aria-expanded", String(isHidden));
});

sendToDocsBtn.addEventListener("click", () => sendTextToConnectedDoc());
docsPushBtn.addEventListener("click", () => sendTextToConnectedDoc());

quickOpenDocsBtn.addEventListener("click", async () => {
  const output = getOutputText().trim();
  if (!output) {
    showToast("Type something first");
    return;
  }
  await copyTextToClipboard(output);
  addToHistory(sourceInput.value, output, state.direction);
  window.open("https://docs.google.com/document/create", "_blank", "noopener");
  showToast("Copied! Press Ctrl+V in your new Google Doc");
});

downloadDocBtn.addEventListener("click", () => {
  const output = getOutputText().trim();
  if (!output) {
    showToast("Type something first");
    return;
  }
  downloadAsDocFile(output);
  addToHistory(sourceInput.value, output, state.direction);
  showToast("Downloaded mongol-galig.doc");
});

docsClientIdInput.addEventListener("input", () => {
  saveDocsConfig({ clientId: docsClientIdInput.value });
});

docsUrlInput.addEventListener("input", () => {
  saveDocsConfig({ docUrl: docsUrlInput.value });
  updateDocsUiState();
});

docsConnectBtn.addEventListener("click", async () => {
  const clientId = docsClientIdInput.value.trim();
  if (!clientId) {
    setDocsStatus("Paste your Google OAuth Client ID first (see setup guide below).", true);
    docsClientIdInput.focus();
    return;
  }
  saveDocsConfig({ clientId, docUrl: docsUrlInput.value });
  docsConnectBtn.disabled = true;
  setDocsStatus("Opening Google Sign-In...");

  try {
    await signInWithGoogle(clientId);
    setDocsStatus("Connected to Google Docs! Click 'Insert to Doc' anytime.");
    showToast("Google Docs connected");
    updateDocsUiState();
    renderOutputTokens();
  } catch (err) {
    setDocsStatus(err.message || "Google sign-in failed.", true);
  } finally {
    docsConnectBtn.disabled = false;
  }
});

docsDisconnectBtn.addEventListener("click", () => {
  signOutGoogle();
  setDocsStatus("Disconnected from Google Docs.");
  updateDocsUiState();
  renderOutputTokens();
});

docsImportBtn.addEventListener("click", async () => {
  const docId = parseGoogleDocId(docsUrlInput.value);
  if (!docId) {
    setDocsStatus("Paste a valid Google Doc URL first.", true);
    return;
  }
  docsImportBtn.disabled = true;
  setDocsStatus("Importing text from Google Doc...");

  try {
    const result = await importFromGoogleDoc(docId);
    sourceInput.value = result.text;
    state.selectedOverrides.clear();
    convertAndRender();
    setDocsStatus(`Imported text from "${result.title}".`);
    showToast("Imported from Google Doc");
  } catch (err) {
    setDocsStatus(err.message || "Could not import Google Doc.", true);
  } finally {
    updateDocsUiState();
  }
});

function initGoogleDocs() {
  const saved = loadSavedDocsConfig();
  docsClientIdInput.value = saved.clientId;
  docsUrlInput.value = saved.docUrl;
  if (currentOriginCode && window.location.origin && window.location.origin !== "null") {
    currentOriginCode.textContent = window.location.origin;
  }
  updateDocsUiState();
}

// Initialize
initTheme();
initGoogleDocs();
renderHistory();
convertAndRender();

/**
 * Browser-side Google Docs integration using Google Identity Services (GIS)
 * and the official Google Docs REST API v1 — works on static hosts like GitHub Pages.
 */

const DOCS_SCOPE = "https://www.googleapis.com/auth/documents";
const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const CLIENT_ID_KEY = "mn_galig_gdocs_client_id_v1";
const DOC_URL_KEY = "mn_galig_gdocs_doc_url_v1";

let gisLoadPromise = null;
let accessToken = null;
let tokenExpiresAt = 0;

/**
 * Extract a Google Doc ID from a full URL or raw ID string.
 */
export function parseGoogleDocId(input) {
  if (!input) return null;
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (urlMatch) return urlMatch[1];
  // Allow pasting a raw document ID (typically 25-60 URL-safe chars)
  if (/^[a-zA-Z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return null;
}

export function getGoogleDocUrl(docId) {
  return `https://docs.google.com/document/d/${docId}/edit`;
}

export function loadSavedDocsConfig() {
  try {
    return {
      clientId: localStorage.getItem(CLIENT_ID_KEY) || "",
      docUrl: localStorage.getItem(DOC_URL_KEY) || "",
    };
  } catch {
    return { clientId: "", docUrl: "" };
  }
}

export function saveDocsConfig({ clientId, docUrl }) {
  try {
    if (typeof clientId === "string") {
      localStorage.setItem(CLIENT_ID_KEY, clientId.trim());
    }
    if (typeof docUrl === "string") {
      localStorage.setItem(DOC_URL_KEY, docUrl.trim());
    }
  } catch {
    // Ignore storage errors
  }
}

export function isSignedIn() {
  return Boolean(accessToken && Date.now() < tokenExpiresAt);
}

export function signOutGoogle() {
  if (accessToken && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(accessToken);
    } catch {
      // Ignore revoke errors
    }
  }
  accessToken = null;
  tokenExpiresAt = 0;
}

/**
 * Dynamically load Google Identity Services script once.
 */
function loadGisScript() {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error("Could not load Google Sign-In script."));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

/**
 * Request an OAuth2 access token from Google in a popup.
 */
export async function signInWithGoogle(clientId) {
  const cleanClientId = (clientId || "").trim();
  if (!cleanClientId) {
    throw new Error("Enter your Google OAuth Client ID first.");
  }

  await loadGisScript();

  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: cleanClientId,
      scope: DOCS_SCOPE,
      callback: (response) => {
        if (response.error) {
          reject(new Error(response.error_description || response.error));
          return;
        }
        accessToken = response.access_token;
        const expiresInSec = Number(response.expires_in) || 3500;
        tokenExpiresAt = Date.now() + (expiresInSec - 60) * 1000;
        resolve(accessToken);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || "Google sign-in popup was closed."));
      },
    });

    tokenClient.requestAccessToken({ prompt: isSignedIn() ? "" : "consent" });
  });
}

async function docsApiFetch(url, options = {}) {
  if (!isSignedIn()) {
    throw new Error("Please sign in with Google first.");
  }

  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Google Docs error (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error?.message) message = data.error.message;
    } catch {
      // Ignore parse error
    }
    if (res.status === 401) {
      accessToken = null;
      tokenExpiresAt = 0;
    }
    throw new Error(message);
  }

  return res.json();
}

/**
 * Append text to an existing Google Doc.
 */
export async function appendToGoogleDoc(docId, text) {
  if (!docId) throw new Error("Invalid Google Doc link or ID.");
  if (!text || !text.trim()) throw new Error("Nothing to send yet.");

  const doc = await docsApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}?fields=title,body.content.endIndex`
  );

  const content = doc?.body?.content || [];
  const lastEnd = content.length ? content[content.length - 1].endIndex : 1;
  const insertIndex = Math.max(1, lastEnd - 1);
  const prefix = insertIndex > 1 ? "\n" : "";

  await docsApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    {
      method: "POST",
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: insertIndex },
              text: `${prefix}${text}`,
            },
          },
        ],
      }),
    }
  );

  return {
    documentId: docId,
    title: doc.title || "Google Doc",
    url: getGoogleDocUrl(docId),
  };
}

/**
 * Create a brand-new Google Doc and populate it with the converted text.
 */
export async function createGoogleDocWithText(title, text) {
  if (!text || !text.trim()) throw new Error("Nothing to send yet.");

  const docTitle = (title || "").trim() || `Монгол Галиг — ${new Date().toLocaleDateString()}`;
  const created = await docsApiFetch("https://docs.googleapis.com/v1/documents", {
    method: "POST",
    body: JSON.stringify({ title: docTitle }),
  });

  const docId = created.documentId;

  await docsApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}:batchUpdate`,
    {
      method: "POST",
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text,
            },
          },
        ],
      }),
    }
  );

  return {
    documentId: docId,
    title: created.title || docTitle,
    url: getGoogleDocUrl(docId),
  };
}

/**
 * Read plain text from an existing Google Doc so it can be converted in the app.
 */
export async function importFromGoogleDoc(docId) {
  if (!docId) throw new Error("Invalid Google Doc link or ID.");

  const doc = await docsApiFetch(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`
  );

  const chunks = [];
  const content = doc?.body?.content || [];
  for (const item of content) {
    if (!item.paragraph?.elements) continue;
    let line = "";
    for (const el of item.paragraph.elements) {
      if (el.textRun?.content) {
        line += el.textRun.content;
      }
    }
    chunks.push(line);
  }

  return {
    title: doc.title || "Google Doc",
    text: chunks.join("").replace(/\n$/, ""),
  };
}

/**
 * Download converted text as an HTML-backed .doc file that opens directly in Google Docs / Word.
 */
export function downloadAsDocFile(text, filename = "mongol-galig.doc") {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="mn">
<head><meta charset="utf-8"><title>Монгол Галиг</title></head>
<body style="font-family: Arial, sans-serif; font-size: 12pt; line-height: 1.6;">
  <p>${escaped}</p>
</body>
</html>`;

  const blob = new Blob(["\ufeff", html], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

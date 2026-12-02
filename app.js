const PASS_KEY = "att_passcode";
const DATA_KEY = "att_data";
const ITERATIONS = 200000;

const $ = (id) => document.getElementById(id);

const lockEl = $("lock");
const appEl = $("app");
const form = $("unlock-form");
const passInput = $("passcode");
const errorEl = $("lock-error");
const unlockBtn = $("unlock-btn");

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./service-worker.js").catch(() => {});
}

boot();

async function boot() {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (!standalone) $("install-hint").hidden = false;

  const stored = localStorage.getItem(PASS_KEY);
  if (stored) {
    try {
      await unlock(stored, { remember: true, quiet: true });
      return;
    } catch {
      localStorage.removeItem(PASS_KEY);
    }
  }
  showLock();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorEl.hidden = true;
  unlockBtn.disabled = true;
  try {
    await unlock(passInput.value, { remember: true });
    passInput.value = "";
  } catch (err) {
    showError(friendlyError(err));
  } finally {
    unlockBtn.disabled = false;
  }
});

$("lock-btn").addEventListener("click", () => {
  localStorage.removeItem(PASS_KEY);
  localStorage.removeItem(DATA_KEY);
  showLock();
});

function showLock() {
  appEl.hidden = true;
  lockEl.hidden = false;
  errorEl.hidden = true;
  passInput.value = "";
  setTimeout(() => passInput.focus(), 50);
}

function showApp() {
  lockEl.hidden = true;
  appEl.hidden = false;
}

function showError(message) {
  errorEl.textContent = message;
  errorEl.hidden = false;
}

function friendlyError(err) {
  const name = err && err.name;
  if (name === "OperationError" || name === "DOMException") {
    return "That passcode didn't work. Try again.";
  }
  if (err && err.message === "bad-passcode") {
    return "That passcode didn't work. Try again.";
  }
  if (err && err.message === "offline-empty") {
    return "Can't reach the tracker right now, and there's no saved data on this phone yet.";
  }
  return "Something went wrong unlocking the tracker. Check your connection and try again.";
}

async function unlock(passcode, { remember, quiet } = {}) {
  let envelope;
  let fromNetwork = false;
  try {
    const res = await fetch("./data.enc.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("fetch-failed");
    envelope = await res.json();
    fromNetwork = true;
  } catch {
    const cached = localStorage.getItem(DATA_KEY);
    if (!cached) throw new Error("offline-empty");
    const data = JSON.parse(cached);
    render(data);
    showApp();
    return data;
  }

  try {
    const data = await decryptEnvelope(envelope, passcode);
    if (remember) localStorage.setItem(PASS_KEY, passcode);
    localStorage.setItem(DATA_KEY, JSON.stringify(data));
    render(data);
    showApp();
    return data;
  } catch (err) {
    if (quiet) throw err;
    // If the passcode is wrong, don't fall back to stale plaintext.
    if (!fromNetwork) throw err;
    throw Object.assign(new Error("bad-passcode"), { cause: err });
  }
}

async function decryptEnvelope(envelope, passcode) {
  const salt = b64(envelope.salt);
  const iv = b64(envelope.iv);
  const ciphertext = b64(envelope.ciphertext);
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  const text = new TextDecoder().decode(plain);
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.ais)) throw new Error("bad-payload");
  return data;
}

function b64(value) {
  const bin = atob(value);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function render(data) {
  $("updated-at").dateTime = data.updatedAt || "";
  $("updated-at").textContent = formatUpdatedAt(data.updatedAt);

  const notes = $("notes");
  if (data.notes && data.notes.length) {
    notes.hidden = false;
    notes.innerHTML = data.notes.map((n) => `<p>${escapeHtml(n)}</p>`).join("");
  } else {
    notes.hidden = true;
    notes.innerHTML = "";
  }

  $("cards").innerHTML = data.ais.map(cardHtml).join("");
  $("usage-body").innerHTML = data.ais
    .map(
      (ai) => `<tr>
        <td>${escapeHtml(ai.name)}${ai.plan ? `<div class="plan">${escapeHtml(ai.plan)}</div>` : ""}</td>
        <td>${fmtPct(ai.usedPercent)}</td>
        <td>${fmtPct(ai.leftPercent)}</td>
        <td>${ai.resets ? escapeHtml(String(ai.resets)) : "—"}</td>
      </tr>`
    )
    .join("");
}

function cardHtml(ai) {
  const used = ai.usedPercent;
  const level = used == null ? "unknown" : used >= 80 ? "high" : used >= 60 ? "mid" : "";
  const width = used == null ? 0 : Math.max(0, Math.min(100, used));
  return `<article class="card">
    <div class="card-head">
      <h3>${escapeHtml(ai.name)}</h3>
      <span class="plan">${escapeHtml(ai.plan || "")}</span>
    </div>
    <div class="metrics">
      <div class="metric"><span>Used</span><strong>${fmtPct(ai.usedPercent)}</strong></div>
      <div class="metric"><span>Left</span><strong>${fmtPct(ai.leftPercent)}</strong></div>
    </div>
    <div class="bar ${level}"><i style="width:${width}%"></i></div>
    <p class="reset">Resets ${ai.resets ? escapeHtml(String(ai.resets)) : "—"}</p>
    ${ai.note ? `<p class="note">${escapeHtml(ai.note)}</p>` : ""}
  </article>`;
}

function fmtPct(value) {
  if (value == null || Number.isNaN(Number(value))) return "Not shown";
  const n = Number(value);
  return Number.isInteger(n) ? `${n}%` : `${n}%`;
}

function formatUpdatedAt(iso) {
  if (!iso) return "unknown";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "unknown";
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
  return `${formatted} ET`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

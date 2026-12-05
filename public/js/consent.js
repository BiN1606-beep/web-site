// Age, terms and the AI coach question (server: lua/osiris/consent.lua).
//
// 1. "Quick check": people who signed up with Google, or before the age
//    check existed, are asked once for their birth month and year and to
//    accept the terms. It can't be skipped. Under 13 the server removes the
//    account and we say goodbye kindly.
// 2. "Your coach is an AI": before the first thing that sends your words to
//    the AI (Groq), the server answers 403 {ai_consent_required}. We catch
//    that here, for every request to /api/progress-tree, ask once, and on
//    "OK" send the same request again, so no other file needs to know.
// 3. Settings > Privacy and safety: the AI coach can be turned off again.
//
// Loaded as a plain script right after api.js (see the list at the end of
// index.html), before anything talks to the server.

const consentDialog = document.createElement("dialog");
consentDialog.className = "consent-sheet";
consentDialog.setAttribute("aria-labelledby", "consent-title");
document.body.append(consentDialog);

const consentEl = (tag, attributes = {}, ...children) => {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "text") element.textContent = value;
    else if (key === "html") element.innerHTML = value;
    else element.setAttribute(key, value);
  }
  element.append(...children.filter(Boolean));
  return element;
};

const sendConsent = async (body) => {
  const response = await consentFetch("/api/auth/consent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  return { ok: response.ok, result };
};

// ---- 1. Age and terms ----

const CONSENT_MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

// Month and year pickers (login.html has the same two for sign-up).
const birthPickers = () => {
  const month = consentEl("select", { id: "consent-month", "aria-label": "Month you were born", required: "" },
    consentEl("option", { value: "", text: "Month" }),
    ...CONSENT_MONTHS.map((name, index) => consentEl("option", { value: String(index + 1), text: name })));
  const thisYear = new Date().getFullYear();
  const years = [];
  for (let year = thisYear; year >= thisYear - 100; year -= 1) years.push(year);
  const year = consentEl("select", { id: "consent-year", "aria-label": "Year you were born", required: "" },
    consentEl("option", { value: "", text: "Year" }),
    ...years.map((value) => consentEl("option", { value: String(value), text: String(value) })));
  return { month, year };
};

const showTooYoung = (message) => {
  const icon = consentEl("div", { class: "consent-icon", "aria-hidden": "true", text: "👋" });
  const title = consentEl("h2", { id: "consent-title", text: "See you soon!" });
  const text = consentEl("p", { text: message || "Osiris is for people aged 13 and up. Come back when you're 13!" });
  const note = consentEl("p", { class: "consent-small", text: "Your account and everything in it has been removed." });
  const leave = consentEl("a", { class: "save-button consent-main", href: "/welcome", text: "OK" });
  consentDialog.replaceChildren(icon, title, text, note, leave);
  if (!consentDialog.open) consentDialog.showModal();
};

const showAgeAndTerms = () => new Promise((resolve) => {
  const icon = consentEl("div", { class: "consent-icon", "aria-hidden": "true", text: "🌱" });
  const title = consentEl("h2", { id: "consent-title", text: "Quick check" });
  const text = consentEl("p", { text: "Osiris is for people aged 13 and up. When were you born?" });
  const { month, year } = birthPickers();
  const pickers = consentEl("div", { class: "consent-birth" }, month, year);
  const box = consentEl("input", { type: "checkbox", id: "consent-terms" });
  const accept = consentEl("label", { class: "consent-check", for: "consent-terms" }, box,
    consentEl("span", { html: 'I accept the <a href="/terms" target="_blank">terms</a> and the <a href="/privacy" target="_blank">privacy policy</a>' }));
  const status = consentEl("p", { class: "consent-status", role: "status" });
  const go = consentEl("button", { class: "save-button consent-main", type: "button", text: "Continue" });
  go.addEventListener("click", async () => {
    if (!month.value || !year.value) { status.textContent = "Pick the month and year you were born."; return; }
    if (!box.checked) { status.textContent = "Tick the box to accept the terms."; return; }
    go.disabled = true;
    status.textContent = "";
    try {
      const { ok, result } = await sendConsent({
        action: "accept", birthYear: Number(year.value), birthMonth: Number(month.value), acceptTerms: true,
      });
      if (result.too_young) { showTooYoung(result.error); return; }
      if (!ok) throw new Error(result.error || "Could not save that. Try again.");
      window.osirisNative?.haptic("success");
      consentDialog.close();
      resolve(true);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      go.disabled = false;
    }
  });
  consentDialog.replaceChildren(icon, title, text, pickers, accept, status, go);
  if (!consentDialog.open) consentDialog.showModal();
});

// This question can't be closed: Escape does nothing.
consentDialog.addEventListener("cancel", (event) => event.preventDefault());

// ---- 2. "Your coach is an AI" ----

let aiConsentQuestion = null;
let aiConsentGiven = null; // from GET /api/auth/consent, for Settings

const askAiConsent = () => {
  if (aiConsentQuestion) return aiConsentQuestion;
  aiConsentQuestion = new Promise((resolve) => {
    const finish = (answer) => {
      aiConsentQuestion = null;
      if (consentDialog.open) consentDialog.close();
      resolve(answer);
    };
    const icon = consentEl("div", { class: "consent-icon consent-ai", "aria-hidden": "true", text: "AI" });
    const title = consentEl("h2", { id: "consent-title", text: "Your coach is an AI" });
    const text = consentEl("p", { text: "To answer you, what you write to the coach and your goal are sent to Groq, an AI service in the US. Your email is never sent." });
    const facts = consentEl("ul", { class: "consent-facts" },
      consentEl("li", { text: "It's not a person, and it can be wrong" }),
      consentEl("li", { text: "It's not medical or mental health advice" }),
      consentEl("li", { text: "You can turn it off in Settings" }));
    const more = consentEl("p", { class: "consent-small", html: 'More in the <a href="/privacy#ai" target="_blank">privacy policy</a>.' });
    const status = consentEl("p", { class: "consent-status", role: "status" });
    const yes = consentEl("button", { class: "save-button consent-main", type: "button", text: "OK, let's go" });
    const no = consentEl("button", { class: "consent-later", type: "button", text: "Not now" });
    yes.addEventListener("click", async () => {
      yes.disabled = true;
      const { ok, result } = await sendConsent({ action: "ai", allow: true }).catch(() => ({ ok: false, result: {} }));
      yes.disabled = false;
      if (!ok) { status.textContent = result.error || "Could not save that. Try again."; return; }
      aiConsentGiven = true;
      refreshAiConsentRow();
      window.osirisNative?.haptic("success");
      finish(true);
    });
    no.addEventListener("click", () => finish(false));
    consentDialog.replaceChildren(icon, title, text, facts, more, status, yes, no);
    consentDialog.showModal();
  });
  return aiConsentQuestion;
};

// Every request goes through here first. Only a 403 with
// ai_consent_required from /api/progress-tree is touched: ask, then send
// the very same request again after "OK".
const consentFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const response = await consentFetch(input, init);
  if (response.status !== 403) return response;
  const url = typeof input === "string" ? input : input?.url || "";
  if (!url.includes("/api/progress-tree")) return response;
  const body = await response.clone().json().catch(() => null);
  if (!body?.ai_consent_required) return response;
  if (!(await askAiConsent())) return response;
  return consentFetch(input, init);
};

// ---- 3. Settings > Privacy and safety ----

const aiConsentState = document.querySelector("#ai-consent-state");
const aiConsentToggle = document.querySelector("#ai-consent-toggle");

function refreshAiConsentRow() {
  if (!aiConsentState || !aiConsentToggle || aiConsentGiven === null) return;
  aiConsentState.textContent = aiConsentGiven
    ? "On: your words to the coach go to Groq (US)"
    : "Off: the coach will ask before it's used";
  aiConsentToggle.textContent = aiConsentGiven ? "Turn off" : "Turn on";
  aiConsentToggle.hidden = false;
}

aiConsentToggle?.addEventListener("click", async () => {
  if (!aiConsentGiven) {
    await askAiConsent();
    return;
  }
  aiConsentToggle.disabled = true;
  const { ok } = await sendConsent({ action: "ai", allow: false }).catch(() => ({ ok: false }));
  aiConsentToggle.disabled = false;
  if (ok) {
    aiConsentGiven = false;
    refreshAiConsentRow();
  }
});

// On load: is anything still to be asked?
consentFetch("/api/auth/consent", { cache: "no-store" })
  .then((response) => (response.ok ? response.json() : null))
  .then((status) => {
    if (!status) return;
    aiConsentGiven = Boolean(status.ai);
    refreshAiConsentRow();
    if (status.needs_age || status.needs_terms) showAgeAndTerms();
  })
  .catch(() => { /* offline: asked next time */ });

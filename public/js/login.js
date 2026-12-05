// The sign-in page (login.html): sign in, create an account, and show
// errors from Google sign-in. Kept in a file because the site only runs
// scripts from files (see lua/security_headers.lua).

const form = document.querySelector("#auth-form");
const email = document.querySelector("#email");
const password = document.querySelector("#password");
const heading = document.querySelector("#heading");
const introText = document.querySelector("#intro-text");
const submit = document.querySelector("#submit");
const rememberMeLabel = document.querySelector("#remember-me-label");
const rememberMe = document.querySelector("#remember-me");
const switchMode = document.querySelector("#switch-mode");
const status = document.querySelector("#status");
const passwordRules = document.querySelector("#password-rules");
const signupExtra = document.querySelector("#signup-extra");
const birthMonth = document.querySelector("#birth-month");
const birthYear = document.querySelector("#birth-year");
const acceptTerms = document.querySelector("#accept-terms");
const termsCheck = acceptTerms.closest(".terms-check");
let isSignup = false;

// Birth month and year for the age check (Osiris is for 13 and up; the
// server checks again in lua/osiris/consent.lua).
["January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December"].forEach((name, index) => {
  birthMonth.append(new Option(name, String(index + 1)));
});
for (let year = new Date().getFullYear(); year >= new Date().getFullYear() - 100; year -= 1) {
  birthYear.append(new Option(String(year), String(year)));
}

// The rules for a new password. The server checks the same ones
// (valid_password in lua/osiris/accounts.lua); old passwords made under
// other rules still work for signing in.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 50;
const PASSWORD_MAX_BYTES = 72; // bcrypt ignores anything after 72 bytes

// Ticks each rule in the checklist on or off and returns true when all are met.
const checkPassword = () => {
  const value = password.value;
  const characters = [...value].length; // counts an emoji as one character
  const bytes = new TextEncoder().encode(value).length;
  const states = {
    length: characters > PASSWORD_MAX ? "broken" : characters >= PASSWORD_MIN ? "met" : "",
    number: /[0-9]/.test(value) ? "met" : "",
    bytes: bytes > PASSWORD_MAX_BYTES ? "broken" : "met",
  };
  for (const item of passwordRules.querySelectorAll("li")) {
    const state = states[item.dataset.rule];
    item.classList.toggle("met", state === "met");
    item.classList.toggle("broken", state === "broken");
  }
  // The emoji rule only shows up when it is broken, which is rare.
  passwordRules.querySelector('[data-rule="bytes"]').hidden = states.bytes !== "broken";
  return Object.values(states).every((state) => state === "met");
};

password.addEventListener("input", () => {
  passwordRules.classList.remove("nudge");
  if (isSignup) checkPassword();
});

// The eye button in the password box: tap to see what you typed, tap again
// to hide it. Keeps the cursor where it was so typing carries on.
const showPassword = document.querySelector("#show-password");
const setPasswordShown = (shown) => {
  password.type = shown ? "text" : "password";
  showPassword.setAttribute("aria-pressed", String(shown));
  showPassword.setAttribute("aria-label", shown ? "Hide password" : "Show password");
};
// Don't steal focus from the box (phones would close the keyboard).
showPassword.addEventListener("pointerdown", (event) => event.preventDefault());
showPassword.addEventListener("click", () => {
  const start = password.selectionStart;
  const end = password.selectionEnd;
  setPasswordShown(password.type === "password");
  if (document.activeElement === password && start !== null) {
    password.setSelectionRange(start, end);
  }
  window.osirisNative?.haptic("tap");
});

const updateMode = () => {
  heading.textContent = isSignup ? "Create your account" : "Sign in";
  introText.textContent = isSignup ? "Free to start. Your first goal takes two minutes." : "Sign in to continue to Osiris.";
  submit.textContent = isSignup ? "Create account" : "Sign in";
  switchMode.textContent = isSignup ? "Already have an account? Sign in" : "Create an account";
  password.autocomplete = isSignup ? "new-password" : "current-password";
  passwordRules.hidden = !isSignup;
  passwordRules.classList.remove("nudge");
  if (isSignup) checkPassword();
  rememberMeLabel.hidden = isSignup;
  signupExtra.hidden = !isSignup;
  for (const field of [birthMonth, birthYear]) field.required = isSignup;
  status.textContent = "";
};

switchMode.addEventListener("click", () => {
  isSignup = !isSignup;
  updateMode();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isSignup && !checkPassword()) {
    // Restart the shake even if it just played.
    passwordRules.classList.remove("nudge");
    void passwordRules.offsetWidth;
    passwordRules.classList.add("nudge");
    status.textContent = "";
    password.focus();
    return;
  }
  if (isSignup && (!birthMonth.value || !birthYear.value)) {
    status.textContent = "Pick the month and year you were born.";
    birthMonth.focus();
    return;
  }
  if (isSignup && !acceptTerms.checked) {
    termsCheck.classList.remove("nudge");
    void termsCheck.offsetWidth;
    termsCheck.classList.add("nudge");
    status.textContent = "Tick the box to accept the terms and privacy policy.";
    return;
  }
  submit.disabled = true;
  status.textContent = isSignup ? "Creating your account..." : "Signing in...";
  try {
    const response = await fetch(isSignup ? "/api/auth/signup" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: email.value,
        password: password.value,
        ...(isSignup
          ? { birthYear: Number(birthYear.value), birthMonth: Number(birthMonth.value), acceptTerms: acceptTerms.checked }
          : { rememberMe: rememberMe.checked }),
      }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || (response.status === 429
        ? "Too many attempts. Please wait a minute and try again."
        : "Authentication failed."));
    }
    // Hide it again so password managers see a normal password box.
    setPasswordShown(false);
    window.location.replace("/");
  } catch (error) {
    status.textContent = error.message || "Authentication failed.";
  } finally {
    submit.disabled = false;
  }
});

const params = new URLSearchParams(window.location.search);
// "Start for free" on the welcome page links to /login?mode=signup, so new
// people land on "Create your account" instead of a sign-in form that
// would tell them their (new) password is wrong.
if (params.get("mode") === "signup") {
  isSignup = true;
  updateMode();
}
if (params.get("error") === "google-config") {
  status.textContent = "Google sign-in is not configured yet. Set up HTTPS for this site and configure its Google OAuth credentials.";
} else if (params.get("error") === "google") {
  status.textContent = "Google sign-in failed. Try again or use your email.";
}

fetch("/api/auth/me", { cache: "no-store" })
  .then(async (response) => {
    if (response.ok) window.location.replace("/");
    else if (response.status !== 401) throw new Error("Could not check your sign-in status.");
  })
  .catch((error) => {
    status.textContent = error.message;
  });

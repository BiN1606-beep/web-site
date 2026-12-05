// Proof that a step was really done, so tapping tasks off isn't enough.
//
// Everyone picks the way that suits them in Settings > "Proof it's done";
// it is saved on the account and checked by the server
// (lua/osiris/step_proof.lua), so the choice follows you to every device:
//
//   coach  write one line about what you did; the AI coach checks it
//   timer  the step's time has to pass after you press Start
//   hold   hold a button for a few seconds: "I really did it"
//   photo  snap a photo of what you did
//
// This file has the Settings picker and the pieces the lesson
// (js/lesson.js) uses: the hold button and shrinking a photo.

const proofGrid = document.querySelector("#proof-grid");
const proofStatus = document.querySelector("#proof-status");

// Small line icons, drawn like the rest of the site's icons.
const PROOF_ICONS = {
  coach: '<path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  timer: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9.5M9.5 3h5M18 6.5l1.5-1.5"/>',
  hold: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  photo: '<path d="M4 8h3.5L9 6h6l1.5 2H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
};

const PROOF_MODES = [
  { id: "coach", name: "Tell the coach", hint: "Write what you did" },
  { id: "timer", name: "Timer", hint: "Wait the step's time" },
  { id: "hold", name: "Hold", hint: "Hold to promise" },
  { id: "photo", name: "Photo", hint: "Snap what you did" },
];

let proofMode = "coach";

const drawProofPicker = () => {
  proofGrid.replaceChildren();
  for (const mode of PROOF_MODES) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "proof-tile";
    tile.dataset.mode = mode.id;
    tile.setAttribute("role", "radio");
    tile.setAttribute("aria-checked", String(mode.id === proofMode));
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = PROOF_ICONS[mode.id];
    const name = document.createElement("b");
    name.textContent = mode.name;
    const hint = document.createElement("span");
    hint.textContent = mode.hint;
    tile.append(icon, name, hint);
    tile.addEventListener("click", () => chooseProofMode(mode.id));
    proofGrid.append(tile);
  }
};

// Called with GET /api/progress-tree's proof_mode (goals.js).
const useSavedProofMode = (mode) => {
  if (PROOF_MODES.some((item) => item.id === mode)) proofMode = mode;
  drawProofPicker();
};

const chooseProofMode = async (mode) => {
  if (mode === proofMode) return;
  const before = proofMode;
  proofMode = mode;
  drawProofPicker();
  window.osirisNative?.haptic("tap");
  proofStatus.textContent = "";
  try {
    const response = await fetch("/api/progress-tree", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "proof_mode", mode }),
    });
    const result = await readApiResponse(response, "Proof setting");
    if (!response.ok) throw new Error(result.error || "Could not save your choice.");
    proofStatus.textContent = "Saved";
  } catch (error) {
    proofMode = before;
    drawProofPicker();
    proofStatus.textContent = error.message;
  }
};

drawProofPicker();

// A big round button you press and hold; a ring fills up while you hold
// and onDone runs when it is full. Letting go early empties it again.
const HOLD_MS = 2200;
const buildHoldButton = (onDone) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "proof-hold";
  button.style.setProperty("--hold", "0");
  const label = document.createElement("span");
  label.textContent = "Hold";
  button.append(label);
  button.setAttribute("aria-label", "Press and hold to confirm you really did it");
  let startedAt = 0;
  let frame = 0;
  let done = false;
  const tick = () => {
    const share = Math.min(1, (performance.now() - startedAt) / HOLD_MS);
    button.style.setProperty("--hold", String(share));
    if (share >= 1) {
      done = true;
      button.classList.remove("is-holding");
      button.classList.add("is-done");
      label.textContent = "Done!";
      window.osirisNative?.haptic("success");
      onDone();
      return;
    }
    frame = requestAnimationFrame(tick);
  };
  const start = (event) => {
    if (done || button.disabled || startedAt) return;
    event.preventDefault();
    startedAt = performance.now();
    button.classList.add("is-holding");
    label.textContent = "Keep holding...";
    window.osirisNative?.haptic("tap");
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (done || !startedAt) return;
    cancelAnimationFrame(frame);
    startedAt = 0;
    button.classList.remove("is-holding");
    button.style.setProperty("--hold", "0");
    label.textContent = "Hold";
  };
  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointerleave", stop);
  button.addEventListener("pointercancel", stop);
  // Keyboard: hold Space or Enter.
  button.addEventListener("keydown", (event) => {
    if ((event.key === " " || event.key === "Enter") && !event.repeat) start(event);
  });
  button.addEventListener("keyup", (event) => {
    if (event.key === " " || event.key === "Enter") stop();
  });
  button.addEventListener("contextmenu", (event) => event.preventDefault());
  // After a failed save the lesson can make it holdable again.
  button.osirisReset = () => {
    done = false;
    startedAt = 0;
    button.classList.remove("is-done");
    button.style.setProperty("--hold", "0");
    label.textContent = "Hold";
  };
  return button;
};

// Shrinks a photo to at most 480 px on its long side as a JPEG data: URL,
// small enough for the server to keep (at most ~70 KB).
const shrinkProofPhoto = (file) => new Promise((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    let quality = 0.72;
    let data = canvas.toDataURL("image/jpeg", quality);
    while (data.length > 95000 && quality > 0.3) {
      quality -= 0.1;
      data = canvas.toDataURL("image/jpeg", quality);
    }
    if (data.length > 95000 || !data.startsWith("data:image/jpeg")) {
      reject(new Error("That photo didn't work. Try another one."));
      return;
    }
    resolve(data);
  };
  image.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error("That file isn't a photo the browser can read."));
  };
  image.src = url;
});

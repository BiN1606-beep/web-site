// Drag a bottom sheet down to close it, like the sheets in phone apps.
//
//   makeSheetDraggable(sheet, { close, canDrag, flyOut })
//
// - The sheet follows the finger while you pull it down.
// - Let go past about a third of its height, or flick it down fast, and it
//   closes. Let go earlier and it springs back up.
// - Pulling up stretches it a little and springs back (a rubber band).
// - It never fights scrolling: a pull only starts at the top of the sheet's
//   own scroll (or on the handle at its top edge). Sliders, text fields and
//   sideways swipes are left alone.
//
// close()   closes the sheet. Return false to refuse (it springs back).
// canDrag() says if the sheet is a bottom sheet right now (e.g. on phones).
// flyOut    true when close() hides the sheet at once: the sheet then slides
//           off screen first. Without it, close() runs its own slide-away
//           animation (like the "sheet-down" one in css/phone.css), which
//           starts from where the finger left the sheet.
//
// Touch only: on a computer, sheets close with the ✕ button or Escape.
// The movement uses the CSS `translate` property, so it adds to the sheets'
// own open and close animations (which use `transform`) instead of fighting
// them. Loaded as a plain script; shares its top-level names with the
// other files on the page.

const makeSheetDraggable = (sheet, { close, canDrag = () => true, flyOut = false }) => {
  const HANDLE_ZONE = 34; // px at the top of the sheet that always drags
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let drag = null;
  let pastThreshold = false;

  const setPull = (offset) => {
    sheet.style.translate = offset ? `0 ${offset}px` : "";
    const pull = Math.max(0, Math.min(1, offset / (sheet.offsetHeight || 1)));
    if (pull) sheet.style.setProperty("--sheet-pull", pull.toFixed(3));
    else sheet.style.removeProperty("--sheet-pull");
  };

  const reset = () => {
    sheet.style.transition = "";
    sheet.classList.remove("is-sheet-dragging");
    setPull(0);
  };

  // Is the finger on something that scrolls and isn't at its top yet?
  const insideScrolled = (target) => {
    for (let element = target; element; element = element.parentElement) {
      if (element.scrollTop > 0 && /auto|scroll/.test(getComputedStyle(element).overflowY)) return true;
      if (element === sheet) break;
    }
    return false;
  };

  const springBack = () => {
    sheet.style.transition = reduceMotion.matches
      ? "translate 120ms ease-out"
      : "translate 420ms cubic-bezier(0.25, 1.45, 0.45, 1)";
    setPull(0);
    sheet.addEventListener("transitionend", reset, { once: true });
    setTimeout(reset, 500);
  };

  const finish = (offset) => {
    if (flyOut) {
      sheet.style.transition = "translate 200ms cubic-bezier(0.4, 0, 1, 1)";
      sheet.style.translate = `0 calc(100% + ${Math.max(offset, 0)}px + 2rem)`;
      setTimeout(() => {
        if (close() === false) springBack();
        else reset();
      }, 190);
      return;
    }
    // close() starts its own slide-away from where the sheet is now; put
    // the sheet back in place once it has really closed.
    if (close() === false) {
      springBack();
      return;
    }
    sheet.addEventListener("close", reset, { once: true });
    setTimeout(reset, 800);
  };

  sheet.addEventListener("touchstart", (event) => {
    drag = null;
    if (event.touches.length !== 1 || !canDrag() || sheet.classList.contains("is-closing")) return;
    const target = event.target;
    if (target.closest?.("input, textarea, select, [contenteditable='true'], .no-sheet-drag")) return;
    const touch = event.touches[0];
    const box = sheet.getBoundingClientRect();
    if (touch.clientY < box.top) return; // a tap on the dimmed backdrop
    drag = {
      startX: touch.clientX,
      startY: touch.clientY,
      // At the top of its scroll (or on the handle), a pull down moves the
      // whole sheet; otherwise it scrolls the sheet back up as usual.
      canPull: touch.clientY - box.top < HANDLE_ZONE || !insideScrolled(target),
      dragging: false,
      offset: 0,
      samples: [],
    };
  }, { passive: true });

  sheet.addEventListener("touchmove", (event) => {
    if (!drag) return;
    const touch = event.touches[0];
    const dx = touch.clientX - drag.startX;
    const dy = touch.clientY - drag.startY;

    if (!drag.dragging) {
      const pullingDown = drag.canPull && dy > 0 && dy >= Math.abs(dx);
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
        // Too small to tell yet, but don't let the browser start a scroll
        // (or Safari's bounce) that would take over the touch.
        if (pullingDown) event.preventDefault();
        return;
      }
      // Only a downward pull starts a drag; anything else is a normal
      // scroll or swipe, and this touch is left alone from here on.
      if (!pullingDown) {
        drag = null;
        return;
      }
      drag.dragging = true;
      drag.startY = touch.clientY; // start from 0, no jump
      pastThreshold = false;
      sheet.style.transition = "none";
      sheet.classList.add("is-sheet-dragging");
    }

    event.preventDefault(); // keep the page and the sheet from scrolling
    const raw = touch.clientY - drag.startY;
    // Upwards it only stretches a little, like a rubber band.
    drag.offset = raw >= 0 ? raw : -18 * Math.log1p(-raw / 18);
    setPull(drag.offset);

    const now = performance.now();
    drag.samples.push({ y: touch.clientY, time: now });
    while (drag.samples.length > 2 && now - drag.samples[0].time > 90) drag.samples.shift();

    // A tiny buzz (in the phone app) when letting go would close it.
    const past = drag.offset > closeDistance();
    if (past !== pastThreshold) {
      pastThreshold = past;
      if (past) window.osirisNative?.haptic("tap");
    }
  }, { passive: false });

  const closeDistance = () => Math.min(170, sheet.offsetHeight * 0.33);

  const release = (event) => {
    if (!drag?.dragging) {
      drag = null;
      return;
    }
    const { offset, samples } = drag;
    drag = null;
    sheet.classList.remove("is-sheet-dragging");
    if (event.type === "touchcancel") {
      springBack();
      return;
    }
    const first = samples[0];
    const last = samples[samples.length - 1];
    const speed = first && last && last.time > first.time ? (last.y - first.y) / (last.time - first.time) : 0;
    const flicked = speed > 0.5 && offset > 24; // px per ms, downwards
    if (offset > closeDistance() || flicked) finish(offset);
    else springBack();
  };
  sheet.addEventListener("touchend", release);
  sheet.addEventListener("touchcancel", release);

  // A sheet that closes some other way mid-drag starts fresh next time.
  sheet.addEventListener("close", () => {
    drag = null;
  });
};

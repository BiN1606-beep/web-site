// Pulsing rings: the ring that grows out of today's step, a milestone or a
// finished goal, in the network (js/network.js) and in shared trees
// (js/shared-tree.js).
//
// The ring is animated with SVG's own <animate> (it grows its radius and
// fades its stroke) instead of a CSS transform. A CSS transform on a shape
// inside an SVG can be handed to the graphics chip, and on some computers
// Chrome then only drew the ring on some frames, so it flickered on and
// off instead of growing smoothly. <animate> is redrawn with the page on
// every frame, so it always shows, and it works the same in every browser.

const PULSE_GROW = 1.9;
const PULSE_START_OPACITY = 0.7;
const pulseReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const pulseAnimate = (circle, attribute) => {
  let animate = circle.querySelector(`animate[attributeName="${attribute}"]`);
  if (!animate) {
    animate = document.createElementNS("http://www.w3.org/2000/svg", "animate");
    animate.setAttribute("attributeName", attribute);
    animate.setAttribute("repeatCount", "indefinite");
    // The ring grows out during the first 70% (easing out), then rests,
    // invisible, until the next pulse.
    animate.setAttribute("keyTimes", "0;0.7;1");
    animate.setAttribute("calcMode", "spline");
    animate.setAttribute("keySplines", "0 0 0.58 1;0 0 1 1");
    circle.append(animate);
  }
  return animate;
};

const setAttributeIfChanged = (element, name, value) => {
  const text = String(value);
  if (element.getAttribute(name) !== text) element.setAttribute(name, text);
};

// Makes `circle` a pulsing ring around a dot of `radius`. Safe to call on
// every redraw: it only touches the animation when something changed, so
// a running pulse doesn't jump back to the start.
const setPulseRing = (circle, radius, seconds = 3.2) => {
  setAttributeIfChanged(circle, "r", radius);
  if (pulseReducedMotion.matches) {
    // No movement: a quiet, still ring a little outside the dot.
    circle.querySelectorAll("animate").forEach((animate) => animate.remove());
    setAttributeIfChanged(circle, "r", radius * 1.3);
    setAttributeIfChanged(circle, "stroke-opacity", 0.35);
    return;
  }
  setAttributeIfChanged(circle, "stroke-opacity", 0);
  const grow = pulseAnimate(circle, "r");
  const fade = pulseAnimate(circle, "stroke-opacity");
  setAttributeIfChanged(grow, "values", `${radius};${radius * PULSE_GROW};${radius * PULSE_GROW}`);
  setAttributeIfChanged(fade, "values", `${PULSE_START_OPACITY};0;0`);
  setAttributeIfChanged(grow, "dur", `${seconds}s`);
  setAttributeIfChanged(fade, "dur", `${seconds}s`);
};

// Pauses or resumes every pulse in one SVG (the network pauses them while
// you drag it, while it is scrolled away and while a panel covers it, so
// phones don't redraw something nobody is looking at).
const setPulsesPaused = (svg, paused) => {
  if (!svg || typeof svg.pauseAnimations !== "function") return;
  if (paused === svg.animationsPaused()) return;
  if (paused) svg.pauseAnimations();
  else svg.unpauseAnimations();
};

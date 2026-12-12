// The "What's inside" scenes on the welcome page (welcome.html).
//
// Each scene slides in the first time it scrolls into view ("is-in"), and
// its little picture only plays while it is on screen ("is-live"), so the
// phone isn't busy animating things nobody can see.
(() => {
  const scenes = document.querySelectorAll("[data-reveal]");
  if (!scenes.length || !("IntersectionObserver" in window)) {
    // Old browser: just show everything, still.
    scenes.forEach((scene) => scene.classList.add("is-in"));
    return;
  }

  // Only hide the scenes once we know this script can show them again.
  document.documentElement.classList.add("has-reveal");

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) entry.target.classList.add("is-in");
        entry.target.classList.toggle("is-live", entry.isIntersecting);
      });
    },
    { threshold: 0.25 }
  );
  scenes.forEach((scene) => observer.observe(scene));

  // "See what's inside" scrolls smoothly instead of jumping.
  const hint = document.querySelector(".more-hint");
  const target = document.querySelector("#more-title");
  if (hint && target) {
    hint.addEventListener("click", (event) => {
      event.preventDefault();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
  }
})();

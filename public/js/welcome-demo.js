// The growing network on the welcome page (welcome.html).

// A small hand-placed network that grows step by step, like the real
// one does. The real site uses the d3 library; this page stays light.
(() => {
  const svg = document.querySelector("#demo");
  const ns = "http://www.w3.org/2000/svg";
  const css = (name) => `var(--${name})`;
  // [id, x, y, radius, color, grows from]
  const nodes = [
    ["g1", 150, 170, 16, "leaf", null],
    ["a1", 120, 120, 6, "leaf", "g1"],
    ["a2", 95, 160, 6, "leaf", "a1"],
    ["a3", 92, 205, 6, "leaf", "a2"],
    ["a4", 118, 240, 6, "leaf", "a3"],
    ["s1", 60, 110, 5, "accent", "a2"],
    ["g2", 265, 245, 16, "learning", null],
    ["b1", 300, 205, 6, "learning", "g2"],
    ["b2", 320, 250, 6, "learning", "b1"],
    ["g3", 270, 110, 14, "mind", null],
    ["b3", 305, 292, 6, "learning", "b2"],
    ["s2", 215, 300, 5, "accent", "b3"],
    ["a5", 160, 270, 6, "leaf", "a4"],
    ["c1", 235, 75, 6, "mind", "g3"],
    ["c2", 310, 80, 6, "mind", "g3"],
    ["s3", 200, 205, 5, "accent", "a5"],
  ];
  const byId = Object.fromEntries(nodes.map((node) => [node[0], node]));
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const links = document.createElementNS(ns, "g");
  const dots = document.createElementNS(ns, "g");
  svg.append(links, dots);

  // Adds one dot (and the line it grows from). Only the new dot
  // animates; the ones already there stay put.
  const addNode = ([id, x, y, r, color, from]) => {
      if (from) {
        const parent = byId[from];
        const line = document.createElementNS(ns, "line");
        line.setAttribute("class", "link");
        line.setAttribute("x1", parent[1]);
        line.setAttribute("y1", parent[2]);
        line.setAttribute("x2", x);
        line.setAttribute("y2", y);
        links.append(line);
      }
      const circle = document.createElementNS(ns, "circle");
      circle.setAttribute("class", "node");
      circle.setAttribute("cx", x);
      circle.setAttribute("cy", y);
      circle.setAttribute("r", r);
      circle.style.fill = id.startsWith("s") ? css("base") : css(color);
      circle.style.stroke = id.startsWith("s") ? css("accent") : "none";
      circle.style.strokeWidth = "2";
      dots.append(circle);
  };

  // Once everything has grown, the skills link to more steps.
  const addSkillLinks = () => {
      for (const [skill, step] of [["s1", "c1"], ["s3", "b1"], ["s2", "a5"]]) {
        const line = document.createElementNS(ns, "line");
        line.setAttribute("class", "link");
        line.setAttribute("stroke-dasharray", "3 4");
        line.setAttribute("x1", byId[skill][1]);
        line.setAttribute("y1", byId[skill][2]);
        line.setAttribute("x2", byId[step][1]);
        line.setAttribute("y2", byId[step][2]);
        links.prepend(line);
      }
  };

  // Names on the three goals, so it reads as "someone's goals" at a glance.
  // [text, x, y, anchor]: placed by hand in the gaps between the dots.
  const labels = [["Run 5 km", 143, 206, "middle"], ["Learn Spanish", 241, 250, "end"], ["Calm mind", 292, 115, "start"]];
  const addLabels = () => {
    for (const [text, x, y, anchor] of labels) {
      const label = document.createElementNS(ns, "text");
      label.setAttribute("class", "demo-label");
      label.setAttribute("x", x);
      label.setAttribute("y", y);
      label.setAttribute("text-anchor", anchor);
      label.textContent = text;
      labelLayer.append(label);
    }
  };
  const labelLayer = document.createElementNS(ns, "g");
  // The pulsing "today" ring sits on the newest dot.
  const today = document.createElementNS(ns, "circle");
  today.setAttribute("class", "demo-today");
  today.setAttribute("r", "11");
  svg.append(labelLayer, today);
  const markToday = ([, x, y]) => {
    today.setAttribute("cx", x);
    today.setAttribute("cy", y);
  };

  // The network shows up already half grown (no empty box on first
  // look), then keeps growing a dot at a time.
  const START = 10;
  const grownAtStart = () => {
    for (const node of nodes.slice(0, START)) addNode(node);
    for (const dot of dots.children) dot.classList.add("is-still");
    for (const line of links.children) line.classList.add("is-still");
    markToday(nodes[START - 1]);
  };

  if (reduced) {
    nodes.forEach(addNode);
    addSkillLinks();
    addLabels();
    markToday(nodes[nodes.length - 1]);
    return;
  }
  grownAtStart();
  addLabels();
  // Grow the rest, pause on the full network, then gently fade back to
  // the half-grown start and grow again.
  const PAUSE_TICKS = 4;
  let tickCount = START;
  const tick = () => {
    if (tickCount < nodes.length) {
      addNode(nodes[tickCount]);
      markToday(nodes[tickCount]);
      if (tickCount === nodes.length - 1) addSkillLinks();
    } else if (tickCount === nodes.length + PAUSE_TICKS) {
      for (const item of [...dots.children, ...links.children]) {
        if (!item.classList.contains("is-still")) item.classList.add("is-fading");
      }
    } else if (tickCount > nodes.length + PAUSE_TICKS) {
      for (const item of svg.querySelectorAll(".is-fading")) item.remove();
      markToday(nodes[START - 1]);
      tickCount = START - 1;
    }
    tickCount += 1;
  };
  setInterval(tick, 900);
})();

// The progress network: the d3 graph of goals, steps and skills, its side-panel details and the timelapse.
//
// Loaded as a plain script (see the list at the end of index.html); all
// these files share one set of top-level names, so the order matters.

// ---- Drawing the progress tree ----
// The tree is an SVG drawn from the data the server sends: titles of
// finished steps, the current step, and how many steps there are in
// total. Titles of future steps are kept secret by the server on
// purpose, so they are drawn as locked, unnamed nodes.

const createSvg = (tag, attributes = {}) => {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
};

// Splits a title into at most two short lines for the SVG labels.
const wrapTreeLabel = (text, maxLength = 26) => {
  const lines = [""];
  for (const word of String(text).split(/\s+/)) {
    const current = lines.at(-1);
    if (current && `${current} ${word}`.length > maxLength) {
      if (lines.length === 2) {
        lines[1] = `${current}…`;
        break;
      }
      lines.push(word);
    } else {
      lines[lines.length - 1] = current ? `${current} ${word}` : word;
    }
  }
  return lines;
};

const drawProgressTree = (tree, sproutIndex = -1) => {
  const completed = Array.isArray(tree.completed) ? tree.completed : [];
  const total = Math.max(Number(tree.total_steps) || 0, completed.length + (tree.current_step ? 1 : 0));
  const doneCount = completed.length;
  const width = 380;
  const gap = 78;
  const height = 130 + total * gap;
  const labelX = 148;
  // Nodes sway left and right a little so the trunk looks grown.
  const nodes = Array.from({ length: total }, (_, index) => ({
    x: index % 2 ? 98 : 62,
    y: height - 70 - index * gap,
  }));
  const ground = { x: 80, y: height - 14 };
  const crown = { x: 80, y: 44 };
  const chain = [ground, ...nodes, crown];
  const curve = (from, to) => `C ${from.x} ${from.y - gap / 2}, ${to.x} ${to.y + gap / 2}, ${to.x} ${to.y}`;
  // The solid trunk reaches the current step (or the goal when finished).
  const reach = tree.finished ? chain.length - 1 : doneCount + 1;
  let grownPath = `M ${ground.x} ${ground.y}`;
  for (let index = 1; index <= reach; index += 1) grownPath += ` ${curve(chain[index - 1], chain[index])}`;
  let futurePath = `M ${chain[reach].x} ${chain[reach].y}`;
  for (let index = reach + 1; index < chain.length; index += 1) futurePath += ` ${curve(chain[index - 1], chain[index])}`;

  treeGrowth.replaceChildren();
  treeGrowth.setAttribute("viewBox", `0 0 ${width} ${height}`);
  treeGrowth.setAttribute("aria-label", `Your progress tree: ${doneCount} of ${total} steps done.`);

  // The goal at the top, drawn like the Osiris sun. It gets brighter
  // as you get closer and fully lights up when you finish.
  const defs = createSvg("defs");
  const gradient = createSvg("linearGradient", { id: "tree-sun", x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient.append(
    createSvg("stop", { offset: 0, "stop-color": "#e8b65a" }),
    createSvg("stop", { offset: 1, "stop-color": "#c98a1b" }),
  );
  defs.append(gradient);
  treeGrowth.append(defs);
  const sun = createSvg("circle", {
    cx: crown.x, cy: crown.y, r: 24, fill: "url(#tree-sun)",
    opacity: tree.finished ? 1 : 0.3 + 0.5 * (doneCount / Math.max(total, 1)),
  });
  treeGrowth.append(sun);
  if (tree.finished) {
    treeGrowth.append(createSvg("circle", {
      class: "tree-pulse", cx: crown.x, cy: crown.y, r: 24, fill: "none", stroke: "#e8b65a", "stroke-width": 2,
    }));
    setPulseRing(treeGrowth.lastElementChild, 24);
  }
  const goalTag = createSvg("text", { class: "tree-node-tag", x: labelX, y: crown.y - 6 });
  goalTag.textContent = tree.finished ? "GOAL REACHED" : "YOUR GOAL";
  treeGrowth.append(goalTag);
  wrapTreeLabel(tree.goal || "Your goal").forEach((line, lineIndex) => {
    const text = createSvg("text", { x: labelX, y: crown.y + 12 + lineIndex * 17, "font-weight": 700 });
    text.textContent = line;
    treeGrowth.append(text);
  });

  treeGrowth.append(
    createSvg("path", { d: futurePath, fill: "none", stroke: "var(--panel-border)", "stroke-width": 3, "stroke-dasharray": "3 7", "stroke-linecap": "round" }),
    createSvg("path", { d: grownPath, fill: "none", stroke: "var(--accent)", "stroke-width": 6, "stroke-linecap": "round" }),
    createSvg("line", { x1: 16, y1: ground.y, x2: width - 16, y2: ground.y, stroke: "var(--panel-border)", "stroke-width": 2, "stroke-linecap": "round" }),
  );
  const startTag = createSvg("text", { class: "tree-node-tag", x: labelX, y: ground.y - 6 });
  startTag.textContent = "START";
  treeGrowth.append(startTag);

  nodes.forEach((point, index) => {
    const isDone = index < doneCount;
    const isCurrent = index === doneCount && Boolean(tree.current_step);
    const group = createSvg("g", { class: isDone ? "is-done" : isCurrent ? "is-current" : "is-locked" });

    // Finished steps grow a small branch with leaves.
    if (isDone) {
      const leaves = createSvg("g", { class: index === sproutIndex ? "tree-sprout" : "" });
      const tipX = point.x - 30;
      const tipY = point.y - 14;
      leaves.append(
        createSvg("path", { d: `M ${point.x} ${point.y} Q ${point.x - 14} ${point.y - 2} ${tipX} ${tipY}`, fill: "none", stroke: "var(--leaf)", "stroke-width": 3, "stroke-linecap": "round" }),
        createSvg("ellipse", { cx: tipX - 6, cy: tipY - 4, rx: 10, ry: 5, fill: "var(--leaf)", transform: `rotate(-30 ${tipX - 6} ${tipY - 4})` }),
        createSvg("ellipse", { cx: tipX + 2, cy: tipY - 10, rx: 9, ry: 4.5, fill: "var(--leaf)", opacity: 0.75, transform: `rotate(-70 ${tipX + 2} ${tipY - 10})` }),
        createSvg("ellipse", { cx: tipX - 4, cy: tipY + 5, rx: 8, ry: 4, fill: "var(--leaf)", opacity: 0.75, transform: `rotate(15 ${tipX - 4} ${tipY + 5})` }),
      );
      group.append(leaves);
    }

    group.append(createSvg("line", { x1: point.x + 16, y1: point.y, x2: labelX - 8, y2: point.y, stroke: "var(--panel-border)", "stroke-dasharray": "2 4" }));
    if (isCurrent) {
      const pulse = createSvg("circle", { class: "tree-pulse", cx: point.x, cy: point.y, r: 14, fill: "none", stroke: "var(--accent)", "stroke-width": 2 });
      setPulseRing(pulse, 14);
      group.append(pulse);
    }
    group.append(createSvg("circle", {
      cx: point.x, cy: point.y, r: 14,
      fill: isDone ? "var(--leaf)" : "var(--base)",
      stroke: isDone ? "var(--leaf)" : isCurrent ? "var(--accent)" : "var(--panel-border)",
      "stroke-width": isCurrent ? 3 : 2,
    }));
    if (isDone) {
      group.append(createSvg("path", { d: `M ${point.x - 5} ${point.y} l 3.5 3.5 l 6.5 -7`, fill: "none", stroke: "var(--base)", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    } else {
      const number = createSvg("text", { class: "tree-node-tag", x: point.x, y: point.y + 4, "text-anchor": "middle", "letter-spacing": 0 });
      number.textContent = String(index + 1);
      group.append(number);
    }

    const title = isDone ? completed[index].title : isCurrent ? tree.current_step.title : "Unlocks later";
    const lines = wrapTreeLabel(title);
    const tag = createSvg("text", { class: "tree-node-tag", x: labelX, y: point.y - (lines.length > 1 ? 14 : 6) });
    tag.textContent = isDone ? "DONE" : isCurrent ? "TODAY" : `STEP ${index + 1}`;
    group.append(tag);
    lines.forEach((line, lineIndex) => {
      const text = createSvg("text", { class: "tree-node-title", x: labelX, y: point.y + (lines.length > 1 ? 4 : 12) + lineIndex * 17 });
      text.textContent = line;
      group.append(text);
    });
    treeGrowth.append(group);
  });
};

// ---- The progress network (the home screen) ----
// Works like Obsidian's graph view. Every goal is a big dot attached to
// its life area (Health, Learning, ...). Steps hang off each goal in a
// chain: finished steps glow in the area's color, today's steps pulse,
// and future steps are faint "locked" dots whose names the server keeps
// secret. Skills the AI tagged on steps become their own dots and link
// every step that trains them, across all goals, so the network grows
// denser the more you finish. Names only show on hover or click.
// Node objects are kept between redraws (in `network.cache`) so the
// layout doesn't jump when something changes; only new dots appear.
// One goal is your "focus": tapping its current step opens today's card.
const netStage = document.querySelector("#net-stage");
const netControls = document.querySelector("#net-controls");
const netLegend = document.querySelector("#net-legend");
const netSkillsButton = document.querySelector("#net-skills");
const netFocusOnlyButton = document.querySelector("#net-focus-only");
const netRecenterButton = document.querySelector("#net-recenter");
const homeGoalPill = document.querySelector("#home-goal-pill");
const homeGoalName = document.querySelector("#home-goal-name");
const homeGoalStep = document.querySelector("#home-goal-step");
const homeGoalRingFill = document.querySelector("#home-goal-ring-fill");
const homePanelClose = document.querySelector("#home-panel-close");

// Marks the network while it is scrolled out of view, so its pulsing
// rings rest instead of redrawing something nobody sees (css/network.css).
new IntersectionObserver(([entry]) => {
  netStage.classList.toggle("is-offscreen", !entry.isIntersecting);
  syncNetworkPulses();
}).observe(netStage);

// The pulsing rings (js/pulse.js) rest while the network is scrolled out
// of view, while you drag or zoom it, and while a panel covers it.
const PULSE_COVERS = "dialog.content-panel[open], dialog.my-stats[open], dialog.lesson[open]";
function syncNetworkPulses() {
  const svg = document.querySelector("#tree-growth");
  setPulsesPaused(svg, netStage.classList.contains("is-offscreen")
    || Boolean(svg?.classList.contains("is-moving"))
    || Boolean(document.querySelector(PULSE_COVERS)));
}
new MutationObserver(syncNetworkPulses).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
const homeApp = document.querySelector(".home-app");
const netStatDone = document.querySelector("#net-stat-done");
const netStatGoals = document.querySelector("#net-stat-goals");
const netStatSkills = document.querySelector("#net-stat-skills");
const netGoalList = document.querySelector("#net-goal-list");
const netTopSkills = document.querySelector("#net-top-skills");
const treeNodeDetails = document.querySelector("#tree-node-details");
const homePanel = document.querySelector("#progress-tree-page");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const AREA_COLORS = {
  Health: "var(--area-health)",
  Learning: "var(--area-learning)",
  Mind: "var(--area-mind)",
  Career: "var(--area-career)",
  Creativity: "var(--area-creativity)",
  Relationships: "var(--area-relationships)",
  Money: "var(--area-money)",
  Other: "var(--area-other)",
};
const areaColor = (area) => AREA_COLORS[area] || AREA_COLORS.Other;
const network = {
  cache: new Map(),
  hasDrawn: false,
  sim: null,
  zoom: null,
  world: null,
  linkLayer: null,
  nodeLayer: null,
  decorLayer: null,
  effectLayer: null,
  nodes: [],
  links: [],
  goals: [],
  hovered: null,
  selected: null,
  // "All skills" button. Off by default: only the tapped step's skills
  // get dots (see revealedSkillKeys), which keeps phones cool.
  showSkills: false,
  focusOnly: false,
  lastTree: null,
  playing: false,
  confirmingDelete: null,
};

// When a finished step was completed, in milliseconds, or null. Steps
// finished before the site started saving dates have none.
const completedTime = (step) => {
  const time = step?.completed_at ? Date.parse(step.completed_at) : NaN;
  return Number.isFinite(time) ? time : null;
};

// Steps finished within this many days glow brightest in the network.
const RECENT_DAYS = 7;

// Is a goal's finished step (by its 0-based index) recent? With a date:
// finished in the last RECENT_DAYS days. Goals from before dates were
// saved fall back to the old rule: their last three steps glow.
const isRecentStep = (goal, index) => {
  const time = completedTime(goal.completed[index]);
  if (time !== null) return Date.now() - time < RECENT_DAYS * 24 * 60 * 60 * 1000;
  const goalHasDates = goal.completed.some((step) => completedTime(step) !== null);
  return !goalHasDates && index >= goal.completed.length - 3;
};

const formatCompletedDate = (time) => new Date(time).toLocaleDateString(undefined, {
  day: "numeric", month: "short", year: "numeric",
});

// Turns the server's answer into a list of goals. Older servers only
// send the active tree, so that becomes a one-goal list.
const goalsFromTree = (tree) => {
  if (Array.isArray(tree.goals) && tree.goals.length) {
    return tree.goals.map((goal) => ({
      ...goal,
      area: goal.area || "Other",
      completed: Array.isArray(goal.completed) ? goal.completed : [],
    }));
  }
  if (!tree.exists) return [];
  return [{
    id: tree.id ?? "focus",
    active: true,
    goal: tree.goal,
    area: tree.area || "Other",
    completed: Array.isArray(tree.completed) ? tree.completed : [],
    current_step: tree.current_step ? { title: tree.current_step.title, skills: tree.current_step.skills } : null,
    total_steps: tree.total_steps,
    finished: tree.finished,
  }];
};

const fitProgressNetwork = (animate = true) => {
  if (!network.zoom) return;
  const stageBox = netStage.getBoundingClientRect();
  // On phones the Customize sheet covers the bottom of the network; fit
  // into the part above it so you can watch your changes.
  const covered = networkStyleSheetHeight();
  const box = { width: stageBox.width, height: stageBox.height - covered };
  if (!box.width || box.height <= 0) return;
  // A shaped network (tree, galaxy, ...) is fitted to where its dots go.
  // "Follow growth" off: while the timelapse plays, keep framing the whole
  // grown network (also when the page resizes, e.g. as the startup ends).
  const holdWhole = network.playing && network.lapseBounds && networkStyle.shape !== "web";
  const shaped = holdWhole ? network.lapseBounds : networkShapeBounds();
  if (shaped && Number.isFinite(shaped.width) && Number.isFinite(shaped.height)) {
    const scale = Math.min(1.3, Math.max(0.3, Math.min(
      (box.width - 48) / Math.max(shaped.width, 1),
      (box.height - 110) / Math.max(shaped.height, 1),
    )));
    const transform = d3.zoomIdentity
      .translate(box.width / 2 - shaped.centerX * scale, box.height / 2 + 10 - shaped.centerY * scale)
      .scale(scale);
    const svg = d3.select(treeGrowth);
    (animate ? svg.transition().duration(600) : svg).call(network.zoom.transform, transform);
    return;
  }
  // The web: fit to where the dots actually are, leaving room for the
  // buttons on top and the goal card at the bottom, so a small first
  // network fills the screen instead of floating in the middle of it.
  const placed = (network.sim?.nodes() || []).filter((node) => Number.isFinite(node.x) && Number.isFinite(node.y));
  const topRoom = 96;
  const bottomRoom = 110;
  const usable = { width: box.width - 48, height: box.height - topRoom - bottomRoom };
  let transform;
  if (placed.length > 1 && usable.width > 0 && usable.height > 0) {
    const xs = placed.map((node) => node.x);
    const ys = placed.map((node) => node.y);
    // Names are written to the right of the dots: keep room for them.
    const left = Math.min(...xs) - 30;
    const right = Math.max(...xs) + 150;
    const top = Math.min(...ys) - 40;
    const bottom = Math.max(...ys) + 40;
    // At most 1.45: from 1.5 the network writes every name (is-zoomed).
    const scale = Math.min(1.45, Math.max(0.35, Math.min(usable.width / (right - left), usable.height / (bottom - top))));
    transform = d3.zoomIdentity
      .translate(box.width / 2 - ((left + right) / 2) * scale, topRoom + usable.height / 2 - ((top + bottom) / 2) * scale)
      .scale(scale);
  } else {
    const shownGoals = network.focusOnly ? 1 : network.goals.length;
    const span = shownGoals > 1 ? 700 : 480;
    const scale = Math.min(1.3, Math.max(0.45, Math.min(box.width, box.height) / span));
    transform = d3.zoomIdentity.translate(box.width / 2, box.height / 2).scale(scale);
  }
  const svg = d3.select(treeGrowth);
  (animate ? svg.transition().duration(600) : svg).call(network.zoom.transform, transform);
};

const setUpProgressNetwork = () => {
  const svg = d3.select(treeGrowth);
  treeGrowth.replaceChildren();
  treeGrowth.removeAttribute("viewBox");
  const defs = svg.append("defs");
  const glow = defs.append("filter").attr("id", "net-glow")
    .attr("x", "-100%").attr("y", "-100%").attr("width", "300%").attr("height", "300%");
  glow.append("feGaussianBlur").attr("stdDeviation", 4).attr("result", "blur");
  const merge = glow.append("feMerge");
  merge.append("feMergeNode").attr("in", "blur");
  merge.append("feMergeNode").attr("in", "SourceGraphic");
  const sun = defs.append("radialGradient").attr("id", "net-sun");
  sun.append("stop").attr("offset", "0%").attr("stop-color", "#e8b65a");
  sun.append("stop").attr("offset", "100%").attr("stop-color", "#c98a1b");

  network.world = svg.append("g");
  // Behind everything: the rings of the orbit shape, the galaxy's core
  // glow and the ground under the tree (js/network-style.js).
  network.decorLayer = network.world.append("g").attr("class", "net-decor");
  network.linkLayer = network.world.append("g");
  network.nodeLayer = network.world.append("g");
  network.effectLayer = network.world.append("g");

  network.zoom = d3.zoom()
    .scaleExtent([0.3, 4])
    .filter((event) => event.type === "wheel" || !event.button)
    // While you drag or zoom, every frame redraws the network, so the
    // pulsing rings pause (css/network.css) to keep it smooth on phones.
    .on("start", () => {
      treeGrowth.classList.add("is-moving");
      syncNetworkPulses();
    })
    .on("end", () => {
      treeGrowth.classList.remove("is-moving");
      syncNetworkPulses();
    })
    .on("zoom", (event) => {
      network.world.attr("transform", event.transform);
      treeGrowth.classList.toggle("is-zoomed", event.transform.k > 1.5);
    });
  svg.call(network.zoom).on("dblclick.zoom", null);
  svg.on("click", () => closeHomeSheets());

  // The forces read your style (js/network-style.js): "Pull" makes the
  // lines stronger, "Spread" pushes dots apart, and a shape gives every
  // dot a place (tx, ty) it is pulled towards. d3 reads these numbers
  // again each time renderNetwork() hands it the nodes and links.
  network.sim = d3.forceSimulation()
    .force("link", d3.forceLink().id((node) => node.id)
      .distance((link) => link.distance * styleSpread())
      .strength((link) => styleLinkStrength(link)))
    .force("charge", d3.forceManyBody().strength((node) => node.charge * styleCharge()).distanceMax(420))
    .force("collide", d3.forceCollide((node) => node.r + 6))
    .force("x", d3.forceX((node) => node.tx ?? 0).strength((node) => styleTargetStrength(node)))
    .force("y", d3.forceY((node) => node.ty ?? 0).strength((node) => styleTargetStrength(node)))
    .alphaDecay(0.03)
    .on("tick", () => {
      network.linkLayer.selectAll("path")
        .attr("d", (link) => networkLinkPath(link));
      network.nodeLayer.selectAll("g.net-node")
        .attr("transform", (node) => `translate(${node.x},${node.y})`);
      // A name goes right, left or under its dot: whichever side has the
      // fewest other dots in the way (an area's big circle, other steps).
      // Goals and today's step always; finished steps too while the
      // network is small enough for this to stay cheap.
      const placed = network.sim.nodes();
      const named = placed.length <= 160
        ? "g.net-node.is-goal text, g.net-node.is-step.is-current text, g.net-node.is-step.is-done text"
        : "g.net-node.is-goal text, g.net-node.is-step.is-current text";
      network.nodeLayer.selectAll(named)
        .each(function placeName(goal) {
          const width = Math.min(String(this.textContent || "").length, 32) * (goal.kind === "goal" ? 7.5 : 6.5);
          const gap = goal.r + 6;
          const sides = [
            { anchor: "start", x: gap, y: 4, box: [gap, -9, gap + width, 9] },
            { anchor: "end", x: -gap, y: 4, box: [-gap - width, -9, -gap, 9] },
            { anchor: "middle", x: 0, y: goal.r + 16, box: [-width / 2, goal.r + 3, width / 2, goal.r + 21] },
          ];
          const crowd = ([left, top, right, bottom]) => placed.reduce((count, other) => {
            if (other === goal || !Number.isFinite(other.x)) return count;
            const dx = other.x - goal.x;
            const dy = other.y - goal.y;
            const r = other.r + 3;
            return count + (dx + r > left && dx - r < right && dy + r > top && dy - r < bottom ? (other.kind === "area" ? 3 : 1) : 0);
          }, 0);
          const best = sides.reduce((pick, side) => (crowd(side.box) < crowd(pick.box) ? side : pick));
          this.setAttribute("text-anchor", best.anchor);
          this.setAttribute("x", best.x);
          this.setAttribute("y", best.y);
        });
    });
  new ResizeObserver(() => fitProgressNetwork(false)).observe(netStage);
};

// Reuses a node object if it already exists, otherwise creates it next
// to the node it grows out of so it "blooms" from there.
const networkNode = (id, properties, growsFrom) => {
  let node = network.cache.get(id);
  if (node) {
    node.isNew = false;
  } else {
    const parent = network.cache.get(growsFrom);
    node = {
      id,
      x: (parent?.x ?? (Math.random() - 0.5) * 200) + (Math.random() - 0.5) * 20,
      y: (parent?.y ?? (Math.random() - 0.5) * 200) + (Math.random() - 0.5) * 20,
      // Only dots that appear after the first drawing get the bloom effect.
      isNew: network.hasDrawn,
    };
    network.cache.set(id, node);
  }
  return Object.assign(node, properties);
};

const highlightProgressNetwork = () => {
  if (!network.nodeLayer) return;
  const focus = network.hovered || network.selected;
  const nodes = network.nodeLayer.selectAll("g.net-node");
  const lines = network.linkLayer.selectAll("path");
  nodes.classed("is-hovered", (node) => node.id === network.hovered)
    .classed("is-selected", (node) => node.id === network.selected);
  if (!focus) {
    nodes.classed("net-dim", false).classed("is-near", false);
    lines.classed("net-dim", false).classed("is-lit", false);
    return;
  }
  const near = new Set([focus]);
  for (const link of network.links) {
    if (link.source.id === focus) near.add(link.target.id);
    if (link.target.id === focus) near.add(link.source.id);
  }
  const touches = (link) => link.source.id === focus || link.target.id === focus;
  nodes.classed("net-dim", (node) => !near.has(node.id)).classed("is-near", (node) => near.has(node.id));
  lines.classed("net-dim", (link) => !touches(link)).classed("is-lit", touches);
};

// Small helpers for building panel content safely: text from the AI
// is always set with textContent, never as HTML.
const createElement = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};

const networkListItem = (label, meta, swatchColor, targetId, filled = false) => {
  const button = createElement("button", "net-item");
  button.type = "button";
  const swatch = createElement("i", "net-swatch");
  swatch.style.borderColor = swatchColor;
  if (filled) swatch.style.background = swatchColor;
  button.append(swatch, createElement("span", "", label));
  if (meta) button.append(createElement("small", "", meta));
  button.addEventListener("click", () => selectNetworkNode(targetId));
  return button;
};

const panelButton = (label, className, onClick) => {
  const button = createElement("button", className, label);
  button.type = "button";
  button.addEventListener("click", onClick);
  return button;
};

// Switches which goal is in focus (shown in the panel), or removes one.
const changeGoal = async (action, goalId, button) => {
  button.disabled = true;
  treeStatus.textContent = action === "focus_goal" ? "Switching your focus..." : "Removing the goal...";
  try {
    network.selected = null;
    // Switching goals closes the chat (it belongs to the previous goal).
    treeAssistantOpen = false;
    treeAssistant.hidden = true;
    await postProgressTree({ action, goalId });
    treeStatus.textContent = action === "focus_goal"
      ? "This goal is now your focus."
      : "The goal was removed from your network.";
  } catch (error) {
    treeStatus.textContent = error.message;
    button.disabled = false;
  }
};

const goalById = (goalId) => network.goals.find((goal) => String(goal.id) === String(goalId));

// The side panel shows details for the selected dot, or the overview
// (focus goal, stats, today's step) when nothing is selected.
const renderNetworkDetails = () => {
  const node = network.selected && network.nodes.find((item) => item.id === network.selected);
  if (!node || node.kind === "seed") {
    network.selected = null;
    homePanel.dataset.mode = "overview";
    treeNodeDetails.hidden = true;
    return;
  }
  // A dot's card replaces the goal sheet, so only one sheet is open.
  setHomePanelOpen(false);
  homePanel.dataset.mode = "node";
  treeNodeDetails.hidden = false;
  treeNodeDetails.replaceChildren();
  treeNodeDetails.classList.remove("is-today");
  const heading = createElement("div");
  treeNodeDetails.append(panelButton("✕ Close", "net-back", () => selectNetworkNode(null)), heading);

  // Today's step of your focus goal: a small card with just the title,
  // how many tasks and how long, and Start. What the step is about is the
  // lesson's first card, so it isn't repeated here.
  if (node.kind === "step" && node.status === "current" && goalById(node.goalId)?.active
      && progressTreeState?.current_step) {
    renderTodayStepCard(heading);
    return;
  }

  if (node.kind === "area") {
    heading.append(createElement("span", "tree-step-label", "Life area"), createElement("h2", "", node.label));
    const list = createElement("div", "net-list");
    for (const goal of network.goals.filter((item) => item.area === node.label)) {
      list.append(networkListItem(goal.goal, `${goal.completed.length}/${goal.total_steps}`,
        areaColor(goal.area), `goal:${goal.id}`, true));
    }
    treeNodeDetails.append(list);
    return;
  }

  if (node.kind === "goal") {
    const goal = goalById(node.goalId);
    heading.append(
      createElement("span", "tree-step-label", `${goal.finished ? "Goal reached" : "Goal"} · ${goal.area}`),
      createElement("h2", "", goal.goal),
    );
    treeNodeDetails.append(createElement("p", "",
      `${goal.completed.length} of ${goal.total_steps} steps done.${goal.finished ? " This goal is now a permanent star in your network." : ""}`));
    const parent = goal.grows_from != null ? goalById(goal.grows_from) : null;
    if (parent) {
      treeNodeDetails.append(createElement("p", "", `It sprouted from the end of "${parent.goal}".`));
    }
    const actions = createElement("div", "tree-actions");
    if (goal.active) {
      treeNodeDetails.append(createElement("p", "", "This is your focus goal: its current step is shown in the panel."));
    } else if (typeof goal.id === "number") {
      actions.append(panelButton("Focus on this goal", "save-button", (event) => changeGoal("focus_goal", goal.id, event.currentTarget)));
    }
    if (typeof goal.id === "number") {
      // Removing is permanent, so it takes two clicks.
      const confirming = network.confirmingDelete === goal.id;
      actions.append(panelButton(confirming ? "Click again to remove it for good" : "Remove goal",
        "profile-secondary-button", (event) => {
          if (network.confirmingDelete !== goal.id) {
            network.confirmingDelete = goal.id;
            renderNetworkDetails();
            return;
          }
          network.confirmingDelete = null;
          changeGoal("delete_goal", goal.id, event.currentTarget);
        }));
    }
    treeNodeDetails.append(actions);
    return;
  }

  if (node.kind === "skill") {
    const steps = node.stepIds.map((id) => network.nodes.find((item) => item.id === id)).filter(Boolean);
    const done = steps.filter((step) => step.status === "done");
    const goalCount = new Set(done.map((step) => step.goalId)).size;
    heading.append(createElement("span", "tree-step-label", "Skill"), createElement("h2", "", node.label));
    treeNodeDetails.append(createElement("p", "",
      `Practiced in ${done.length} finished ${done.length === 1 ? "step" : "steps"} across ${goalCount} ${goalCount === 1 ? "goal" : "goals"}. The dot grows each time a step trains it.`));
    const list = createElement("div", "net-list");
    for (const step of steps) {
      list.append(networkListItem(step.label, step.status === "done" ? "done" : "today",
        areaColor(goalById(step.goalId)?.area), step.id, step.status === "done"));
    }
    treeNodeDetails.append(list);
    return;
  }

  // A step.
  const goal = goalById(node.goalId);
  const position = `Step ${node.stepIndex + 1} of ${goal.total_steps}`;
  const goalChip = panelButton(goal.goal, "net-chip", () => selectNetworkNode(`goal:${goal.id}`));
  if (node.status === "locked") {
    heading.append(createElement("span", "tree-step-label", position), createElement("h2", "", "Locked step"));
    treeNodeDetails.append(createElement("p", "", `This step appears when you finish step ${node.stepIndex}.`), goalChip);
    return;
  }
  if (node.status === "current") {
    heading.append(createElement("span", "tree-step-label", `${position} · today`), createElement("h2", "", node.label));
    treeNodeDetails.append(goalChip, createElement("p", "",
      "Focus on this goal to see the whole step and complete it."));
    if (typeof goal.id === "number") {
      treeNodeDetails.append(panelButton("Focus on this goal", "save-button", (event) => changeGoal("focus_goal", goal.id, event.currentTarget)));
    }
    return;
  }
  heading.append(createElement("span", "tree-step-label", node.milestone ? `${position} · goal reached` : `${position} · done`), createElement("h2", "", node.label));
  treeNodeDetails.append(goalChip);
  if (node.milestone) {
    treeNodeDetails.append(createElement("p", "", "The step that finished this goal. This is where your next journey began."));
  }
  if (node.completedAt !== null) {
    treeNodeDetails.append(createElement("p", "", `Completed on ${formatCompletedDate(node.completedAt)}.`));
  }
  if (node.proof || node.hasPhoto) {
    treeNodeDetails.append(createElement("span", "tree-step-label", "What you did"));
  }
  if (node.proof) treeNodeDetails.append(createElement("blockquote", "net-proof", node.proof));
  if (node.hasPhoto) {
    // Proof photos are fetched one at a time, only when you look at them.
    const photo = createElement("img", "net-proof-photo");
    photo.alt = "Your photo from this step";
    treeNodeDetails.append(photo);
    fetch(`/api/progress-tree?action=step_photo&goal=${encodeURIComponent(goal.id)}&step=${node.stepIndex}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (result?.photo?.startsWith("data:image/jpeg")) photo.src = result.photo;
        else photo.remove();
      })
      .catch(() => photo.remove());
  }
  if (node.skills.length) {
    const chips = createElement("div", "net-chips");
    for (const skill of node.skills) {
      chips.append(panelButton(skill, "net-chip", () => selectNetworkNode(skillKey(skill))));
    }
    treeNodeDetails.append(createElement("span", "tree-step-label", "Skills it built"), chips);
  }
};

const skillKey = (skill) => `skill:${skill.trim().toLowerCase()}`;

// Which skill dots to draw when "All skills" is off. Every skill dot is
// one more body in the physics and one more thing to paint, and a big
// network has dozens, so they only appear for what you tapped: a step
// shows the skills it trains, a skill (from a chip or the panel list)
// shows itself with lines to all its steps. Nothing tapped, no skills.
const revealedSkillKeys = (selected = network.selected) => {
  if (!selected) return new Set();
  if (selected.startsWith("skill:")) return new Set([selected]);
  const node = network.cache.get(selected);
  return new Set(node?.kind === "step" ? node.skills.map(skillKey) : []);
};

const sameKeys = (first, second) => first.size === second.size && [...first].every((key) => second.has(key));

// Skill dots have no place of their own in a shape, so the shape's pull
// (towards 0,0, the tree's core) used to drag them far from their steps.
// Instead each one gets a spot right next to what it belongs to: fanned
// out in a small ring around the tapped step, or, for a skill shown on
// its own, in the middle of the steps that trained it.
const anchorSkillDots = (nodes, tappedStep) => {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const spotOf = (node) => ({ x: node.tx ?? node.x ?? 0, y: node.ty ?? node.y ?? 0 });
  const skills = nodes.filter((node) => node.kind === "skill");
  const around = tappedStep && byId.get(tappedStep);
  const fanned = around ? skills.filter((skill) => skill.stepIds.includes(tappedStep)) : [];
  const radius = 44 * styleSpread();
  fanned.forEach((skill, order) => {
    const center = spotOf(around);
    // Fan out on the left: the step's name is written to its right.
    const spreadAngle = Math.min(Math.PI * 1.2, 0.9 * Math.max(fanned.length - 1, 0));
    const angle = Math.PI - spreadAngle / 2 + (fanned.length > 1 ? order * (spreadAngle / (fanned.length - 1)) : 0);
    skill.tx = center.x + Math.cos(angle) * radius;
    skill.ty = center.y + Math.sin(angle) * radius;
  });
  for (const skill of skills) {
    if (fanned.includes(skill)) continue;
    const steps = skill.stepIds.map((id) => byId.get(id)).filter(Boolean);
    if (!steps.length) continue;
    const spots = steps.map(spotOf);
    skill.tx = spots.reduce((sum, spot) => sum + spot.x, 0) / spots.length + 24;
    skill.ty = spots.reduce((sum, spot) => sum + spot.y, 0) / spots.length - 24;
  }
};

const selectNetworkNode = (id) => {
  if (id !== network.selected) network.confirmingDelete = null;
  const skillsChange = !network.showSkills && !network.playing
    && !sameKeys(revealedSkillKeys(network.selected), revealedSkillKeys(id));
  network.selected = id;
  if (skillsChange) {
    // Only a few dots come and go, so nudge the physics gently instead of
    // shaking the whole network (renderNetwork also redraws the panel).
    renderNetwork(network.goals, null, { alpha: 0.18 });
    return;
  }
  highlightProgressNetwork();
  renderNetworkDetails();
};

// Builds the dots and lines for a list of goals and updates the graph.
// `sproutId` is a step that was just completed (it gets a flash), or a
// list of them (the timelapse grows several paths at once).
// `alpha` (optional) is how hard the physics shakes after the change.
const renderNetwork = (goals = network.goals, sproutId = null, { alpha = null } = {}) => {
  if (!network.sim) setUpProgressNetwork();
  const firstDraw = !network.hasDrawn;
  const shown = network.focusOnly ? goals.filter((goal) => goal.active).slice(0, 1) : goals;
  const nodes = [];
  const links = [];
  const skillUses = new Map();

  if (shown.length === 0 && !network.playing) {
    nodes.push(networkNode("seed", { kind: "seed", label: "Your first goal will grow here", r: 12, charge: -200 }));
  }
  // A goal made with "Keep evolving" grows from the last step of the goal it
  // came from (the gold milestone) instead of from a life-area hub. In a
  // new area it keeps its own color, so it reads as a new branch.
  const shownById = new Map(shown.map((goal) => [goal.id, goal]));
  const sproutParent = (goal) => {
    const parent = goal.grows_from != null ? shownById.get(goal.grows_from) : null;
    return parent && parent.id !== goal.id ? parent : null;
  };
  const lastStepId = (goal) => {
    const grown = goal.completed.length + (goal.current_step ? 1 : 0);
    const total = goal.replaying ? grown : Math.max(Number(goal.total_steps) || 0, grown);
    return total > 0 ? `goal:${goal.id}:step:${total - 1}` : `goal:${goal.id}`;
  };
  const areas = [...new Set(shown.filter((goal) => !sproutParent(goal)).map((goal) => goal.area))];
  if (!network.focusOnly) {
    for (const area of areas) {
      nodes.push(networkNode(`area:${area}`, {
        kind: "area", label: area, color: areaColor(area), r: 22, charge: -600,
      }));
    }
  }
  for (const goal of shown) {
    const color = areaColor(goal.area);
    const goalId = `goal:${goal.id}`;
    nodes.push(networkNode(goalId, {
      kind: "goal",
      goalId: goal.id,
      label: goal.goal,
      areaId: `area:${goal.area}`,
      color,
      active: goal.active,
      finished: goal.finished,
      r: goal.finished ? 20 : 15,
      charge: -350,
      sprouted: Boolean(sproutParent(goal)),
    }, sproutParent(goal) ? lastStepId(sproutParent(goal)) : `area:${goal.area}`));
    if (sproutParent(goal)) {
      links.push({ source: lastStepId(sproutParent(goal)), target: goalId, kind: "sprout", distance: 60 });
    } else if (!network.focusOnly) {
      links.push({ source: `area:${goal.area}`, target: goalId, kind: "area", distance: 90 });
    }
    // In the timelapse only grown steps and the next bud are drawn.
    const grown = goal.completed.length + (goal.current_step ? 1 : 0);
    const total = goal.replaying ? grown : Math.max(Number(goal.total_steps) || 0, grown);
    let previous = goalId;
    for (let index = 0; index < total; index += 1) {
      const isDone = index < goal.completed.length;
      const isCurrent = !isDone && index === goal.completed.length && Boolean(goal.current_step);
      const step = isDone ? goal.completed[index] : isCurrent ? goal.current_step : null;
      const skills = Array.isArray(step?.skills) ? step.skills.map(String) : [];
      const id = `${goalId}:step:${index}`;
      nodes.push(networkNode(id, {
        kind: "step",
        goalId: goal.id,
        // Not called "index": d3 uses that name for its own numbering.
        stepIndex: index,
        status: isDone ? "done" : isCurrent ? "current" : "locked",
        label: step ? step.title : "Locked",
        color,
        skills,
        completedAt: isDone ? completedTime(step) : null,
        // What you wrote you did when you finished it (only in your own network).
        proof: isDone && typeof step?.proof === "string" ? step.proof : "",
        hasPhoto: isDone && step?.has_photo === true,
        recent: isDone && isRecentStep(goal, index),
        // The last step of a finished goal is the "milestone": the moment
        // the goal was reached and the next journey could begin. It is a
        // little bigger and glows gold so you can find it again later.
        milestone: goal.finished && isDone && index === total - 1,
        r: goal.finished && isDone && index === total - 1 ? 9 : isCurrent ? 8 : isDone ? 6.5 : 4.5,
        charge: -120,
      }, previous));
      links.push({ source: previous, target: id, kind: "chain", grown: isDone || isCurrent, distance: index === 0 ? 46 : 30 });
      previous = id;
      for (const skill of skills) {
        const key = skillKey(skill);
        if (!skillUses.has(key)) skillUses.set(key, { label: skill, stepIds: [], done: 0 });
        skillUses.get(key).stepIds.push(id);
        if (isDone) skillUses.get(key).done += 1;
      }
    }
  }
  // Skill dots: all of them with "All skills" on, otherwise only the ones
  // for the tapped step or skill. They bloom out of the tapped step one
  // after another, and hidden ones are forgotten so they bloom again next
  // time instead of popping up where they last floated.
  const revealed = network.showSkills ? null : revealedSkillKeys();
  const tappedStep = network.cache.get(network.selected)?.kind === "step" ? network.selected : null;
  let bloomOrder = 0;
  for (const key of [...network.cache.keys()]) {
    if (key.startsWith("skill:") && (!skillUses.has(key) || (revealed && !revealed.has(key)))) network.cache.delete(key);
  }
  for (const [key, skill] of skillUses) {
    if (revealed && !revealed.has(key)) continue;
    const fresh = !network.cache.has(key);
    nodes.push(networkNode(key, {
      kind: "skill",
      label: skill.label,
      stepIds: skill.stepIds,
      done: skill.done,
      // A skill grows each time a finished step trains it.
      r: 4 + Math.sqrt(Math.max(skill.done, 1)) * 2.6,
      charge: -160,
      bloomDelay: fresh ? Math.min(bloomOrder++, 6) * 70 : 0,
    }, tappedStep || skill.stepIds[0]));
    for (const stepId of skill.stepIds) {
      links.push({ source: stepId, target: key, kind: "skill", distance: 70 });
    }
  }
  // Your style: bigger or smaller dots, and the shape (tree, galaxy, ...)
  // which may add a hidden root the branches grow from.
  for (const node of nodes) node.r *= styleDotScale();
  layoutNetworkShape(nodes, links);
  anchorSkillDots(nodes, tappedStep);
  network.nodes = nodes;
  network.links = links;

  network.linkLayer.selectAll("path")
    .data(links, (link) => `${link.source.id || link.source}>${link.target.id || link.target}`)
    .join("path")
    .attr("class", (link) => `net-link is-${link.kind}${link.grown ? " is-grown" : ""}`);

  // The hidden root of a shape is only a place to grow from, not a dot.
  const nodeGroups = network.nodeLayer.selectAll("g.net-node")
    .data(nodes.filter((node) => node.kind !== "root"), (node) => node.id)
    .join((enter) => {
      const group = enter.append("g");
      // An invisible, larger circle so small dots are easy to tap with a
      // finger. css/network.css only lets it catch taps on touch screens.
      group.append("circle").attr("class", "net-hit");
      group.append("circle").attr("class", "tree-pulse");
      group.append("circle").attr("class", "net-core");
      group.append("circle").attr("class", "net-focus-ring");
      group.append("text");
      group.append("title");
      group
        .on("mouseenter", (event, node) => {
          network.hovered = node.id;
          highlightProgressNetwork();
        })
        .on("mouseleave", () => {
          network.hovered = null;
          highlightProgressNetwork();
        })
        .on("click", (event, node) => {
          event.stopPropagation();
          if (network.playing || node.kind === "seed") return;
          selectNetworkNode(network.selected === node.id ? null : node.id);
        })
        .call(d3.drag()
          .on("start", (event, node) => {
            if (!event.active) network.sim.alphaTarget(0.25).restart();
            node.fx = node.x;
            node.fy = node.y;
          })
          .on("drag", (event, node) => {
            node.fx = event.x;
            node.fy = event.y;
          })
          .on("end", (event, node) => {
            if (!event.active) network.sim.alphaTarget(0);
            node.fx = null;
            node.fy = null;
          }));
      return group;
    });

  nodeGroups.attr("class", (node) => [
    "net-node",
    `is-${node.kind}`,
    node.status ? `is-${node.status}` : "",
    node.milestone ? "is-milestone" : "",
    node.isNew ? "net-bloom" : "",
  ].join(" "))
    .style("--bloom-delay", (node) => (node.isNew && node.bloomDelay ? `${node.bloomDelay}ms` : null));
  nodeGroups.select(".net-hit")
    .attr("r", (node) => Math.max(node.r + 8, 16))
    .attr("fill", "transparent");
  nodeGroups.select(".tree-pulse")
    // A milestone's gold ring pulses slower, calmer than today's step.
    .each(function pulse(node) { setPulseRing(this, node.r, node.milestone ? 4.8 : 3.2); })
    .attr("fill", "none")
    .attr("stroke", (node) => (node.kind === "goal" || node.milestone ? "#e8b65a" : "var(--accent)"))
    .attr("stroke-width", 2)
    .attr("display", (node) => (node.status === "current" || node.milestone || (node.kind === "goal" && node.finished) ? null : "none"));
  nodeGroups.select(".net-core")
    .attr("r", (node) => node.r)
    .attr("fill", (node) => {
      if (node.kind === "goal") return node.finished ? "url(#net-sun)" : node.color;
      if (node.kind === "area" || node.kind === "seed") return "var(--base)";
      if (node.kind === "skill" || node.status === "current") return "var(--base)";
      if (node.status === "locked") return "var(--surface)";
      return node.color;
    })
    .attr("stroke", (node) => {
      if (node.kind === "area") return node.color;
      if (node.kind === "goal") return "var(--base)";
      if (node.kind === "seed") return "var(--muted)";
      if (node.kind === "skill" || node.status === "current") return "var(--accent)";
      if (node.status === "locked") return "var(--muted)";
      if (node.milestone) return "var(--sun)";
      return "none";
    })
    .attr("stroke-width", (node) => (node.kind === "area" || node.status === "current" || node.milestone ? 3 : node.kind === "goal" ? 2 : 1.8))
    .attr("stroke-dasharray", (node) => (node.status === "locked" || node.kind === "seed" ? "2 2" : null))
    .attr("opacity", (node) => (node.status === "done" && !node.recent && !node.milestone ? 0.78 : 1))
    .attr("filter", (node) => (node.kind === "goal" || node.recent || node.milestone || (node.kind === "skill" && node.done >= 3) ? "url(#net-glow)" : null));
  // A thin ring marks the focus goal.
  nodeGroups.select(".net-focus-ring")
    .attr("r", (node) => node.r + 5)
    .attr("fill", "none")
    .attr("stroke", "var(--accent)")
    .attr("stroke-width", 1.5)
    .attr("display", (node) => (node.kind === "goal" && node.active && network.goals.length > 1 ? null : "none"));
  // Long names are shortened on the dot; the full name is in the
  // tooltip and in the side panel. Phones get shorter labels so a goal
  // near the edge doesn't run off the screen.
  const maxLabel = window.matchMedia("(max-width: 560px)").matches ? 18 : 32;
  // Locked steps get no name on the dot: a dashed ring already says
  // "locked", and a dozen "Locked" words piled on top of today's step.
  nodeGroups.select("text")
    .text((node) => {
      if (node.status === "locked") return "";
      return node.label.length > maxLabel ? `${node.label.slice(0, maxLabel - 2).trimEnd()}…` : node.label;
    })
    .attr("x", (node) => (node.kind === "area" ? 0 : node.r + 6))
    .attr("y", (node) => (node.kind === "area" ? node.r + 18 : 4))
    .attr("text-anchor", (node) => (node.kind === "area" ? "middle" : "start"));
  nodeGroups.select("title").text((node) => (node.status === "locked" ? "Locked step" : node.label));
  // A young network (few finished steps) shows every step's name on big
  // screens, where there is room (css/network.css); bigger ones keep the
  // names for hover, tap or zoom so they don't turn into a wall of text.
  treeGrowth.classList.toggle("is-few", nodes.filter((node) => node.kind === "step" && node.status === "done").length <= 12);

  // A burst of light where a step was just completed.
  const sproutIds = Array.isArray(sproutId) ? sproutId : [sproutId];
  for (const sprouted of sproutIds.map((id) => id && network.cache.get(id))) {
    if (!sprouted || reducedMotion.matches) continue;
    network.effectLayer.append("circle")
      .attr("class", "net-spark")
      .attr("cx", sprouted.x).attr("cy", sprouted.y).attr("r", 10)
      .attr("fill", "none").attr("stroke", sprouted.color || "var(--leaf)").attr("stroke-width", 2)
      .transition().delay(1000).remove();
  }

  network.sim.nodes(nodes);
  network.sim.force("link").links(links);
  if (firstDraw && !network.playing) {
    // The first drawing (each time the app opens) is laid out before the
    // screen paints: the physics runs all its steps at once and the dots
    // are drawn once, in their final place. Letting it play out instead
    // meant about 4 seconds of the whole network being redrawn every
    // frame while it settled, which made the app feel slow on phones.
    network.sim.alpha(1).stop();
    const steps = Math.ceil(Math.log(network.sim.alphaMin()) / Math.log(1 - network.sim.alphaDecay()));
    network.sim.tick(steps);
    network.sim.on("tick")();
  } else {
    network.sim.alpha(firstDraw ? 1 : alpha ?? 0.6).restart();
  }
  network.hasDrawn = true;
  if (firstDraw) fitProgressNetwork(false);

  // Legend: one entry per life area in the network.
  netLegend.replaceChildren();
  for (const area of new Set(shown.map((goal) => goal.area))) {
    const swatch = createElement("b");
    swatch.style.background = areaColor(area);
    const entry = createElement("span");
    entry.append(swatch, document.createTextNode(area));
    netLegend.append(entry);
  }
  for (const [className, label] of [["is-today", "Today"], ["is-skill", "Skill"], ["is-locked", "Locked"]]) {
    const entry = createElement("span");
    entry.append(createElement("b", className), document.createTextNode(label));
    netLegend.append(entry);
  }

  treeGrowth.setAttribute("aria-label", shown.length
    ? `Your progress network: ${shown.length} ${shown.length === 1 ? "goal" : "goals"}, ${skillUses.size} skills.`
    : "Your progress network is empty. Create your first goal to start it.");
  highlightProgressNetwork();
  if (!network.playing) {
    renderNetworkSummary(goals, skillUses);
    renderNetworkDetails();
  }
};

// Stats, the goal list and the strongest skills in the panel overview.
const renderNetworkSummary = (goals, skillUses) => {
  netControls.hidden = goals.length === 0;
  netStyleButton.hidden = goals.length === 0;
  netStatDone.textContent = String(goals.reduce((sum, goal) => sum + goal.completed.length, 0));
  netStatGoals.textContent = String(goals.filter((goal) => goal.finished).length);
  netStatSkills.textContent = String(skillUses.size);

  netGoalList.replaceChildren();
  netGoalList.hidden = goals.length === 0;
  if (goals.length) {
    netGoalList.append(createElement("span", "tree-step-label", "Your goals"));
    for (const goal of goals) {
      const meta = goal.finished ? "done" : `${goal.completed.length}/${goal.total_steps}${goal.active ? " · focus" : ""}`;
      netGoalList.append(networkListItem(goal.goal, meta, areaColor(goal.area), `goal:${goal.id}`, true));
    }
  }

  const topSkills = [...skillUses.entries()]
    .filter(([, skill]) => skill.done > 0)
    .sort((first, second) => second[1].done - first[1].done)
    .slice(0, 4);
  netTopSkills.replaceChildren();
  netTopSkills.hidden = topSkills.length === 0;
  if (topSkills.length) {
    netTopSkills.append(createElement("span", "tree-step-label", "Strongest skills"));
    for (const [key, skill] of topSkills) {
      netTopSkills.append(networkListItem(skill.label, `${skill.done} ${skill.done === 1 ? "step" : "steps"}`, "var(--accent)", key));
    }
  }
};

// Called with each answer from the server.
const drawProgressNetwork = (tree, sproutIndex = -1) => {
  network.lastTree = tree;
  network.goals = goalsFromTree(tree);
  const focusGoal = network.goals.find((goal) => goal.active);
  const sproutId = sproutIndex >= 0 && focusGoal ? `goal:${focusGoal.id}:step:${sproutIndex}` : null;
  if (!network.playing) renderNetwork(network.goals, sproutId);
};

// Replays the network growing: goal by goal, step by step. It is started
// from the Timelapse part of "Customize" (js/network-style.js), which also
// sets its speed and can play it each time you open Osiris. Calling it
// while it plays stops it and shows the whole network again.
// `waitFor` (optional) holds the first step until it returns true: autoplay
// shows the empty start straight away but waits for the startup screen.
const playNetworkTimelapse = (waitFor = null) => {
  const goals = network.goals;
  if (network.playing) {
    network.stopLapse = true;
    return;
  }
  if (!goals.length) return;
  // Each tick of the replay grows some steps. With "All paths at once" on
  // (the default) every goal grows its next step together, so all paths
  // climb side by side. Off, steps come back in the order they really
  // happened; steps without a date (finished before dates were saved)
  // come first, goal by goal, since the sort is stable.
  const ticks = [];
  // A "Keep evolving" goal only starts growing once the goal it grew from
  // is done, so its steps come after all of its parent's steps.
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const startTick = (goal, seen = new Set()) => {
    const parent = goal.grows_from != null ? byId.get(goal.grows_from) : null;
    if (!parent || parent === goal || seen.has(parent.id)) return 0;
    seen.add(goal.id);
    return startTick(parent, seen) + parent.completed.length;
  };
  if (timelapseTogether()) {
    const starts = goals.map((goal) => startTick(goal));
    const longest = Math.max(0, ...goals.map((goal, goalIndex) => starts[goalIndex] + goal.completed.length));
    for (let tick = 0; tick < longest; tick += 1) {
      ticks.push(goals.flatMap((goal, goalIndex) => {
        const stepIndex = tick - starts[goalIndex];
        return stepIndex >= 0 && stepIndex < goal.completed.length ? [[goalIndex, stepIndex]] : [];
      }));
    }
  } else {
    goals
      .flatMap((goal, goalIndex) => goal.completed.map((step, stepIndex) =>
        [goalIndex, stepIndex, completedTime(step) ?? -Infinity]))
      .sort((a, b) => a[2] - b[2])
      .forEach(([goalIndex, stepIndex]) => ticks.push([[goalIndex, stepIndex]]));
  }
  const frame = (count) => {
    const doneByGoal = goals.map(() => 0);
    for (const tick of ticks.slice(0, count)) {
      for (const [goalIndex] of tick) doneByGoal[goalIndex] += 1;
    }
    // Everything grows out of the core: a goal only shows up with its
    // first step (an evolved one once its parent is done), and only the
    // steps grown so far are drawn, plus the next one as a bud.
    const replayed = goals.map((goal, goalIndex) => {
      const done = doneByGoal[goalIndex];
      const replaying = done < goal.completed.length;
      return {
        ...goal,
        completed: goal.completed.slice(0, done),
        current_step: replaying ? goal.completed[done] : goal.current_step,
        finished: !replaying && goal.finished,
        replaying: true,
      };
    });
    return replayed.filter((goal) => goal.completed.length > 0);
  };
  selectNetworkNode(null);
  network.playing = true;
  network.stopLapse = false;
  showTimelapseProgress(0);
  // "Follow growth" off: frame the whole grown network once and keep the
  // view still. The full network is laid out and fitted in this same
  // moment, before the screen paints, so it never shows.
  const follow = timelapseFollow();
  network.lapseBounds = null;
  if (!follow) {
    renderNetwork(goals);
    network.lapseBounds = network.shapeBounds;
  }
  network.cache.clear();
  network.hasDrawn = false;
  network.linkLayer.selectAll("*").remove();
  network.nodeLayer.selectAll("*").remove();
  network.decorLayer.selectAll("*").remove();
  renderNetwork(frame(0));
  fitProgressNetwork(follow);
  let count = 0;
  const next = () => {
    if (count >= ticks.length || network.stopLapse) {
      network.playing = false;
      network.stopLapse = false;
      network.lapseBounds = null;
      showTimelapseProgress(null);
      renderNetwork(network.goals);
      // The locked steps come back at the end, so frame the whole network.
      if (follow && networkShapeBounds()) fitProgressNetwork(!reducedMotion.matches);
      return;
    }
    const sprouts = ticks[count].map(([goalIndex, stepIndex]) => `goal:${goals[goalIndex].id}:step:${stepIndex}`);
    count += 1;
    showTimelapseProgress(count / ticks.length);
    renderNetwork(frame(count), sprouts);
    // "Follow growth": in a shape the view zooms out as it grows.
    if (follow && networkShapeBounds()) fitProgressNetwork(!reducedMotion.matches);
    // The speed is read every step, so changing it while it plays works.
    window.setTimeout(next, reducedMotion.matches ? 150 : timelapseStepDelay());
  };
  let waited = 0;
  const begin = () => {
    if (waitFor && !waitFor() && waited < 6000 && !network.stopLapse) {
      waited += 150;
      window.setTimeout(begin, 150);
      return;
    }
    window.setTimeout(next, 700);
  };
  begin();
};

netSkillsButton.addEventListener("click", () => {
  network.showSkills = !network.showSkills;
  netSkillsButton.setAttribute("aria-pressed", String(network.showSkills));
  renderNetwork();
});
netFocusOnlyButton.addEventListener("click", () => {
  network.focusOnly = !network.focusOnly;
  netFocusOnlyButton.setAttribute("aria-pressed", String(network.focusOnly));
  network.selected = null;
  renderNetwork();
  fitProgressNetwork(true);
});
netRecenterButton.addEventListener("click", () => fitProgressNetwork(true));

// ---- Full-screen network ----
// The network always fills the screen. Everything else opens as a card
// over it: on phones a bottom sheet, on computers a card on the right.
// - Tapping a dot opens its card (today's step gets a tiny one, above).
// - The goal pill at the bottom opens your focus goal: progress, check-in,
//   routines and the Progress and Week tabs.
// Close a card with ✕, Escape, a tap on the empty network, or (phones)
// by dragging it down.
const setHomePanelOpen = (open) => {
  homeApp.classList.toggle("is-panel-open", open);
  homeGoalPill.setAttribute("aria-expanded", String(open));
};

const closeHomeSheets = () => {
  if (network.selected) selectNetworkNode(null);
  setHomePanelOpen(false);
};

homeGoalPill.addEventListener("click", () => {
  if (network.selected) selectNetworkNode(null);
  setHomePanelOpen(!homeApp.classList.contains("is-panel-open"));
});
homePanelClose.addEventListener("click", () => setHomePanelOpen(false));

makeSheetDraggable(homePanel, {
  canDrag: () => homePanel.dataset.mode === "node" || homeApp.classList.contains("is-panel-open"),
  close: closeHomeSheets,
  flyOut: true,
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !document.querySelector("dialog[open]")) closeHomeSheets();
});

// The small card for today's step. Start opens the lesson (js/lesson.js),
// the same as the Start button on the goal sheet.
const renderTodayStepCard = (heading) => {
  const step = progressTreeState.current_step;
  const tasks = Array.isArray(step.tasks) ? step.tasks.length : 0;
  treeNodeDetails.classList.add("is-today");
  heading.className = "today-pop-head";
  heading.append(createElement("span", "tree-step-chip is-today", "Today's step"), createElement("h2", "", step.title));
  const facts = createElement("div", "today-pop-facts");
  if (tasks) facts.append(createElement("span", "today-pop-fact is-tasks", `${tasks} ${tasks === 1 ? "task" : "tasks"}`));
  if (step.time) facts.append(createElement("span", "today-pop-fact is-time", step.time));
  if (facts.childElementCount) treeNodeDetails.append(facts);
  // "Continue" when some tasks are already ticked, like the lesson button.
  treeNodeDetails.append(panelButton(lessonStartButton.textContent || "Start", "save-button game-button today-pop-start", () => {
    selectNetworkNode(null);
    openLesson();
  }));
};

// The pill shows the focus goal and a ring that fills as you go.
// Called by renderProgressTree (js/goals.js) after every server answer.
const renderHomeGoalPill = (tree) => {
  const interviewing = !tree.exists && Array.isArray(tree.conversation) && tree.conversation.length > 0;
  homeGoalPill.hidden = false;
  homeGoalPill.classList.toggle("is-empty", !tree.exists);
  if (!tree.exists) {
    homeGoalName.textContent = interviewing ? "Your new goal" : "Set my first goal";
    homeGoalStep.textContent = interviewing ? "Keep answering" : "10 quick questions";
    homeGoalRingFill.style.strokeDashoffset = "1";
    return;
  }
  homeGoalName.textContent = tree.goal;
  homeGoalStep.textContent = tree.finished
    ? "Goal reached"
    : `Step ${tree.completed_count + 1} of ${tree.total_steps}`;
  homeGoalRingFill.style.strokeDashoffset = String(1 - (Number(tree.progress) || 0) / 100);
};

// A short burst of leaves from the button when a step is completed.
const celebrateStep = (origin) => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const card = treeCurrentStep;
  const cardBox = card.getBoundingClientRect();
  const originBox = origin.getBoundingClientRect();
  for (let index = 0; index < 18; index += 1) {
    const leaf = document.createElement("span");
    const angle = Math.random() * Math.PI * 2;
    const distance = 60 + Math.random() * 90;
    leaf.className = "tree-leaf-burst";
    leaf.style.left = `${originBox.left - cardBox.left + originBox.width / 2}px`;
    leaf.style.top = `${originBox.top - cardBox.top + originBox.height / 2}px`;
    leaf.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    leaf.style.setProperty("--dy", `${Math.sin(angle) * distance - 40}px`);
    leaf.style.setProperty("--turn", `${Math.random() * 360}deg`);
    if (index % 3 === 0) leaf.style.background = "var(--accent)";
    card.append(leaf);
    window.setTimeout(() => leaf.remove(), 1100);
  }
};

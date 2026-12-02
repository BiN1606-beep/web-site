// ---- Your goal is born ----
// After the last interview answer the AI builds your path (js/goals.js).
// Instead of just closing the sheet, the camera flies into the new goal,
// today's step grows out of it, the rest of the path follows, and a
// "Start here" bubble points at the step to do today. Tapping the bubble
// opens the lesson (js/lesson.js).
const goalBornReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
let goalBornHint = null;

// Moves the camera so `point` (network coordinates) lands in the middle
// of the part of the screen you can see.
const goalBornCamera = (point, scale, duration) => {
  const box = netStage.getBoundingClientRect();
  const k = Math.min(4, Math.max(0.3, scale));
  const transform = d3.zoomIdentity
    .translate(box.width / 2 - point.x * k, box.height * 0.46 - point.y * k)
    .scale(k);
  const svg = d3.select(treeGrowth);
  if (!duration) {
    svg.call(network.zoom.transform, transform);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    svg.transition("goal-born").duration(duration).ease(d3.easeCubicInOut)
      .call(network.zoom.transform, transform)
      .on("end interrupt", resolve);
  });
};

const goalBornWait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

// The "Start here" bubble sits above today's step and follows it when the
// network is zoomed or dragged.
const placeGoalBornHint = () => {
  if (!goalBornHint) return;
  const node = network.cache.get(goalBornHint.dataset.node);
  if (!node) return;
  const t = d3.zoomTransform(treeGrowth);
  const svgBox = treeGrowth.getBoundingClientRect();
  const stageBox = netStage.getBoundingClientRect();
  goalBornHint.style.left = `${svgBox.left - stageBox.left + t.applyX(node.x)}px`;
  // Above the dot, or below it when the goal sits above (so the bubble
  // doesn't cover the goal's name).
  const below = goalBornHint.classList.contains("is-below");
  const gap = node.r * t.k + 10;
  goalBornHint.style.top = `${svgBox.top - stageBox.top + t.applyY(node.y) + (below ? gap : -gap)}px`;
};

const hideGoalBornHint = () => {
  if (!goalBornHint) return;
  const hint = goalBornHint;
  goalBornHint = null;
  network.zoom.on("zoom.goal-born", null);
  network.sim.on("tick.goal-born", null);
  hint.classList.add("is-leaving");
  window.setTimeout(() => hint.remove(), 250);
};

const showGoalBornHint = (nodeId, below = false) => {
  hideGoalBornHint();
  const hint = document.createElement("button");
  hint.type = "button";
  hint.className = below ? "goal-born-hint is-below" : "goal-born-hint";
  hint.dataset.node = nodeId;
  hint.setAttribute("aria-label", "Start here: open today's step");
  hint.append(createElement("span", "goal-born-hint-text", "Start here"), createElement("span", "goal-born-hint-arrow"));
  hint.addEventListener("click", (event) => {
    event.stopPropagation();
    hideGoalBornHint();
    openLesson();
  });
  netStage.append(hint);
  goalBornHint = hint;
  // Named listeners ("zoom.goal-born") run beside the network's own ones.
  network.zoom.on("zoom.goal-born", placeGoalBornHint);
  network.sim.on("tick.goal-born", placeGoalBornHint);
  placeGoalBornHint();
};

// Gone once the lesson opens, whichever button opened it.
new MutationObserver(() => {
  if (lessonDialog.open) hideGoalBornHint();
}).observe(lessonDialog, { attributes: true, attributeFilter: ["open"] });

const playGoalBorn = async () => {
  const goal = network.goals.find((item) => item.active);
  if (!goal || !network.sim || !network.zoom) return;
  const coreId = `goal:${goal.id}`;
  const firstId = `${coreId}:step:0`;
  const stepPrefix = `${coreId}:step:`;
  closeHomeSheets();

  // Settle the layout now, so the camera knows where everything ends up.
  network.sim.stop();
  network.sim.alpha(1);
  const steps = Math.ceil(Math.log(network.sim.alphaMin()) / Math.log(1 - network.sim.alphaDecay()));
  network.sim.tick(steps);
  network.sim.on("tick")();

  const core = network.cache.get(coreId);
  const first = network.cache.get(firstId);
  if (!core || !first) return;

  const isPath = (link) => (link.target.id || link.target).startsWith(stepPrefix);
  const stepGroups = network.nodeLayer.selectAll("g.net-node")
    .filter((node) => node.kind === "step" && node.id.startsWith(stepPrefix));
  const pathLinks = network.linkLayer.selectAll("path").filter(isPath);
  const firstLink = pathLinks.filter((link) => (link.target.id || link.target) === firstId);
  const reduced = goalBornReduced.matches;
  const phone = window.matchMedia("(max-width: 560px)").matches;

  if (!reduced) {
    // The path is hidden while the camera flies in.
    stepGroups.classed("goal-born-hidden", true).classed("net-bloom", false);
    pathLinks.classed("goal-born-hidden", true);
    treeGrowth.classList.add("is-goal-born");
    await goalBornCamera(core, phone ? 1.9 : 2.2, 950);

    // A flash at the core, then today's step grows out of it.
    network.effectLayer.append("circle")
      .attr("class", "net-spark goal-born-spark")
      .attr("cx", core.x).attr("cy", core.y).attr("r", core.r * 1.4)
      .attr("fill", "none").attr("stroke", "#e8b65a").attr("stroke-width", 3)
      .transition().delay(1100).remove();
    await goalBornWait(250);
    firstLink.classed("goal-born-hidden", false).classed("goal-born-draw", true).attr("pathLength", 1);
    await goalBornWait(380);
    stepGroups.filter((node) => node.id === firstId)
      .classed("goal-born-hidden", false).classed("goal-born-pop", true);
    goalBornCamera({ x: (core.x + first.x * 2) / 3, y: (core.y + first.y * 2) / 3 }, phone ? 1.6 : 1.9, 700);
    await goalBornWait(650);

    // The rest of the path follows, one dot after another.
    let order = 0;
    pathLinks.filter((link) => (link.target.id || link.target) !== firstId)
      .classed("goal-born-hidden", false).classed("goal-born-fade", true)
      .style("--born-delay", (link) => `${Number((link.target.id || link.target).slice(stepPrefix.length)) * 90}ms`);
    stepGroups.filter((node) => node.id !== firstId)
      .classed("goal-born-hidden", false).classed("goal-born-pop", true)
      .style("--born-delay", () => `${(order += 1) * 90}ms`);
    await goalBornWait(500);
  } else {
    goalBornCamera({ x: (core.x + first.x) / 2, y: (core.y + first.y) / 2 }, phone ? 1.6 : 1.9, 0);
  }
  showGoalBornHint(firstId, core.y < first.y - 20);

  // Tidy the classes once everything has grown, so later redraws are clean.
  window.setTimeout(() => {
    treeGrowth.classList.remove("is-goal-born");
    stepGroups.classed("goal-born-pop", false).style("--born-delay", null);
    pathLinks.classed("goal-born-draw", false).classed("goal-born-fade", false)
      .attr("pathLength", null).style("--born-delay", null);
  }, 2000);
};

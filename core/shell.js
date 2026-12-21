export function mountShell(container, options = {}) {
  const {
    title = "OpenSchool-online",
    eyebrow = "Virtual Science Laboratory",
    stages = [],
    activeStage: initialStage = stages[0]?.id || "",
    onStageChange = () => {},
    status = "Local workspace"
  } = options;
  let activeStage = initialStage;
  const root = document.createElement("div");
  root.className = "app-shell";
  const header = document.createElement("header");
  header.className = "app-header";
  const heading = document.createElement("div");
  heading.className = "app-heading";
  const eyebrowNode = document.createElement("p");
  eyebrowNode.className = "eyebrow";
  eyebrowNode.textContent = eyebrow;
  const titleNode = document.createElement("h1");
  titleNode.textContent = title;
  heading.append(eyebrowNode, titleNode);
  const statusNode = document.createElement("span");
  statusNode.className = "status-pill";
  statusNode.textContent = status;
  header.append(heading, statusNode);
  const nav = document.createElement("nav");
  nav.className = "stage-nav";
  nav.setAttribute("aria-label", "Lab stages");
  const main = document.createElement("main");
  main.className = "app-main";
  root.append(header, nav, main);
  container.append(root);

  function setStage(id) {
    const stage = stages.find((item) => item.id === id);
    if (!stage) return;
    activeStage = id;
    nav.querySelectorAll("button").forEach((button) => {
      const active = button.dataset.stage === id;
      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "step" : "false");
    });
    onStageChange(stage);
  }

  for (const stage of stages) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.stage = stage.id;
    button.textContent = stage.label;
    button.addEventListener("click", () => setStage(stage.id));
    nav.append(button);
  }
  setStage(activeStage);
  return {
    element: root,
    main,
    nav,
    setStage,
    setTitle(value) { titleNode.textContent = value; },
    setStatus(value) { statusNode.textContent = value; },
    destroy() { root.remove(); }
  };
}

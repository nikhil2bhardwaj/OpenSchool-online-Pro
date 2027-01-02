export function getActiveTheme() {
  if (typeof document !== "undefined" && document.documentElement?.dataset?.theme === "dark") {
    return "dark";
  }
  if (typeof document !== "undefined" && document.documentElement?.dataset?.theme === "light") {
    return "light";
  }
  try {
    const saved = globalThis.localStorage?.getItem("openschool-theme");
    if (saved === "dark" || saved === "light") return saved;
  } catch { /* ignore storage errors */ }
  return "light";
}

export function applyTheme(nextTheme) {
  const theme = nextTheme === "dark" ? "dark" : "light";
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelector?.('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0C1110" : "#F3F0E8");
    try {
      document.dispatchEvent?.(new CustomEvent("openschool:themechange", { detail: { theme } }));
    } catch { /* ignore in minimal DOM mocks */ }
  }
  try {
    globalThis.localStorage?.setItem("openschool-theme", theme);
  } catch { /* ignore storage errors */ }
  return theme;
}

export function mountShell(container, options = {}) {
  const {
    title = "OpenSchool-online",
    eyebrow = "Virtual Science Laboratory",
    stages = [],
    activeStage: initialStage = stages[0]?.id || "",
    onStageChange = () => {},
    status = "Local notebook",
    homeHref = "./index.html",
    homeLabel = "← All Labs",
    muted = false,
    onMuteToggle = null,
    theme = getActiveTheme(),
    onThemeToggle = null
  } = options;

  let activeStage = initialStage;
  let isMuted = Boolean(muted);
  let activeTheme = theme === "dark" ? "dark" : "light";

  const root = document.createElement("div");
  root.className = "app-shell";

  const header = document.createElement("header");
  header.className = "app-header";

  const lockup = document.createElement("div");
  lockup.className = "app-brand-lockup";

  const brandMark = homeHref ? document.createElement("a") : document.createElement("span");
  brandMark.className = "brand-mark";
  brandMark.textContent = "OS";
  if (homeHref) {
    brandMark.href = homeHref;
    brandMark.setAttribute("aria-label", "OpenSchool home");
  } else {
    brandMark.setAttribute("aria-hidden", "true");
  }

  const heading = document.createElement("div");
  heading.className = "app-heading";

  const eyebrowNode = document.createElement("p");
  eyebrowNode.className = "eyebrow";
  eyebrowNode.textContent = eyebrow;

  const titleNode = document.createElement("h1");
  titleNode.textContent = title;
  heading.append(eyebrowNode, titleNode);
  lockup.append(brandMark, heading);

  const actions = document.createElement("div");
  actions.className = "app-header-actions";

  const onlineNode = document.createElement("span");
  onlineNode.className = "status-pill online-pill";
  onlineNode.setAttribute("role", "status");
  onlineNode.setAttribute("aria-live", "polite");
  onlineNode.setAttribute("data-qa", "shell-online");
  const updateOnlineIndicator = () => {
    const online = typeof navigator === "undefined" || navigator.onLine !== false;
    onlineNode.textContent = online ? "Online · Cached" : "Offline Mode";
    onlineNode.classList.toggle("is-offline", !online);
  };
  updateOnlineIndicator();
  actions.append(onlineNode);

  const statusNode = document.createElement("span");
  statusNode.className = "shell-status-text";
  statusNode.textContent = status;
  actions.append(statusNode);

  let themeButton = null;
  const syncThemeButton = () => {
    if (!themeButton) return;
    const isDark = activeTheme === "dark";
    themeButton.setAttribute("aria-pressed", isDark ? "true" : "false");
    themeButton.setAttribute("aria-label", isDark ? "Switch to light drafting-paper theme" : "Switch to dark obsidian theme");
    themeButton.textContent = isDark ? "Theme: Dark" : "Theme: Light";
  };
  if (typeof document !== "undefined") {
    themeButton = document.createElement("button");
    themeButton.type = "button";
    themeButton.className = "shell-action-btn";
    themeButton.setAttribute("data-qa", "shell-theme");
    syncThemeButton();
    themeButton.addEventListener("click", () => {
      activeTheme = applyTheme(activeTheme === "dark" ? "light" : "dark");
      syncThemeButton();
      if (typeof onThemeToggle === "function") onThemeToggle(activeTheme);
    });
    actions.append(themeButton);
  }

  let muteButton = null;
  const syncMuteButton = () => {
    if (!muteButton) return;
    muteButton.setAttribute("aria-pressed", isMuted ? "true" : "false");
    muteButton.textContent = isMuted ? "Sound: Off" : "Sound: On";
  };
  if (typeof onMuteToggle === "function") {
    muteButton = document.createElement("button");
    muteButton.type = "button";
    muteButton.className = "shell-action-btn";
    muteButton.setAttribute("data-qa", "shell-mute");
    syncMuteButton();
    muteButton.addEventListener("click", () => {
      isMuted = !isMuted;
      syncMuteButton();
      onMuteToggle(isMuted);
    });
    actions.append(muteButton);
  }

  let fullscreenButton = null;
  const canFullscreen = typeof document !== "undefined"
    && (typeof root.requestFullscreen === "function" || typeof document.documentElement?.requestFullscreen === "function");
  const syncFullscreenButton = () => {
    if (!fullscreenButton) return;
    const isFull = Boolean(typeof document !== "undefined" && document.fullscreenElement);
    fullscreenButton.setAttribute("aria-pressed", isFull ? "true" : "false");
    fullscreenButton.textContent = isFull ? "Exit Full" : "Fullscreen";
  };
  if (canFullscreen) {
    fullscreenButton = document.createElement("button");
    fullscreenButton.type = "button";
    fullscreenButton.className = "shell-action-btn";
    fullscreenButton.setAttribute("data-qa", "shell-fullscreen");
    syncFullscreenButton();
    fullscreenButton.addEventListener("click", () => {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        root.requestFullscreen?.().catch(() => {});
      }
    });
    actions.append(fullscreenButton);
  }

  let homeLink = null;
  if (homeHref) {
    homeLink = document.createElement("a");
    homeLink.className = "shell-home-link";
    homeLink.href = homeHref;
    homeLink.setAttribute("data-qa", "shell-home");
    homeLink.textContent = homeLabel;
    actions.append(homeLink);
  }

  header.append(lockup, actions);

  const nav = document.createElement("nav");
  nav.className = "stage-nav";
  nav.setAttribute("role", "tablist");
  nav.setAttribute("aria-label", "Lab stages");

  const main = document.createElement("main");
  main.className = "app-main";
  root.append(header, nav, main);
  container.append(root);

  const tabButtons = [];

  function setStage(id, { focusTab = false } = {}) {
    const stage = stages.find((item) => item.id === id);
    if (!stage) return;
    activeStage = id;
    for (const button of tabButtons) {
      const active = button.dataset.stage === id;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
      button.setAttribute("aria-current", active ? "step" : "false");
      button.setAttribute("tabindex", active ? "0" : "-1");
      if (active && focusTab) button.focus?.();
    }
    onStageChange(stage);
  }

  for (const stage of stages) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.dataset.stage = stage.id;
    button.textContent = stage.label;
    button.addEventListener("click", () => setStage(stage.id));
    nav.append(button);
    tabButtons.push(button);
  }

  const onNavKeyDown = (event) => {
    if (!tabButtons.length) return;
    const currentIndex = tabButtons.findIndex((b) => b.dataset.stage === activeStage);
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabButtons.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabButtons.length) % tabButtons.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabButtons.length - 1;
    if (nextIndex >= 0) {
      event.preventDefault();
      setStage(tabButtons[nextIndex].dataset.stage, { focusTab: true });
    }
  };
  nav.addEventListener("keydown", onNavKeyDown);

  const hasWindowListeners = typeof globalThis.addEventListener === "function" && typeof globalThis.removeEventListener === "function";
  if (hasWindowListeners) {
    globalThis.addEventListener("online", updateOnlineIndicator);
    globalThis.addEventListener("offline", updateOnlineIndicator);
  }
  const hasDocFsListener = typeof document !== "undefined"
    && typeof document.addEventListener === "function"
    && typeof document.removeEventListener === "function";
  if (hasDocFsListener && fullscreenButton) {
    document.addEventListener("fullscreenchange", syncFullscreenButton);
  }

  setStage(activeStage);

  return {
    element: root,
    header,
    actions,
    main,
    nav,
    setStage,
    setMuted(value) {
      isMuted = Boolean(value);
      syncMuteButton();
    },
    setTheme(value) {
      activeTheme = value === "dark" ? "dark" : "light";
      syncThemeButton();
    },
    setTitle(value) { titleNode.textContent = value; },
    setStatus(value) { statusNode.textContent = value; },
    destroy() {
      nav.removeEventListener("keydown", onNavKeyDown);
      if (hasWindowListeners) {
        globalThis.removeEventListener("online", updateOnlineIndicator);
        globalThis.removeEventListener("offline", updateOnlineIndicator);
      }
      if (hasDocFsListener && fullscreenButton) {
        document.removeEventListener("fullscreenchange", syncFullscreenButton);
      }
      root.remove();
    }
  };
}

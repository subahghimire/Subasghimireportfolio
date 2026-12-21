(() => {
  const navActions = document.querySelector(".nav-actions");
  if (!navActions || document.querySelector(".command-dialog")) return;

  const trigger = document.createElement("button");
  trigger.className = "command-trigger";
  trigger.type = "button";
  trigger.setAttribute("aria-label", "Open quick search");
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.setAttribute("aria-keyshortcuts", "Control+K Meta+K");
  trigger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg><kbd>Ctrl K</kbd>';
  const insertBefore = navActions.querySelector(".menu-toggle") || navActions.querySelector(".nav-cta");
  navActions.insertBefore(trigger, insertBefore || null);

  const dialog = document.createElement("dialog");
  dialog.className = "command-dialog";
  dialog.setAttribute("aria-label", "Quick navigation");
  dialog.innerHTML = '<div class="command-shell"><div class="command-head"><div class="command-head-top"><span class="command-eyebrow">QUICK NAVIGATION</span><button class="command-close" type="button" aria-label="Close quick search">×</button></div><label class="command-input-wrap"><span class="sr-only">Search pages and tools</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg><input class="command-input" type="search" autocomplete="off" placeholder="Search pages, tools and sections…"></label></div><div class="command-results" role="listbox" aria-label="Search results"></div><div class="command-foot"><span>↑ ↓ move · Enter open · Esc close</span><span class="command-status" role="status" aria-live="polite"></span></div></div>';
  document.body.appendChild(dialog);

  const input = dialog.querySelector(".command-input");
  const results = dialog.querySelector(".command-results");
  const status = dialog.querySelector(".command-status");
  const closeButton = dialog.querySelector(".command-close");
  let activeIndex = 0;
  let deferredInstallPrompt = null;

  const actions = [
    { title: "Home", group: "Portfolio", href: "/#home", keywords: "homepage start" },
    { title: "Selected work", group: "Portfolio", href: "/#work", keywords: "portfolio projects editing" },
    { title: "Case studies", group: "Portfolio", href: "/work.html", keywords: "broadcast studio motion short form" },
    { title: "About Subas", group: "Portfolio", href: "/about.html", keywords: "profile story experience" },
    { title: "Services", group: "Portfolio", href: "/#services", keywords: "editing motion graphics colour audio" },
    { title: "FAQ", group: "Portfolio", href: "/#faq", keywords: "questions answers" },
    { title: "Contact", group: "Contact", href: "/#contact", keywords: "hire project enquiry email" },
    { title: "CV and profile", group: "Profile", href: "/cv.html", keywords: "resume experience download" },
    { title: "Creative tools", group: "Tools", href: "/creator-tools.html", keywords: "toolbox" },
    { title: "AI Creator Studio", group: "Tools", href: "/studio.html", keywords: "assistant writing prompt builder" },
    { title: "AI Video Editor", group: "Tools", href: "/SUBAS%20AI%20STUDIO.html", keywords: "timeline subtitles export" },
    { title: "Newsroom Assistant", group: "Tools", href: "/24-hour-studio.html", keywords: "news chat" },
    { title: "Photo Studio", group: "Tools", href: "/news-thumbnail-maker.html", keywords: "thumbnail graphics image post" },
    { title: "AI Voice Studio", group: "Tools", href: "/creator-tools.html#audio-generator", keywords: "voice audio nepali hindi english" },
    { title: "Background Remover", group: "Tools", href: "/background-remover.html", keywords: "transparent image png" },
    { title: "Sound and stock library", group: "Tools", href: "/media-library.html", keywords: "music footage assets" },
    { title: "Portfolio in Nepali", group: "Language", href: "/subas-ghimire.html", keywords: "नेपाली" },
    { title: "Portfolio in Hindi", group: "Language", href: "/hi.html", keywords: "हिन्दी" },
    { title: "Privacy", group: "Information", href: "/privacy.html", keywords: "policy data" },
    { title: "Copy this page link", group: "Share", keywords: "copy share url address", run: async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        status.textContent = "Page link copied.";
      } catch {
        status.textContent = "Copy is unavailable in this browser.";
      }
    } }
  ];

  function visibleActions(query) {
    const q = query.trim().toLocaleLowerCase();
    const items = actions.filter(item => !q || (item.title + " " + item.group + " " + (item.keywords || "")).toLocaleLowerCase().includes(q));
    if (deferredInstallPrompt && !q) items.push({ title: "Install this portfolio", group: "App", keywords: "add to home screen install", run: installApp });
    return items;
  }

  function installApp() {
    const event = deferredInstallPrompt;
    if (!event) return;
    deferredInstallPrompt = null;
    dialog.close();
    event.prompt();
    event.userChoice.finally(() => { if (dialog.open) render(input.value); });
  }

  function activate(index) {
    const item = visibleActions(input.value)[index];
    if (!item) return;
    if (item.run) { item.run(); return; }
    if (item.href) window.location.assign(item.href);
  }

  function setActive(next) {
    const options = results.querySelectorAll('[role="option"]');
    if (!options.length) return;
    activeIndex = Math.max(0, Math.min(next, options.length - 1));
    options.forEach((option, index) => option.setAttribute("aria-selected", String(index === activeIndex)));
  }

  function render(query) {
    const items = visibleActions(query);
    results.replaceChildren();
    activeIndex = 0;
    status.textContent = "";
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "command-empty";
      empty.textContent = "No matching pages or tools. Try another search.";
      results.appendChild(empty);
      return;
    }
    items.forEach((item, index) => {
      const button = document.createElement("button");
      button.className = "command-result";
      button.type = "button";
      button.tabIndex = -1;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(index === 0));
      const mark = document.createElement("span");
      mark.className = "command-result-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = item.group === "Tools" ? "✦" : item.group === "Contact" ? "↗" : item.group === "Share" ? "⧉" : "→";
      const copy = document.createElement("span");
      copy.className = "command-result-copy";
      const title = document.createElement("span");
      title.className = "command-result-title";
      title.textContent = item.title;
      const group = document.createElement("span");
      group.className = "command-result-group";
      group.textContent = item.group;
      copy.append(title, group);
      button.append(mark, copy);
      button.addEventListener("mouseenter", () => setActive(index));
      button.addEventListener("click", () => activate(index));
      results.appendChild(button);
    });
  }

  function open() {
    input.value = "";
    render("");
    if (!dialog.open) dialog.showModal();
    requestAnimationFrame(() => input.focus());
  }

  trigger.addEventListener("click", open);
  closeButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => { status.textContent = ""; trigger.focus({ preventScroll: true }); });
  input.addEventListener("input", () => render(input.value));

  document.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (!dialog.open) open();
    }
    if (!dialog.open) return;
    const count = results.querySelectorAll('[role="option"]').length;
    if (event.key === "ArrowDown" && count) { event.preventDefault(); setActive(activeIndex + 1); }
    else if (event.key === "ArrowUp" && count) { event.preventDefault(); setActive(activeIndex - 1); }
    else if (event.key === "Home" && count) { event.preventDefault(); setActive(0); }
    else if (event.key === "End" && count) { event.preventDefault(); setActive(count - 1); }
    else if (event.key === "Enter" && count) { event.preventDefault(); activate(activeIndex); }
  });

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (dialog.open && !input.value) render("");
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (dialog.open) render(input.value);
  });

  const filterBox = document.querySelector(".case-tools");
  if (!filterBox) return;
  const search = filterBox.querySelector("#caseSearch");
  const filters = [...filterBox.querySelectorAll("[data-case-filter]")];
  const cards = [...document.querySelectorAll(".cases .case")];
  const count = filterBox.querySelector("#caseCount");
  const empty = document.getElementById("caseEmpty");
  if (!search || !filters.length || !cards.length || !count || !empty) return;

  let category = "all";
  function updateCases() {
    const query = search.value.trim().toLocaleLowerCase();
    let shown = 0;
    cards.forEach(card => {
      const categoryMatches = category === "all" || card.dataset.caseCategory === category;
      const textMatches = !query || card.textContent.toLocaleLowerCase().includes(query);
      const visible = categoryMatches && textMatches;
      card.hidden = !visible;
      if (visible) shown++;
    });
    count.textContent = shown === cards.length ? "Showing all " + cards.length + " case studies." : "Showing " + shown + " of " + cards.length + " case studies.";
    empty.hidden = shown > 0;
  }
  filters.forEach(button => button.addEventListener("click", () => {
    category = button.dataset.caseFilter;
    filters.forEach(filter => filter.setAttribute("aria-pressed", String(filter === button)));
    updateCases();
  }));
  search.addEventListener("input", updateCases);
  updateCases();
})();
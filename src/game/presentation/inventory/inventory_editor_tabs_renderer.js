// Item editor tabs in every layout: taps, swipes and Left/Right/Home/End share one active parameter page.
// Empty cells start a cancellable pick in every layout. Portrait retains the editor's inline choices;
// landscape/desktop highlights compatible items in the visible list. Repeating the target equips its first candidate.
// CSS shows the inline choices only in portrait. A long press on a filled cell keeps its removal action. Taps align the tab row (spec 093). Another root, a removed address or resetView() resets
// the active page to the root item.
export class InventoryEditorTabsRenderer {
  #dom;
  #resolver;
  #items;
  #parameters;
  #swipe;
  #rowScroll;
  #labels;
  #longPress;
  #longPressDurationMs;
  #scrollAligner;
  #rootKey = null;
  #activeKey = null;
  #current = null;

  constructor({ domFactory, resolver, itemRenderer, parametersRenderer, swipeController, rowScrollController, labels,
    longPressController = null, longPressDurationMs, scrollAligner }) {
    this.#dom = domFactory;
    this.#resolver = resolver;
    this.#items = itemRenderer;
    this.#parameters = parametersRenderer;
    this.#swipe = swipeController;
    this.#rowScroll = rowScrollController;
    this.#labels = labels;
    this.#longPress = longPressController;
    this.#longPressDurationMs = longPressDurationMs;
    this.#scrollAligner = scrollAligner;
  }

  // The items shown on the tab pages, for in-place parameter updates.
  items(model) {
    return this.#resolver.resolve(model).map((tab) => tab.item).filter(Boolean);
  }

  // A newly opened editor starts on its root item, even one viewed before.
  resetView() {
    this.#rootKey = null;
  }

  dispose() {
    if (!this.#current) return;
    for (const surface of this.#current.surfaces) this.#swipe.detach(surface);
    this.#rowScroll.detach(this.#current.row);
    for (const unbind of this.#current.unbinders) unbind();
    this.#current = null;
  }

  // swipeSurfaces: more elements whose horizontal swipe switches the page (the editor's preview).
  // inlineChoices(): true while the editor offers inline choices instead of the item list beside it.
  render(model, { onSocketActivate = null, onSocketLongPress = null, onSocketItemActivate = null, onWarning = null,
    inlineChoices = () => true, onTabSelect = null } = {}, { swipeSurfaces = [] } = {}) {
    const tabs = this.#resolver.resolve(model);
    if (!tabs.length) return null;
    if (tabs[0].key !== this.#rootKey) {
      this.#rootKey = tabs[0].key;
      this.#activeKey = this.#rootKey;
    }
    if (!tabs.some((tab) => tab.key === this.#activeKey)) this.#activeKey = this.#rootKey;
    const block = this.#dom.element("section", "inventory-editor-tabs");
    const row = this.#dom.element("div", "inventory-editor-tabs__row");
    row.classList.toggle("inventory-editor-tabs__row--single", tabs.length === 1);
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", this.#labels.row);
    const panel = this.#dom.element("div", "inventory-editor-tabs__panel");
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", this.#labels.panel);
    if (this.#current) {
      for (const surface of this.#current.surfaces) this.#swipe.detach(surface);
      this.#rowScroll.detach(this.#current.row);
      for (const unbind of this.#current.unbinders) unbind();
    }
    const unbinders = [];
    const tabNodes = tabs.map((tab) => this.#renderTab(tab, { onSocketActivate, onSocketLongPress, onWarning, inlineChoices, unbinders }));
    const pages = tabs.map((tab) => this.#renderPage(tab));
    row.append(...tabNodes);
    panel.append(...pages);
    row.addEventListener("keydown", (event) => this.#key(event));
    block.append(row, panel);
    const surfaces = [panel, ...swipeSurfaces];
    for (const surface of surfaces) {
      this.#swipe.attach(surface, { pageCount: tabs.length, getIndex: () => this.#activeIndex(),
        onSelect: (index) => this.#select(this.#current.tabs[index].key) });
    }
    this.#rowScroll.attach(row);
    this.#current = { tabs, tabNodes, pages, row, panel, surfaces, unbinders, onSocketItemActivate, onWarning, onTabSelect,
      candidateKey: null, candidates: null };
    this.#apply();
    return block;
  }

  #renderTab(tab, { onSocketActivate, onSocketLongPress, onWarning, inlineChoices, unbinders }) {
    const node = this.#dom.element("div", `inventory-editor-tabs__tab inventory-editor-tabs__tab--${tab.kind}`);
    node.dataset.tabKey = tab.key;
    if (tab.kind === "socket") {
      const filled = Boolean(tab.item);
      const highlighted = tab.socket.highlighted === true;
      const isBlocked = !filled && ["locked", "unavailable"].includes(tab.socket.state);
      node.classList.toggle("inventory-editor-tabs__tab--highlighted", highlighted);
      // Spec 092: tapping an ordinary filled cell only shows its parameters; when highlighted as a placement target for
      // a selected inventory item (TK-434), tapping activates the socket to replace its item.
      // Inline: no stock still opens the page with the shop stub. Locked prerequisites, and every unavailable cell
      // beside the item list, retain their warning.
      const activate = isBlocked
        ? () => (tab.socket.canSelectCompatibleItem && inlineChoices() ? this.#showByTap(tab.key) : onWarning?.(tab.socket.warning))
        : filled && !highlighted
          ? () => this.#showByTap(tab.key)
          : () => {
              this.#showByTap(tab.key);
              onSocketActivate?.(tab.socket);
            };
      // Tabs show only the item; its scales live in the parameters (spec 093).
      // TK-435: the entire tab surface owns clicks and filled-cell long-presses (including the expanded active tab's
      // free width and padding), while the progress indicator stays centered over the item card.
      const field = this.#items.renderSlot({ ...tab.socket, highlighted: false }, {
        variant: "socket", showAttachments: false, showResourceMeter: false, showTooltip: false,
      });
      node.appendChild(field);
      const card = filled ? this.#firstCard(field) : null;
      this.#bindTabInteraction(node, {
        onActivate: activate,
        onLongPress: filled && onSocketLongPress ? () => onSocketLongPress(tab.socket) : null,
        progressHost: card || node,
        unbinders,
      });
      if (highlighted) {
        const highlight = this.#dom.element("span", "inventory-editor-tabs__highlight");
        highlight.setAttribute("aria-hidden", "true");
        node.appendChild(highlight);
      }
      return node;
    }
    // TK-249.2: root and view tabs represent cells (variant "socket"), showing an equipped item's switcherIconAsset when present.
    const card = this.#items.renderItem(tab.item, { variant: "socket", showAttachments: false, showMetadata: false,
      showResourceMeter: false, showTooltip: false, equippedArt: true });
    const name = tab.label || tab.item?.name || "Предмет";
    card.setAttribute("aria-label", tab.kind === "root" ? this.#labels.root(name) : this.#labels.view(name));
    card.title = card.getAttribute("aria-label");
    node.appendChild(card);
    this.#bindTabInteraction(node, { onActivate: () => this.#showByTap(tab.key), unbinders });
    return node;
  }

  #bindTabInteraction(node, { onActivate, onLongPress = null, progressHost = node, unbinders }) {
    if (this.#longPress && typeof onLongPress === "function") {
      const unbind = this.#longPress.bind(node, {
        onClick: onActivate,
        onLongPress,
        durationMs: this.#longPressDurationMs,
        progressHost,
      });
      if (typeof unbind === "function") unbinders.push(unbind);
      return;
    }
    if (typeof onActivate === "function") {
      node.addEventListener("click", onActivate);
      unbinders.push(() => node.removeEventListener("click", onActivate));
    }
  }

  #firstCard(field) {
    const well = field?.children?.[0];
    const candidate = well?.children?.[0];
    return candidate?.classList?.contains("inventory-item-card") ? candidate : null;
  }

  #renderPage(tab) {
    const page = this.#dom.element("div", "inventory-editor-tabs__page");
    page.dataset.tabKey = tab.key;
    const parameters = tab.item ? this.#parameters.render(tab.item) : null;
    if (parameters) page.appendChild(parameters);
    else {
      const name = tab.label || tab.item?.name || "Предмет";
      // An empty cell shows no "<cell>: empty" line (owner, 2026-10-17); it stays the page's accessible name.
      if (tab.item) page.appendChild(this.#dom.element("p", "inventory-editor-tabs__empty", this.#labels.noParameters(name)));
      else page.setAttribute("aria-label", this.#labels.emptyCell(name));
      if (!tab.item && tab.socket?.warning) {
        page.appendChild(this.#dom.element("p", "inventory-editor-tabs__empty", tab.socket.warning));
      }
    }
    return page;
  }

  #renderCandidates(socket, { onSocketItemActivate, onWarning }) {
    const candidates = this.#dom.element("div", "inventory-editor-tabs__candidates");
    candidates.setAttribute("aria-label", this.#labels.compatibleItems(socket.label));
    const items = socket.compatibleItems || [];
    if (items.length) {
      const grid = this.#dom.element("div", "inventory-editor-tabs__candidate-grid");
      for (const item of items) {
        grid.appendChild(this.#items.renderInventoryItem(item, {
          onActivate: () => onSocketItemActivate?.(socket, item),
        }));
      }
      candidates.appendChild(grid);
    } else {
      const shop = this.#dom.button("inventory-action inventory-action--muted", this.#labels.shop);
      shop.addEventListener("click", () => onWarning?.(this.#labels.shopInDevelopment));
      candidates.appendChild(shop);
    }
    return candidates;
  }

  // A tap shows the tab's parameters and brings the tab row to the top of the editor, as far as the content allows.
  #showByTap(key) {
    this.#select(key);
    this.#scrollAligner.alignToTop(this.#current.row);
  }

  #activeIndex() {
    return this.#current.tabs.findIndex((tab) => tab.key === this.#activeKey);
  }

  #select(key) {
    if (key === this.#activeKey) return;
    this.#activeKey = key;
    this.#apply();
    this.#current.tabNodes[this.#activeIndex()].scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  // Left/Right/Home/End only switch the page, like a swipe; Enter/Space stay with the focused tab's own button.
  #key(event) {
    const last = this.#current.tabs.length - 1;
    const index = this.#activeIndex();
    const next = event.key === "ArrowRight" ? Math.min(last, index + 1)
      : event.key === "ArrowLeft" ? Math.max(0, index - 1)
        : event.key === "Home" ? 0 : event.key === "End" ? last : -1;
    if (next < 0) return;
    event.preventDefault();
    this.#select(this.#current.tabs[next].key);
  }

  #apply() {
    const index = this.#activeIndex();
    this.#current.tabNodes.forEach((node, position) => {
      node.classList.toggle("inventory-editor-tabs__tab--active", position === index);
      if (position === index) node.setAttribute("aria-current", "true");
      else node.removeAttribute("aria-current");
    });
    this.#current.pages.forEach((page, position) => { page.hidden = position !== index; });
    // Only the visible empty cell needs a candidate grid; multiple hook slots must not multiply the inventory DOM.
    const tab = this.#current.tabs[index];
    this.#current.onTabSelect?.(tab);
    const candidateKey = !tab.item && tab.socket?.canSelectCompatibleItem ? tab.key : null;
    if (candidateKey !== this.#current.candidateKey) {
      this.#current.candidates?.remove();
      this.#current.candidates = candidateKey ? this.#renderCandidates(tab.socket, this.#current) : null;
      this.#current.candidateKey = candidateKey;
      if (this.#current.candidates) this.#current.pages[index].appendChild(this.#current.candidates);
    }
    this.#current.panel.classList.toggle("inventory-editor-tabs__panel--first-active", index === 0);
    // A growing active last tab reaches the row's right edge; a lone root tab keeps half the width (spec 091).
    this.#current.panel.classList.toggle("inventory-editor-tabs__panel--last-active",
      this.#current.tabs.length > 1 && index === this.#current.tabs.length - 1);
  }
}

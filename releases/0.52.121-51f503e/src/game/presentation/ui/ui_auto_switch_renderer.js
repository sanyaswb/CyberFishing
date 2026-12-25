import { createItemPlaceholderIcon } from "../inventory/inventory_icons.js";

export class UiAutoSwitchRenderer {
  #dom;
  #bindings = new WeakMap();
  #longPressController;
  #longPressDurationMs;
  #longPressActivationDelayMs;

  constructor({ domFactory, longPressController = null, longPressDurationMs = null, longPressActivationDelayMs }) {
    this.#dom = domFactory;
    this.#longPressController = longPressController;
    this.#longPressDurationMs = longPressDurationMs;
    this.#longPressActivationDelayMs = longPressActivationDelayMs;
  }

  create({ id, name, modeLabel, items = [], placeholderAsset, checked = false,
    slots = null, onSlotActivate = null, onSlotLongPress = null,
    disabled = false, stock = 0, onChange = null, className = "", variant = "equipment", activateUnavailable = false }) {
    const compact = variant === "control";
    const label = this.#dom.element(compact ? "label" : "div", `inventory-toggle ${compact ? "inventory-toggle--control " : ""}${className}`.trim());
    const content = this.#dom.element("span", "inventory-toggle__items");
    content.setAttribute("aria-label", name);
    const input = this.#dom.element("input", "inventory-toggle__input");
    if (id) input.id = id;
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    const change = () => {
      if (input.disabled) return;
      this.update(label, { checked: input.checked });
      onChange?.(input.checked);
    };
    input.addEventListener("change", change);
    const control = this.#dom.element("span", "inventory-toggle__control");
    control.setAttribute("aria-hidden", "true");
    const count = this.#dom.element("span", "inventory-toggle__count");
    if (!compact) control.append(count);
    control.append(this.#dom.element("span", "inventory-toggle__thumb", "A"));
    if (!compact) label.append(content);
    const switchHost = compact ? label : this.#dom.element("label", "inventory-toggle__switch");
    switchHost.append(input, control);
    if (!compact) label.append(switchHost);
    this.#bindings.set(label, { input, count, change, modeLabel, compact, content,
      name, placeholderAsset, onSlotActivate, onSlotLongPress, activateUnavailable, stock: 0, slots: [], slotBindings: [] });
    this.update(label, { checked, disabled, stock, slots: slots || items.map((item) => ({ item, available: true })) });
    return label;
  }

  update(label, { checked, disabled, stock, modeLabel, slots } = {}) {
    const binding = this.#bindings.get(label);
    if (!binding) return;
    if (checked !== undefined) binding.input.checked = Boolean(checked);
    label.classList.toggle("inventory-toggle--automatic", binding.input.checked);
    if (disabled !== undefined) {
      binding.input.disabled = Boolean(disabled);
      label.classList.toggle("inventory-toggle--disabled", Boolean(disabled));
    }
    if (stock !== undefined) binding.stock = Math.max(0, Math.floor(Number(stock) || 0));
    if (slots) binding.slots = slots;
    const equippedCount = binding.slots.filter((slot) => slot.item).length;
    const displayedCount = String(binding.input.checked ? binding.stock : equippedCount);
    if (binding.count.textContent !== displayedCount) binding.count.textContent = displayedCount;
    if (!binding.compact) this.#updateSlots(label, binding, binding.slots);
    if (modeLabel !== undefined) binding.modeLabel = modeLabel;
    binding.input.setAttribute("aria-label", binding.compact ? binding.modeLabel :
      `${binding.modeLabel}. ${binding.input.checked ? "Доступно в інвентарі" : "Споряджено"}: ${binding.count.textContent}`);
  }

  #updateSlots(label, binding, slots) {
    const source = slots.length ? slots : [{ item: null, available: false }];
    while (binding.slotBindings.length > source.length) {
      const { media, click, pointerDown, unbindHold } = binding.slotBindings.pop();
      unbindHold?.();
      media.removeEventListener("click", click);
      media.removeEventListener("pointerdown", pointerDown);
      media.remove();
    }
    source.forEach((slot, index) => {
      let nodes = binding.slotBindings[index];
      if (!nodes) {
        const media = this.#dom.button("inventory-toggle__item", "");
        const artwork = this.#dom.element("span", "inventory-toggle__artwork");
        const count = this.#dom.element("span", "inventory-toggle__item-count");
        const click = event => {
          if (nodes.suppressClick && event.detail !== 0) {
            nodes.suppressClick = false;
            event.preventDefault(); event.stopImmediatePropagation?.(); event.stopPropagation(); return;
          }
          if (!media.disabled) binding.onSlotActivate?.(index);
        };
        const pointerDown = event => { if (event.isPrimary !== false && event.button === 0) nodes.suppressClick = false; };
        media.addEventListener("click", click);
        media.addEventListener("pointerdown", pointerDown);
        media.append(artwork, count);
        binding.content.appendChild(media);
        nodes = { media, artwork, count, click, pointerDown, suppressClick: false, holdItemId: undefined,
          unbindHold: null, image: null, source: undefined, icon: undefined };
        binding.slotBindings.push(nodes);
      }
      const item = slot.item;
      const holdItemId = binding.onSlotLongPress && slot.available && !slot.highlighted && !binding.input.disabled
        ? item?.instanceId || null : null;
      if (nodes.holdItemId !== holdItemId) {
        nodes.unbindHold?.();
        nodes.holdItemId = holdItemId;
        nodes.unbindHold = holdItemId ? this.#longPressController?.bind(nodes.media, {
          durationMs: this.#longPressDurationMs, activationDelayMs: this.#longPressActivationDelayMs,
          progressHost: nodes.artwork,
          onLongPress: () => { nodes.suppressClick = true; binding.onSlotLongPress(index, holdItemId); },
        }) : null;
      }
      const stock = Math.max(0, Math.floor(Number(slot.stock) || 0));
      const title = `${binding.name} ${index + 1}${item ? `: ${item.name || binding.name}. Доступно в інвентарі: ${stock}` : ""}`;
      if (nodes.media.title !== title) {
        nodes.media.title = title;
        nodes.media.setAttribute("aria-label", title);
      }
      nodes.media.disabled = !slot.available && !binding.activateUnavailable;
      nodes.media.setAttribute("aria-disabled", String(!slot.available));
      nodes.media.classList.toggle("inventory-toggle__item--available", slot.available === true);
      nodes.media.classList.toggle("inventory-toggle__item--highlighted", slot.highlighted === true);
      nodes.media.setAttribute("aria-pressed", String(slot.highlighted === true));
      const imageSource = item ? item.switcherIconAsset || item.iconAsset || "" : binding.placeholderAsset;
      const icon = String(item?.icon || "");
      if (nodes.source !== imageSource || nodes.icon !== icon) {
        // TK-433: header bait/chum circles are ~32..38 CSS px; use --low.webp directly without requesting full 1024px art.
        nodes.image = this.#dom.image(imageSource, "", { preferLow: true });
        // TK-235: the image's box from its registry size, set once per image node.
        const fit = nodes.image ? UiAutoSwitchRenderer.circleFit(this.#dom.sizeOf(imageSource)) : null;
        if (fit) {
          nodes.image.style.setProperty("--inventory-toggle-art-width", String(fit.width));
          nodes.image.style.setProperty("--inventory-toggle-art-height", String(fit.height));
        }
        const visual = nodes.image || createItemPlaceholderIcon(this.#dom, icon, "inventory-toggle__icon");
        visual.setAttribute("aria-hidden", "true");
        nodes.visual?.remove();
        nodes.artwork.appendChild(visual);
        nodes.visual = visual;
        nodes.source = imageSource;
        nodes.icon = icon;
      }
      if (nodes.image) {
        nodes.image.className = item ? "inventory-toggle__image" : "inventory-toggle__placeholder";
        nodes.image.setAttribute("aria-hidden", "true");
      }
      nodes.count.hidden = !item || slot.showCount === false;
      const displayedCount = String(binding.input.checked ? stock : item ? 1 : 0);
      if (nodes.count.textContent !== displayedCount) nodes.count.textContent = displayedCount;
    });
    label.classList.toggle("inventory-toggle--multiple", source.length > 1);
    label.classList.toggle("inventory-toggle--equipped", source.some((slot) => slot.item));
  }

  // TK-235: the largest box of the image's own proportion inside the circle, as shares of the circle's inner diameter:
  // a = width / height, width = a / sqrt(1 + a²), height = 1 / sqrt(1 + a²) (its diagonal is the diameter). null
  // without a known size: CSS keeps the inscribed square (1 / sqrt(2)).
  static circleFit(size) {
    const aspect = size && size.width > 0 && size.height > 0 ? size.width / size.height : null;
    if (aspect === null) return null;
    const diagonal = Math.sqrt(1 + aspect * aspect);
    return { width: Number((aspect / diagonal).toFixed(4)), height: Number((1 / diagonal).toFixed(4)) };
  }

  dispose(label) {
    const binding = this.#bindings.get(label);
    if (binding) binding.input.removeEventListener("change", binding.change);
    for (const { media, click, pointerDown, unbindHold } of binding?.slotBindings || []) {
      unbindHold?.();
      media.removeEventListener("click", click);
      media.removeEventListener("pointerdown", pointerDown);
    }
    this.#bindings.delete(label);
  }
}

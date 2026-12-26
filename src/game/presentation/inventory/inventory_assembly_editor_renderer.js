import { createInventorySlotIcon } from "./inventory_slot_icons.js";

// Item editor in every layout (spec 091 on phones, spec 094 on wide screens): the actions panel, the root item's
// preview and the tabs block (the item, its cells, nested items) joined to the active tab's parameters.
export class InventoryAssemblyEditorRenderer {
  #dom;
  #itemRenderer;
  #parametersRenderer;
  #rodRemovalRenderer;
  #tabsRenderer;
  #scrollbarEnabled;
  #deviceControlsRenderer;
  #assemblyPreviewRenderer;

  constructor({
    domFactory,
    itemRenderer,
    parametersRenderer = null,
    rodRemovalRenderer,
    tabsRenderer,
    scrollbarEnabled = false,
    deviceControlsRenderer = null,
    assemblyPreviewRenderer = null,
  } = {}) {
    this.#dom = domFactory;
    this.#itemRenderer = itemRenderer;
    this.#parametersRenderer = parametersRenderer;
    this.#rodRemovalRenderer = rodRemovalRenderer;
    this.#tabsRenderer = tabsRenderer;
    this.#scrollbarEnabled = scrollbarEnabled;
    // A device's own controls under its preview (spec 142: the radio): { supports(item), render() }.
    this.#deviceControlsRenderer = deviceControlsRenderer;
    // Progressive Spine assembly preview for items with skin.assembly.animation (spec 193): { supports, mount, detach, dispose }.
    this.#assemblyPreviewRenderer = assemblyPreviewRenderer;
  }

  render(
    model,
    {
      onSocketActivate = null,
      onEquip = null,
      onUnequip = null,
      onDisassemble = null,
      onBack = null,
      onWarning = null,
      onPowerBlocked = null,
      onRodRemovalChoice = null,
      onRodRemovalSave = null,
      onSocketLongPress = null,
      onSocketItemActivate = null,
      onReturnToKeepnet = null,
      onUse = null,
      inlineChoices = () => true,
    } = {},
  ) {
    const editor = this.#dom.element(
      "section",
      "inventory-assembly-editor inventory-panel inventory-panel--full-height",
    );
    const workspace = this.#dom.element(
      "div",
      "inventory-assembly-editor__workspace",
    );
    editor.classList.toggle("inventory-assembly-editor--scrollbar-hidden", !this.#scrollbarEnabled);
    if (model.rodRemovalStep) {
      this.#assemblyPreviewRenderer?.detach?.();
      this.#tabsRenderer?.dispose?.();
      editor.appendChild(this.#rodRemovalRenderer.render(model, {
        onChoice: onRodRemovalChoice, onSave: onRodRemovalSave,
      }));
      return editor;
    }
    // TK-430.2: tabsRenderer.render invokes onTabSelect synchronously for the active tab, so avoid pre-mounting a
    // duplicate root card/canvas here; fall back to rendering the root visual only when tabsRenderer returns null.
    const visual = this.#dom.element(
      "div",
      "inventory-assembly-editor__visual",
    );
    workspace.appendChild(visual);
    editor.append(this.#renderActions(model, {
      onEquip,
      onUnequip,
      onDisassemble,
      onBack,
      onWarning,
      onReturnToKeepnet,
      onUse,
    }), workspace);
    if (this.#deviceControlsRenderer?.supports(model.root)) {
      editor.appendChild(this.#deviceControlsRenderer.render({
        onWarning,
        onPowerBlocked,
      }));
    }
    // The preview swipes the tabs too (spec 092).
    const tabs = this.#tabsRenderer.render(model,
      {
        onSocketActivate,
        onSocketLongPress,
        onSocketItemActivate,
        onWarning,
        inlineChoices,
        onTabSelect: (tab) => this.#updateVisual(visual, tab, model.root, model),
      },
      { swipeSurfaces: [visual] });
    if (tabs) editor.appendChild(tabs);
    else if (model.root) {
      visual.appendChild(this.#renderVisualContent({ kind: "root", item: model.root }, model.root, model));
    }
    return editor;
  }

  // A newly opened editor shows its root item's parameters first (spec 091).
  resetView() {
    this.#assemblyPreviewRenderer?.detach?.();
    this.#tabsRenderer.resetView();
  }

  dispose() {
    this.#assemblyPreviewRenderer?.dispose?.();
    this.#tabsRenderer?.dispose?.();
  }

  // Timer updates refresh every tab page's parameters in place (each cell's item, equal items included).
  updateDynamicVisuals(host, model) {
    for (const item of this.#tabsRenderer.items(model)) this.#parametersRenderer.update(host, item);
  }

  #updateVisual(visual, tab, rootItem, model) {
    const content = this.#renderVisualContent(tab, rootItem, model);
    if (this.#dom?.replaceChildren) {
      this.#dom.replaceChildren(visual, content);
    } else if (visual.replaceChildren) {
      visual.replaceChildren(content);
    } else {
      while (visual.firstChild) visual.removeChild(visual.firstChild);
      if (content) visual.appendChild(content);
    }
  }

  #renderVisualContent(tab, rootItem, model = null) {
    const item = tab?.item || (tab?.kind === "root" ? rootItem : null);
    if (item) {
      const card = this.#itemRenderer.renderItem(item, {
        variant: "assembly-root",
        frameless: true,
        wholeArt: true,
        showAttachments: false,
        showMetadata: false,
        showResourceMeter: false,
        showTooltip: !this.#parametersRenderer?.hasParameters(item),
      });
      if (tab?.kind === "root" && this.#assemblyPreviewRenderer?.supports?.(item)) {
        this.#assemblyPreviewRenderer.mount(card, { rootItem: item, sockets: model?.sockets || [] });
      } else {
        this.#assemblyPreviewRenderer?.detach?.();
      }
      return card;
    }
    this.#assemblyPreviewRenderer?.detach?.();
    const empty = this.#dom.element("div", "inventory-assembly-editor__empty");
    const slotId = tab?.socket?.slotId || "";
    const icon = createInventorySlotIcon(this.#dom, slotId, "inventory-assembly-editor__empty-icon");
    if (icon) {
      icon.setAttribute("aria-hidden", "true");
      empty.appendChild(icon);
    }
    return empty;
  }

  #renderActions(
    model,
    { onEquip, onUnequip, onDisassemble, onBack, onWarning, onReturnToKeepnet, onUse },
  ) {
    const actions = this.#dom.element(
      "div",
      "inventory-assembly-editor__actions",
    );
    actions.append(
      // Spec 165 A2: a bait offered for a taken cell replaces it; the command decides the same way as a card tap.
      ...(model.showEquip ? [this.#actionButton(
        model.equipAction === "replace" ? "Замінити" : "Спорядити",
        "inventory-action--primary",
        model.canEquip,
        () => {
          if (!model.canEquip) return onWarning?.(model.equipWarning);
          onEquip?.();
        },
      )] : []),
      ...(model.showUnequip ? [this.#actionButton("Зняти", "", model.equipped && model.canUnequip, () => {
        if (!model.equipped || !model.canUnequip) {
          return onWarning?.(
            model.unequipWarning || "Цей стек не споряджений",
          );
        }
        onUnequip?.();
      })] : []),
      ...(model.showDisassemble ? [this.#actionButton(
        "Розібрати",
        "inventory-action--danger",
        model.canDisassemble,
        () => {
          if (!model.canDisassemble) {
            return onWarning?.(model.disassembleWarning);
          }
          onDisassemble?.();
        },
      )] : []),
      // Spec 179 stage F (TK-340): an item used whole (a drink).
      ...(model.showUse ? [this.#actionButton(model.useLabel, "inventory-action--primary", true, () => onUse?.())] : []),
      // Spec 163 D6: a live bait stack goes back to the keepnet view.
      ...(model.showReturnToKeepnet ? [this.#actionButton("В садок", "inventory-action--primary", true,
        () => onReturnToKeepnet?.())] : []),
      this.#actionButton("Назад", "inventory-action--muted", true, () => onBack?.()),
    );
    return actions;
  }

  #actionButton(label, modifier, enabled, action) {
    const classes = ["inventory-assembly-editor__button inventory-action", modifier]
      .filter(Boolean)
      .join(" ");
    const button = this.#dom.button(classes, label);
    button.classList.toggle("inventory-action--disabled", !enabled);
    button.setAttribute("aria-disabled", String(!enabled));
    button.addEventListener("click", action);
    return button;
  }
}

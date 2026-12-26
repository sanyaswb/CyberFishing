import { createItemPlaceholderIcon } from "./inventory_icons.js";

export class InventoryAttachmentBadgeRenderer {
  #dom;
  #rarityDomAdapter;

  constructor({ domFactory, rarityDomAdapter = null } = {}) {
    this.#dom = domFactory;
    this.#rarityDomAdapter = rarityDomAdapter;
  }

  render(host, attachments = []) {
    if (!host) return;
    const groups = this.#groupAttachments(attachments);
    for (const [placement, entries] of groups) {
      const side = ["hook", "reel-line"].includes(placement);
      host.classList.add(side
        ? "inventory-item-card__content--side-slots"
        : "inventory-item-card__content--bottom-slots");
      host.style.setProperty(side
        ? "--inventory-side-slot-count"
        : "--inventory-bottom-slot-count", entries.length);
      const cluster = this.#dom.element(
        "span",
        `inventory-attachments inventory-attachments--${placement}`,
      );
      cluster.setAttribute("aria-hidden", "true");
      cluster.style.setProperty("--inventory-badge-count", entries.length);
      entries.forEach((attachment) => {
        cluster.appendChild(this.#createBadge(attachment));
      });
      host.appendChild(cluster);
    }
  }

  #groupAttachments(attachments) {
    const groups = new Map();
    for (const attachment of Array.isArray(attachments) ? attachments : []) {
      if (!attachment) continue;
      const placement = this.#resolvePlacement(attachment);
      if (!groups.has(placement)) groups.set(placement, []);
      groups.get(placement).push(attachment);
    }
    return groups;
  }

  #resolvePlacement(attachment) {
    const explicit = String(attachment.placement || "");
    const known = ["reel-line", "hook", "bottom", "boat-cargo"];
    if (known.includes(explicit)) return explicit;

    const kind = String(attachment.kind || attachment.role || "");
    if (["line", "reelLine", "reel-line"].includes(kind)) {
      return "reel-line";
    }
    if (["hook", "feederHook", "feeder-hook"].includes(kind)) {
      return "hook";
    }
    if (["boatCargo", "boat-cargo", "cargo"].includes(kind)) {
      return "boat-cargo";
    }
    return "bottom";
  }

  #createBadge(attachment) {
    const badge = this.#dom.element("span", "inventory-attachment-badge");
    badge.title = String(attachment.name || attachment.label || "Порожній відсік");
    if (attachment.empty === true) {
      badge.classList.add("inventory-attachment-badge--empty");
      return badge;
    }
    if (attachment.rarity) this.#rarityDomAdapter?.apply?.(badge, attachment.rarity);

    // TK-432: attachment badges are 26..36 CSS px (~78..108 physical px at DPR 3); keep them on --low.webp (140..256 px)
    // instead of forcing progressive full-res 1024px downloads and decoding 16x extra pixels per badge.
    const image = this.#dom.image(attachment.iconAsset, "", { preferLow: true });
    if (image) {
      image.className = "inventory-attachment-badge__image";
      badge.appendChild(image);
    } else {
      badge.appendChild(createItemPlaceholderIcon(this.#dom, attachment.icon, "inventory-attachment-badge__icon"));
    }
    return badge;
  }
}

export class InventoryDomFactory {
  #document;
  #assets;
  #progressive;

  // assets: the AssetRegistry; images and sprite icons are named by asset id (spec 157 R16). A factory without it
  // still builds elements, but asking it for an asset's file is an error.
  // progressive: { isReady(id), request(ids) -> Promise<{ status }> } (the asset load plan's facade, spec 157 R17) or
  // null: an image whose file has not loaded shows its low-quality copy first, then the full file in the same element.
  constructor(documentRef = globalThis.document, { assets = null, progressive = null } = {}) {
    if (!documentRef?.createElement) {
      throw new TypeError("InventoryDomFactory requires a document");
    }
    this.#document = documentRef;
    this.#assets = assets;
    this.#progressive = progressive;
  }

  // Browser lookup for cold Bootstrap mounting; preserve live document, receiver and missing-global errors.
  static getElementById(id) {
    if (!("document" in globalThis)) throw new globalThis.ReferenceError("document is not defined");
    return globalThis.document.getElementById(id);
  }

  get document() {
    return this.#document;
  }

  get view() {
    return this.#document.defaultView || globalThis.window;
  }

  element(tagName, className = "", text = null) {
    const element = this.#document.createElement(tagName);
    if (className) element.className = className;
    if (text !== null && text !== undefined) {
      element.textContent = String(text);
    }
    return element;
  }

  button(className, label, { disabled = false, title = "" } = {}) {
    const button = this.element("button", className, label);
    button.type = "button";
    button.disabled = disabled;
    if (title) button.title = title;
    return button;
  }

  // An image by asset id, or null without one. Spec 157 R6: lazy (set before src) so an image of a hidden view, such
  // as the closed inventory, is not requested until it is shown; the asset load plan's third layer warms them.
  // TK-432: preferLow keeps tiny thumbnails (e.g. 26..36px attachment badges) on the compact --low.webp copy without
  // triggering progressive.request for the full 1024px file (falling back to full only if --low fails to load).
  image(assetId, alternativeText = "", { preferLow = false } = {}) {
    const source = this.assetUrl(assetId);
    if (!source) return null;
    const image = this.element("img");
    image.loading = "lazy";
    image.decoding = "async";
    if (preferLow) {
      const low = this.#assets.lowPathOf(assetId);
      if (low) this.#showLowOnly(image, low, source);
      else image.src = source;
    } else {
      const low = this.#progressive && !this.#progressive.isReady(assetId) ? this.#assets.lowPathOf(assetId) : null;
      if (low) this.#showLowFirst(image, assetId, low, source);
      else image.src = source;
    }
    image.alt = alternativeText;
    image.draggable = false;
    return image;
  }

  #showLowOnly(image, low, fallback) {
    image.addEventListener("error", () => {
      if (image.getAttribute("src") === low) image.src = fallback;
    }, { once: true });
    image.src = low;
  }

  // Spec 157 R17: the copy shows first (the same proportion, so the box does not move); once it is shown the full file
  // is requested ahead of the background and replaces it after decoding. A failed copy falls back to the full file at
  // once; a failed full file keeps the copy.
  #showLowFirst(image, assetId, low, full) {
    image.addEventListener("load", () => {
      if (image.getAttribute("src") !== low) return;
      Promise.resolve(this.#progressive.request([assetId])).then((outcome) => {
        if (outcome?.status === "ready" && image.getAttribute("src") === low) image.src = full;
      });
    }, { once: true });
    image.addEventListener("error", () => {
      if (image.getAttribute("src") === low) image.src = full;
    }, { once: true });
    image.src = low;
  }

  // The file of an asset ("" without an id), for views that set the source of an element they keep.
  assetUrl(assetId) {
    if (!assetId) return "";
    if (!this.#assets) throw new TypeError("InventoryDomFactory requires assets for asset images");
    return this.#assets.pathOf(assetId);
  }

  // The compact low-quality copy of an image asset ("" without one), for small toolbar/badge buttons (TK-433).
  lowAssetUrl(assetId) {
    if (!assetId) return "";
    if (!this.#assets) throw new TypeError("InventoryDomFactory requires assets for asset images");
    return this.#assets.lowPathOf?.(assetId) || "";
  }

  // An image asset's size in pixels { width, height } from the registry, or null (no id, a vector): lets a view fit an
  // image by its proportion before it loads, without measuring the DOM (TK-235).
  sizeOf(assetId) {
    if (!assetId) return null;
    if (!this.#assets) throw new TypeError("InventoryDomFactory requires assets for asset sizes");
    return this.#assets.sizeOf(assetId);
  }

  // A decorative sprite icon: <svg><use href="sprite.svg#symbol"/></svg> inherits currentColor from its parent;
  // spriteAsset is the sprite's asset id.
  svgIcon(spriteAsset, symbol, className = "") {
    const href = `${this.assetUrl(spriteAsset)}#${symbol}`;
    const namespace = "http://www.w3.org/2000/svg";
    const icon = this.#document.createElementNS(namespace, "svg");
    if (className) icon.setAttribute("class", className);
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    icon.setAttribute("focusable", "false");
    const use = this.#document.createElementNS(namespace, "use");
    use.setAttribute("href", href);
    icon.appendChild(use);
    return icon;
  }

  replaceChildren(container, ...children) {
    if (!container) return;
    container.replaceChildren(...children.filter(Boolean));
  }
}

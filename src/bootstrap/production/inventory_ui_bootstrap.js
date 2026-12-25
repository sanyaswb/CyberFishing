import { HorizontalScrollController } from "../../platform/browser/dom/horizontal_scroll_controller.js";
import { InventoryActionContract } from "../../game/presentation/inventory/inventory_action_contract.js";
import { InventoryActionType } from "../../game/presentation/inventory/inventory_action_type.js";
import { InventoryFacadeContract } from "../../game/presentation/inventory/inventory_facade_contract.js";
import { InventoryViewModelNormalizer } from "../../game/presentation/inventory/inventory_view_model_normalizer.js";
import { InventoryAssemblyParameterSectionResolver } from "../../game/presentation/inventory/inventory_assembly_parameter_section_resolver.js";
import { InventoryAttachmentBadgeRenderer } from "../../game/presentation/inventory/inventory_attachment_badge_renderer.js";
import { InventoryBalanceParameterResolver } from "../../game/presentation/inventory/inventory_balance_parameter_resolver.js";
import { InventoryDomFactory } from "../../platform/browser/dom/inventory_dom_factory.js";
import { InventoryHeaderRenderer } from "../../game/presentation/inventory/inventory_header_renderer.js";
import { InventoryLoadRenderer } from "../../game/presentation/inventory/inventory_load_renderer.js";
import { InventoryScaleRenderer } from "../../game/presentation/inventory/inventory_scale_renderer.js";
import { InventoryCollectionPagerRenderer } from "../../game/presentation/inventory/inventory_collection_pager_renderer.js";
import { SwipePagerController } from "../../platform/browser/dom/swipe_pager_controller.js";
import { INVENTORY_LOAD_METER_CONFIG } from "../../game/presentation/inventory/inventory_load_meter_config.js";
import { InventoryGridRenderer } from "../../game/presentation/inventory/inventory_grid_renderer.js";
import { InventoryItemCardRenderer } from "../../game/presentation/inventory/inventory_item_card_renderer.js";
import { InventoryItemParametersRenderer } from "../../game/presentation/inventory/inventory_item_parameters_renderer.js";
import { InventoryItemParametersResolver } from "../../game/presentation/inventory/inventory_item_parameters_resolver.js";
import { InventoryLoadoutPanelRenderer } from "../../game/presentation/inventory/inventory_loadout_panel_renderer.js";
import { InventorySectionTabsRenderer } from "../../game/presentation/inventory/inventory_section_tabs_renderer.js";
import { InventoryBackpackSummaryRenderer } from "../../game/presentation/inventory/inventory_backpack_summary_renderer.js";
import { INVENTORY_SECTIONS } from "../../game/presentation/inventory/inventory_sections.js";
import { InventoryLongPressController } from "../../platform/browser/dom/inventory_long_press_controller.js";
import { InventoryPickCancelController } from "../../platform/browser/dom/inventory_pick_cancel_controller.js";
import { BrowserTimeoutScheduler } from "../../platform/browser/time/browser_timeout_scheduler.js";
import { InventoryResourceMeterRenderer } from "../../game/presentation/inventory/inventory_resource_meter_renderer.js";
import { InventoryResourceMeterResolver } from "../../game/presentation/inventory/inventory_resource_meter_resolver.js";
import { InventorySavedLoadoutPreviewRenderer } from "../../game/presentation/inventory/inventory_saved_loadout_preview_renderer.js";
import { InventoryTooltipPresenter } from "../../game/presentation/inventory/inventory_tooltip_presenter.js";
import { InventoryUI } from "../../game/presentation/inventory/inventory_ui.js";
import { KeepnetSectionView } from "../../game/presentation/keepnet/keepnet_section_view.js";
import { KeepnetViewModel } from "../../game/presentation/keepnet/keepnet_view_model.js";
import { KeepnetCardRenderer } from "../../game/presentation/keepnet/keepnet_card_renderer.js";
import { KeepnetOverviewRenderer } from "../../game/presentation/keepnet/keepnet_overview_renderer.js";
import { KeepnetFiltersRenderer } from "../../game/presentation/keepnet/keepnet_filters_renderer.js";
import { KEEPNET_ART_STAGES } from "../../game/presentation/keepnet/keepnet_art_config.js";
import { KeepnetFillImageResolver } from "../../game/presentation/keepnet/keepnet_fill_image_resolver.js";
import { KEEPNET_LABELS } from "../../game/presentation/keepnet/keepnet_labels.js";
import { UiCloseButtonRenderer } from "../../game/presentation/ui/ui_close_button_renderer.js";
import { UiAutoSwitchRenderer } from "../../game/presentation/ui/ui_auto_switch_renderer.js";
import { UiHintRenderer } from "../../game/presentation/ui/ui_hint_renderer.js";
import { composeHintRenderer } from "./hint_renderer_composition.js";

export class InventoryUiBootstrap {
  // The keepnet is the inventory's keepnet section (spec 067); its toolbar button opens the inventory there.
  // assets: the AssetRegistry (art and sprite icons by asset id, spec 157 R16).
  static createKeepnet({ documentRef, liveBait, inventoryUI, degradationColorResolver, uiSurface = null,
    buttonMountNode = documentRef?.body, showHelp = false, assets, fishArt, progressive = null }) {
    if (!documentRef?.body?.append || typeof documentRef.createElement !== "function") return null;
    const keepnet = InventoryUiBootstrap.createKeepnetView({ documentRef, liveBait, buttonMountNode, uiSurface, assets, fishArt,
      progressive,
      degradationColorResolver, showHelp,
      openSection: () => inventoryUI.openSection("keepnet"),
      toggleSection: () => inventoryUI.toggleSection("keepnet"),
      onPagerEdge: (step) => inventoryUI.swipeSection(step) });
    inventoryUI.attachKeepnetSection(keepnet);
    return keepnet;
  }

  // The keepnet section view with the backpack's collaborators (spec 088): scale, filter rows and the swipe pager.
  // The UI catalog builds the same view without an inventory. The help button stays a component but the game hides
  // it for now (spec 089).
  static createKeepnetView({ documentRef, liveBait, buttonMountNode, uiSurface, degradationColorResolver,
    openSection, toggleSection, onPagerEdge = null, showHelp = false, assets, fishArt, progressive = null }) {
    const dom = new InventoryDomFactory(documentRef, { assets, progressive });
    const resourceMeterRenderer = new InventoryResourceMeterRenderer({ domFactory: dom, degradationColorResolver });
    const pagerConfig = INVENTORY_SECTIONS.keepnetPager;
    // Only the current fill stage loads with the view (its images); the other stages are the asset load plan's
    // layer-two group "keepnet-stages", after the first frame (spec 157 R5, R15).
    const imageResolver = new KeepnetFillImageResolver({ stages: KEEPNET_ART_STAGES });
    return new KeepnetSectionView({ documentRef, liveBait, buttonMountNode, openSection, toggleSection, onPagerEdge,
      imageResolver, shortcutIcon: { asset: INVENTORY_SECTIONS.iconSpriteAsset, symbol: "keepnet" }, assets,
      model: new KeepnetViewModel(), labels: KEEPNET_LABELS,
      overviewRenderer: new KeepnetOverviewRenderer({ domFactory: dom, labels: KEEPNET_LABELS,
        scaleRenderer: new InventoryScaleRenderer({ domFactory: dom, resourceMeterRenderer }),
        imageResolver, capacityIcon: { asset: pagerConfig.capacityIconAsset, symbol: pagerConfig.capacityIconSymbol }, fishArt, showHelp }),
      filtersRenderer: new KeepnetFiltersRenderer({ domFactory: dom, labels: KEEPNET_LABELS,
        horizontalScrollController: new HorizontalScrollController({ uiSurface }) }),
      pagerRenderer: new InventoryCollectionPagerRenderer({ domFactory: dom,
        tabsRenderer: new InventorySectionTabsRenderer({ domFactory: dom, sections: pagerConfig }),
        isPagingEnabled: InventoryUiBootstrap.#swipeEnabled(dom),
        swipeController: new SwipePagerController({ isEnabled: InventoryUiBootstrap.#swipeEnabled(dom, "--inventory-section-swipe") }),
        config: pagerConfig }),
      cards: new KeepnetCardRenderer({ documentRef, labels: KEEPNET_LABELS, fishArt, domFactory: dom }),
      hintRenderer: new UiHintRenderer({ domFactory: dom }),
      listScrollController: InventoryUiBootstrap.createListScrollController(uiSurface) });
  }

  // CSS owns separate flags for portrait collection paging and all-layout section/editor navigation.
  static #swipeEnabled(dom, property = "--inventory-swipe") {
    return (node) => dom.view.getComputedStyle(node).getPropertyValue(property).trim() === "on";
  }

  // Vertical drag-to-scroll for item and fish lists (spec 076); filters keep the horizontal default.
  static createListScrollController(uiSurface) {
    return new HorizontalScrollController({ uiSurface, axis: "y", className: "inventory-vertical-scroll",
      dragClassName: "inventory-vertical-scroll--dragging" });
  }

  // createDeviceControlsRenderer(domFactory): the controls a device's editor shows (the radio, spec 142; loaded after
  // the first frame, spec 157 R12) — { supports(item), render(options), dispose() } — or null without any.
  // assets: the AssetRegistry; every image and sprite icon of the inventory is named by asset id (spec 157 R16).
  // progressive: the asset load plan's facade (an image not yet loaded shows its low copy first, spec 157 R17) or null.
  static create({ autoMount = true, autoOpen = false, createDeviceControlsRenderer = null, assets, progressive = null,
    spineLoader = null, ...options } = {}) {
    const ui = new InventoryUI({
      ...options,
      facadeContract: InventoryFacadeContract,
      actionContract: InventoryActionContract,
      actionTypes: InventoryActionType,
      createPresentation: (presentationOptions) =>
        InventoryUiBootstrap.#createPresentation({ ...presentationOptions, createDeviceControlsRenderer, assets,
          progressive, spineLoader }),
    });
    if (autoMount) ui.mount();
    if (autoOpen) ui.open();
    return ui;
  }

  // Create the existing UI tree only after UI validates its facade/mount; keep collaborator order and overrides.
  static #createPresentation({
    documentRef,
    uiSurface,
    createDeviceControlsRenderer = null,
    assets,
    progressive,
    spineLoader = null,
    rarityDomAdapter,
    rarityVisualResolver,
    progressionDomAdapter,
    conditionDomAdapter,
    normalizer,
    longPressController,
    headerRenderer,
    loadoutRenderer,
    assemblyRenderer,
    savedLoadoutRenderer,
    inventoryRenderer,
    tooltipPresenter,
    balanceParameterResolver,
    resourceMeterResolver,
    resourceMeterRenderer,
    degradationColorResolver,
    warningTimers,
  }) {
    const LongPressController = InventoryLongPressController;
    const dom = new InventoryDomFactory(documentRef, { assets, progressive });
    const resolvedNormalizer =
      normalizer || new InventoryViewModelNormalizer();
    const resolvedLongPressController =
      longPressController || new LongPressController({
        degradationColorResolver,
      });
    const resolvedTooltipPresenter =
      tooltipPresenter ||
      new InventoryTooltipPresenter({
        documentRef,
        uiSurface,
        getView: () => dom.view,
        rarityDomAdapter,
        balanceParameterResolver:
          balanceParameterResolver ||
          new InventoryBalanceParameterResolver({
            rarityVisualResolver,
          }),
      });

    const attachmentRenderer =
      new InventoryAttachmentBadgeRenderer({
        domFactory: dom,
        rarityDomAdapter,
      });
    const resolvedResourceMeterResolver =
      resourceMeterResolver || new InventoryResourceMeterResolver();
    const resolvedResourceMeterRenderer =
      resourceMeterRenderer ||
      new InventoryResourceMeterRenderer({ domFactory: dom, degradationColorResolver });
    const scaleRenderer = new InventoryScaleRenderer({ domFactory: dom, resourceMeterRenderer: resolvedResourceMeterRenderer });
    const itemParametersResolver =
      new InventoryItemParametersResolver({
        resourceMeterResolver: resolvedResourceMeterResolver,
        progressionDomAdapter,
        rarityVisualResolver,
      });
    const itemParametersRenderer =
      new InventoryItemParametersRenderer({
        domFactory: dom,
        resolver: itemParametersResolver,
        resourceMeterRenderer: resolvedResourceMeterRenderer,
      });
    const lazyThumbnails = new LazyAssemblyThumbnailBinder({ domFactory: dom, assets, spineLoader });
    const resolvedItemRenderer = new InventoryItemCardRenderer({
      domFactory: dom,
      attachmentRenderer,
      longPressController: resolvedLongPressController,
      rarityDomAdapter,
      progressionDomAdapter,
      conditionDomAdapter,
      tooltipPresenter: resolvedTooltipPresenter,
      resourceMeterResolver: resolvedResourceMeterResolver,
      resourceMeterRenderer: resolvedResourceMeterRenderer,
      assemblyThumbnailBinder: lazyThumbnails,
    });
    const loadRenderer = new InventoryLoadRenderer({ scaleRenderer, config: INVENTORY_LOAD_METER_CONFIG });
    const resolvedHeaderRenderer =
      headerRenderer ||
      new InventoryHeaderRenderer({ domFactory: dom,
        closeButtonRenderer: new UiCloseButtonRenderer({ domFactory: dom }),
        autoSwitchRenderer: new UiAutoSwitchRenderer({ domFactory: dom,
          longPressController: resolvedLongPressController, longPressDurationMs: LongPressController.DURATION_MS,
          longPressActivationDelayMs: LongPressController.ACTIVATION_DELAY_MS }),
        loadRenderer,
      });
    const resolvedLoadoutRenderer =
      loadoutRenderer ||
      new InventoryLoadoutPanelRenderer({
        domFactory: dom,
        itemRenderer: resolvedItemRenderer,
        resourceMeterRenderer: resolvedResourceMeterRenderer,
        getEquippedLongPressDurationMs: () => LongPressController.EQUIPPED_DURATION_MS,
        loadRenderer,
        // Spec 142: the auxiliary wells scroll along the axis their layout declares (row: x, column: y).
        auxiliaryScrollController: new HorizontalScrollController({ uiSurface,
          resolveAxis: (node) => dom.view.getComputedStyle(node).getPropertyValue("--inventory-scroll-axis").trim() }),
      });
    const resolvedAssemblyRenderer =
      assemblyRenderer ||
      new LazyAssemblyEditorRenderer({
        domFactory: dom,
        createDeviceControlsRenderer,
        itemRenderer: resolvedItemRenderer,
        parametersRenderer: itemParametersRenderer,
        uiSurface,
        swipeEnabled: InventoryUiBootstrap.#swipeEnabled(dom, "--inventory-editor-swipe"),
        assets,
        thumbnailBinder: lazyThumbnails,
        longPressController: resolvedLongPressController,
      });
    const resolvedSavedLoadoutRenderer =
      savedLoadoutRenderer ||
      new InventorySavedLoadoutPreviewRenderer({
        domFactory: dom,
        itemRenderer: resolvedItemRenderer,
        parametersRenderer: itemParametersRenderer,
        parameterSectionResolver: new InventoryAssemblyParameterSectionResolver(),
      });
    const swipeEnabled = InventoryUiBootstrap.#swipeEnabled(dom);
    const sectionSwipeEnabled = InventoryUiBootstrap.#swipeEnabled(dom, "--inventory-section-swipe");
    const resolvedInventoryRenderer =
      inventoryRenderer ||
      new InventoryGridRenderer({
        domFactory: dom,
        itemRenderer: resolvedItemRenderer,
        createHorizontalScrollController: () => new HorizontalScrollController({ uiSurface }),
        listScrollController: InventoryUiBootstrap.createListScrollController(uiSurface),
        backdropAsset: INVENTORY_SECTIONS.backpackBackdropAsset,
        pagerRenderer: new InventoryCollectionPagerRenderer({ domFactory: dom,
          tabsRenderer: new InventorySectionTabsRenderer({ domFactory: dom, sections: INVENTORY_SECTIONS.backpackPager }),
          isPagingEnabled: swipeEnabled,
          swipeController: new SwipePagerController({ isEnabled: sectionSwipeEnabled }), config: INVENTORY_SECTIONS.backpackPager }),
      });
    return {
      dom,
      resolvedNormalizer,
      resolvedLongPressController,
      pickCancelController: new InventoryPickCancelController({
        timers: warningTimers || new BrowserTimeoutScheduler(dom.view), holdMs: 200,
        moveTolerancePx: InventoryLongPressController.MOVEMENT_TOLERANCE_PX,
      }),
      resolvedTooltipPresenter,
      resolvedItemRenderer,
      resolvedHeaderRenderer,
      resolvedLoadoutRenderer,
      resolvedAssemblyRenderer,
      resolvedSavedLoadoutRenderer,
      resolvedInventoryRenderer,
      sections: INVENTORY_SECTIONS,
      sectionSwipeController: new SwipePagerController({ isEnabled: sectionSwipeEnabled, positionProperty: null,
        draggingClassName: "inventory-main--swiping" }),
      sectionTabsRenderer: new InventorySectionTabsRenderer({ domFactory: dom, sections: INVENTORY_SECTIONS }),
      backpackSummaryRenderer: new InventoryBackpackSummaryRenderer({ domFactory: dom, sections: INVENTORY_SECTIONS, scaleRenderer }),
      hintRenderer: composeHintRenderer({ domFactory: dom, uiSurface, timers: warningTimers }),
    };
  }
}

// Spec 193 TK-430.1: lazily binds equipped Spine assembly snapshots to card <img> elements without importing Spine
// modules at startup. Shares one SpineBundleLoader/queue with the item editor when both are active.
class LazyAssemblyThumbnailBinder {
  #domFactory;
  #assets;
  #spineLoader;
  #modulePromise = null;
  #sharedLoader = null;
  #cache = null;
  #pending = [];
  #disposed = false;

  constructor({ domFactory, assets = null, spineLoader = null }) {
    this.#domFactory = domFactory;
    this.#assets = assets;
    this.#spineLoader = spineLoader;
  }

  loadModule() {
    if (!this.#modulePromise) {
      this.#modulePromise = import("./item_editor_feature_composition.js");
    }
    return this.#modulePromise;
  }

  ensureSharedLoader(module) {
    if (this.#disposed) return null;
    if (!this.#sharedLoader && typeof module?.composeAssemblySpineLoader === "function") {
      this.#sharedLoader = module.composeAssemblySpineLoader({
        spineLoader: this.#spineLoader,
      });
    }
    return this.#sharedLoader;
  }

  bind(image, item) {
    if (this.#disposed || !image || !this.#hasAssembledSpineParts(item)) return false;
    if (this.#cache) return this.#cache.bind(image, item);
    this.#pending.push([image, item]);
    if (this.#pending.length === 1) {
      void this.loadModule().then((module) => {
        if (this.#disposed) return;
        const sharedLoader = this.ensureSharedLoader(module);
        this.#cache = module.composeAssemblyThumbnailCache?.({
          assets: this.#assets,
          documentRef: this.#domFactory.document,
          windowRef: this.#domFactory.view,
          sharedLoader,
        }) ?? null;
        const queued = this.#pending.splice(0);
        if (this.#cache) {
          for (const [img, entry] of queued) this.#cache.bind(img, entry);
        }
      }).catch(() => {
        // Transient chunk-load error: clear pending DOM refs and allow a subsequent bind to retry.
        this.#modulePromise = null;
        this.#pending.length = 0;
      });
    }
    return true;
  }

  dispose() {
    this.#disposed = true;
    this.#pending.length = 0;
    this.#cache?.dispose?.();
    this.#cache = null;
    this.#sharedLoader?.dispose?.();
    this.#sharedLoader = null;
  }

  #hasAssembledSpineParts(item) {
    const descriptor = item?.skin?.assembly;
    if (!descriptor?.animation?.asset || !Array.isArray(item?.attachments)) return false;
    const slotId = descriptor.slotId || "";
    for (const attachment of item.attachments) {
      if (attachment && attachment.empty !== true && (!slotId || attachment.kind === slotId) && attachment.spineAttachment) {
        return true;
      }
    }
    return false;
  }
}

class LazyAssemblyEditorRenderer {
  #domFactory;
  #createDeviceControlsRenderer;
  #itemRenderer;
  #parametersRenderer;
  #uiSurface;
  #swipeEnabled;
  #assets;
  #thumbnailBinder;
  #longPressController;
  #renderer = null;
  #loading = null;

  constructor({ domFactory, createDeviceControlsRenderer, itemRenderer, parametersRenderer, uiSurface, swipeEnabled,
    assets = null, thumbnailBinder = null, longPressController = null }) {
    this.#domFactory = domFactory;
    this.#createDeviceControlsRenderer = createDeviceControlsRenderer;
    this.#itemRenderer = itemRenderer;
    this.#parametersRenderer = parametersRenderer;
    this.#uiSurface = uiSurface;
    this.#swipeEnabled = swipeEnabled;
    this.#assets = assets;
    this.#thumbnailBinder = thumbnailBinder;
    this.#longPressController = longPressController;
  }

  #getRenderer() {
    if (this.#renderer) return this.#renderer;
    const view = this.#domFactory.view;
    const compose = typeof view?.composeItemEditorRenderer === "function"
      ? view.composeItemEditorRenderer
      : null;
    if (compose) {
      this.#renderer = compose({
        domFactory: this.#domFactory,
        itemRenderer: this.#itemRenderer,
        parametersRenderer: this.#parametersRenderer,
        deviceControlsRenderer: this.#createDeviceControlsRenderer?.(this.#domFactory) ?? null,
        uiSurface: this.#uiSurface,
        swipeEnabled: this.#swipeEnabled,
        assets: this.#assets,
        longPressController: this.#longPressController,
      });
      return this.#renderer;
    }
    return null;
  }

  request() {
    const real = this.#getRenderer();
    if (real) return Promise.resolve(real);
    if (!this.#loading) {
      const load = this.#thumbnailBinder ? this.#thumbnailBinder.loadModule() : import("./item_editor_feature_composition.js");
      this.#loading = load.then((module) => {
        const sharedLoader = this.#thumbnailBinder?.ensureSharedLoader?.(module) ?? null;
        this.#renderer = module.composeItemEditorRenderer({
          domFactory: this.#domFactory,
          itemRenderer: this.#itemRenderer,
          parametersRenderer: this.#parametersRenderer,
          deviceControlsRenderer: this.#createDeviceControlsRenderer?.(this.#domFactory) ?? null,
          uiSurface: this.#uiSurface,
          swipeEnabled: this.#swipeEnabled,
          assets: this.#assets,
          sharedLoader,
          longPressController: this.#longPressController,
        });
        return this.#renderer;
      });
    }
    return this.#loading;
  }

  render(assembly, options) {
    const real = this.#getRenderer();
    if (real) return real.render(assembly, options);
    void this.request().then(() => options?.onLoaded?.());
    return this.#domFactory.element("div", "inventory-assembly-editor inventory-assembly-editor--loading");
  }

  resetView() {
    this.#renderer?.resetView();
  }

  updateDynamicVisuals(host, model) {
    this.#renderer?.updateDynamicVisuals(host, model);
  }

  dispose() {
    this.#renderer?.dispose?.();
    this.#thumbnailBinder?.dispose?.();
  }
}

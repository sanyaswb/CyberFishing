import { BoatRules } from "../../domain/rules/boat_rules.js";

export class InventoryItemTreeViewFactory {
  #boatRules = new BoatRules();
  #repository;
  #assemblyStates;
  #profileRegistry;
  #completionPolicy;
  #hydrate;
  #deviceChargeProvider;
  #consumableSlotIds;

  constructor({
    repository,
    assemblyStates,
    profileRegistry,
    completionPolicy = null,
    hydrate,
    deviceChargeProvider = null,
    consumableSlotIds = [],
  } = {}) {
    this.#repository = repository;
    this.#assemblyStates = assemblyStates;
    this.#profileRegistry = profileRegistry;
    this.#completionPolicy = completionPolicy;
    this.#hydrate = hydrate;
    this.#deviceChargeProvider = deviceChargeProvider;
    this.#consumableSlotIds = consumableSlotIds;
  }

  setDeviceChargeProvider(provider) {
    this.#deviceChargeProvider =
      typeof provider === "function" ? provider : null;
  }

  create(instanceId, { includeAttachments = true } = {}) {
    const raw = this.#repository.get(instanceId);
    if (!raw) return null;
    const item = this.#hydrateItem(raw);
    if (!item) return null;
    const state = this.#assemblyStates.get(instanceId);
    const assemblyCompletion = state
      ? this.#completionPolicy?.analyze?.(instanceId, {
          profileId: state.profileId,
        }) || null
      : null;
    // Equipment completeness for the incomplete marker (spec 090): consumable slots are the header switchers' job.
    const equipmentCompletion = state
      ? this.#completionPolicy?.analyze?.(instanceId, {
          profileId: state.profileId, ignoredSlotIds: this.#consumableSlotIds,
        }) || null
      : null;
    const view = {
      ...item,
      instanceId: raw.instanceId,
      quantity: raw.quantity,
      status: state?.isDraft ? "draft" : state?.isPrepared ? "prepared" : null,
      prepared: state ? state.isPrepared : null,
      assemblyCompletion,
      equipmentCompletion,
      loadoutMembership: this.#loadoutMembership(raw),
    };
    if (includeAttachments) {
      view.attachments = this.#createAttachmentSlots(raw, state?.profileId);
    }
    const reelLineCapacity = this.#createReelLineCapacity(view);
    if (reelLineCapacity) view.reelLineCapacity = reelLineCapacity;
    if (view.itemType === "boat" && view.skin?.equipment) {
      const sections = this.#boatRules.sectionCount(view.effectiveStats);
      let loadedChums = 0;
      for (let index = 0; index < sections; index += 1) {
        if (this.#repository.getChild(raw.instanceId, "cargo", index)) {
          loadedChums += 1;
        }
      }
      const artwork = view.skin.equipment;
      const fullyLoaded = sections > 0 && loadedChums >= sections;
      const targetAsset = fullyLoaded ? artwork.baitAsset : artwork.noBaitAsset;
      if (targetAsset) {
        view.equipmentArtAsset = targetAsset;
        view.iconAsset = targetAsset;
        if (view.skin?.thumbnail) {
          view.skin = {
            ...view.skin,
            thumbnail: {
              ...view.skin.thumbnail,
              asset: targetAsset,
            },
          };
        }
      }
    }
    const charge = this.#createDeviceCharge(view);
    if (charge) {
      view.charge = charge;
      if ((view.itemType === "battery" || view.itemType === "gas_filter") && view.displayStats) {
        const capacityUnits = Number(view.effectiveStats?.capacityUnits);
        if (capacityUnits > 0) {
          const remaining = Math.round(capacityUnits * (charge.percent / 100));
          const key = Object.keys(view.displayStatsSchema || {}).find((k) => k === "capacityUnits") || "capacityUnits";
          const label = typeof view.displayStatsSchema?.[key] === "string"
            ? view.displayStatsSchema[key].replace(/:.*/u, "").trim()
            : view.displayStatsSchema?.[key]?.label || "Ємність";
          view.displayStats[label] = String(remaining);
        }
      }
    }
    return view;
  }

  createLoadout(loadout) {
    const roots = Object.entries(loadout.getRootInstanceIds())
      .map(([slotId, id]) => ({ slotId, item: id ? this.create(id, { includeAttachments: false }) : null }))
      .filter((entry) => entry.item);
    const main = roots.find((entry) => entry.slotId === "rod") || roots[0];
    return {
      ...main?.item,
      instanceId: loadout.loadoutId,
      itemId: "equipment_loadout",
      itemType: "equipment_loadout",
      name: loadout.name,
      icon: main?.item.icon || "rod",
      quantity: 1,
      loadoutId: loadout.loadoutId,
      prepared: true,
      attachments: roots.filter((entry) => entry !== main).map(({ slotId, item }) => ({
        instanceId: item.instanceId, name: item.name, icon: item.icon,
        iconAsset: item.iconAsset, rarity: item.rarity,
        kind: slotId, placement: "bottom", empty: false,
      })),
    };
  }

  #hydrateItem(raw) {
    if (typeof this.#hydrate === "function") {
      return this.#hydrate(raw) || null;
    }
    return { ...raw };
  }

  #loadoutMembership(raw) {
    let root = raw;
    while (root?.location?.kind === "ATTACHED") {
      root = this.#repository.get(root.location.parentInstanceId);
    }
    const id = root?.location?.loadoutId;
    if (!id) return null;
    let hash = 0;
    for (let index = 0; index < id.length; index++) {
      hash = (Math.imul(hash, 31) + id.charCodeAt(index)) >>> 0;
    }
    return { id, color: `hsl(${hash % 360} 70% 60%)` };
  }

  #createAttachmentSlots(root, profileId) {
    const badges = [];
    this.#appendAttachmentSlots(root, profileId, badges);
    return badges;
  }

  #appendAttachmentSlots(parent, profileId, badges) {
    const profile = this.#profileRegistry.resolveForItem(parent, profileId);
    for (const slot of profile?.slots || []) {
      if (slot.id === "bait") continue;
      // TK-095: an inserted battery is shown as the device's charge bar (view.charge), not as an attachment cell.
      if (slot.id === "battery") continue;
      const capacity = this.#profileRegistry.getSlotCapacity(parent, slot);
      for (let index = 0; index < capacity; index++) {
        const raw = this.#repository.getChild(parent.instanceId, slot.id, index);
        const hydrated = raw ? this.#hydrateItem(raw) || raw : null;
        badges.push({
          instanceId: raw?.instanceId || null,
          parentInstanceId: parent.instanceId,
          slotIndex: index,
          empty: !raw,
          name: hydrated?.name,
          icon: hydrated?.icon,
          // TK-249.1: an attached item is equipped: its badge shows the equipped picture (a chum pack: the mix's icon).
          iconAsset: hydrated?.switcherIconAsset || hydrated?.iconAsset,
          spineAttachment: hydrated?.spineAttachment || null,
          rarity: hydrated?.rarity,
          kind: slot.id,
          placement: this.#placement(slot.id),
        });
        if (raw) this.#appendAttachmentSlots(raw, null, badges);
      }
    }
  }

  #createReelLineCapacity(item) {
    if (item.itemType !== "reel") return null;
    const rawLine = this.#repository.getChild(item.instanceId, "line", 0);
    if (!rawLine) return null;
    const line = this.#hydrateItem(rawLine);
    const maximum = Number(item.effectiveStats?.lineCapacityMeters);
    const remaining = line?.progression?.capacity?.available === true
      ? line.progression.capacity.current
      : line?.effectiveStats?.lengthMeters;
    if (remaining == null || !Number.isFinite(Number(remaining)) ||
        !Number.isFinite(maximum) || maximum <= 0) return null;
    const current = Math.max(0, Math.min(maximum, Number(remaining)));
    return {
      current,
      maximum,
      percent: current / maximum * 100,
      label: "Заповнення котушки",
    };
  }

  #placement(slotId) {
    if (slotId === "line") return "reel-line";
    if (slotId === "hook") return "hook";
    if (slotId === "cargo") return "boat-cargo";
    return "bottom";
  }

  #createDeviceCharge(item) {
    if (
      // Devices with a battery slot (spec 143): the bait boat and the radio receiver (spec 142), battery items, and gas filters (spec 185/193).
      !["boat", "chum_delivery", "radio", "battery", "gas_filter"].includes(item?.itemType) ||
      !this.#deviceChargeProvider
    ) {
      return null;
    }
    const reading = this.#deviceChargeProvider(item);
    const current = Number(
      typeof reading === "number" ? reading : reading?.current,
    );
    const maximum = Number(
      reading?.maximum,
    );
    if (!Number.isFinite(current)) return null;
    const percent = Number.isFinite(maximum) && maximum > 0
      ? (current / maximum) * 100
      : current;
    return {
      current,
      maximum: Number.isFinite(maximum) ? maximum : null,
      percent: Math.max(0, Math.min(100, percent)),
      label: `Заряд ${Math.round(Math.max(0, Math.min(100, percent)))}%`,
    };
  }
}

/**
 * Item database.
 *
 * Тримає тільки дані предметів. Runtime-логіка, UI та баланс риби
 * не повинні потрапляти в цей файл.
 *
 * Важливо: дальність закидання НЕ зберігається в ITEM_DB.
 * Її рахує CastDistanceCalculator з окремо спорядженої ліски
 * та CONFIG.physics.simulation.pixelsPerMeter.
 * rarityProfile призначається дизайнером і не виводиться з gameplayStats.
 */

// Spec 185 D1 (TK-381) & Spec 193 D4 (TK-429): a gas mask filter. capacityUnits — its seconds of filtering (the charge
// capability of «protection.gas_filter», 1 unit a second, spent only while it filters: on the location under radiation
// or an emission); radiationResistance — the share of the radiation's hiss it takes away; emissionResistance — the
// share of the emission's darkening and blur. tier (maxTier 5): 2 = green (uncommon), 3 = blue (rare), 4 = purple (epic).
function gasFilter(id, name, iconAsset, { tier, capacityUnits, radiationResistance, emissionResistance = 1, spineAttachment }) {
  return {
    id,
    name,
    itemType: "gas_filter",
    iconAsset,
    spineAttachment,
    rarityProfile: { mode: "authored", tier, maxTier: 5, isUnique: false },
    progressionProfile: { groupId: "protection.gas_filter" },
    displayStats: {
      capacityUnits: "Час дії, с:",
      radiationResistance: { label: "Захист від радіації", suffix: "%", scale: 100, decimals: 0 },
      emissionResistance: { label: "Стійкість до викиду", suffix: "%", scale: 100, decimals: 0 },
    },
    gameplayStats: {
      capacityUnits,
      radiationResistance,
      emissionResistance,
    },
  };
}

// TK-249: one pack of the basic carp mix; every pack is a separate copy of the same data (DEV edits stay per item).
function carpMixBasicPack(id, packSize) {
  return {
    id,
    chumId: "carp_mix_basic",
    name: `Базова коропова суміш (${packSize} шт)`,
    itemType: "chum_mix",
    icon: "chum",
    iconAsset: `items.chums.carp-mix-basic.carp-mix-basic--${packSize}`,
    switcherIconAsset: "items.chums.carp-mix-basic.carp-mix-basic_icon",
    packSize,
    defaultQuantity: packSize,
    rarityProfile: {
      mode: "authored",
      tier: 2,
      maxTier: 5,
      isUnique: false,
    },
    progressionProfile: { groupId: "chum.carp" },
    requiresTag: "chum_mix",
    displayStats: {
      minBonusDurationHours: "Мін. тривалість: год",
      radius: "Радіус: px",
      maxBonus: "Макс. бонус:",
    },
    gameplayStats: {
      targetFishes: ["crucian_stalker"],
      radius: 150,
      maxBonus: 2.0,
      quality: 6,
      minBonus: 1.2,
      rampUpTimeMs: 3600000,
      peakDurationMs: 7200000,
      totalBonusTimeMs: 14400000,
      safeRecastWindowMs: 300000,
      minBonusDurationHours: 24,
      // Spec 152: each drop adds 1 unit of feed, eaten at eatenPerHour (game hours); above comfortLoad the bonus falls
      // linearly to overfedMultiplier at maxLoad (overfed fish bite worse).
      feed: { eatenPerHour: 0.25, comfortLoad: 1.5, maxLoad: 4, overfedMultiplier: 0.8 },
    },
  };
}

export const ITEM_DB = {
  rods: {
    // 1. СПІНІНГ (для блишень, воблерів, джигу)
    rod_test_spin: {
      id: "rod_test_spin",
      name: "Тестовий Спінінг",
      itemType: "rod",
      variant: "spinning",
      icon: "rod",
      rarityProfile: {
        mode: "authored",
        tier: 3,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "rod.spinning" },
      capabilities: ["reel", "lure"],
      equipmentCapabilities: {
        supportsReel: true,
        supportsFloat: false,
        supportsFeederRig: false,
        supportsLures: true,
      },
      displayStats: {
        maxLoadKg: "Макс. навантаження: кг.",
        lengthMeters: "Довжина: м.",
        castPowerCoefficient: "Сила закидання:",
        variant: {
          key: "variant",
          label: "Тип",
          map: {
            spinning: "Спінінг",
            feeder: "Фідер",
            float: "Махова поплавкова",
            pole: "Махова",
          },
        },
        durability: "Стан: %",
      },
      gameplayStats: {
        equipmentPowerLevel: 4,
        basePower: 1.5,
        compensation: 0.6,
        accuracy: 70,
        lengthMeters: 2.4,
        castPowerCoefficient: 0.54,
        maxLoadKg: 1,
        quality: 6,
        holdTensionRatio: 1.0,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
        // Spec 179 D10 (TK-370, owner Q17): the share of the radiation's wear this item does not take.
        radiationImmunity: 0.5,
        hasReel: true,
      },
    },

    // 2. ФІДЕР (донка, прикормка лягає на дно)
    rod_test_feeder: {
      id: "rod_test_feeder",
      name: "Тестовий Фідер",
      itemType: "rod",
      variant: "feeder",
      icon: "rod",
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "rod.feeder" },
      capabilities: ["reel", "feeder_rig"],
      equipmentCapabilities: {
        supportsReel: true,
        supportsFloat: false,
        supportsFeederRig: true,
        supportsLures: false,
      },
      displayStats: {
        maxLoadKg: "Макс. навантаження: кг.",
        lengthMeters: "Довжина: м.",
        castPowerCoefficient: "Сила закидання:",
        variant: {
          key: "variant",
          label: "Тип",
          map: {
            spinning: "Спінінг",
            feeder: "Фідер",
            float: "Махова поплавкова",
            pole: "Махова",
          },
        },
        durability: "Стан: %",
      },
      gameplayStats: {
        equipmentPowerLevel: 4,
        basePower: 1.5,
        compensation: 0.4,
        accuracy: 85,
        lengthMeters: 3.6,
        castPowerCoefficient: 0.66,
        maxLoadKg: 1,
        quality: 7,
        holdTensionRatio: 1.0,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
        // Spec 179 D10 (TK-370, owner Q17): the share of the radiation's wear this item does not take.
        radiationImmunity: 0.5,
        hasReel: true,
      },
    },

    // 3. ПОПЛАВКОВА ВУДКА (класика)
    rod_test_float: {
      id: "rod_test_float",
      name: "Бамбукова Вудка",
      itemType: "rod",
      variant: "float",
      icon: "rod",
      // Перший скін: мініатюра показує весь малюнок (visibleHeight: 1); клітинка вудки — весь малюнок з ліскою чи без,
      // прев'ю редактора — весь малюнок.
      skin: {
        id: "bamboo-rod-v1",
        thumbnail: {
          asset: "items.rods.bamboo-rod-ecip-v1",
          visibleHeight: 1,
          focusX: 0.5,
        },
        equipment: {
          withLineAsset: "items.rods.bamboo-rod-ecip-v1",
          // Spec 157 R6 (owner, 2026-10-30): one art for now; a separate no-line art comes later.
          withoutLineAsset: "items.rods.bamboo-rod-ecip-v1",
        },
        // Spine rod in the scene (spec 099): skin of the export (the 2026-10-17 re-export has "default"); the line
        // hangs from the line-tip bone.
        animation: {
          asset: "animations.rods.bamboo-rod-v1",
          skin: "default",
          linePoint: "line-tip",
          // TK-181: drawn until the export arrives, in the export's setup pose (the spine-rod check compares them).
          startPicture: {
            asset: "items.rods.bamboo-rod-v1--scene",
            bounds: { x: -6.404347, y: -2.046427, width: 16.768637, height: 468.8626 },
            linePoint: { x: 1.1598823877317312, y: 466.09938640304864 },
          },
        },
      },
      rarityProfile: {
        mode: "authored",
        tier: 5,
        maxTier: 5,
        isUnique: true,
        uniqueId: "stalker_bamboo_rod",
      },
      progressionProfile: { groupId: "rod.float" },
      capabilities: ["float", "hook"],
      equipmentCapabilities: {
        supportsReel: false,
        supportsFloat: true,
        supportsFeederRig: false,
        supportsLures: false,
      },
      displayStats: {
        maxLoadKg: "Макс. навантаження: кг.",
        lengthMeters: "Довжина: м.",
        castPowerCoefficient: "Сила закидання:",
        variant: {
          key: "variant",
          label: "Тип",
          map: {
            spinning: "Спінінг",
            feeder: "Фідер",
            float: "Махова поплавкова",
            pole: "Махова",
          },
        },
        durability: "Стан: %",
      },
      gameplayStats: {
        equipmentPowerLevel: 1,
        basePower: 1.0,
        compensation: 0.2,
        accuracy: 60,
        lengthMeters: 5.0,
        castPowerCoefficient: 1.0,
        maxLoadKg: 1,
        quality: 8,
        holdTensionRatio: 1.0,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
        // Spec 179 D10 (TK-370, owner Q17): the share of the radiation's wear this item does not take.
        radiationImmunity: 0.5,
        hasReel: false,
      },
    },
  },

  reels: {
    reel_test: {
      id: "reel_test",
      name: "Тестова Котушка",
      itemType: "reel",
      variant: "spinning_reel",
      icon: "reel",
      rarityProfile: {
        mode: "authored",
        tier: 3,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "reel.drag" },
      requiresTag: "reel",
      assemblyProfileId: "reel_standard",
      displayStats: {
        maxLoadKg: "Макс. навантаження: кг.",
        lineCapacityMeters: "Ємність: м.",
        dragMaxKg: {
          label: "Фрикціон",
          range: ["dragMinKg", "dragMaxKg"],
          suffix: "кг.",
        },
        retrieveSpeedMetersPerSec: "Підмотка: м/с",
        bearingCount: "Підшипники:",
        durability: "Стан: %",
      },
      gameplayStats: {
        basePower: 1.0,
        maxLoadKg: 1,
        lineCapacityMeters: 20,
        bearingCount: 3,
        retrieveSpeedMetersPerSec: 0.8,
        dragMinKg: 0,
        dragMaxKg: 1,
        dragChangeSpeedPerSec: 0.35,
        quality: 6,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
        // Spec 179 D10 (TK-370, owner Q17): the share of the radiation's wear this item does not take.
        radiationImmunity: 0.5,
      },
    },

    reel_bolognese_nodrag: {
      id: "reel_bolognese_nodrag",
      name: "Інерційна котушка без фрикціону",
      itemType: "reel",
      variant: "spinning_reel",
      icon: "reel",
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "reel.no_drag" },
      requiresTag: "reel",
      assemblyProfileId: "reel_standard",
      displayStats: {
        maxLoadKg: "Макс. навантаження: кг.",
        lineCapacityMeters: "Ємність: м.",
        dragMaxKg: "Фрикціон: кг.",
        retrieveSpeedMetersPerSec: "Підмотка: м/с",
        bearingCount: "Підшипники:",
        hasDrag: {
          label: "Фрикціон",
          map: { true: "Є", false: "Немає" },
        },
        durability: "Стан: %",
      },
      gameplayStats: {
        basePower: 0.6,
        maxLoadKg: 1.5,
        lineCapacityMeters: 18,
        bearingCount: 1,
        retrieveSpeedMetersPerSec: 0.55,
        hasDrag: false,
        dragMinKg: 0,
        dragMaxKg: 0,
        dragChangeSpeedPerSec: 0,
        quality: 4,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
        // Spec 179 D10 (TK-370, owner Q17): the share of the radiation's wear this item does not take.
        radiationImmunity: 0.5,
      },
    },
  },

  lines: {
    line_test_1: {
      id: "line_test_1",
      name: "Test line I",
      itemType: "fishing_line",
      icon: "line",
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "line.fishing" },
      displayStats: {
        lengthMeters: "Довжина: м.",
        diameterMm: "Товщина: мм",
        maxLoadKg: "Макс. навантаження: кг.",
        durability: "Стан: %",
      },
      gameplayStats: {
        lengthMeters: 25,
        diameterMm: 0.22,
        maxLoadKg: 1,
        quality: 5,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
      },
    },

    // Spec 184 Q1 (TK-377): the production player's starting line — 15 m (the first line's other stats).
    line_basic_15: {
      id: "line_basic_15",
      name: "Ліска 15 м",
      itemType: "fishing_line",
      icon: "line",
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "line.fishing" },
      displayStats: {
        lengthMeters: "Довжина: м.",
        diameterMm: "Товщина: мм",
        maxLoadKg: "Макс. навантаження: кг.",
        durability: "Стан: %",
      },
      gameplayStats: {
        lengthMeters: 15,
        diameterMm: 0.22,
        maxLoadKg: 1,
        quality: 5,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
      },
    },
    line_test_2: {
      id: "line_test_2",
      name: "Test line II",
      itemType: "fishing_line",
      icon: "line",
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "line.fishing" },
      displayStats: {
        lengthMeters: "Довжина: м.",
        diameterMm: "Товщина: мм",
        maxLoadKg: "Макс. навантаження: кг.",
        durability: "Стан: %",
      },
      gameplayStats: {
        lengthMeters: 10,
        diameterMm: 0.16,
        maxLoadKg: 1,
        quality: 7,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
      },
    },

    line_test_3: {
      id: "line_test_3",
      name: "Test line III",
      itemType: "fishing_line",
      icon: "line",
      rarityProfile: {
        mode: "authored",
        tier: 3,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "line.fishing" },
      displayStats: {
        lengthMeters: "Довжина: м.",
        diameterMm: "Товщина: мм",
        maxLoadKg: "Макс. навантаження: кг.",
        durability: "Стан: %",
      },
      gameplayStats: {
        lengthMeters: 50,
        diameterMm: 0.16,
        maxLoadKg: 1,
        quality: 7,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
      },
    },
  },

  leaders: {
    leader_test_025: {
      id: "leader_test_025",
      name: "Тестовий поводок 0.25мм",
      itemType: "leader_line",
      icon: "leader",
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "line.leader" },
      requiresTag: "line",
      displayStats: {
        diameterMm: "Товщина: мм",
        maxLoadKg: "Макс. навантаження: кг.",
        durability: "Стан: %",
      },
      gameplayStats: {
        diameterMm: 0.25,
        maxLoadKg: 1.2,
        quality: 6,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
      },
    },
  },

  hooks: {
    hook_basic: {
      id: "hook_basic",
      name: "Базовий гачок",
      itemType: "hook",
      icon: "hook",
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "hook.standard" },
      assemblyProfileId: "hook_standard",
      requiresTag: "hook",
      capabilities: ["bait"],
      displayStats: {
        weight: "Вага: кг",
      },
      gameplayStats: {
        hookSizeGrade: 1,
        hookPowerGrade: 1,
        weight: 4,
        maxLoadKg: 0.8,
        quality: 1,
        durability: 100,
        durabilityMaxLoadLossPerPercent: 0.001,
      },
    },
  },

  baits: {
    live_crucian: {
      id: "live_crucian",
      name: "Живець",
      itemType: "bait",
      icon: "fish",
      rarityProfile: { mode: "authored", tier: 1, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      gameplayStats: {},
    },
    feeder_spring_basic: {
      id: "feeder_spring_basic",
      name: "Базова пружина",
      itemType: "feeder_rig",
      icon: "feeder",
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "rig.feeder" },
      requiresTag: "feeder_rig",
      capabilities: ["hook", "bait", "chum_mix"],
      assemblyProfileId: "feeder_spring_basic",
      displayStats: {
        hooksCount: "Гачки:",
        hasChumSlot: {
          label: "Прикормка",
          map: { true: "Є", false: "Немає" },
        },
        currentCompensation: "Компенсація:",
      },
      gameplayStats: {
        hooksCount: 2,
        hasChumSlot: true,
        quality: 7.0,
        currentCompensation: [0.1, 1.0], // Додано компенсацію для фідерної снасті
      },
    },

    oil_worm: {
      id: "oil_worm",
      baitId: "oil_worm",
      name: "Масляний черв'як (50 шт)",
      itemType: "bait",
      icon: "worm",
      iconAsset: "items.baits.oil-worms--50",
      switcherIconAsset: "items.baits.oil-worm_icon",
      packSize: 50,
      defaultQuantity: 50,
      devExclude: true,
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    oil_worm_25: {
      id: "oil_worm_25",
      baitId: "oil_worm",
      name: "Масляний черв'як (25 шт)",
      itemType: "bait",
      icon: "worm",
      iconAsset: "items.baits.oil-worms--25",
      switcherIconAsset: "items.baits.oil-worm_icon",
      packSize: 25,
      defaultQuantity: 25,
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    oil_worm_50: {
      id: "oil_worm_50",
      baitId: "oil_worm",
      name: "Масляний черв'як (50 шт)",
      itemType: "bait",
      icon: "worm",
      iconAsset: "items.baits.oil-worms--50",
      switcherIconAsset: "items.baits.oil-worm_icon",
      packSize: 50,
      defaultQuantity: 50,
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    oil_worm_75: {
      id: "oil_worm_75",
      baitId: "oil_worm",
      name: "Масляний черв'як (75 шт)",
      itemType: "bait",
      icon: "worm",
      iconAsset: "items.baits.oil-worms--75",
      switcherIconAsset: "items.baits.oil-worm_icon",
      packSize: 75,
      defaultQuantity: 75,
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    oil_worm_100: {
      id: "oil_worm_100",
      baitId: "oil_worm",
      name: "Масляний черв'як (100 шт)",
      itemType: "bait",
      icon: "worm",
      iconAsset: "items.baits.oil-worms--100",
      switcherIconAsset: "items.baits.oil-worm_icon",
      packSize: 100,
      defaultQuantity: 100,
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    bread: {
      id: "bread",
      baitId: "bread",
      name: "Бамбуковий хліб (25 шт)",
      itemType: "bait",
      icon: "bread",
      iconAsset: "items.baits.bread--25",
      packSize: 25,
      defaultQuantity: 25,
      devExclude: true,
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    bread_10: {
      id: "bread_10",
      baitId: "bread",
      name: "Бамбуковий хліб (10 шт)",
      itemType: "bait",
      icon: "bread",
      iconAsset: "items.baits.bread--10",
      packSize: 10,
      defaultQuantity: 10,
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    bread_25: {
      id: "bread_25",
      baitId: "bread",
      name: "Бамбуковий хліб (25 шт)",
      itemType: "bait",
      icon: "bread",
      iconAsset: "items.baits.bread--25",
      packSize: 25,
      defaultQuantity: 25,
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    bread_50: {
      id: "bread_50",
      baitId: "bread",
      name: "Бамбуковий хліб (50 шт)",
      itemType: "bait",
      icon: "bread",
      iconAsset: "items.baits.bread--50",
      packSize: 50,
      defaultQuantity: 50,
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "bait.natural" },
      requiresTag: "bait",
      displayStats: {
        itemType: {
          key: "itemType",
          label: "Тип",
          map: { bait: "Наживка" },
        },
      },
      gameplayStats: {},
    },

    test_spinner: {
      id: "test_spinner",
      name: "Блешня (Тест)",
      itemType: "lure",
      variant: "spinner",
      icon: "spinner",
      rarityProfile: {
        mode: "authored",
        tier: 3,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "lure.spinner" },
      requiresTag: "lure",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { spinner: "Блешня" },
        },
        sinkSpeed: "Занурення: м/с",
        riseSpeed: "Підйом: м/с",
        currentCompensation: "Компенсація:",
      },
      gameplayStats: {
        mode: 1,
        waterFriction: 0.2,
        sinkSpeed: 1.5,
        riseSpeed: 2.0,
        quality: 8.0,
        currentCompensation: [0.1, 1.0],
      },
    },

    test_wobbler_suspend: {
      id: "test_wobbler_suspend",
      name: "Воблер Suspend",
      itemType: "lure",
      variant: "wobbler",
      icon: "wobbler",
      rarityProfile: {
        mode: "authored",
        tier: 4,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "lure.wobbler" },
      requiresTag: "lure",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { wobbler: "Воблер" },
        },
        targetMaxDepth: {
          label: "Глибина",
          range: ["targetMinDepth", "targetMaxDepth"],
          suffix: "м",
        },
        mode: {
          label: "Режим",
          map: { 2: "Suspend", 3: "Sinking" },
        },
        currentCompensation: "Компенсація:",
      },
      gameplayStats: {
        mode: 2,
        waterFriction: 0.4,
        sinkSpeed: 1.0,
        riseSpeed: 1.0,
        targetMinDepth: 2.0,
        targetMaxDepth: 4.5,
        maxDepth: 6.5,
        quality: 8.0,
        currentCompensation: [0.1, 1.0],
      },
    },

    test_wobbler_sinking: {
      id: "test_wobbler_sinking",
      name: "Воблер Sinking",
      itemType: "lure",
      variant: "wobbler",
      icon: "wobbler",
      rarityProfile: {
        mode: "authored",
        tier: 3,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "lure.wobbler" },
      requiresTag: "lure",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { wobbler: "Воблер" },
        },
        targetMaxDepth: {
          label: "Глибина",
          range: ["targetMinDepth", "targetMaxDepth"],
          suffix: "м",
        },
        mode: {
          label: "Режим",
          map: { 2: "Suspend", 3: "Sinking" },
        },
        currentCompensation: "Компенсація:",
      },
      gameplayStats: {
        mode: 3,
        waterFriction: 0.3,
        sinkSpeed: 2.0,
        riseSpeed: 1.5,
        targetMinDepth: 1.0,
        targetMaxDepth: 3.5,
        maxDepth: 5.0,
        quality: 8.0,
        currentCompensation: [0.1, 1.0],
      },
    },

    test_jig: {
      id: "test_jig",
      name: "Джиг",
      itemType: "lure",
      variant: "jig",
      icon: "jig",
      rarityProfile: {
        mode: "authored",
        tier: 2,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "lure.jig" },
      requiresTag: "lure",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { jig: "Джиг" },
        },
        sinkSpeed: "Занурення: м/с",
        riseSpeed: "Підйом: м/с",
        currentCompensation: "Компенсація:",
      },
      gameplayStats: {
        mode: 1,
        waterFriction: 0.15,
        sinkSpeed: 3.0,
        riseSpeed: 2.5,
        quality: 7.0,
        currentCompensation: [0.1, 0.9],
      },
    },
  },

  floats: {
    float_day: {
      id: "float_day",
      name: "Денний поплавок",
      itemType: "float",
      variant: "day",
      icon: "float",
      iconAsset: "items.floats.float-day",
      // Поплавок на воді (spec 127): тіло з асету, верхня частка waterline (червона антена з чорним пояском) над
      // водою в спокої. glow — адитивне зелене світіння лише кінчика (нічний поплавок), pad — поле розмиття в px арту.
      skin: {
        id: "float-v1",
        scene: {
          asset: "items.floats.float-day--scene",
          waterline: 0.3,
        },
      },
      rarityProfile: {
        mode: "authored",
        tier: 4,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "float.day" },
      requiresTag: "float",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { day: "Денний", night: "Нічний" },
        },
        windCompensation: "Компенсація:",
        mount: {
          label: "Кріплення",
          map: { fixed: "Глухий", sliding: "Ковзний" },
        },
        ballastWeight: {
          label: "Огрузка",
          map: { light: "Легка", medium: "Середня", heavy: "Важка" },
        },
        width: "Ширина: мм",
        length: "Довжина: см",
      },

      gameplayStats: {
        // fixed: the selected depth hangs below the float and shortens the cast by that much line.
        mount: "fixed",
        width: 3,
        length: 15,
        quality: 10.0,
        windCompensation: [0.1, 0.65],
        overDepthPenaltyMult: 0.5,
        sinkingDelayMs: 500,
        sinkingDurationMs: 4000,
        sinkingReferenceDepthMeters: 10.0,
        currentCompensation: [0.1, 1.0],
        ballastWeight: "light",
        // restDraft: share of the float under water at rest; heavier ballast sinks it deeper (spec 127).
        ballastProfiles: {
          light: { speedMult: 1.0, restDraft: 0 },
          medium: { speedMult: 1.5, restDraft: 0.15 },
          heavy: { speedMult: 2.0, restDraft: 0.3 },
        },
      },
    },
    float_night: {
      id: "float_night",
      name: "Нічний поплавок",
      itemType: "float",
      variant: "night",
      icon: "float",
      iconAsset: "items.floats.float-night",
      // Поплавок на воді (spec 127): тіло з асету, верхня частка waterline (червона антена з чорним пояском) над
      // водою в спокої. glow — адитивне зелене світіння лише кінчика (нічний поплавок), pad — поле розмиття в px арту.
      skin: {
        id: "float-v1",
        scene: {
          asset: "items.floats.float-day--scene",
          waterline: 0.3,
          glow: { asset: "items.floats.float-day-glow--scene", pad: 8 },
        },
      },
      rarityProfile: {
        mode: "authored",
        tier: 4,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "float.night" },
      requiresTag: "float",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { day: "Денний", night: "Нічний" },
        },
        windCompensation: "Компенсація:",
        mount: {
          label: "Кріплення",
          map: { fixed: "Глухий", sliding: "Ковзний" },
        },
        ballastWeight: {
          label: "Огрузка",
          map: { light: "Легка", medium: "Середня", heavy: "Важка" },
        },
        width: "Ширина: мм",
        length: "Довжина: см",
      },

      gameplayStats: {
        // fixed: the selected depth hangs below the float and shortens the cast by that much line.
        mount: "fixed",
        width: 3,
        length: 15,
        quality: 10.0,
        windCompensation: [0.1, 0.65],
        overDepthPenaltyMult: 0.5,
        sinkingDelayMs: 500,
        sinkingDurationMs: 4000,
        sinkingReferenceDepthMeters: 10.0,
        currentCompensation: [0.1, 1.0],
        ballastWeight: "light",
        // restDraft: share of the float under water at rest; heavier ballast sinks it deeper (spec 127).
        ballastProfiles: {
          light: { speedMult: 1.0, restDraft: 0 },
          medium: { speedMult: 1.5, restDraft: 0.15 },
          heavy: { speedMult: 2.0, restDraft: 0.3 },
        },
      },
    },
    float_sliding: {
      id: "float_sliding",
      name: "Ковзний поплавок",
      itemType: "float",
      variant: "day",
      icon: "float-sliding",
      // Поплавок на воді (spec 127): тіло з асету, верхня частка waterline (червона антена з чорним пояском) над
      // водою в спокої. glow — адитивне зелене світіння лише кінчика (нічний поплавок), pad — поле розмиття в px арту.
      skin: {
        id: "float-v1",
        scene: {
          asset: "items.floats.float-day--scene",
          waterline: 0.3,
        },
      },
      rarityProfile: {
        mode: "authored",
        tier: 4,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "float.day" },
      requiresTag: "float",
      displayStats: {
        variant: {
          key: "variant",
          label: "Тип",
          map: { day: "Денний", night: "Нічний" },
        },
        mount: {
          label: "Кріплення",
          map: { fixed: "Глухий", sliding: "Ковзний" },
        },
        windCompensation: "Компенсація:",
        ballastWeight: {
          label: "Огрузка",
          map: { light: "Легка", medium: "Середня", heavy: "Важка" },
        },
        width: "Ширина: мм",
        length: "Довжина: см",
      },

      gameplayStats: {
        // sliding: the float slides down to the stopper after the cast, so the depth costs no cast distance.
        mount: "sliding",
        width: 3,
        length: 15,
        quality: 10.0,
        windCompensation: [0.1, 0.65],
        overDepthPenaltyMult: 0.5,
        sinkingDelayMs: 500,
        sinkingDurationMs: 4000,
        sinkingReferenceDepthMeters: 10.0,
        currentCompensation: [0.1, 1.0],
        ballastWeight: "light",
        // restDraft: share of the float under water at rest; heavier ballast sinks it deeper (spec 127).
        ballastProfiles: {
          light: { speedMult: 1.0, restDraft: 0 },
          medium: { speedMult: 1.5, restDraft: 0.15 },
          heavy: { speedMult: 2.0, restDraft: 0.3 },
        },
      },
    },
  },

  nets: {
    net_basic: {
      id: "net_basic",
      name: "Базова підсака",
      itemType: "net",
      icon: "net",
      iconAsset: "items.nets.net--1",
      // Мініатюри показують верхні 40% малюнка по центру; прев'ю редактора — весь малюнок.
      skin: {
        id: "net-v1",
        thumbnail: {
          asset: "items.nets.net--1",
          visibleHeight: 0.4,
          focusX: 0.5,
          anchor: "top",
        },
      },
      rarityProfile: {
        mode: "authored",
        tier: 1,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "net.landing" },
      displayStats: {
        maxWeight: "Макс. вага: кг",
        length: "Довжина: м",
      },
      gameplayStats: {
        active: true,
        length: 3.0,
        maxWeight: 3.0,
        quality: 1.0,
        catchType: "all",
        chances: [
          { min: 0, max: 39, chance: 80 },
          { min: 40, max: 79, chance: 70 },
          { min: 80, max: 99, chance: 60 },
          { min: 100, max: null, openEnded: true, chance: 50 },
        ],
      },
    },
  },

  // TK-249: packs of one chum like the bait jars: each pack has its own art, the switcher shows the mix's icon, and
  // chumId names the chum they all are (one spot in the water, spec 152 D3). carp_mix_basic keeps its id (saves, the
  // starting inventory).
  chums: {
    carp_mix_basic: carpMixBasicPack("carp_mix_basic", 15),
    carp_mix_basic_25: carpMixBasicPack("carp_mix_basic_25", 25),
    carp_mix_basic_50: carpMixBasicPack("carp_mix_basic_50", 50),
    carp_mix_basic_100: carpMixBasicPack("carp_mix_basic_100", 100),
  },

  deliveryMethods: {
    boat_lvl3: {
      id: "boat_lvl3",
      name: "Кораблик (Рівень 3)",
      icon: "boat",
      iconAsset: "items.boats.boat-lvl--3_no-bait",
      skin: {
        id: "boat-lvl--3",
        thumbnail: {
          asset: "items.boats.boat-lvl--3_no-bait",
          visibleHeight: 1,
          focusX: 0.5,
          anchor: "center",
        },
        equipment: {
          noBaitAsset: "items.boats.boat-lvl--3_no-bait",
          baitAsset: "items.boats.boat-lvl--3_bait",
        },
        animation: {
          asset: "animations.boats.boat-lvl--3",
          skin: "skin_boat-lvl--3",
          // Spec 166: the owner's picture (241 x 595, bow up) where Spine does not play. width: skeleton units across
          // (the hull mesh boat--3, 968 x 0.25 = 242); anchorY: the hull's centre (the skeleton root) as a share of the
          // picture's height: the lower 574.75 of its 597.47 units are the hull, the antenna rises above it.
          staticPicture: { asset: "items.boats.boat-lvl--3", width: 242, anchorY: 0.519 },
        },
      },
      itemType: "boat",
      rarityProfile: {
        mode: "authored",
        tier: 5,
        maxTier: 5,
        isUnique: false,
      },
      progressionProfile: { groupId: "delivery.boat" },
      capabilities: ["chum_mix"],
      assemblyProfileId: "bait_boat",

      displayStats: {
        upgradeLevel: "Рівень покращення:",
        speedPxPerSec: {
          label: "Швидкість",
          byLevel: "statsByLevel",
          levelKey: "upgradeLevel",
          stat: "speedPxPerSec",
          suffix: "px/с",
        },
        hasSonar: {
          label: "Сонар",
          map: { true: "Встановлено", false: "Немає" },
        },
        sections: "Бункери:",
      },
      gameplayStats: {
        hasSonar: true,
        showSensors: false,
        manualControl: false,
        sections: 3,
        quality: 9,
        upgradeLevel: 3,
        // Spec 143: power from the battery in its slot. Moving: unitsPerSecond × the level's powerFactor; waiting at the
        // spot: idleShare of that. A 3600-unit battery = 5 / 7.5 / 10 min of motion at levels 1 / 2 / 3.
        batteryUse: { unitsPerSecond: 12, idleShare: 1 / 3 },
        statsByLevel: {
          1: { speedPxPerSec: 150, powerFactor: 1 },
          2: { speedPxPerSec: 200, powerFactor: 2 / 3 },
          3: { speedPxPerSec: 250, powerFactor: 0.5 },
        },

        maneuver: {
          reverseTimeSec: 0.8,
          reverseThrustMult: 0.8,
          maneuverTimeSec: 1.5,
          maneuverThrustMult: 0.3,
          maneuverSpeedMult: 0.4,
        },

        sensorRangeFactor: 1.5,
        turnSpeedRad: 2.5,
        avoidancePersistenceMs: 300,
        avoidanceThrustMultiplier: 0.5,
        acceleration: 800,
        // Spec 154 C: a heavier hull for the DEV test switch (CONFIG.ui.boat.inertialMotion): 3 m/s² thrust, a quarter
        // of the turn rate at rest, softer drag and more side-slip per 60 Hz tick.
        motionPresets: {
          inertial: { acceleration: 150, turnSpeedRad: 1.6, turnAtRestShare: 0.25, dragPerTick: 0.99, lateralPerTick: 0.2 },
        },
        slowRadius: 150,
        brakeForce: 0.5,
        finishRadiusTarget: 5,
        finishRadiusReturning: 30,
        // Spec 151 D8: a drained, drifting boat this close to the player's shore (ground metres) is taken back.
        recovery: { mooringMeters: 1 },
      },
    },
  },

  // Spec 143: batteries power devices (the bait boat, the radio) from their battery slot.
  batteries: {
    battery_basic: {
      id: "battery_basic",
      name: "Батарейка Volt-1",
      itemType: "battery",
      iconAsset: "items.batteries.battery-volt--1",
      artSize: { step: 1, of: 4 }, // TK-224: size 1 of 4 in cards and cells
      rarityProfile: { mode: "authored", tier: 1, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "power.battery" },
      displayStats: {
        capacityUnits: "Ємність:",
      },
      gameplayStats: {
        capacityUnits: 3600,
      },
    },

    battery_volt_2: {
      id: "battery_volt_2",
      name: "Батарейка Volt-2",
      itemType: "battery",
      iconAsset: "items.batteries.battery-volt--2",
      artSize: { step: 2, of: 4 }, // TK-224: size 2 of 4 in cards and cells
      rarityProfile: { mode: "authored", tier: 2, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "power.battery" },
      displayStats: {
        capacityUnits: "Ємність:",
      },
      gameplayStats: {
        capacityUnits: 7200,
      },
    },

    battery_volt_3: {
      id: "battery_volt_3",
      name: "Батарейка Volt-3",
      itemType: "battery",
      iconAsset: "items.batteries.battery-volt--3",
      artSize: { step: 3, of: 4 }, // TK-224: size 3 of 4 in cards and cells
      rarityProfile: { mode: "authored", tier: 3, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "power.battery" },
      displayStats: {
        capacityUnits: "Ємність:",
      },
      gameplayStats: {
        capacityUnits: 10800,
      },
    },

    battery_volt_4: {
      id: "battery_volt_4",
      name: "Батарейка Volt-4",
      itemType: "battery",
      iconAsset: "items.batteries.battery-volt--4",
      artSize: { step: 4, of: 4 }, // TK-224: size 4 of 4 in cards and cells
      rarityProfile: { mode: "authored", tier: 4, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "power.battery" },
      displayStats: {
        capacityUnits: "Ємність:",
      },
      gameplayStats: {
        capacityUnits: 24000,
      },
    },
  },

  // Spec 142: devices worn in the auxiliary equipment.
  devices: {
    radio_receiver_basic: {
      id: "radio_receiver_basic",
      name: "Польовий радіоприймач",
      itemType: "radio",
      iconAsset: "items.radio.radio-receiver",
      rarityProfile: { mode: "authored", tier: 2, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "device.radio" },
      assemblyProfileId: "radio_receiver",
      displayStats: {},
      gameplayStats: {
        // Spec 143 D-P5: 1 unit/s, so the 3600-unit ordinary battery plays for 1 hour.
        batteryUse: { unitsPerSecond: 1 },
      },
    },
  },

  // Spec 179 stage F (TK-340): protection from the emission. A gas mask in its slot removes the screen's darkening and
  // blur and allows casting during an emission (EmissionExposure). Art: SVG placeholder until the owner's art (Q9).
  gasMasks: {
    gas_mask_basic: {
      id: "gas_mask_basic",
      name: "Протигаз ГП-1",
      itemType: "gas_mask",
      iconAsset: "items.gas-masks.gas-mask--1",
      // Spec 193 D6: progressive -l/-h Spine assembly preview in the item editor (left slot 0, right slot 1).
      skin: {
        assembly: {
          animation: { asset: "items.gas-masks.gas-mask--1.gasmask--1" },
          slotId: "filter",
          sideSuffixes: ["", "-right"],
        },
      },
      rarityProfile: { mode: "authored", tier: 1, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "protection.gas_mask" },
      // Spec 185 D2 (TK-381): two filter slots; it protects only with a filter that has time left.
      assemblyProfileId: "gas_mask",
      displayStats: {
        durability: "Стан: %",
      },
      // Spec 179 D10 (TK-370, owner Q16): broken (0) it does not protect. Spec 185 D2, D5 (owner): quality 3; it wears
      // only by its own rule while it filters (GasMaskProtection: 100 → 0 in wearSecPerQuality × quality s), so the
      // general radiation wear passes it by (radiationImmunity 1).
      gameplayStats: {
        durability: 100,
        quality: 3,
        radiationImmunity: 1,
      },
    },
  },

  // Spec 185 D1 & Spec 193 D4 (TK-429): three filter tiers (green/blue/purple frames on maxTier 5) with differentiated
  // filtering duration (3/5/8 min) and radiation resistance (50/70/90 %), each mapped to its Spine attachment slot.
  gasFilters: {
    gas_filter_coal: gasFilter("gas_filter_coal", "Фільтр ФПК-1 «Вугільний»", "items.gas-filters.filter--1-icon", {
      tier: 2,
      capacityUnits: 180,
      radiationResistance: 0.5,
      emissionResistance: 1,
      spineAttachment: "filter--1-ecip",
    }),
    gas_filter_ash: gasFilter("gas_filter_ash", "Фільтр ФПК-2 «Попіл»", "items.gas-filters.filter--2-icon", {
      tier: 3,
      capacityUnits: 300,
      radiationResistance: 0.7,
      emissionResistance: 1,
      spineAttachment: "filter--2-ecip",
    }),
    gas_filter_titan: gasFilter("gas_filter_titan", "Фільтр ФПК-3 «Титан»", "items.gas-filters.filter--3-icon", {
      tier: 4,
      capacityUnits: 480,
      radiationResistance: 0.9,
      emissionResistance: 1,
      spineAttachment: "filter--3-ecip",
    }),
  },

  // Spec 179 stage F (TK-340), spec 181: drinks used from the backpack («Випити»). use.statusId starts the player's status
  // (CONFIG.statusEffects: the vodka — the emission's screen effects weaker for 10 minutes; since TK-374 each bottle adds
  // a stack, up to 5, and starts the 10 minutes again; without radiation it makes the player drunk). It does not allow
  // casting: that needs a gas mask.
  drinks: {
    vodka_bottle: {
      id: "vodka_bottle",
      name: "Горілка «Зона»",
      itemType: "drink",
      iconAsset: "items.drinks.vodka--1",
      rarityProfile: { mode: "authored", tier: 1, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "consumable.drink" },
      displayStats: {},
      gameplayStats: {
        use: { statusId: "vodka" },
      },
    },
  },

  misc: {
    backpack_basic: {
      id: "backpack_basic",
      name: "Похідний рюкзак",
      itemType: "backpack",
      iconAsset: "items.briefcases.briefcase--1--close",
      rarityProfile: { mode: "authored", tier: 1, maxTier: 5, isUnique: false },
      progressionProfile: { groupId: "storage.backpack" },
      displayStats: {},
      gameplayStats: {},
    },
    sys_build_box: {
      id: "sys_build_box",
      name: "Ящик збірки",
      itemType: "build_box",
      icon: "box",
      rarityProfile: null,
      progressionProfile: null,
      displayStats: {},
      gameplayStats: {},
    },
  },

  builds: {},
};

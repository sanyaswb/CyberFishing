# Spec 193 — Spine-прев'ю протигаза з фільтрами, 3 фільтри за рідкістю й двоатласний smart loader (`-l` / `-h`)

Власник, 2026-12-22: «Додай Spine в папку assets item, потрібно додати код для анімації екіпірування, я додав три фільтра зроби для них якість проста-зелена, рідка-синя, епічна-фіолетова рамки, також пропиши відповідні параметри для кожної якості, передивись код який додає час роботи щоб він враховував всі 3 фільтри. я додав іконки для магазину і комірок … саму маску потрібно помістити в відповідні комірки … як вмикати анімацію — при спорядженні фільтру в комірці `inventory-item-card--assembly-root` повинно з'явитися зображення фільтру, перша комірка відповідає за ліву сторону друга за праву, в анімації це буквально вмикання комірки json `gasmask--1.json`: `filter--1-ecip`. я додав якість для низької використовувати `-l` суфікс для завантаження в першу чергу і потім підвантажувати `-h` (дивись логіку smart loader).»

## Що є зараз

- **Файли власника** у `assets/items/gas-masks/gas-mask--1/`:
  - `gasmask--1.json` (Spine 4.3.26, слоти `gasmask--1` + 6 слотів `filter--{1,2,3}-ecip` та `filter--{1,2,3}-ecip-right`,
    кістки `center`, `filter-left`, `filter-right`, `animations: {"animation":{}}` — статична композиція 4-вершинних квадів).
  - `gasmask--1-l.atlas` + `gasmask--1-l.webp` (`scale: 0.25`, 418×371, 26 КБ) і `gasmask--1-h.atlas` + `gasmask--1-h.webp`
    (`scale: 0.5`, 1153×573, 70 КБ).
  - `filter--{1,2,3}-icon.png` (689–1085 КБ; перевищують ліміт 180 КБ і правило WebP у `assets/`).
- **Реєстр і smart loader** (`asset_registry_sync.js`, `assets-sync.js`, `SpineBundleLoader`, `GameAssetPreloadFacade`):
  розпізнають лише одноатласні Spine-пакети (`<name>.json` + `<name>.atlas` у `assets/animations/<type>/`) з
  автозгенерованим `--low.webp`.
- **Фільтри** (`ITEM_DB.gasFilters`, spec 185): 2 предмети (`gas_filter_coal`, `gas_filter_ash`), обидва `tier: 1` (сірі) з
  однаковими статами (`180 с`, `radiationResistance: 0.5`, `emissionResistance: 1`), тимчасові SVG-іконки.
- **Протигаз** (`gas_mask_basic`): тимчасова SVG-іконка `assets/items/gas-masks/gas-mask--1.svg`; порожній слот
  `inventory-slot__empty-button` використовує стару `assets/ui/inventory/gas-mask.svg`.
- **`GasMaskProtection`** (`src/game/application/world/gas_mask_protection.js`): `#activeFilter()` порівнює `percent`, а не
  залишок у секундах (`secondsLeft`), тож при різних ємностях фільтрів може витрачати довший фільтр раніше за коротший;
  захист береться лише з активного фільтра.

## Рішення власника (2026-12-22)

- **D1 (Q1 — оптимізація рендера в редакторі):** легкий Canvas 2D композитор по `gasmask--1.json` + `-l`/`-h` атласах
  замість другого WebGL-контексту у вікні інвентаря. Перемальовується лише при відкритті, зміні фільтрів у слотах чи
  підвантаженні `-h` (0 мс/кадр у спокої, 0 додаткових WebGL-контекстів, 0 циклів `rAF`; готовий до розширення для
  майбутніх анімацій).
- **D2 (Q2 — асети):** оригінали `filter--{1,2,3}-icon.png` переносяться в `asset-sources/items/gas-filters/` і
  конвертуються через `utils/convert-images.js` у WebP (`assets/items/gas-filters/filter--{1,2,3}-icon.webp` + `--low.webp`);
  вертикальна іконка самої маски `assets/items/gas-masks/gas-mask--1.webp` вирізається з `gasmask--1-h.webp`
  (`bounds: 2,2,569,687 rotate:90`, поворот у вертикаль + `--low.webp`). Старі тимчасові SVG (`gas-mask--1.svg`,
  `gas-filter--1.svg`, `gas-filter--2.svg`) переносяться в `asset-sources/`.
- **D3 (Q3 — порожня комірка `inventory-slot__empty-button`):** для слота `gasMask` використовується нова мінімалістична
  SVG-іконка `gas-mask` зі спрайта `assets/ui/inventory-sections.svg` (варіант 3, TK-427.1/3) через
  `inventory_slot_icons.js` (`SYMBOLS.gasMask = "gas-mask"`); стару `assets/ui/inventory/gas-mask.svg` перенесено в
  `asset-sources/ui/inventory/gas-mask.svg`. Заповнений слот показує кольорову `gas-mask--1.webp`.
- **D4 (Q4 — три фільтри, рідкості, параметри й логіка захисту):**
  - `gas_filter_coal` («Фільтр ФПК-1 «Вугільний»») — проста, **зелена рамка** (`tier: 2`, `maxTier: 5`, `uncommon`),
    `iconAsset: "items.gas-filters.filter--1-icon"`, `spineAttachment: "filter--1-ecip"`: **180 с (3 хв)**,
    `radiationResistance: 0.5` (−50 %), `emissionResistance: 1` (100 %).
  - `gas_filter_ash` («Фільтр ФПК-2 «Попіл»») — рідка, **синя рамка** (`tier: 3`, `maxTier: 5`, `rare`),
    `iconAsset: "items.gas-filters.filter--2-icon"`, `spineAttachment: "filter--2-ecip"`: **300 с (5 хв)**,
    `radiationResistance: 0.7` (−70 %), `emissionResistance: 1` (100 %).
  - `gas_filter_titan` («Фільтр ФПК-3 «Титан»») — епічна, **фіолетова рамка** (`tier: 4`, `maxTier: 5`, `epic`),
    `iconAsset: "items.gas-filters.filter--3-icon"`, `spineAttachment: "filter--3-ecip"`: **480 с (8 хв)**,
    `radiationResistance: 0.9` (−90 %), `emissionResistance: 1` (100 %).
  - **Витрата й захист:** по черзі витрачається живий фільтр із **найменшим залишком у секундах** (`secondsLeft`, виправлення
    порівняння за `percent`); якщо споряджено 2 живі фільтри різних рівнів — діє **захист сильнішого** (`max`
    `radiationResistance` та `emissionResistance` серед живих фільтрів). `GasMaskProtection.read().filterSec` сумує залишок
    усіх споряджених фільтрів.
- **D5 (двоатласний Spine `-l` / `-h` у `assets/items/` і smart loader):**
  - `asset_registry_sync.js` і `assets-sync.js` пакують `<name>.json` + `<name>-h.atlas`/`-h.webp` + `<name>-l.atlas`/`-l.webp`
    в один запис `kind: "spine"` із `atlas`, `textures`, `lowAtlas`, `low` (авторський `-l.webp` не перезаписується
    автокопією `--low.webp`).
  - `SpineBundleLoader` і `GameAssetPreloadFacade` завантажують спочатку `lowAtlas` + `lowTextures` (`-l`), а при апгрейді
    (і у повному проході `lazy-spine`) — `atlas` + `textures` (`-h`).
  - `asset_load_plan.js`: `lazy-items` містить зображення (`items.gas-masks.gas-mask--1` + `gas-filters`), `lazy-spine` —
    Spine-пакети (`animations` + `items.gas-masks.gas-mask--1.gasmask--1`).
- **D6 (відображення фільтрів у `assembly-root`):**
  - У `InventoryAssemblyEditorRenderer` для `tab.kind === "root"`, коли предмет має `skin.assemblySpine`, у картці
    `inventory-item-card--assembly-root` монтується `<canvas class="inventory-item-card__canvas">` поверх/замість
    статичної картинки.
  - Комірка `filter` з `slotIndex === 0` вмикає лівий слот `<spineAttachment>` (напр. `filter--1-ecip`), комірка з
    `slotIndex === 1` — правий `<spineAttachment>-right` (напр. `filter--1-ecip-right`).
  - Спочатку миттєво показується `-l` (26 КБ) або кеш, потім без ривків перемальовується `-h` (70 КБ); при зміні
    фільтрів перемальовується лише `<canvas>`, при закритті/перемиканні вкладки незавершені запити звільняються.

## План

- **TK-428 (етап A):** D2, D3, D5 — конвертація іконок фільтрів, витяг `gas-mask--1.webp`, архівація старих PNG/SVG у
  `asset-sources/`, двоатласний Spine (`-l`/`-h`) у реєстрі, `SpineBundleLoader`, smart loader (`asset_load_plan.js`),
  новий SVG-символ у порожньому слоті `gasMask`, оновлення `asset-registry` і `asset-load-plan` перевірок.
- **TK-429 (етап B):** D4 — 3 фільтри з рамками рідкості (зелена/синя/фіолетова) й параметрами у `ITEM_DB`, оновлення
  `gas_mask_basic` (`iconAsset` + `skin.assemblySpine`), `displayStats` фільтрів, `GasMaskProtection` (вибір за
  `secondsLeft` + захист сильнішого живого фільтра), DEV-старт (`development_player_start.js`), `docs/gameplay_backlog.md`,
  перевірки.
- **TK-430 (етап C):** D1, D6 — чистий 2D-композитор Spine-квадів + контролер прогресивного `-l` → `-h` прев'ю,
  інтеграція через порт в `InventoryAssemblyEditorRenderer` (`item_editor_feature_composition.js`), CSS
  `.inventory-item-card__canvas`, перевірки.

## Перевірки

- `asset-registry`, `asset-load-plan`, `render-resolution` (WebP, розмір ≤ 180 КБ, двоатласний Spine `-l`/`-h` без
  перезапису, 14 файлових слот-іконок + символ `gas-mask`).
- `weather`, `device-power`, `player-inventory`, `item-progression`, `rarity` (3 фільтри з зеленою/синьою/фіолетовою
  рамками, час 180/300/480 с, захист сильнішого з 2 різних фільтрів, вибір активного за `secondsLeft`).
- `ui-components`, `inventory-ui` (рендер маски в редакторі: 0 / лівий / правий / обидва різних фільтри, апгрейд `-l` → `-h`,
  відсутність роботи на кадр і чистий `dispose`).
- Повний `npm run check`; візуальна перевірка та замір «ПРОДУКТИВНІСТЬ» на телефоні — власником.

## Реалізація

- **TK-428 (v0.52.111, етап A):** конвертовано 3 іконки фільтрів у WebP (`filter--{1,2,3}-icon.webp`, 52–88 КБ, PNG-оригінали в `asset-sources/items/gas-filters/`), вирізано вертикальну `gas-mask--1.webp` через `convert-images.js spine-region --region gasmask--1`, перенесено старі `gas-mask.svg` і `gas-mask--1.svg` в `asset-sources/`, порожній слот `gasMask` переведено на символ `#gas-mask` у `inventory_slot_icons.js`. Додано підтримку двоатласного Spine (`-l.atlas`/`-l.webp` → `-h.atlas`/`-h.webp`) у `asset_registry_sync.js`, `assets-sync.js`, `AssetRegistry`, `SpineAtlasTextReader`, `SpineBundleLoader`, `GameAssetPreloadFacade` та `asset_load_plan.js`. Перевірки: `asset-registry`, `asset-load-plan`, `render-resolution`, `spine-rod`, `keepnet`, повний `npm run check` (86/86).
- **TK-429 (v0.52.112, етап B):** 3 фільтри у `ITEM_DB.gasFilters` (`gas_filter_coal` tier 2 зелений 180 с / 50 %, `gas_filter_ash` tier 3 синій 300 с / 70 %, `gas_filter_titan` tier 4 фіолетовий 480 с / 90 %, WebP-іконки, `spineAttachment`, `displayStats` із `scale: 100` у `DisplayStatsResolver` та живим залишком секунд у `InventoryItemTreeViewFactory`); у `gas_mask_basic` додано `skin.assembly.animation.asset`. У `GasMaskProtection` виправлено вибір активного фільтра за `secondsLeft` (замість `percent`) і додано вибір найсильнішого захисту серед усіх живих фільтрів (`#syncStrongestProtection`, без виділень на кадр). Оновлено `development_player_start.js` (2× `gas_filter_titan`), `docs/gameplay_backlog.md` (G-159), архівовано старі SVG-фільтри (`asset_registry.js` pruned). Перевірки: `weather`, `device-power`, `player-inventory`, `item-progression`, повний `npm run check` (86/86).
- **TK-430 (v0.52.113, етап C):** додано `SpineStaticQuadComposer` і `SpineAssemblyPreviewRenderer` (`src/platform/browser/animation/`), ліниво складені в `item_editor_feature_composition.js` (0 байт у старті, перевірено `lazy-features-check.js`) і підключені через порт в `InventoryAssemblyEditorRenderer` (`InventoryUiBootstrap` передає `assets`, `InventoryUI.dispose` звільняє ресурси). У `assembly-root` рендериться 2D `<canvas class="inventory-item-card__canvas">` (`item-cards.css`): спершу `-l.atlas`/`-l.webp` (26 КБ), потім безшовно `-h.atlas`/`-h.webp` (70 КБ) із кешуванням бандла; слоти `filter[0]` / `filter[1]` вмикають ліві/праві слоти `filter--{1,2,3}-ecip` / `-right` у стабільному об'єднаному bounding box (0 мс/кадр у спокої, без другого WebGL-контексту). Перевірки: `spine-rod`, `lazy-features`, `inventory-ui`, повний `npm run check` (86/86).
- **TK-430.1 (v0.52.114):** додано `SpineAssemblyThumbnailCache` (`src/platform/browser/animation/spine_assembly_thumbnail_cache.js`), ліниво підключений у `InventoryUiBootstrap` (`LazyAssemblyThumbnailBinder`, спільний `SpineBundleLoader` з редактором, 0 байт у старті) та `InventoryItemCardRenderer`; у `InventoryItemTreeViewFactory` передається `spineAttachment` на записах `attachments`. Для масок із прикріпленими фільтрами один спільний offscreen `<canvas>` (192×192) одноразово генерує кешований WebP DataURL (`-l` → `-h`, до 16 записів), яким користуються всі картки (`--inventory`, слот спорядження, вкладка кореня) прямо в наявному `<img>` без окремих `<canvas>` і без роботи на кадр; маски без фільтрів лишаються на статичному `gas-mask--1.webp`. Перевірки: `spine-rod`, `lazy-features`, `inventory-ui`, повний `npm run check` (86/86).
- **TK-429.1 (огляд перед push, v0.52.115):** підключено `gas_filter` до `BatteryRuntimeDisplayStatsResolver`, `InventoryItemTreeViewFactory.#createDeviceCharge` та `game_composition_root` `deviceChargeProvider` для живого залишку секунд і шкали ресурсу; у `GasMaskProtection.update` перевірка зламу маски виконується повторно після `#wear(...)` з негайним скиданням `activeFilterId`. Перевірки: `device-power`, `weather` (обидві впали на старому коді), повний `npm run check`.
- **TK-430.2 (огляд перед push, v0.52.116):** винесено спільний `SpineAssemblyBundleCache` (`src/platform/browser/animation/spine_assembly_bundle_cache.js`, лінивий у `item-editor`) між `SpineAssemblyPreviewRenderer` і `SpineAssemblyThumbnailCache` (один load/parse/bounds, повтор після збоїв, очищення `waiters` при помилках, пропуск від'єднаних `<img>`); усунено подвійне монтування `assembly-root` у `InventoryAssemblyEditorRenderer.render`; додано `InventoryItemCardRenderer.dispose()` → `InventoryUI.dispose()`, відновлення при збої `import()` у `LazyAssemblyThumbnailBinder` та багатосторінковий `--region` у `utils/convert-images.js`. Перевірки: `spine-rod`, `lazy-features`, повний `npm run check`.
- **TK-431 (v0.52.117):** роздільність канвасів `SpineAssemblyPreviewRenderer` та `SpineAssemblyThumbnailCache` тепер відповідає завантаженому шару атласу: `-l` → `360×360 px` для першого швидкого показу, `-h` → `720×720 px` у редакторі `assembly-root` (1:1 з маскою `569×687` у `gasmask--1-h.webp`) та `512×512 px` у кеші карток; експорт мініатюр переведено з повторного `toDataURL("image/webp", 0.85)` на безвтратний `canvas.toBlob("image/png")` → `URL.createObjectURL` (з `revokeObjectURL` при заміні/витісненні/`dispose`, дедуплікацією паралельних `toBlob` і фолбеком `toDataURL("image/png")`). Перевірки: `spine-rod`, `lazy-features`, повний `npm run check`.
- **TK-430.3 (перевірка релізу перед push, v0.52.121):** `item_editor_feature_composition` та `InventoryUiBootstrap` тепер перевикористовують `SpineBundleLoader` із `composeRodAnimation` замість окремого імпорту `AssetLoadQueue`/`BrowserAssetTransport`/`SpineBundleLoader` у лінивому чанку — знято зайвий спільний esbuild-чанк (`index.html` 10 ≤ 10 стартових JS-файлів за spec 160), спільна черга для вудки й протигаза. Перевірки: `npm run check`, `npm run check:release`.

# Spec 192 — Крок бою без сміття в пам'яті

Власник, 2026-12-04: «прибрати ці ~130 КБ з кроку бою … пиши Spec». Привід — TK-421: перевірка бюджету виділень
(incidents I-36 / R34) показала, що один крок бою в коді гри виділяє ~130 КБ, тоді як кадр HUD бою — ~1.9 КБ.

## Що зараз (v0.52.100, виміряно 2026-12-04)

Вимірювач — `utils/testing/core/allocation_meter.js` (V8 sampling heap profiler, також короткоживучі об'єкти), сценарії
`game-cycle` `runFightAllocationCheck` на продакшн-збірці бою (кешований конфіг, без DEV-знімка), 1000 кроків по 33 мс.

| Сценарій | Б за крок (код гри) | Місць виділення | Бюджет зараз |
| --- | --- | --- | --- |
| простій | ~129 000 | 222 | 137 000 |
| тяга | ~139 000 | 259 | 147 000 |
| вилов | ~133 000 | 220 | 140 000 |

- При 60 кадрах/с це ~8 МБ сміття за секунду. Молоде покоління V8 на телефоні — кілька МБ, тож збирач сміття
  (scavenge) запускається кілька разів на секунду; кожен запуск — пауза головного потоку (оцінка: 0.5–2 мс на
  телефоні). Це CPU і нерівні кадри саме в бою — найважчому режимі гри.
- Розподіл: 22–27 місць понад 1 КБ за крок дають ~90 КБ (68 %); 60 місць по 0.25–1 КБ — ~29 КБ; решта ~12 КБ —
  дрібні (здебільшого числа, що повертаються з функцій: V8 «пакує» їх по 16 Б — це не дефект і лишиться).
- Найбільші файли (середнє трьох сценаріїв, Б за крок):

| Модуль | Б/крок | Що там |
| --- | --- | --- |
| `application/fishing/fight_stamina_frame_builder.js` | ~24 700 | `Object.freeze({ ...frame, … })` — копія великого кадру витривалості щокроку |
| `domain/fishing/fish_force_system.js` | ~9 900 | нові записи результатів сил риби |
| `application/fishing/fight_physics_orchestrator.js` | ~6 900 | записи кроку, замикання |
| `domain/fishing/simple_fight_force_calculator.js` | ~6 100 | записи результатів |
| `domain/fishing/stamina/stamina_balance_frame.js` | ~5 800 | новий кадр балансу щокроку |
| `domain/fishing/weakest_tackle_limit_resolver.js` | ~5 500 (+ `sort` ~7 600) | масив кандидатів, `filter` + `sort`, заморожені записи — **на кожен виклик**; `TackleStressSystem.getEffectiveMaxTackleLoadKg()` (одне число) будує його цілим, і викликають його кілька разів за крок |
| `application/fishing/fight_fish_motion_stage.js` | ~4 600 | записи руху |
| `domain/fishing/line_system.js` | ~4 200 | частина записів уже повторна (`#lastReleaseResult`), частина — ні |
| `application/fishing/fight_rod_movement_stage.js` | ~4 200 | записи руху вудки |
| `domain/fishing/rod_lateral_control_system.js` | ~4 200 | `#createResult` щокроку |
| `domain/fishing/fish_retrieve_result.js` | ~3 900 | новий результат + `withAppliedMovement` (копія) |
| `domain/fishing/pole_fight_sector_*` | ~6 500 | геометрія сектора щокроку |
| ще ~30 модулів | по 0.5–3 КБ | той самий шаблон |

Шаблони, з яких складаються ці байти (94 `Object.freeze` у модулях бою):
1. **Новий заморожений запис результату** на кожен виклик стадії / калькулятора.
2. **Копія через spread** (`{ ...frame, extra }`) — копіюється весь кадр, щоб додати кілька полів.
3. **Масиви з `filter` / `sort` / `map`** для 3–5 елементів (найслабша ланка, кандидати відмови).
4. **Обчислення «щоразу» того, що змінюється рідко** (ліміти снасті між змінами зносу, геометрія сектора між
   переміщеннями вудки).
5. Замикання й рядки в кроці (`String(value).trim().toLowerCase()` для імені поведінки тощо).

## Рішення (пропозиція агента; позначені «питання» — за власником)

- **Загальноприйнятий спосіб — «запис, яким володіє виробник».** Кожна стадія / калькулятор створює свій запис
  результату один раз (у конструкторі, стала форма полів), щокроку переписує його поля й повертає той самий об'єкт.
  У проекті так уже зроблено: `MutableFightFrameContext`, `#controlFrame` оркестратора (spec 191),
  `LineSystem#lastReleaseResult`, кадр бою spec 023. Пул об'єктів не потрібен — достатньо одного запису на виробника.
- **Контракт запису:** він дійсний до наступного кроку бою. Хто хоче тримати значення довше (DEV-знімок,
  історія, «попередній кадр»), копіює потрібні поля явно. Для кожного виробника перед зміною перелічуються всі
  читачі (пошук викликів) і записується в «Реалізацію»: «читає в межах кроку» чи «тримає — копіює».
- **Без spread-копій:** потрібні поля додаються в той самий запис або читаються з підзапису за посиланням.
- **Масиви 3–5 елементів:** лінійний пошук мінімуму замість `filter` + `sort`; список кандидатів — попередньо
  створений масив, що переписується (довжина стала).
- **Обчислення на зміну:** найслабша ланка й ліміти — перераховуються, коли змінилась снасть або її знос (лічильник
  змін), а не на кожен виклик; `getEffectiveMaxTackleLoadKg()` повертає збережене число.
- **`Object.freeze` прибирається з записів кроку** (заморожений об'єкт не можна переписати). Заморожування
  лишається для конфігу й статичних даних. Захист від випадкової зміни чужого запису дають перевірки нижче.
- **Не змінюється:** поведінка бою. Звіт ігрового циклу (`utils/testing/baselines/game-cycle.txt`) має лишитися
  байт у байт тим самим на кожному етапі — це головна гарантія, що переписування на місці нічого не зламало
  (а саме: стадія, яка читає свій минулий результат, читає його до перезапису).

### Відповіді власника (2026-12-04: «1 так, 2 етапами, зроблю скажеш як я зроблю»)

- **Q1:** «так» на «Ставити суворіше (≤ 5 КБ)?» — мета ≤ 5 КБ за крок (прочитано агентом; різниця з ≤ 10 КБ лише в
  етапі C — перед ним агент покаже, що лишилось, і число буде підтверджено).
- **Q2:** етапами A → B → C, кожен — окрема TK і патч-версія.
- **Q3:** власник робить замір на телефоні; агент каже, коли і як (до етапу A — на Pages 0.52.99, бій там той самий;
  після A — на його Pages-версії; у кінці).

### Питання власнику (як були поставлені)

- **Q1 — ціль.** Пропоную бюджет ≤ 10 КБ за крок (−92 %) як мету всієї spec; запакованих чисел ~1–5 КБ лишиться
  завжди. Чи ставити суворіше (≤ 5 КБ — довше, торкається майже всіх ~45 модулів)?
- **Q2 — етапи.** Пропоную три етапи (нижче), кожен — окрема TK, патч-версія і знижений бюджет; між етапами ви можете
  зробити вимір на телефоні. Або все одним заходом?
- **Q3 — вимір на телефоні.** Перед етапом A — ваш замір «ПРОДУКТИВНІСТЬ» у бою (5–10 с бою з тягою), після етапу A
  і в кінці — такий самий, щоб побачити різницю в кадрах. Згодні?

## Етапи (пропозиція)

- **A — найбільші п'ять джерел (~55 КБ, до ~75 КБ/крок):** кадр витривалості (`FightStaminaFrameBuilder` +
  `StaminaBalanceFrame` — без spread-копії, один запис), найслабша ланка (`WeakestTackleLimitResolver` +
  `TackleStressSystem` — на зміну, без масивів і `sort`), `FishForceSystem`, `SimpleFightForceCalculator`.
  Бюджет → виміряне + 5 %.
- **B — стадії руху й ліски (~35 КБ):** оркестратор (записи кроку, замикання), рух риби, рух і бічний контроль
  вудки, `FishRetrieveResult` (без `withAppliedMovement`-копії), сектор махової вудки (геометрія на зміну),
  `LineSystem`, фрикціон, тяга гравця, втома гравця, стрес снасті. Бюджет знижується.
- **C — довгий хвіст (до ≤ 10 КБ):** решта модулів по 0.5–3 КБ, рядки й замикання в кроці. Фінальний бюджет — мета
  Q1; запис в incidents R34 / DEVELOPMENT_RULES про досягнуте число.

## Перевірки

- На кожному етапі: `npm run check` (звіт ігрового циклу без змін), бюджет `game-cycle` знижується до виміряного + 5 %
  (знижений бюджет падає на старому коді — це і є перевірка етапу, доводиться підміною файлів і `cmp`).
- Для кожного виробника, що став повторно використовувати запис: перевірка в `game-cycle`, що виклик двічі поспіль
  повертає той самий об'єкт (контракт «запис виробника»), і що DEV-знімок діагностики після двох кроків не змінюється
  заднім числом (він копіює, а не тримає посилання).
- Звіт `AllocationMeter` після етапу — у «Реалізацію» (числа за сценаріями і найбільші місця, що лишились).

## Поза цією spec

- Кадр рендеру й HUD бою (~1.9 КБ — уже під бюджетом 1960 Б, TK-421).
- Відомі дрібниці з попереднього огляду — рядок «N%» шкали вилову, `Object.freeze` / spread котушки — входять у
  етап B/C, якщо їх покаже вимірювач у кроці бою; ті, що в рендері, — окремо.
- Інші режими (закид, очікування клювання) — окремий вимір після цієї spec, якщо власник захоче.

## Заміри власника на телефоні («ПРОДУКТИВНІСТЬ», бій із тягою, портрет)

| Коли | FPS | кадр сер / p95 | CPU гри сер (p95) | поза CPU | ривки / фрізи (240 к.) | update сер / макс | draw сер / макс | JS heap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| До (Pages 0.52.99, 2026-12-04) | 57 | 15.3 / 25.0 мс | 4.5 (7.9) мс | 10.8 мс | 6 / 0 | 2.6 / 8.1 мс | 1.9 / 6.4 мс | 48 МБ |

- Канвас 768×1488 @ 2×, сцена WebGL 1.08 Мпікс; long tasks 40, макс 399 мс (від відкриття сторінки, не за бій).
- Прочитання агента: середній кадр обмежує не наш CPU (4.5 мс), а «поза CPU гри» (10.8 мс — GPU, компоновка). Сміття
  кроку бою має дати менші **піки** — `update` макс 8.1 мс проти сер 2.6 мс і ривки в смузі кадрів; середній FPS
  від цієї spec майже не зміниться. Порівнюємо після етапу A передусім «update макс», «p95» і «ривки».

## Реалізація

- **Етап A — TK-422 (v0.52.101).** Крок бою (код гри): простій ~129 → ~82 КБ, тяга ~139 → ~91 КБ, вилов ~133 →
  ~85 КБ (−35 %); бюджет `game-cycle` 86 000 / 96 000 / 89 300 Б. Звіт ігрового циклу байт у байт той самий.
  - `StaminaBalanceFrame.create()` пише один запис кадру (128 полів) і підзапис `angleMultiplier`; поля найслабшої
    ланки (`weakestTackleLimitComponent` / `Candidates`) — входи `create()`, не spread-копія.
    `FightStaminaFrameBuilder` — один запис входу, свій запис бічного контексту, без масиву кандидатів опору;
    мертву гілку `legacy_fallback` прибрано (`create()` завжди повертає кадр). Читачі кадру: `StaminaSystem.evaluate`
    (у межах кроку), DEV-знімок (копіює поля; посилання `staminaFrame` на сам кадр прибрано — ніхто його не читав).
  - `WeakestTackleLimitResolver.resolve(rod, reel, lineSystem, leader, hook)` — позиційні аргументи, записи
    кандидатів по одному на ланку, список активних (стабільне вставлення, як `Array#sort`) і результат — свої,
    переписуються. `TackleStressSystem.getWeakestTackleLimitFrame()` без мертвого запасного шляху (резолвер є
    завжди). «На зміну» (кеш між змінами зносу) **не зроблено**: ліміти зі зносом змінюються під час бою, лічильника
    змін у предметів немає; п'ять ланок без виділень дешеві.
  - `FishForceSystem.calculate()` пише свої записи результату, діагностики й полів зносу руху
    (`Object.assign` на місці колишніх spread); `SimpleFightForceCalculator.calculate(input, out)` — вхід і запис
    результату дає той, хто викликає (два результати за крок у `FishForceSystem`, один у `FishRetrieveSystem`);
    невикористані публічні методи-помічники калькулятора прибрано.
  - Перевірки: бюджет падає на старому коді (простій 129 513 Б при бюджеті 86 000); `runFightRecordContractCheck` —
    найслабша ланка повертає той самий запис, DEV-знімок кроку не змінюється після наступних кроків (падає зі старим
    `FightDiagnosticsSnapshotBuilder`, що тримав `staminaFrame`). Обидва доведено підміною і `cmp`.
  - Найбільші, що лишились (Б/крок): оркестратор ~6.8 К, рух вудки ~4.3 К, `LineSystem` ~4.2 К, рух риби ~4.1 К,
    `FishRetrieveResult` ~3.9 К, сектор махової вудки ~6.5 К — етап B.
- **Етап B — TK-423 (v0.52.102).** Крок бою (код гри): простій ~82 → ~33.3 КБ, тяга ~91 → ~36.4 КБ, вилов ~85 →
  ~33.9 КБ (−60 % за етап B, −74 % сумарно від старту spec 192); бюджет `game-cycle` 35 000 / 38 300 / 35 700 Б.
  Звіт ігрового циклу байт у байт той самий.
  - `FightPhysicsPipeline` / `FightPhysicsPipelineFrame` — один повторно використовуваний кадр із попередньо створеними
    записами кроків і `beginStep`/`endStep` без 25 замикань на крок (таймінги пишуться лише в DEV);
    `FightPhysicsOrchestrator` — повторні scratch-входи для стадій і власні записи (`#targetAnchor`, `#dragContext`,
    `#recoverFrame`, `#stepResult`).
  - `LineSystem.getState(out)` / `updateDistance(..., out)` — власний запис `#state`, а стадії, яким потрібен знімок
    «до» й «після» (`FightFishMotionStage`, `FightRodMovementStage`), передають свої `out`-записи; без тимчасових
    об'єктів у `#writeReleaseResult` / `#writeConstraintResult`.
  - `PoleFightSectorGeometry`, `PoleFightSectorConstraint`, `FightPoleSector` — прямі скалярні обчислення (`containsXY`),
    переписування `#frame` без `Object.assign`/spread і без створення об'єктів у бінарному пошуку межі.
  - `FightFishMotionStage`, `FightRodMovementStage` — власні записи результатів і scratch-входів без spread-копій.
  - `FishRetrieveResult` (`withAppliedMovement` мутує на місці — єдиний споживач `FightRodMovementStage`),
    `FishRetrieveSystem` (один `#result`), `DragForceCalculator` (власний запис без `Object.freeze`),
    `RodLateralControlSystem` (власні `#targetFrame`, `#intentFrame`, `#result`, `#forceFrame`, `#moveFrame`),
    `RodPullSystem` / `RodPullCalculator` (`calculateNextState(in, out)`), `FightPlayerPressureStage` (прибрано мертві
    заморожені `fallback`-об'єкти, власні записи втоми), `PlayerPressureFatigueCalculator` (власний `#frame`),
    `TackleStressAccumulator` / `TackleStressSystem` (власний `#resultRecord`, кешований scratch конфігу стресу).
  - `FightLandingTensionStage` — повторні scratch-входи для `calculateTension`, `updateTensionFrame`, компенсації й провису.
  - Додано уточнення hot path vs cold path у `DEVELOPMENT_RULES.md`.
  - Перевірки: знижений бюджет падає на старому `LineSystem` (простій 36 596 Б при бюджеті 35 000 Б; відновлено й
    перевірено байт у байт); `runFightRecordContractCheck` перевіряє `LineSystem`, `DragForceCalculator`,
    `TackleStressAccumulator` і незмінність DEV-знімка після наступних кроків.
  - Найбільші, що лишились (Б/крок, середнє): `fish_force_system.js` ~3.4 К, `fight_fish_motion_stage.js` ~2.2 К,
    `stamina_phase_machine.js` ~1.7 К, `reel_hold_recovery_system.js` ~1.4 К, `line_constraint_state_resolver.js` ~1.4 К,
    `player_force_system.js` ~1.3 К, `tackle_failure_selector.js` ~1.1 К, `line_tension_calculator.js` ~1.1 К — етап C.
- **Етап C — TK-424 (v0.52.103).** Крок бою (код гри): простій ~33.3 → ~13.3 КБ, тяга ~36.4 → ~15.6 КБ, вилов ~33.9 →
  ~12.4 КБ (−60 % за етап C, **−89 % сумарно від старту spec 192**); бюджет `game-cycle` 14 800 / 17 400 / 13 900 Б.
  Звіт ігрового циклу байт у байт той самий.
  - `StaminaPhaseMachine`, `StaminaPressureResolver`, `StaminaDrainCalculator`, `StaminaRegenCalculator`,
    `PassiveEnduranceDrainCalculator`, `ActiveEnduranceDrainCalculator`, `EnduranceMovementDebuffCalculator` — власні
    записи результатів і scratch-входи без `Object.freeze`.
  - `ReelHoldRecoverySystem`, `ReelHoldLoadPolicy`, `ReelAutoRecoveryCalculator`, `ReelService`,
    `FightLineRecoveryStage`, `LineConstraintStateResolver` (з `out`), `FightLineConstraint` — власні записи без
    `Object.freeze` та spread-копій.
  - `PlayerForceSystem` (прибрано `[...].filter().reduce()` і `{ x: 0, y: -1 }`), `PlayerForceBudgetAllocator`,
    `PlayerTensionBuildRateResolver`, `PlayerPressureGainResolver`, `PlayerPressureFatigueSourceResolver`,
    `PlayerPressureFatigueState.toFrame()` (повертає `this` замість замороженої копії), `HoldOppositionResolver`,
    `RodControlTensionModeResolver`, `PlayerPullMotionSmoother`, `RodStrokeDistanceTracker` (з `out` і таблицею рядків
    причин без шаблонних рядків), `LineConstrainedFishMotionResolver`, `TackleFailureSelector` (кеш пріоритетів і
    фіксований пул кандидатів без `Map`/`Set`/`filter`/`sort`), `LineTensionCalculator`.
  - `FightService`, `FishingForceService`, `CatchResolutionService`, `FightInputActionComposer`, `FishForceSystem`
    (залишкові scratch-входи), `WaterEntity.applyHookedFightMovement`, `FishBehavior.getStateData` — повторні записи.
  - **Щодо мети Q1 (`≤ 5 КБ`):** усі власні JS-об'єкти, масиви, замикання й рядки з кроку бою прибрано (найбільше
    окреме місце — ~519 Б). Залишкові ~12.4–15.6 КБ — це пакування чисел із плаваючою комою V8 (`HeapNumber`, по 16 Б)
    при викликах ~45 модулів бою; подальше зниження потребувало б злиття класів у плоскі `Float64Array`-буфери, що не
    виправдано при вже досягнутих −89 %.
  - Перевірки: знижений бюджет падає на старому `StaminaPhaseMachine` (простій 15 365 Б при бюджеті 14 800 Б;
    відновлено байт у байт); `runFightRecordContractCheck` розширено на `TackleFailureSelector` і
    `LineTensionCalculator`; оновлено `docs/incidents.md` (I-36 / R34).
- **Повний критичний огляд перед push — TK-424.1 (v0.52.104).** Переглянуто всі 55 змінених модулів у `src/`
  (етапи B–C): регресій у фізиці руху не виявлено; виправлено скидання `FightLineRecoveryStage` / `FightFishMotionStage`
  у `resetPlayerPullMotion()`, повторне використання запису в `EnduranceMovementDebuffCalculator` (фаза `exhaustion`),
  дрібні алокації у `FightPoleSector` / `FightLandingTensionStage` і мертвий `#writeFrame` у
  `LineConstrainedFishMotionResolver`. Перевірки додано до `runFightRecordContractCheck` (падіння на старому коді доведено).

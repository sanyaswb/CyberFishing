const assert = require('node:assert/strict');
const { SourceRuntime } = require('../core/source_runtime');
const { AllocationMeter } = require('../core/allocation_meter');

// TK-421: bytes the game's render builders allocate per fight frame (see the measurement below).
const RENDER_FRAME_ALLOCATION_BUDGET_BYTES = 1960;

// Real render builders/coordinator with deterministic state, projection, clock and external ports.
function checkRenderFrameComposition() {
  const runtime=new SourceRuntime();
  runtime.load('src/engine/math/vector2.js',{expose:['Vector2']});
  runtime.load('src/engine/rendering/render_math.js');
  runtime.load('src/platform/browser/assets/image_asset_provider.js',{expose:['ImageAssetProvider']});
  runtime.load('src/game/presentation/rendering/game_render_frame.js', { expose: ['GameRenderFrame'] });
    runtime.load('src/game/presentation/rendering/render_frame_buffer.js', { expose: ['RenderFrameBuffer'] });
  runtime.load('src/game/presentation/rendering/game_render_order.js',{expose:['GameRenderOrder']});
  runtime.load('src/game/presentation/rendering/game_render_pipeline.js',{expose:['GameRenderPipeline']});
  const definitions=[["src/game/presentation/rendering/boat_chum_render_frame_builder.js",'BoatChumRenderFrameBuilder'],["src/game/presentation/rendering/casting_render_frame_builder.js",'CastingRenderFrameBuilder'],
    ["src/game/presentation/rendering/fight_area_render_frame_builder.js",'FightAreaRenderFrameBuilder'],["src/game/presentation/hud/fight_hud_frame_builder.js",'FightHudFrameBuilder'],
    ["src/game/presentation/fishing/fishing_equipment_render_model_builder.js",'FishingEquipmentRenderModelBuilder'],["src/game/presentation/rendering/fishing_render_frame_builder.js",'FishingRenderFrameBuilder'],
    ["src/game/presentation/rendering/game_render_frame_builder.js",'GameRenderFrameBuilder'],["src/game/presentation/rendering/landing_area_render_frame_builder.js",'LandingAreaRenderFrameBuilder'],
    ["src/game/presentation/screens/outcome_render_frame_builder.js",'OutcomeRenderFrameBuilder'],["src/game/presentation/rendering/world_render_frame_builder.js",'WorldRenderFrameBuilder'],["src/game/presentation/rendering/game_render_intent.js",'GameRenderIntent'],["src/game/presentation/rendering/game_render_coordinator.js",'GameRenderCoordinator']];
  runtime.load('src/engine/animation/damped_spring.js',{expose:['DampedSpring']});
  runtime.load('src/game/presentation/fishing/float_pose_animator.js',{expose:['FloatPoseAnimator']});
  runtime.load('src/game/domain/locations/water_metric.js',{expose:['WaterMetric']});
  runtime.load('src/game/presentation/hud/tackle_stress_bar_visibility.js',{expose:['TackleStressBarVisibility']});
  for(const [file,name]of definitions)runtime.load(file,{expose:[name]});
  const c=runtime.context,metrics={width:800,height:600},clock={now:1000,realNow:1000};
  const projector={getScale:()=>1,getPerspective:()=>({scale:1,squashY:0.5}),virtualToScreen(x,y,out){out.x=x;out.y=y;return out;},screenToVirtual(x,y,out){out.x=x;out.y=y;return out;}};
  const config={canvas:{backgroundColor:'#123'},ui:{rod:{x:'center',yOffset:0},line:{}},tension:{breakThreshold:100},casting:{enabled:true,aimLine:{}},
    debug:{casting:{showChumDistanceLine:true,showAccuracyArea:true}},physics:{fight:{playerPressureFatigue:{visual:{enabled:true,idleVisible:true},recovery:{holdCompleteVisibleMs:100}}}},
    fightPhysicsConfig:{getPixelsPerMeter:()=>50,getPoleFightSectorConfig:()=>({})},locations:{currentLocationId:'test',debugVisuals:true,showPoleFightSector:true,showFightLineRadius:true,showLastDashZone:true,cellSize:40,map:{test:{zones:{castable:[{x:0,y:0,w:20,h:15}]}}}}};
  const background={loaded:true,dynamic:true,width:800,height:600,assetIds:{day:'day',evening:'evening',night:'night',default:'default'},nightOpacity:0.2,eveningOpacity:0};
  const geometry={active:true,originX:400,originY:600,sectorApexX:400,sectorApexY:600,maxAngleFromCenterDeg:30,limitRadiusPx:300,leftBoundaryRadiusIntersectionX:250,leftBoundaryRadiusIntersectionY:340,rightBoundaryRadiusIntersectionX:550,rightBoundaryRadiusIntersectionY:340};
  const debug={poleFightSectorActive:true,poleFightSectorOriginX:400,poleFightSectorOriginY:600,poleFightSectorApexX:400,poleFightSectorApexY:600,poleFightSectorMaxAngleDeg:30,poleFightSectorLimitRadiusPx:300,poleFightSectorLeftBoundaryRadiusIntersectionX:250,poleFightSectorLeftBoundaryRadiusIntersectionY:340,poleFightSectorRightBoundaryRadiusIntersectionX:550,poleFightSectorRightBoundaryRadiusIntersectionY:340,lastDash:{triggerDistanceMeters:1},rodStrokeRatio:0.5,rodStrokeCapacityMeters:2,rodStrokeUnrecoveredMeters:1,rodControlInputRatio:0.5,rodControlInputDirectionX:1,rodControlActive:true,dragSupported:true,dragLimitKg:1,playerPressureFatigueEnabled:true,playerPressureFatigueState:'recovering',playerPressureFatigueProgress:0.5};
  const tension={getFightFrame:()=>debug,getTension:()=>50,getTensionKg:()=>1,getEffectiveMaxTackleLoadKg:()=>2,getPulseIntensity:()=>0.2,getStressRatio:()=>0.3,getBreakTargetReason:()=>null,getBreakReason:()=>null};
  const equipment={rod:{variant:'float'},reel:{},float:{effectiveStats:{width:3,length:15}},baits:[{}],feederRig:{}};
  const poseSignals={castSerial:1,angleDeg:10,scaleY:1,isBiteTilt:false,load:1,lyingSide:1,restDraft:0,windDeg:0,lineX:0,lineY:0,waterX:0,waterY:0};
  const float={getPosition:()=>({x:250,y:300}),getVisualState:()=>({color:'#f00'}),getPoseSignals:()=>poseSignals,isHooked:()=>false};
  const holdState={hasHold:true,max:3,current:1,isActive:true,restoring:[500],restoreMaxTime:1000};
  const chum={getZones:()=>[{isExpired:false,x:100,y:100,baseRadius:40,currentBonus:0.5,baitConfig:{minBonus:0,maxBonus:1}}],getBoats:()=>[{pos:{x:200,y:200},angle:0,powerRatio:0.5,stats:{},config:{},state:'deploying',target:{x:300,y:300},waypoints:[{x:350,y:350}],sensorRays:[{startX:200,startY:200,endX:300,endY:300,isBlocked:false}]}]};
  const waterMetric=new c.WaterMetric({pixelsPerMeter:50,shoreY:600,topY:0});
  const boatBuilder=new c.BoatChumRenderFrameBuilder({chum,projector,config,getWaterMetric:()=>waterMetric});
  const worldBuilder=new c.WorldRenderFrameBuilder({map:{getBackgroundRenderData:()=>background},projector,config,canvasMetrics:metrics,boatChumBuilder:boatBuilder,debugBuilder:{buildInto(){}},locationId:'test'});
  const worldOptions={map:{getBackgroundRenderData:()=>background},projector,config,canvasMetrics:metrics,boatChumBuilder:boatBuilder,locationId:'test'};
  for(const debugBuilder of [{},false]) assert.throws(()=>new c.WorldRenderFrameBuilder({...worldOptions,debugBuilder}),/requires debugBuilder/);
  const productionWorld=new c.WorldRenderFrameBuilder(worldOptions),productionFrame=new c.GameRenderFrame();
  let productionBoat;
  for(let index=0;index<120;index++) {
    productionFrame.reset();productionWorld.buildInto({target:productionFrame.world,invalidCastMarker:null,debugEnabled:true});
    assert.equal(productionFrame.world.chumZones.count,1);assert.equal(productionFrame.world.boats.count,1);
    assert.equal(productionFrame.world.debugImage.visible,false);assert.equal(productionFrame.world.dynamicZones.count,0);
    const boat=productionFrame.world.boats.getAt(0);if(productionBoat)assert.equal(boat,productionBoat);productionBoat=boat;
  }
  const styles={resolveBarStyle:()=>({})},bounds={top:0,bottom:600};let aiming=false;
  const chumSource={isAiming:()=>aiming,getEquipment:()=>({}),getGameStateName:()=> 'casting',getCastDistance:()=>300,getPowerAimVisual:()=>({active:true,mode:'chum',screenX:250,power:0.5}),getAccuracyPreview:()=>({active:true,x:250,y:300,radiusX:10,radiusY:5}),getBounds:()=>bounds,getNow:()=>clock.now};
  const castingBuilder=new c.CastingRenderFrameBuilder({projector,getWaterMetric:()=>waterMetric,config,canvasMetrics:metrics,hudStyleResolver:styles,chumSource});
  const landingBuilder=new c.LandingAreaRenderFrameBuilder({projector,getWaterMetric:()=>waterMetric,config,canvasMetrics:metrics,getRodScreenX:()=>400,getNet:()=>({isActive:true,getTriggerVirtualY:metric=>metric.shoreY-100}),landingPolicyResolver:{resolve:()=>({getLandingDistanceMeters:()=>1})}});
  const areaBuilder=new c.FightAreaRenderFrameBuilder({projector,getWaterMetric:()=>waterMetric,config,canvasMetrics:metrics,getRodScreenX:()=>400,landingAreaBuilder:landingBuilder,sectorGeometry:{resolve:()=>geometry}});
  const hudBuilder=new c.FightHudFrameBuilder({config,canvasMetrics:metrics,bars:{isVisible:()=>true}});
  // Rod without an animated skin (spec 099): the controller's rectangle anchor, tip at base - 200 px.
  const rodAnchor={mode:'rectangle',baseX:0,baseY:0,tipX:0,tipY:0,scale:1,destX:0,destY:0,image:null,region:null,bounds:null};
  const rodAnimation={setSkin(){},advance(context){rodAnchor.baseX=rodAnchor.tipX=context.baseX;rodAnchor.baseY=context.baseY;rodAnchor.tipY=context.baseY-200;return rodAnchor;}};
  assert.throws(()=>new c.FishingEquipmentRenderModelBuilder({projector,canvasMetrics:metrics,clock,config,getRodScreenX:()=>400,getWind:()=>null}),/requires rodAnimation/);
  const floatPose=new c.FloatPoseAnimator({getConfig:()=>({})});
  assert.throws(()=>new c.FishingEquipmentRenderModelBuilder({projector,canvasMetrics:metrics,clock,config,getRodScreenX:()=>400,rodAnimation,getWind:()=>null,getWaterMetric:()=>waterMetric}),/requires floatPose/);
  // Spec 128: a rocking float moves its waterline point; the line must end at that moved point.
  const floatRocking={compute:()=>({dx:4,dy:-3,turnRad:0})};
  assert.throws(()=>new c.FishingEquipmentRenderModelBuilder({projector,canvasMetrics:metrics,clock,config,getRodScreenX:()=>400,rodAnimation,getWind:()=>null,floatPose,getWaterMetric:()=>waterMetric,getTimeOfDay:()=>12}),/requires floatRocking/);
  const equipmentBuilder=new c.FishingEquipmentRenderModelBuilder({projector,canvasMetrics:metrics,clock,config,getRodScreenX:()=>400,rodAnimation,getWind:()=>null,floatPose,floatRocking,getWaterMetric:()=>waterMetric,getTimeOfDay:()=>12});
  const lineEnd={x:NaN,y:NaN},buildRodLine=equipmentBuilder.buildRodLine.bind(equipmentBuilder);
  equipmentBuilder.buildRodLine=context=>{lineEnd.x=context.floatPosition.x;lineEnd.y=context.floatPosition.y;buildRodLine(context);};
  const lineFrame={lengthRatio:0.8,dropOffset:10,straightFactor:0.5};let lineContext=null;
  let castRodMovement=null;
  const fishingBuilder=new c.FishingRenderFrameBuilder({inventory:{getEquipped:()=>equipment},projector,canvasMetrics:metrics,clock,config,equipmentRules:{isSpinning:eq=>eq.rod.variant==='spinning',isFeeder:eq=>eq.rod.variant==='feeder'},baitRules:{getSinkRate:()=>1},getFloat:()=>float,getInputState:()=>({isPulling:true}),getCastRodMovement:()=>castRodMovement,getCastDistanceRatio:()=>0.5,getCurrentHookDepth:()=>2,getHoldState:()=>holdState,lineVisualState:{update(context){if(lineContext)assert.equal(context,lineContext);lineContext=context;return lineFrame;}},fightAreaBuilder:areaBuilder,hudBuilder,equipmentModelBuilder:equipmentBuilder});
  const outcomeBuilder=new c.OutcomeRenderFrameBuilder({canvasMetrics:metrics});
  const builder=new c.GameRenderFrameBuilder({canvasMetrics:metrics,projector,worldBuilder,castingBuilder,fishingBuilder,outcomeBuilder});
  const order=[],passes=['world','casting','fishing','hud','outcome'].map(id=>({id,render(frame){assert.equal(frame.frameNumber,Math.floor(clock.now/16));order.push(id);}})),passSections=[],probe={begin:id=>passSections.push('+'+id),end:id=>passSections.push('-'+id)},pipeline=new c.GameRenderPipeline({passes,probe});
  assert.throws(()=>new c.GameRenderPipeline({passes}),/requires a frame probe/,'the frame probe is composed (spec 101)');
  assert.equal(pipeline.getPassCount(),5);assert.equal(pipeline.getPassIdAt(-1),null);assert.equal(pipeline.getPassIdAt(5),null);const passIds=['old'];assert.equal(pipeline.copyPassIdsInto(passIds),passIds);assert.deepEqual(passIds,['world','casting','fishing','hud','outcome']);assert.throws(()=>pipeline.copyPassIdsInto({}),/requires array/);assert.throws(()=>new c.GameRenderPipeline({passes:[passes[0],passes[0]],probe}),/Duplicate render pass id/);
  let intentIdentity=null,state='playing',invalidations=0,frameStarts=0;
  const machine={getRenderState(intent){if(intentIdentity)assert.equal(intent,intentIdentity);intentIdentity=intent;intent.stateName=state;
    Object.assign(intent.casting,{visible:true,zoneVisible:true,powerVisible:true,virtualBottomY:600,maxDistance:300,mode:'rod',nowMs:clock.now,bounds,accuracyPreview:{active:true,x:250,y:300,radiusX:10,radiusY:5},visual:{active:true,mode:'rod',screenX:250,power:0.5}});
    Object.assign(intent.fishing,{visible:true,state,bottom:600,startTime:0,tensionMeter:tension,fishCondition:{maxStamina:10,currentStamina:7,maxEndurance:10,currentExhaustion:2,phase:'stamina'}});
    Object.assign(intent.outcome,{visible:true,mode:'victory',fish:{id:'test',name:'Test Fish',level:2,weight:1,imagePath:'fish.png',rarity:{isResolved:true,halfSteps:3,maxHalfSteps:6},victoryStats:[{label:'Level 2'}]}});}};
  const sceneFrames=[],sceneLayer={render:frame=>{assert.equal(passSections.at(-1),'+scene','the scene draws inside its probe section, before the 2D passes (spec 103)');sceneFrames.push(frame);}};
  let routerUpdates=0;const sceneRouter={update:()=>routerUpdates++,rendersScene:()=>true};
  assert.throws(()=>new c.GameRenderCoordinator({stateMachine:machine,frameBuffer:new c.RenderFrameBuffer(),frameBuilder:builder,pipeline,sceneRouter,probe}),/requires sceneLayer/);
  assert.throws(()=>new c.GameRenderCoordinator({stateMachine:machine,frameBuffer:new c.RenderFrameBuffer(),frameBuilder:builder,pipeline,sceneLayer,probe}),/requires sceneRouter/);
  assert.throws(()=>new c.GameRenderCoordinator({stateMachine:machine,frameBuffer:new c.RenderFrameBuffer(),frameBuilder:builder,pipeline,sceneLayer,sceneRouter}),/requires a frame probe/);
  let debugEnabled=true;
  const buffer=new c.RenderFrameBuffer(),coordinator=new c.GameRenderCoordinator({stateMachine:machine,frameBuffer:buffer,frameBuilder:builder,pipeline,sceneLayer,sceneRouter,probe,getBounds:()=>bounds,getInvalidCastMarker:()=>({x:250,y:300,timeLeft:1}),isDebugEnabled:()=>debugEnabled,invalidateStyles:()=>invalidations++,beginFrame:()=>{frameStarts++;}});
  let record=null,restoreProgress=null,contextFrame=null;
  for(let index=1;index<=120;index++) {
    clock.now=clock.realNow=index*16;order.length=0;const frame=coordinator.render(0.016);assert.equal(frame,buffer.current);assert.equal(frame.dt,0.016);assert.equal(frame.viewport.width,800);assert.equal(frame.world.chumZones.count,1);assert.equal(frame.world.boats.count,1);assert.equal(frame.world.waypoints.count,2);assert.equal(frame.world.sensorRays.count,1);
    assert.equal(frame.fishing.float.kind,'float');assert(lineEnd.x===frame.fishing.float.x&&lineEnd.y===frame.fishing.float.y,'the line ends at the rocked float point');assert.equal(frame.fishing.fightAreas.netZone.visible,true);assert.equal(frame.fishing.fightAreas.sectorPoints.count,66);assert.equal(frame.fishing.fightAreas.lineRadiusPoints.count,65);assert.equal(frame.hud.fishCondition.staminaRatio,0.7);assert.equal(frame.hud.holdCharges.restoreProgress[0],0.5);
    assert(frame.outcome.visible&&frame.outcome.mode==='victory'&&!('victory' in frame.outcome),'a victory is the DOM window: the frame holds only its mode (spec 161)');assert.deepEqual(order,['world','casting','fishing','hud','outcome']);
    if(record){assert.equal(frame.world.boats.getAt(0),record);assert.equal(frame.hud.holdCharges.restoreProgress,restoreProgress);assert.equal(frame,contextFrame);}else{record=frame.world.boats.getAt(0);restoreProgress=frame.hud.holdCharges.restoreProgress;contextFrame=frame;}
  }
  {
    // TK-421: what building one fight frame allocates in the game's code (src/; the fixtures here allocate on their
    // own), as a player sees it — no DEV debug layers, sector or line radius. Budget = measured 2026-12-04 (1890–1920 B)
    // + ~2 % (runs differ by ±15 B), so one new record per frame (~100 B) fails; lowered as the builders are cleaned up.
    const locations=config.locations,shown=[locations.showPoleFightSector,locations.showFightLineRadius,locations.debugVisuals];
    debugEnabled=false;locations.showPoleFightSector=locations.showFightLineRadius=locations.debugVisuals=false;
    const meter=new AllocationMeter();
    const result=meter.measure({steps:2000,samplingInterval:128,step:(index)=>{clock.now=clock.realNow=(121+index)*16;order.length=0;coordinator.render(0.016);}});
    meter.disconnect();
    debugEnabled=true;[locations.showPoleFightSector,locations.showFightLineRadius,locations.debugVisuals]=shown;
    const budget=RENDER_FRAME_ALLOCATION_BUDGET_BYTES;
    assert(result.sourceBytesPerStep<=budget,'TK-421: a fight render frame allocates '+Math.round(result.sourceBytesPerStep)+' B in src/, budget '+budget+' B; the largest: '+
      result.sites.filter(site=>site.site.includes(' src/')).slice(0,8).map(site=>site.site+' '+Math.round(site.bytesPerStep)+' B').join('; '));
  }
  for(const next of ['waiting','biting']){state=next;clock.now+=16;clock.realNow=clock.now;const frame=coordinator.render(0.016);assert.equal(frame.hud.visible,false);assert.equal(frame.fishing.visible,true);}
  config.physics.castRodControl={enabled:true,lineTension:{enabled:true}};
  castRodMovement={rodMoved:true,lineTensionActive:false,retrieving:false};state='waiting';clock.now+=16;coordinator.render(0.016);
  assert.equal(lineContext.inputPulling,false,'rod motion through slack does not straighten the line');
  castRodMovement.lineTensionActive=true;clock.now+=16;coordinator.render(0.016);
  assert.equal(lineContext.inputPulling,true,'exhausted slack feeds the existing line straighten response');
  castRodMovement.rodMoved=false;castRodMovement.lineTensionActive=false;clock.now+=16;coordinator.render(0.016);
  assert.equal(lineContext.inputPulling,false,'held touch at the boundary no longer tightens the line');
  castRodMovement.retrieving=true;clock.now+=16;coordinator.render(0.016);assert.equal(lineContext.inputPulling,true);
  castRodMovement.retrieving=false;castRodMovement.rodMoved=true;castRodMovement.lineTensionActive=true;config.physics.castRodControl.lineTension.enabled=false;
  clock.now+=16;coordinator.render(0.016);assert.equal(lineContext.inputPulling,false,'line motion setting is live');
  delete config.physics.castRodControl;castRodMovement=null;
  aiming=true;state='playing';debug.playerPressureFatigueState='idle';clock.now+=16;const frame=coordinator.render(0.016);assert.equal(frame.casting.powerAim.mode,'chum');assert.equal(frame.hud.playerPressureFatigue.state.stateName,'recovered');
  coordinator.invalidateStyles();assert.equal(invalidations,1);assert.equal(frameStarts,frame.frameNumber,'every rendered frame starts the surface frame once (spec 100)');
  assert.deepEqual(passSections.slice(0,12),['+scene','-scene','+world','-world','+casting','-casting','+fishing','-fishing','+hud','-hud','+outcome','-outcome'],'the scene layer and each pass are probe sections (specs 101, 103)');
  assert.equal(passSections.length,frame.frameNumber*12);assert.equal(sceneFrames.length,frame.frameNumber);assert.equal(sceneFrames.at(-1),frame,'the scene gets the built frame');assert.equal(routerUpdates,frame.frameNumber,'one routing decision per frame (spec 104)');
  for(const reason of ['line','rod','reel','leader','hook','net_escape']){frame.reset();outcomeBuilder.buildInto({target:frame.outcome,intent:{visible:true,mode:'failed',reason}});assert(frame.outcome.gameOver.title);}
  // Spec 191: the fish off the hook is an escape, not a snapped line.
  frame.reset();outcomeBuilder.buildInto({target:frame.outcome,intent:{visible:true,mode:'failed',reason:'hook_escape'}});assert.equal(frame.outcome.gameOver.title,'FISH ESCAPED');
  assert.throws(()=>new c.GameRenderCoordinator({}),/requires stateMachine/);
}

module.exports={checkRenderFrameComposition};

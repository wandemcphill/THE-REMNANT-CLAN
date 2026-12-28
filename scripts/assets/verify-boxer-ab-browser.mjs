#!/usr/bin/env node
/**
 * Headless A/B render and animation-retarget verification for TRC Boxing.
 * This is a CI-only visual harness; it does not touch production game code.
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PUBLIC = path.join(ROOT, "public");
const NODE_MODULES = path.join(ROOT, "node_modules");
const SCREENSHOT = path.join(ROOT, "artifacts", "trc-boxing-character-ab.png");
const MOBILE_SCREENSHOT = path.join(ROOT, "artifacts", "trc-boxing-character-ab-mobile.png");

const HTML = String.raw`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TRC Boxing character A/B</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#080e1a;color:#e5e7eb;font:14px system-ui}
#stage{position:relative;width:100%;height:100%;padding:18px;box-sizing:border-box}
#render{width:100%;height:100%;border:1px solid #334155;border-radius:18px;overflow:hidden;background:#080e1a}
canvas{display:block;width:100%;height:100%}
.label{position:absolute;top:32px;z-index:2;padding:10px 14px;border-radius:10px;background:#07111ee8;font-weight:800;letter-spacing:.08em}
#left{left:34px;color:#93c5fd;border:1px solid #60a5fa66}
#right{right:34px;color:#fcd34d;border:1px solid #fbbf2466}
#sub{position:absolute;bottom:30px;left:34px;right:34px;z-index:2;display:flex;justify-content:space-between;gap:20px;color:#cbd5e1;font-size:12px;text-shadow:0 2px 8px #000}
@media(max-width:768px){#left{top:26px;left:24px}#right{top:auto;right:24px;bottom:26px}#sub{display:none}}
#report{display:none}
</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
</head>
<body>
<div id="stage">
  <div id="render"></div>
  <div id="left" class="label">CURRENT · ARA3D MMA FIGHTER</div>
  <div id="right" class="label">ALTERNATIVE · BOXER-RIGGED</div>
  <div id="sub"><span>SHARED LIGHTING · MATCHED DISPLAY HEIGHT · SAME CAMERA</span><span>TRC BOXING · EXPERIMENTAL CHARACTER REVIEW</span></div>
</div>
<pre id="report"></pre>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const result={done:false,error:null,models:null,retarget:null,animationTransition:null,renderProfile:null,render:null};
const publish=()=>{window.__TRC_BOXER_AB__=result;document.getElementById("report").textContent=JSON.stringify(result,null,2);};

function findSkinnedMesh(root,label){
  const found=[];
  root.traverse((object)=>{if(object.isSkinnedMesh)found.push(object);});
  if(!found.length)throw new Error(label+" contains no SkinnedMesh.");
  return found[0];
}
function attachGloves(glovePack,targetMesh,fighterLabel){
  const leftHand=targetMesh.skeleton.bones.find((bone)=>bone.name==="LeftHand");
  const rightHand=targetMesh.skeleton.bones.find((bone)=>bone.name==="RightHand");
  const leftSource=glovePack.getObjectByName("glove_left_node");
  const rightSource=glovePack.getObjectByName("glove_right_node");
  if(!leftHand||!rightHand)throw new Error(fighterLabel+" is missing a LeftHand or RightHand bone.");
  if(!leftSource||!rightSource)throw new Error("TRC glove pack is missing a left/right glove node.");
  const attach=(source,hand,name)=>{
    const glove=source.clone(true);
    glove.name=name;
    glove.position.set(0,0,0);
    glove.quaternion.identity();
    glove.scale.set(1,1,1);
    hand.add(glove);
    glove.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(glove,true);
    const size=bounds.getSize(new THREE.Vector3());
    const longestDimension=Math.max(size.x,size.y,size.z);
    if(!Number.isFinite(longestDimension)||longestDimension<.001){
      throw new Error(name+" has invalid world-space glove bounds.");
    }
    glove.scale.multiplyScalar(.19/longestDimension);
    glove.userData.trcGloveFitLongestWorldDimension=.19;
    glove.updateMatrixWorld(true);
  };
  attach(leftSource,leftHand,fighterLabel+"-glove-left");
  attach(rightSource,rightHand,fighterLabel+"-glove-right");
  return 2;
}
function countAttachedGloves(root){
  let count=0;
  root.traverse((object)=>{if(object.name.endsWith("-glove-left")||object.name.endsWith("-glove-right"))count++;});
  return count;
}
function attachedGloveWorldSizes(root){
  const values=[];
  root.traverse((object)=>{
    if(!object.name.endsWith("-glove-left")&&!object.name.endsWith("-glove-right"))return;
    const bounds=new THREE.Box3().setFromObject(object,true);
    const size=bounds.getSize(new THREE.Vector3());
    values.push(Number(Math.max(size.x,size.y,size.z).toFixed(3)));
  });
  return values;
}
function attachedGloveFitTargets(root){
  const values=[];
  root.traverse((object)=>{
    if(!object.name.endsWith("-glove-left")&&!object.name.endsWith("-glove-right"))return;
    values.push(Number((object.userData.trcGloveFitLongestWorldDimension||0).toFixed(3)));
  });
  return values;
}
function metrics(root,mesh,gltf){
  let triangles=0;
  const materials=new Set(),textures=new Set();
  root.traverse((object)=>{
    if(!object.isMesh)return;
    const position=object.geometry.getAttribute("position");
    if(position)triangles+=object.geometry.index?object.geometry.index.count/3:position.count/3;
    for(const material of (Array.isArray(object.material)?object.material:[object.material])){
      if(!material)continue;
      materials.add(material);
      for(const key of ["map","normalMap","roughnessMap","metalnessMap","emissiveMap","alphaMap"]){
        if(material[key])textures.add(material[key]);
      }
    }
  });
  return {
    joints:mesh.skeleton.bones.length,
    triangles:Math.round(triangles),
    materials:materials.size,
    textureMaps:textures.size,
    embeddedAnimations:gltf.animations.length
  };
}
function normalise(root,targetX){
  root.updateMatrixWorld(true);
  const initial=new THREE.Box3().setFromObject(root,true);
  const height=initial.getSize(new THREE.Vector3()).y;
  if(!Number.isFinite(height)||height<0.001)throw new Error("Unable to measure character height.");
  const scale=1.82/height;
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(root,true);
  const centre=bounds.getCenter(new THREE.Vector3());
  root.position.x+=targetX-centre.x;
  root.position.y-=bounds.min.y;
  root.position.z-=centre.z;
  root.updateMatrixWorld(true);
  return {sourceHeight:Number(height.toFixed(4)),displayHeightMetres:1.82,scale:Number(scale.toFixed(5))};
}
function getPose(mesh){
  return new Map(mesh.skeleton.bones.map((bone)=>[bone.name,{
    position:bone.position.clone(),
    quaternion:bone.quaternion.clone(),
    scale:bone.scale.clone()
  }]));
}
function resetPose(mesh){
  mesh.skeleton.pose();
  mesh.updateMatrixWorld(true);
}
function boneMoved(mesh,pose){
  const moved=[];
  for(const bone of mesh.skeleton.bones){
    const rest=pose.get(bone.name);
    if(!rest)continue;
    if(bone.quaternion.angleTo(rest.quaternion)>0.006||bone.position.distanceTo(rest.position)>0.006||bone.scale.distanceTo(rest.scale)>0.006)moved.push(bone.name);
  }
  return moved;
}
function keepFighterRootAnchored(clip,hips){
  const tracks=clip.tracks.map((track)=>{
    if(!track.name.includes("Hips")||!track.name.endsWith(".position")||!(track instanceof THREE.VectorKeyframeTrack))return track;
    const values=Float32Array.from(track.values);
    for(let index=0;index+2<values.length;index+=3){
      values[index]=hips.position.x;
      values[index+2]=hips.position.z;
    }
    return new THREE.VectorKeyframeTrack(track.name,track.times,values,track.getInterpolation());
  });
  return new THREE.AnimationClip(clip.name,clip.duration,tracks,clip.blendMode);
}

try{
  const compactViewport=window.matchMedia("(max-width: 768px)").matches;
  const pixelRatio=Math.min(window.devicePixelRatio||1,compactViewport?1:1.25);
  const targetFps=compactViewport?30:60;
  const renderer=new THREE.WebGLRenderer({antialias:!compactViewport,alpha:false,powerPreference:"high-performance"});
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth,window.innerHeight,false);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=!compactViewport;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  result.renderProfile={label:compactViewport?"Mobile efficiency · stacked fighters":"Desktop balanced · side-by-side",compactViewport,layout:compactViewport?"stacked":"side-by-side",pixelRatio,shadows:!compactViewport,targetFps};
  document.getElementById("render").appendChild(renderer.domElement);

  const scene=new THREE.Scene();
  scene.background=new THREE.Color("#080e1a");
  scene.add(new THREE.HemisphereLight("#dbeafe","#172033",1.8));
  const key=new THREE.DirectionalLight("#fff1dc",2.6);
  key.position.set(-3.5,5,4);
  key.castShadow=!compactViewport;
  const shadowSize=compactViewport?512:1024;
  key.shadow.mapSize.set(shadowSize,shadowSize);
  scene.add(key);
  const fill=new THREE.DirectionalLight("#8eb6ff",1.15);
  fill.position.set(4,2.5,-2);
  scene.add(fill);

  const floor=new THREE.Mesh(
    new THREE.PlaneGeometry(12,8),
    new THREE.MeshStandardMaterial({color:"#111c2e",roughness:.86,metalness:.08})
  );
  floor.rotation.x=-Math.PI/2;
  floor.position.y=-.015;
  floor.receiveShadow=true;
  scene.add(floor);
  scene.add(new THREE.GridHelper(12,24,"#34445e","#202d42"));

  for(const x of [-1.12,1.12]){
    const pedestal=new THREE.Mesh(
      new THREE.CylinderGeometry(.66,.72,.10,40),
      new THREE.MeshStandardMaterial({color:"#27364d",metalness:.42,roughness:.45})
    );
    pedestal.position.set(x,.045,0);
    pedestal.castShadow=true;
    pedestal.receiveShadow=true;
    scene.add(pedestal);
  }

  const camera=new THREE.PerspectiveCamera(35,window.innerWidth/window.innerHeight,.1,40);
  camera.position.set(0,1.20,5.15);
  camera.lookAt(0,.94,0);

  const loader=new GLTFLoader();
  const [araGltf,alternativeGltf,glovesGltf]=await Promise.all([
    loader.loadAsync("/assets/boxing/characters/boxer_male_ara.glb"),
    loader.loadAsync("/assets/boxing/characters/boxer-rigged.glb"),
    loader.loadAsync("/assets/boxing/cosmetics/gloves_pack.glb")
  ]);

  const araRoot=SkeletonUtils.clone(araGltf.scene);
  const alternativeRoot=SkeletonUtils.clone(alternativeGltf.scene);
  const araMesh=findSkinnedMesh(araRoot,"Ara3D");
  const alternativeMesh=findSkinnedMesh(alternativeRoot,"boxer-rigged");

  // The GLB armature is 0.01-scaled but its vertices are already metres.
  // Remove only that redundant parent scale in this clone, restore the
  // metre-space bind matrix, and rebuild the rest pose from inverse binds.
  const armatureRoot=alternativeMesh.parent;
  if(!armatureRoot)throw new Error("Alternative boxer mesh is missing its Armature parent.");
  armatureRoot.scale.set(1,1,1);
  alternativeMesh.bindMatrix.identity();
  alternativeMesh.bindMode=THREE.AttachedBindMode;
  alternativeMesh.skeleton.pose();
  alternativeRoot.updateMatrixWorld(true);

  const araScale=normalise(araRoot,-1.12);
  const alternativeScale=normalise(alternativeRoot,1.12);
  alternativeRoot.updateMatrixWorld(true);
  scene.add(araRoot,alternativeRoot);

  for(const root of [araRoot,alternativeRoot]){
    root.traverse((object)=>{
      if(object.isMesh){object.castShadow=true;object.receiveShadow=true;}
    });
  }
  resetPose(araMesh);
  resetPose(alternativeMesh);
  const araGloves=attachGloves(glovesGltf.scene,araMesh,"ara3d");
  const alternativeGloves=attachGloves(glovesGltf.scene,alternativeMesh,"alternative");
  araRoot.updateMatrixWorld(true);
  alternativeRoot.updateMatrixWorld(true);
  if(araGloves!==2||alternativeGloves!==2||countAttachedGloves(araRoot)!==2||countAttachedGloves(alternativeRoot)!==2){
    throw new Error("Both TRC gloves did not attach to each fighter's LeftHand and RightHand bones.");
  }

  const araBoneNames=new Set(araMesh.skeleton.bones.map((bone)=>bone.name));
  const aliases={Spine02:"Spine",Spine01:"Spine1",Spine:"Spine2",neck:"Neck"};
  const boneNames={};
  for(const bone of alternativeMesh.skeleton.bones){
    const sourceName=aliases[bone.name]||bone.name;
    if(araBoneNames.has(sourceName))boneNames[bone.name]=sourceName;
  }
  const mappedBones=Object.keys(boneNames);
  if(mappedBones.length!==22)throw new Error("Expected 22 mapped alternative bones, found "+mappedBones.length+".");
  const unmappedBones=alternativeMesh.skeleton.bones.map((bone)=>bone.name).filter((name)=>!(name in boneNames));

  const prefix="trc-boxing-mixamo/";
  const clips=new Map(araGltf.animations.filter((clip)=>clip.name.startsWith(prefix)).map((clip)=>[clip.name.slice(prefix.length),clip]));
  if(clips.size!==104)throw new Error("Expected 104 source animation clips, found "+clips.size+".");

  const samples=[
    {kind:"boxing idle",id:"fighting_idle",expected:["Hips","Spine","Spine1","Spine2"]},
    {kind:"guarded fight bounce",id:"bouncing_fight_idle_with_guard_up",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm","Spine"]},
    {kind:"lead jab",id:"long_head_jab",expected:["LeftArm","LeftForeArm","LeftHand"]},
    {kind:"jab-cross combo",id:"jab_cross_long",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm","LeftHand","RightHand"]},
    {kind:"short jab-cross combo",id:"short_jab_cross",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm"]},
    {kind:"medium jab-cross to head",id:"medium_jab_cross_to_the_head",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm"]},
    {kind:"body jab-cross combo",id:"body_jab_cross_long",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm","Spine","Spine1"]},
    {kind:"head hook",id:"mid_hook_punch_to_the_head",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm"]},
    {kind:"long head hook",id:"long_hook_punch_to_the_head",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm","Spine"]},
    {kind:"body uppercut",id:"uppercut_to_the_body",expected:["LeftArm","RightArm","Spine","Spine1","Spine2"]},
    {kind:"body hook",id:"hook_to_body",expected:["LeftArm","RightArm","Spine","Spine1","Spine2"]},
    {kind:"dodge and advance",id:"boxing_dodge_advance",expected:["Hips","Spine","LeftUpLeg","RightUpLeg","LeftLeg","RightLeg"]},
    {kind:"advancing footwork",id:"walking_advancing_forward",expected:["Hips","LeftUpLeg","RightUpLeg","LeftLeg","RightLeg","LeftFoot","RightFoot"]},
    {kind:"high centre block",id:"high_center_block",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm"]},
    {kind:"high left block",id:"high_left_block",expected:["LeftArm","LeftForeArm","LeftHand"]},
    {kind:"low centre block",id:"low_center_block",expected:["LeftArm","RightArm","LeftForeArm","RightForeArm"]},
    {kind:"knockdown backwards",id:"knocked_out_falling_on_back",expected:["Hips","Spine","Spine1","Spine2"]},
    {kind:"knockdown forwards",id:"knocked_out_falling_on_stomach",expected:["Hips","Spine","Spine1","Spine2","LeftArm","RightArm"]},
    {kind:"recovery from back",id:"getting_up_from_back",expected:["Hips","Spine","Spine1","Spine2"]},
    {kind:"recovery from stomach",id:"getting_up_from_stomach",expected:["Hips","Spine","Spine1","Spine2","LeftArm","RightArm"]},
    {kind:"victory",id:"victory_1",expected:["Hips","Spine","LeftArm","RightArm"]}
  ];

  const retargetResults=[];
  for(const sample of samples){
    const sourceClip=clips.get(sample.id);
    if(!sourceClip)throw new Error("Missing source clip: "+sample.id);
    resetPose(araMesh);
    resetPose(alternativeMesh);

    const rawConverted=SkeletonUtils.retargetClip(alternativeMesh,araMesh.skeleton,sourceClip,{
      names:boneNames,
      hip:"Hips",
      scale:1,
      preserveBoneMatrix:true,
      useFirstFramePosition:false
    });
    resetPose(araMesh);
    resetPose(alternativeMesh);
    const hips=alternativeMesh.skeleton.bones.find((bone)=>bone.name==="Hips");
    if(!hips)throw new Error("Alternative rig is missing its Hips root bone.");
    const converted=keepFighterRootAnchored(rawConverted,hips);
    if(!converted.tracks.length)throw new Error(sample.id+" produced no retargeted tracks.");

    const outputBones=[...new Set(converted.tracks.map((track)=>{
      const match=track.name.match(/bones\[([^\]]+)\]/);
      return match?match[1]:null;
    }).filter(Boolean))];
    const relevant=outputBones.filter((name)=>sample.expected.includes(name));
    if(!relevant.length)throw new Error(sample.id+" retargeted without expected combat bones.");

    resetPose(alternativeMesh);
    const rest=getPose(alternativeMesh);
    const targetMixer=new THREE.AnimationMixer(alternativeMesh);
    const action=targetMixer.clipAction(converted);
    action.reset();
    action.setLoop(THREE.LoopOnce,1);
    action.clampWhenFinished=true;
    action.play();
    targetMixer.update(Math.max(.03,Math.min(sourceClip.duration*.36,.42)));
    const changed=boneMoved(alternativeMesh,rest);
    action.stop();
    targetMixer.stopAllAction();
    const movedRelevant=changed.filter((name)=>sample.expected.includes(name));
    if(!movedRelevant.length){
      throw new Error(sample.id+" did not move any expected target bones after retargeting.");
    }
    retargetResults.push({
      kind:sample.kind,
      sourceClip:sample.id,
      sourceChannels:sourceClip.tracks.length,
      retargetedTracks:converted.tracks.length,
      targetBones:outputBones,
      movedExpectedBones:movedRelevant,
      ok:true
    });
  }

  // Verify idle-to-jab cross-fading on the target mixer. At the transition
  // midpoint both actions must contribute, and sampled joint transforms must
  // remain finite while the outgoing action fades away.
  const transitionClip=(id)=>{
    const sourceClip=clips.get(id);
    if(!sourceClip)throw new Error("Missing transition clip "+id);
    resetPose(araMesh);
    resetPose(alternativeMesh);
    const rawConverted=SkeletonUtils.retargetClip(alternativeMesh,araMesh.skeleton,sourceClip,{
      names:boneNames,hip:"Hips",scale:1,preserveBoneMatrix:true,useFirstFramePosition:false
    });
    resetPose(araMesh);
    resetPose(alternativeMesh);
    const hips=alternativeMesh.skeleton.bones.find((bone)=>bone.name==="Hips");
    if(!hips)throw new Error("Alternative rig is missing its Hips root bone.");
    const converted=keepFighterRootAnchored(rawConverted,hips);
    if(!converted.tracks.length)throw new Error("Transition clip "+id+" produced no tracks.");
    return converted;
  };
  const idleTransitionClip=transitionClip("fighting_idle");
  const jabTransitionClip=transitionClip("long_head_jab");
  const transitionMixer=new THREE.AnimationMixer(alternativeMesh);
  const idleTransition=transitionMixer.clipAction(idleTransitionClip);
  idleTransition.reset();idleTransition.setLoop(THREE.LoopRepeat,Infinity);idleTransition.play();
  transitionMixer.update(.10);
  const jabTransition=transitionMixer.clipAction(jabTransitionClip);
  jabTransition.reset();jabTransition.setLoop(THREE.LoopOnce,1);jabTransition.clampWhenFinished=true;jabTransition.play();
  jabTransition.crossFadeFrom(idleTransition,.22,false);
  transitionMixer.update(.11);
  const midpointWeights={idle:Number(idleTransition.getEffectiveWeight().toFixed(3)),jab:Number(jabTransition.getEffectiveWeight().toFixed(3))};
  const arm=alternativeMesh.skeleton.bones.find((bone)=>bone.name==="LeftArm");
  if(!arm)throw new Error("Alternative rig has no LeftArm for transition validation.");
  const midpointQuaternion=arm.quaternion.clone();
  transitionMixer.update(.14);
  const endingQuaternion=arm.quaternion.clone();
  if(midpointWeights.idle<=0||midpointWeights.jab<=0)throw new Error("Idle-to-jab cross-fade did not blend both actions at its midpoint.");
  if(![midpointQuaternion.x,midpointQuaternion.y,midpointQuaternion.z,midpointQuaternion.w,endingQuaternion.x,endingQuaternion.y,endingQuaternion.z,endingQuaternion.w].every(Number.isFinite)){
    throw new Error("Idle-to-jab cross-fade produced a non-finite bone transform.");
  }
  result.animationTransition={from:"fighting_idle",to:"long_head_jab",durationSeconds:.22,midpointWeights,movedDuringBlend:midpointQuaternion.angleTo(endingQuaternion)>.002,passed:true};
  transitionMixer.stopAllAction();
  resetPose(alternativeMesh);

  // Also verify a live jab-to-defence hand-off, not only the idle-to-jab path.
  const defensiveFromClip=transitionClip("long_head_jab");
  const defensiveToClip=transitionClip("high_left_block");
  const defensiveMixer=new THREE.AnimationMixer(alternativeMesh);
  const defensiveFrom=defensiveMixer.clipAction(defensiveFromClip);
  defensiveFrom.reset();
  defensiveFrom.setLoop(THREE.LoopOnce,1);
  defensiveFrom.clampWhenFinished=true;
  defensiveFrom.play();
  defensiveMixer.update(.10);
  const defensiveTo=defensiveMixer.clipAction(defensiveToClip);
  defensiveTo.reset();
  defensiveTo.setLoop(THREE.LoopOnce,1);
  defensiveTo.clampWhenFinished=true;
  defensiveTo.play();
  defensiveTo.crossFadeFrom(defensiveFrom,.22,false);
  defensiveMixer.update(.11);
  const defensiveMidpointWeights={
    jab:Number(defensiveFrom.getEffectiveWeight().toFixed(3)),
    block:Number(defensiveTo.getEffectiveWeight().toFixed(3))
  };
  const defensiveArm=alternativeMesh.skeleton.bones.find((bone)=>bone.name==="LeftArm");
  if(!defensiveArm)throw new Error("Alternative rig has no LeftArm for defence transition validation.");
  const defensiveMidpoint=defensiveArm.quaternion.clone();
  defensiveMixer.update(.14);
  const defensiveEnd=defensiveArm.quaternion.clone();
  if(defensiveMidpointWeights.jab<=0||defensiveMidpointWeights.block<=0){
    throw new Error("Jab-to-block cross-fade did not blend both actions at its midpoint.");
  }
  if(![defensiveMidpoint.x,defensiveMidpoint.y,defensiveMidpoint.z,defensiveMidpoint.w,defensiveEnd.x,defensiveEnd.y,defensiveEnd.z,defensiveEnd.w].every(Number.isFinite)){
    throw new Error("Jab-to-block cross-fade produced a non-finite bone transform.");
  }
  result.defenseTransition={
    from:"long_head_jab",
    to:"high_left_block",
    durationSeconds:.22,
    midpointWeights:defensiveMidpointWeights,
    movedDuringBlend:defensiveMidpoint.angleTo(defensiveEnd)>.002,
    passed:true
  };
  defensiveMixer.stopAllAction();
  resetPose(alternativeMesh);

  // Use the actual fighting-idle stance for the comparison stills rather than
  // the different authoring bind poses (Ara is T-posed; the alternative is not).
  const idleSourceClip=clips.get("fighting_idle");
  if(!idleSourceClip)throw new Error("The fighting-idle clip is missing.");
  resetPose(araMesh);
  resetPose(alternativeMesh);
  const rawIdleTargetClip=SkeletonUtils.retargetClip(alternativeMesh,araMesh.skeleton,idleSourceClip,{
    names:boneNames,hip:"Hips",scale:1,preserveBoneMatrix:true,useFirstFramePosition:false
  });
  resetPose(araMesh);
  resetPose(alternativeMesh);
  const idleHips=alternativeMesh.skeleton.bones.find((bone)=>bone.name==="Hips");
  if(!idleHips)throw new Error("Alternative rig is missing its Hips root bone.");
  const idleTargetClip=keepFighterRootAnchored(rawIdleTargetClip,idleHips);
  const previewAraMixer=new THREE.AnimationMixer(araRoot);
  const previewAlternativeMixer=new THREE.AnimationMixer(alternativeMesh);
  const previewAraAction=previewAraMixer.clipAction(idleSourceClip);
  const previewAlternativeAction=previewAlternativeMixer.clipAction(idleTargetClip);
  for(const action of [previewAraAction,previewAlternativeAction]){
    action.reset();
    action.setLoop(THREE.LoopRepeat,Infinity);
    action.play();
  }
  previewAraMixer.update(.42);
  previewAlternativeMixer.update(.42);
  araRoot.updateMatrixWorld(true);
  alternativeRoot.updateMatrixWorld(true);

  const araBounds=new THREE.Box3().setFromObject(araRoot,true);
  const alternativeBounds=new THREE.Box3().setFromObject(alternativeRoot,true);
  const alternativeCentreX=alternativeBounds.getCenter(new THREE.Vector3()).x;
  if(alternativeCentreX<0.5){
    throw new Error("Retargeted fighting-idle moved the alternative fighter out of its right-side comparison slot: centreX="+alternativeCentreX.toFixed(3));
  }
  const boundsSummary=(bounds)=>{
    const min=bounds.min.toArray().map((value)=>Number(value.toFixed(3)));
    const max=bounds.max.toArray().map((value)=>Number(value.toFixed(3)));
    const size=bounds.getSize(new THREE.Vector3()).toArray().map((value)=>Number(value.toFixed(3)));
    return {min,max,size};
  };

  renderer.info.autoReset=false;
  renderer.info.reset();
  if(compactViewport){
    const renderWidth=renderer.domElement.width;
    const renderHeight=renderer.domElement.height;
    const panelHeight=Math.floor(renderHeight/2);
    camera.aspect=renderWidth/Math.max(1,panelHeight);
    camera.updateProjectionMatrix();
    renderer.setScissorTest(true);

    alternativeRoot.visible=false;
    araRoot.visible=true;
    renderer.setViewport(0,panelHeight,renderWidth,renderHeight-panelHeight);
    renderer.setScissor(0,panelHeight,renderWidth,renderHeight-panelHeight);
    camera.position.set(-1.12,1.28,4.6);
    camera.lookAt(-1.12,.96,0);
    renderer.render(scene,camera);

    araRoot.visible=false;
    alternativeRoot.visible=true;
    renderer.setViewport(0,0,renderWidth,panelHeight);
    renderer.setScissor(0,0,renderWidth,panelHeight);
    camera.position.set(1.12,1.28,4.6);
    camera.lookAt(1.12,.96,0);
    renderer.render(scene,camera);

    araRoot.visible=true;
    alternativeRoot.visible=true;
    renderer.setScissorTest(false);
  }else{
    renderer.render(scene,camera);
  }
  renderer.info.autoReset=true;
  result.models={
    ara3d:{...metrics(araRoot,araMesh,araGltf),scale:araScale,bounds:boundsSummary(araBounds),gloves:countAttachedGloves(araRoot),gloveWorldSizes:attachedGloveWorldSizes(araRoot),gloveFitTargets:attachedGloveFitTargets(araRoot)},
    alternative:{...metrics(alternativeRoot,alternativeMesh,alternativeGltf),scale:alternativeScale,bounds:boundsSummary(alternativeBounds),centreX:Number(alternativeCentreX.toFixed(3)),gloves:countAttachedGloves(alternativeRoot),gloveWorldSizes:attachedGloveWorldSizes(alternativeRoot),gloveFitTargets:attachedGloveFitTargets(alternativeRoot)}
  };
  result.retarget={
    mappedBones:mappedBones.length,
    targetBones:alternativeMesh.skeleton.bones.length,
    unmappedBones,
    samples:retargetResults,
    passed:retargetResults.length===samples.length
  };
  result.render={
    webgl:renderer.getContext().getParameter(renderer.getContext().VERSION),
    canvasWidth:renderer.domElement.width,
    canvasHeight:renderer.domElement.height,
    drawCalls:renderer.info.render.calls,
    triangles:renderer.info.render.triangles
  };
  if(result.models.alternative.bounds.size[1]<1.75||result.models.alternative.bounds.size[1]>1.9){
    throw new Error("Alternative visible mesh is not at the expected display height: "+result.models.alternative.bounds.size[1]+"m.");
  }
  if(renderer.info.render.triangles<100000)throw new Error("The browser renderer did not draw both expected fighter meshes.");
  result.done=true;
  publish();
}catch(error){
  result.error=error instanceof Error?(error.stack||error.message):String(error);
  result.done=true;
  publish();
}
</script>
</body>
</html>`;

function mime(file){
  const ext=path.extname(file).toLowerCase();
  return ({
    ".js":"text/javascript; charset=utf-8",
    ".mjs":"text/javascript; charset=utf-8",
    ".json":"application/json; charset=utf-8",
    ".wasm":"application/wasm",
    ".glb":"model/gltf-binary",
    ".png":"image/png",
    ".jpg":"image/jpeg",
    ".jpeg":"image/jpeg",
    ".webp":"image/webp",
    ".css":"text/css; charset=utf-8"
  })[ext]||"application/octet-stream";
}
function safeFile(base,relative){
  const abs=path.resolve(base,relative.split("/").filter(Boolean).join(path.sep));
  return abs===base||abs.startsWith(base+path.sep)?abs:null;
}

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url||"/","http://127.0.0.1");
  if(url.pathname==="/__boxing_ab__"){
    res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});
    res.end(HTML);
    return;
  }
  let base,relative;
  if(url.pathname.startsWith("/node_modules/")){
    base=NODE_MODULES;
    relative=url.pathname.slice("/node_modules/".length);
  }else if(url.pathname.startsWith("/assets/")){
    base=PUBLIC;
    relative=url.pathname.slice(1);
  }else{
    res.writeHead(404);res.end("not found");return;
  }
  const file=safeFile(base,decodeURIComponent(relative));
  if(!file){res.writeHead(403);res.end("forbidden");return;}
  try{
    const data=await fs.promises.readFile(file);
    res.writeHead(200,{"content-type":mime(file),"content-length":data.length,"cache-control":"no-store"});
    res.end(data);
  }catch{
    res.writeHead(404);res.end("not found");
  }
});

await new Promise((resolve,reject)=>{
  server.once("error",reject);
  server.listen(0,"127.0.0.1",resolve);
});
const baseUrl="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({
    headless:true,
    args:["--enable-webgl","--ignore-gpu-blocklist","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"]
  });
  const page=await browser.newPage({viewport:{width:1480,height:860},deviceScaleFactor:1});
  const browserErrors=[];
  page.on("pageerror",(error)=>browserErrors.push(error.message));
  page.on("console",(message)=>{if(message.type()==="error")browserErrors.push(message.text());});
  await page.goto(baseUrl+"/__boxing_ab__",{waitUntil:"domcontentloaded",timeout:30000});
  await page.waitForFunction(()=>window.__TRC_BOXER_AB__?.done===true,{timeout:90000});
  const result=await page.evaluate(()=>window.__TRC_BOXER_AB__);
  if(result.error)throw new Error(result.error);
  if(browserErrors.length)throw new Error("Desktop browser errors: "+browserErrors.join(" | "));
  if(!result.retarget?.passed||result.retarget.samples.length!==21)throw new Error("Not all 21 animation retarget checks passed.");
  if(!result.animationTransition?.passed||!result.animationTransition.movedDuringBlend)throw new Error("Idle-to-jab animation cross-fade did not pass.");
  if(!result.defenseTransition?.passed||!result.defenseTransition.movedDuringBlend)throw new Error("Jab-to-high-left-block animation cross-fade did not pass.");
  if(result.models.alternative.bounds.size[1]<1.75||result.models.alternative.bounds.size[1]>1.9)throw new Error("Alternative visible mesh height assertion failed.");
  if(result.models.ara3d.gloves!==2||result.models.alternative.gloves!==2)throw new Error("Both gloves must remain attached after the animation tests.");
  for(const [fighter,targets] of [["Ara3D",result.models.ara3d.gloveFitTargets],["Alternative",result.models.alternative.gloveFitTargets]]){
    if(targets.length!==2||targets.some((value)=>value<.18||value>.20)){
      throw new Error(fighter+" glove calibration target is outside 0.19m: "+JSON.stringify(targets));
    }
  }
  if(result.render?.triangles<100000)throw new Error("Both fighter meshes were not rendered.");
  if(result.renderProfile?.compactViewport)throw new Error("Desktop viewport was assigned the compact rendering profile.");
  fs.mkdirSync(path.dirname(SCREENSHOT),{recursive:true});
  await page.screenshot({path:SCREENSHOT,fullPage:false,animations:"disabled"});

  const mobilePage=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
  const mobileErrors=[];
  mobilePage.on("pageerror",(error)=>mobileErrors.push(error.message));
  mobilePage.on("console",(message)=>{if(message.type()==="error")mobileErrors.push(message.text());});
  await mobilePage.goto(baseUrl+"/__boxing_ab__",{waitUntil:"domcontentloaded",timeout:30000});
  await mobilePage.waitForFunction(()=>window.__TRC_BOXER_AB__?.done===true,{timeout:90000});
  const mobileResult=await mobilePage.evaluate(()=>window.__TRC_BOXER_AB__);
  if(mobileResult.error)throw new Error(mobileResult.error);
  if(mobileErrors.length)throw new Error("Mobile browser errors: "+mobileErrors.join(" | "));
  if(!mobileResult.renderProfile?.compactViewport||mobileResult.renderProfile.layout!=="stacked"||mobileResult.renderProfile.shadows||mobileResult.renderProfile.pixelRatio>1){
    throw new Error("Mobile efficiency rendering profile was not applied.");
  }
  if(mobileResult.models.alternative.bounds.size[1]<1.75||mobileResult.models.alternative.bounds.size[1]>1.9){
    throw new Error("Mobile alternative visible mesh height assertion failed.");
  }
  if(mobileResult.models.ara3d.gloves!==2||mobileResult.models.alternative.gloves!==2)throw new Error("Mobile glove attachments did not survive the retarget tests.");
  for(const [fighter,targets] of [["Ara3D",mobileResult.models.ara3d.gloveFitTargets],["Alternative",mobileResult.models.alternative.gloveFitTargets]]){
    if(targets.length!==2||targets.some((value)=>value<.18||value>.20)){
      throw new Error("Mobile "+fighter+" glove calibration target is outside 0.19m: "+JSON.stringify(targets));
    }
  }
  if(mobileResult.render?.triangles<100000)throw new Error("Mobile browser did not draw both fighter meshes.");
  await mobilePage.screenshot({path:MOBILE_SCREENSHOT,fullPage:false,animations:"disabled"});
  console.log(JSON.stringify({
    desktop:{...result,screenshot:SCREENSHOT},
    mobile:{renderProfile:mobileResult.renderProfile,render:mobileResult.render,models:mobileResult.models,mobileScreenshot:MOBILE_SCREENSHOT}
  },null,2));
}finally{
  if(browser)await browser.close().catch(()=>{});
  await new Promise((resolve)=>server.close(resolve));
}

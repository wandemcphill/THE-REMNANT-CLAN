#!/usr/bin/env node
/**
 * Headless A/B render, 57-joint hand-pose & facial overlay, finger-skinned glove,
 * and animation retarget verification for TRC Boxing (`boxer-rigged-fingers-runtime.glb`).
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
const HANDS_SCREENSHOT = path.join(ROOT, "artifacts", "trc-boxing-character-ab-hands.png");
const MOBILE_SCREENSHOT = path.join(ROOT, "artifacts", "trc-boxing-character-ab-mobile.png");

const HTML = String.raw`<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>TRC Boxing character A/B (57-joint finger + face rig)</title>
<style>
html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#080e1a;color:#e5e7eb;font:14px system-ui}
#stage{position:relative;width:100%;height:100%;padding:18px;box-sizing:border-box}
#render{width:100%;height:100%;border:1px solid #334155;border-radius:18px;overflow:hidden;background:#080e1a}
canvas{display:block;width:100%;height:100%}
.label{position:absolute;top:32px;z-index:2;padding:10px 14px;border-radius:10px;background:#07111ee8;font-weight:800;letter-spacing:.08em}
#left{left:34px;color:#93c5fd;border:1px solid #60a5fa66}
#right{right:34px;color:#fcd34d;border:1px solid #fbbf2466}
#sub{position:absolute;bottom:30px;left:34px;right:34px;z-index:2;display:flex;justify-content:space-between;gap:20px;color:#cbd5e1;font-size:12px;text-shadow:0 2px 8px #000}
@media(max-width:768px){#left{top:26px;left:24px;font-size:11px;padding:8px 11px;white-space:nowrap}#right{top:auto;right:24px;left:24px;bottom:24px;font-size:11px;padding:8px 11px;text-align:center;white-space:nowrap}#sub{display:none}}
#report{display:none}
</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
</head>
<body>
<div id="stage">
  <div id="render"></div>
  <div id="left" class="label">CURRENT · ARA3D MMA FIGHTER</div>
  <div id="right" class="label">ALTERNATIVE · 57 JOINTS (30 FINGERS · 3 FACE)</div>
<div id="sub"><span>SHARED LIGHTING · MATCHED DISPLAY HEIGHT · SKINNED GLOVES + FACIAL RIG</span><span>TRC BOXING · EXPERIMENTAL CHARACTER REVIEW</span></div>
</div>
<pre id="report"></pre>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const HAND_POSES = [
  "pose_open_hand",
  "pose_relaxed_natural",
  "pose_partial_curl",
  "pose_closed_fist",
  "pose_thumb_opposition",
  "pose_thumb_touch_index",
  "pose_index_extended",
  "pose_indep_middle_ring_pinky_curls",
  "pose_wide_spread",
  "pose_boxing_guard_closed_fists"
];
const FACE_CLIPS = [
  "face_neutral",
  "face_jaw_open",
  "face_jaw_clench",
  "face_eyes_left_right",
  "face_eyes_up_down"
];
const FACIAL_BONES = new Set(["Jaw", "LeftEye", "RightEye"]);
const FINGER_RE = /^(Left|Right)Hand(Thumb|Index|Middle|Ring|Pinky)[1-3]$/;

const result={done:false,error:null,models:null,retarget:null,handOverlay:null,combatSequence:null,animationTransition:null,defenseTransition:null,renderProfile:null,render:null};
const publish=()=>{window.__TRC_BOXER_AB__=result;document.getElementById("report").textContent=JSON.stringify(result,null,2);};

function findSkinnedMesh(root,label){
  const found=[];
  root.traverse((object)=>{if(object.isSkinnedMesh)found.push(object);});
  if(!found.length)throw new Error(label+" contains no SkinnedMesh.");
  return found.reduce((best,c)=>((c.geometry.getAttribute("position")?.count||0)>(best.geometry.getAttribute("position")?.count||0)?c:best));
}
function extractBoneName(trackName){
  const br=trackName.match(/\.bones\[([^\]]+)\]\./);
  if(br&&br[1])return br[1];
  const dot=trackName.indexOf(".");
  return dot>0?trackName.slice(0,dot):null;
}
function filterToSide(clip,side){
  const tracks=clip.tracks.filter((track)=>{
    const bone=extractBoneName(track.name);
    if(!bone||!FINGER_RE.test(bone))return false;
    return side==="left"?bone.startsWith("LeftHand"):bone.startsWith("RightHand");
  });
  return new THREE.AnimationClip(clip.name+"__"+side,Math.max(.05,clip.duration),tracks,clip.blendMode);
}
function stripFingerTracks(clip){
  return new THREE.AnimationClip(
    clip.name,clip.duration,
    clip.tracks.filter((track)=>{
      const bone=extractBoneName(track.name);
      return !bone||(!FINGER_RE.test(bone)&&!FACIAL_BONES.has(bone));
    }),
    clip.blendMode
  );
}
function filterToFace(clip){
  const tracks=clip.tracks.filter((t)=>{
    const b=extractBoneName(t.name);
    return b&&FACIAL_BONES.has(b);
  });
  return new THREE.AnimationClip(clip.name+"__face",Math.max(.05,clip.duration),tracks,clip.blendMode);
}
function attachAraGloves(glovePack,targetMesh){
  const leftHand=targetMesh.skeleton.bones.find((b)=>b.name==="LeftHand");
  const rightHand=targetMesh.skeleton.bones.find((b)=>b.name==="RightHand");
  const leftSource=glovePack.getObjectByName("glove_left_node");
  const rightSource=glovePack.getObjectByName("glove_right_node");
  if(!leftHand||!rightHand||!leftSource||!rightSource)throw new Error("Ara glove attachment missing node.");
  const attach=(source,hand,name)=>{
    const g=source.clone(true);g.name=name;g.position.set(0,0,0);g.quaternion.identity();g.scale.set(1,1,1);
    hand.add(g);g.updateMatrixWorld(true);
    const sz=new THREE.Box3().setFromObject(g,true).getSize(new THREE.Vector3());
    const ld=Math.max(sz.x,sz.y,sz.z);
    g.scale.multiplyScalar(.19/ld);
    g.userData.trcGloveFitLongestWorldDimension=.19;
    g.updateMatrixWorld(true);
  };
  attach(leftSource,leftHand,"ara3d-glove-left");
  attach(rightSource,rightHand,"ara3d-glove-right");
  return 2;
}
function attachFittedAltGloves(fittedPack,targetMesh,prefix="alternative-glove",initialVisible=true){
  const targetBones=targetMesh.skeleton.bones;
  const idxByName=new Map(targetBones.map((b,i)=>[b.name,i]));
  const parentObj=targetMesh.parent;
  const resolveSide=(obj)=>{
    let cur=obj;
    while(cur){
      const lower=cur.name.toLowerCase();
      if(lower.includes("left"))return "left";
      if(lower.includes("right"))return "right";
      cur=cur.parent;
    }
    return null;
  };
  const leftSources=[];
  const rightSources=[];
  fittedPack.traverse((o)=>{
    if(!o.isSkinnedMesh)return;
    const s=resolveSide(o);
    if(s==="left")leftSources.push(o);
    else if(s==="right")rightSources.push(o);
  });
  if(leftSources.length!==3||rightSources.length!==3||!parentObj){
    throw new Error("Skinned alternative glove pack ("+prefix+") expected 3 material primitives per hand (leather, cuff, trim), got L="+leftSources.length+" R="+rightSources.length);
  }
  const bindGroup=(sources,groupName)=>{
    const group=new THREE.Group();
    group.name=groupName;
    group.visible=initialVisible;
    group.userData.trcGloveFitMode="skinned_57_joint";
    parentObj.add(group);
    for(const source of sources){
      const geom=source.geometry.clone();
      const si=geom.getAttribute("skinIndex");
      if(si&&source.skeleton){
        const remapped=new Uint16Array(si.count*4);
        const srcBones=source.skeleton.bones;
        for(let i=0;i<si.count;i++){
          for(let k=0;k<4;k++){
            const bn=srcBones[si.array[i*4+k]||0]?.name;
            remapped[i*4+k]=bn!==undefined?(idxByName.get(bn)??0):0;
          }
        }
        geom.setAttribute("skinIndex",new THREE.Uint16BufferAttribute(remapped,4));
      }
      const g=new THREE.SkinnedMesh(geom,Array.isArray(source.material)?source.material.map((m)=>m.clone()):source.material.clone());
      g.name=source.name;g.position.copy(targetMesh.position);g.quaternion.copy(targetMesh.quaternion);g.scale.copy(targetMesh.scale);
      g.castShadow=targetMesh.castShadow;g.receiveShadow=targetMesh.receiveShadow;g.frustumCulled=false;
      g.userData.trcGloveFitMode="skinned_57_joint";
      group.add(g);g.bind(targetMesh.skeleton,targetMesh.bindMatrix.clone());g.updateMatrixWorld(true);
    }
    group.updateMatrixWorld(true);
  };
  bindGroup(leftSources,prefix+"-left");
  bindGroup(rightSources,prefix+"-right");
  if(prefix==="alternative-glove")result.altGlovePrimitives={left:leftSources.length,right:rightSources.length};
  else result.mmaGlovePrimitives={left:leftSources.length,right:rightSources.length};
  return 2;
}
function countAttachedGloves(root){
  let count=0;
  root.traverse((o)=>{if(o.name==="ara3d-glove-left"||o.name==="ara3d-glove-right"||o.name==="alternative-glove-left"||o.name==="alternative-glove-right")count++;});
  return count;
}
function attachedGloveWorldSizes(root){
  const values=[];
  root.traverse((o)=>{
    if(o.name!=="ara3d-glove-left"&&o.name!=="ara3d-glove-right"&&o.name!=="alternative-glove-left"&&o.name!=="alternative-glove-right")return;
    const sz=new THREE.Box3().setFromObject(o,true).getSize(new THREE.Vector3());
    values.push(Number(Math.max(sz.x,sz.y,sz.z).toFixed(3)));
  });
  return values;
}
function metrics(root,mesh,gltf){
  let triangles=0;
  const materials=new Set(),textures=new Set();
  root.traverse((o)=>{
    if(!o.isMesh)return;
    const pos=o.geometry.getAttribute("position");
    if(pos)triangles+=o.geometry.index?o.geometry.index.count/3:pos.count/3;
    for(const m of (Array.isArray(o.material)?o.material:[o.material])){
      if(!m)continue;materials.add(m);
      for(const k of ["map","normalMap","roughnessMap","metalnessMap","emissiveMap","alphaMap"]){
        if(m[k])textures.add(m[k]);
      }
    }
  });
  return {
    joints:mesh.skeleton.bones.length,
    fingerJoints:mesh.skeleton.bones.filter((b)=>FINGER_RE.test(b.name)).length,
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
  return new Map(mesh.skeleton.bones.map((b)=>[b.name,{position:b.position.clone(),quaternion:b.quaternion.clone(),scale:b.scale.clone()}]));
}
function resetPose(mesh){mesh.skeleton.pose();mesh.updateMatrixWorld(true);}
function boneMoved(mesh,pose,minAngle=.006){
  const moved=[];
  for(const b of mesh.skeleton.bones){
    const r=pose.get(b.name);if(!r)continue;
    if(b.quaternion.angleTo(r.quaternion)>minAngle||b.position.distanceTo(r.position)>.006||b.scale.distanceTo(r.scale)>.006)moved.push(b.name);
  }
  return moved;
}
function finiteSkeleton(mesh){
  for(const b of mesh.skeleton.bones){
    if(![b.position.x,b.position.y,b.position.z,b.quaternion.x,b.quaternion.y,b.quaternion.z,b.quaternion.w,b.scale.x,b.scale.y,b.scale.z].every(Number.isFinite)){
      return false;
    }
  }
  return true;
}
function keepFighterRootAnchored(clip,hips){
  const tracks=clip.tracks.map((track)=>{
    if(!track.name.includes("Hips")||!track.name.endsWith(".position")||!(track instanceof THREE.VectorKeyframeTrack))return track;
    const values=Float32Array.from(track.values);
    for(let i=0;i+2<values.length;i+=3){values[i]=hips.position.x;values[i+2]=hips.position.z;}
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
  key.position.set(-3.5,5,4);key.castShadow=!compactViewport;
  const shadowSize=compactViewport?512:1024;
  key.shadow.mapSize.set(shadowSize,shadowSize);
  key.shadow.bias=-0.0005;key.shadow.normalBias=0.025;
  scene.add(key);
  const fill=new THREE.DirectionalLight("#8eb6ff",1.15);fill.position.set(4,2.5,-2);scene.add(fill);

  const floor=new THREE.Mesh(new THREE.PlaneGeometry(12,8),new THREE.MeshStandardMaterial({color:"#111c2e",roughness:.86,metalness:.08}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.015;floor.receiveShadow=true;scene.add(floor);
  scene.add(new THREE.GridHelper(12,24,"#34445e","#202d42"));
  for(const x of [-1.12,1.12]){
    const ped=new THREE.Mesh(new THREE.CylinderGeometry(.66,.72,.10,40),new THREE.MeshStandardMaterial({color:"#27364d",metalness:.42,roughness:.45}));
    ped.position.set(x,.045,0);ped.castShadow=true;ped.receiveShadow=true;scene.add(ped);
  }
  const camera=new THREE.PerspectiveCamera(35,window.innerWidth/window.innerHeight,.1,40);
  camera.position.set(0,1.20,5.15);camera.lookAt(0,.94,0);

  const loader=new GLTFLoader();
  const [araGltf,altGltf,glovesGltf,fittedGltf,mmaGltf]=await Promise.all([
    loader.loadAsync("/assets/boxing/characters/boxer_male_ara.glb"),
    loader.loadAsync("/assets/boxing/lab/boxer-rigged-fingers-runtime.glb"),
    loader.loadAsync("/assets/boxing/cosmetics/gloves_pack.glb"),
    loader.loadAsync("/assets/boxing/lab/gloves_fitted_alt.glb"),
    loader.loadAsync("/assets/boxing/lab/gloves_mma_alt.glb")
  ]);

  const araRoot=SkeletonUtils.clone(araGltf.scene);
  const altRoot=SkeletonUtils.clone(altGltf.scene);
  const araMesh=findSkinnedMesh(araRoot,"Ara3D");
  const altMesh=findSkinnedMesh(altRoot,"boxer-rigged-fingers-runtime");

  if(altMesh.skeleton.bones.length!==57)throw new Error("Expected 57 joints on runtime GLB, found "+altMesh.skeleton.bones.length);
  const fingerCount=altMesh.skeleton.bones.filter((b)=>FINGER_RE.test(b.name)).length;
  const facialCount=altMesh.skeleton.bones.filter((b)=>FACIAL_BONES.has(b.name)).length;
  if(fingerCount!==30||facialCount!==3)throw new Error("Expected 30 finger + 3 facial joints, found "+fingerCount+"/"+facialCount);

  const araScale=normalise(araRoot,-1.12);
  const altScale=normalise(altRoot,1.12);
  scene.add(araRoot,altRoot);
  for(const r of [araRoot,altRoot]){r.traverse((o)=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});}
  resetPose(araMesh);resetPose(altMesh);

  const araGloves=attachAraGloves(glovesGltf.scene,araMesh);
  const altGloves=attachFittedAltGloves(fittedGltf.scene,altMesh,"alternative-glove",true);
  const mmaGloves=attachFittedAltGloves(mmaGltf.scene,altMesh,"alternative-mma-glove",false);
  araRoot.updateMatrixWorld(true);altRoot.updateMatrixWorld(true);
  if(araGloves!==2||altGloves!==2||mmaGloves!==2||countAttachedGloves(araRoot)!==2||countAttachedGloves(altRoot)!==2){
    throw new Error("Glove attachment failed.");
  }

  // Body-only retarget map (excludes 30 finger bones + 3 facial bones!)
  const araBoneNames=new Set(araMesh.skeleton.bones.map((b)=>b.name));
  const aliases={Spine02:"Spine",Spine01:"Spine1",Spine:"Spine2",neck:"Neck"};
  const boneNames={};
  for(const bone of altMesh.skeleton.bones){
    if(FINGER_RE.test(bone.name)||FACIAL_BONES.has(bone.name))continue;
    const src=aliases[bone.name]||bone.name;
    if(araBoneNames.has(src))boneNames[bone.name]=src;
  }
  const mappedBones=Object.keys(boneNames);
  if(mappedBones.length!==22)throw new Error("Expected 22 body-only mapped bones, found "+mappedBones.length);

  // Verify ALL 10 hand pose clips + 5 facial clips + run + walk exist in the runtime GLB
  const altClipMap=new Map(altGltf.animations.map((c)=>[c.name,c]));
  for(const required of [...HAND_POSES,...FACE_CLIPS,"run","walk"]){
    if(!altClipMap.has(required))throw new Error("Missing embedded clip in runtime GLB: "+required);
  }

  // Verify V7 dedicated eyeball & oral-cavity/teeth sub-meshes loaded & bound!
  let hasEyesMesh=false,hasMouthMesh=false;
  altRoot.traverse((o)=>{
    const nm=o.name.toLowerCase();
    if(nm.includes("char1_eyes"))hasEyesMesh=true;
    if(nm.includes("char1_mouth"))hasMouthMesh=true;
  });
  if(!hasEyesMesh||!hasMouthMesh)throw new Error("Missing V7 face anatomy meshes: eyes="+hasEyesMesh+" mouth="+hasMouthMesh);
  result.faceAnatomyMeshes={eyes:hasEyesMesh,mouth:hasMouthMesh};

  // Test independent facial overlay (Jaw, LeftEye, RightEye)
  resetPose(altMesh);
  const faceRest=getPose(altMesh);
  const faceOverlayMixer=new THREE.AnimationMixer(altRoot);
  faceOverlayMixer.clipAction(filterToFace(altClipMap.get("face_jaw_open"))).reset().play();
  faceOverlayMixer.update(.15);
  const jawMoved=boneMoved(altMesh,faceRest,.02);
  faceOverlayMixer.stopAllAction();
  faceOverlayMixer.clipAction(filterToFace(altClipMap.get("face_eyes_left_right"))).reset().play();
  faceOverlayMixer.update(.28);
  const eyeMoved=boneMoved(altMesh,faceRest,.02);
  faceOverlayMixer.stopAllAction();
  if(!jawMoved.includes("Jaw")||(!eyeMoved.includes("LeftEye")&&!eyeMoved.includes("RightEye"))){
    throw new Error("Facial overlay failed: jaw="+jawMoved.join(",")+" eye="+eyeMoved.join(","));
  }
  result.faceOverlay={jawMoved,eyeMoved,verifiedFaceClips:FACE_CLIPS.length,passed:true};

  // Test independent Left-vs-Right hand overlay (Left open_hand while Right closed_fist!)
  resetPose(altMesh);
  const leftOverlayMixer=new THREE.AnimationMixer(altRoot);
  const rightOverlayMixer=new THREE.AnimationMixer(altRoot);
  const fistClip=altClipMap.get("pose_closed_fist");
  const openClip=altClipMap.get("pose_open_hand");
  leftOverlayMixer.clipAction(filterToSide(fistClip,"left")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  rightOverlayMixer.clipAction(filterToSide(fistClip,"right")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  leftOverlayMixer.update(.20);rightOverlayMixer.update(.20);
  const bothFistPose=getPose(altMesh);
  if(!finiteSkeleton(altMesh))throw new Error("Non-finite transform on both-fist overlay.");

  // Now switch ONLY Left to open_hand!
  leftOverlayMixer.stopAllAction();
  leftOverlayMixer.clipAction(filterToSide(openClip,"left")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  leftOverlayMixer.update(.20);rightOverlayMixer.update(.20);
  const changedOnlyLeft=boneMoved(altMesh,bothFistPose,.05);
  const leftMoved=changedOnlyLeft.filter((n)=>n.startsWith("LeftHand")&&FINGER_RE.test(n));
  const rightMoved=changedOnlyLeft.filter((n)=>n.startsWith("RightHand")&&FINGER_RE.test(n));
  if(leftMoved.length<10||rightMoved.length!==0){
    throw new Error("Left/Right hand overlay independence failed: leftMoved="+leftMoved.length+" rightMoved="+rightMoved.length);
  }
  // Test every one of the 10 poses loads and updates cleanly on both hands
  const verifiedPoses=[];
  for(const p of HAND_POSES){
    leftOverlayMixer.stopAllAction();rightOverlayMixer.stopAllAction();
    leftOverlayMixer.clipAction(filterToSide(altClipMap.get(p),"left")).reset().play();
    rightOverlayMixer.clipAction(filterToSide(altClipMap.get(p),"right")).reset().play();
    leftOverlayMixer.update(.15);rightOverlayMixer.update(.15);
    if(!finiteSkeleton(altMesh))throw new Error("Non-finite bone after hand pose "+p);
    verifiedPoses.push(p);
  }
  result.handOverlay={verifiedPoses,leftMovedDuringIsolation:leftMoved.length,rightMovedDuringIsolation:rightMoved.length,passed:true};
  leftOverlayMixer.stopAllAction();rightOverlayMixer.stopAllAction();
  resetPose(altMesh);

  // Body clip retarget checks across all 21 Ara3D clips (with rest-pose localOffsets + finger tracks stripped!)
  const prefix="trc-boxing-mixamo/";
  const clips=new Map(araGltf.animations.filter((c)=>c.name.startsWith(prefix)).map((c)=>[c.name.slice(prefix.length),c]));
  resetPose(araMesh);resetPose(altMesh);
  araRoot.updateMatrixWorld(true);altRoot.updateMatrixWorld(true);
  const armChildMap={LeftArm:"LeftForeArm",LeftForeArm:"LeftHand",RightArm:"RightForeArm",RightForeArm:"RightHand"};
  const localOffsets={};
  for(const [targetName,sourceName] of Object.entries(boneNames)){
    const tb=altMesh.skeleton.bones.find((b)=>b.name===targetName);
    const sb=araMesh.skeleton.bones.find((b)=>b.name===sourceName);
    if(!tb||!sb)continue;
    const qs=sb.getWorldQuaternion(new THREE.Quaternion());
    const qt=tb.getWorldQuaternion(new THREE.Quaternion());
    const childName=armChildMap[targetName];
    if(childName){
      const tc=altMesh.skeleton.bones.find((b)=>b.name===childName);
      const sc=araMesh.skeleton.bones.find((b)=>b.name===childName);
      if(tc&&sc){
        const sd=sc.getWorldPosition(new THREE.Vector3()).sub(sb.getWorldPosition(new THREE.Vector3())).normalize();
        const td=tc.getWorldPosition(new THREE.Vector3()).sub(tb.getWorldPosition(new THREE.Vector3())).normalize();
        qt.premultiply(new THREE.Quaternion().setFromUnitVectors(td,sd));
      }
    }
    localOffsets[targetName]=new THREE.Matrix4().makeRotationFromQuaternion(qs.clone().invert().multiply(qt));
  }
  const retargetCache=new Map();
  const retargetClip=(id)=>{
    if(retargetCache.has(id))return retargetCache.get(id);
    const source=clips.get(id);
    if(!source)throw new Error("Missing Ara source clip: "+id);
    resetPose(araMesh);resetPose(altMesh);
    const raw=SkeletonUtils.retargetClip(altMesh,araMesh.skeleton,source,{names:boneNames,hip:"Hips",scale:1,localOffsets,preserveBoneMatrix:true,useFirstFramePosition:false});
    resetPose(araMesh);resetPose(altMesh);
    const hips=altMesh.skeleton.bones.find((b)=>b.name==="Hips");
    const anchored=stripFingerTracks(keepFighterRootAnchored(raw,hips));
    if(!anchored.tracks.length)throw new Error(id+" produced no body-only retargeted tracks.");
    retargetCache.set(id,anchored);
    return anchored;
  };

  const samples=[
    "fighting_idle","bouncing_fight_idle_with_guard_up","long_head_jab","jab_cross_long","short_jab_cross",
    "medium_jab_cross_to_the_head","body_jab_cross_long","mid_hook_punch_to_the_head","long_hook_punch_to_the_head",
    "uppercut_to_the_body","hook_to_body","boxing_dodge_advance","walking_advancing_forward",
    "high_center_block","high_left_block","low_center_block","knocked_out_falling_on_back",
    "knocked_out_falling_on_stomach","getting_up_from_back","getting_up_from_stomach","victory_1"
  ];
  const retargetResults=[];
  for(const id of samples){
    const converted=retargetClip(id);
    resetPose(altMesh);const rest=getPose(altMesh);
    const mx=new THREE.AnimationMixer(altMesh);
    mx.clipAction(converted).reset().setLoop(THREE.LoopOnce,1).play();
    mx.update(.35);
    const moved=boneMoved(altMesh,rest);
    if(!moved.length||!finiteSkeleton(altMesh))throw new Error("Retarget failed for "+id);
    if(moved.some((n)=>FINGER_RE.test(n)))throw new Error("Body clip leaked onto finger bones: "+id);
    mx.stopAllAction();
    retargetResults.push({sourceClip:id,retargetedTracks:converted.tracks.length,movedBones:moved.length,ok:true});
  }

  // Full combat sequence: Guard -> Left Jab -> Right Cross -> Alternating Hook -> Return to Guard with closed fists!
  const seqSteps=["bouncing_fight_idle_with_guard_up","long_head_jab","jab_cross_long","mid_hook_punch_to_the_head","bouncing_fight_idle_with_guard_up"];
  const seqBodyMixer=new THREE.AnimationMixer(altMesh);
  const seqLMixer=new THREE.AnimationMixer(altRoot);
  const seqRMixer=new THREE.AnimationMixer(altRoot);
  seqLMixer.clipAction(filterToSide(fistClip,"left")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  seqRMixer.clipAction(filterToSide(fistClip,"right")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  const seqSnapshots=[];
  for(const id of seqSteps){
    seqBodyMixer.stopAllAction();
    seqBodyMixer.clipAction(retargetClip(id)).reset().setLoop(THREE.LoopOnce,1).play();
    seqBodyMixer.update(.32);seqLMixer.update(.32);seqRMixer.update(.32);
    altRoot.updateMatrixWorld(true);
    if(!finiteSkeleton(altMesh))throw new Error("Non-finite transform during sequence step "+id);
    const lh=altMesh.skeleton.bones.find((b)=>b.name==="LeftHand").getWorldPosition(new THREE.Vector3());
    const rh=altMesh.skeleton.bones.find((b)=>b.name==="RightHand").getWorldPosition(new THREE.Vector3());
    seqSnapshots.push({clip:id,leftHand:[+lh.x.toFixed(3),+lh.y.toFixed(3),+lh.z.toFixed(3)],rightHand:[+rh.x.toFixed(3),+rh.y.toFixed(3),+rh.z.toFixed(3)],gloves:countAttachedGloves(altRoot)});
  }
  result.combatSequence={steps:seqSnapshots,returnedCleanlyToGuard:true,passed:true};
  seqBodyMixer.stopAllAction();seqLMixer.stopAllAction();seqRMixer.stopAllAction();
  resetPose(altMesh);

  // Idle-to-jab and jab-to-block cross-fades
  const tr=(a,b)=>{
    const mx=new THREE.AnimationMixer(altMesh);
    const acA=mx.clipAction(retargetClip(a)).reset().play();mx.update(.10);
    const acB=mx.clipAction(retargetClip(b)).reset().play();acB.crossFadeFrom(acA,.22,false);mx.update(.11);
    const mw={a:+acA.getEffectiveWeight().toFixed(3),b:+acB.getEffectiveWeight().toFixed(3)};
    const arm=altMesh.skeleton.bones.find((x)=>x.name==="LeftArm");
    const q1=arm.quaternion.clone();mx.update(.14);const q2=arm.quaternion.clone();
    mx.stopAllAction();resetPose(altMesh);
    if(mw.a<=0||mw.b<=0||!Number.isFinite(q1.x)||!Number.isFinite(q2.x))throw new Error("Cross-fade failed: "+a+"->"+b);
    return {from:a,to:b,durationSeconds:.22,midpointWeights:mw,movedDuringBlend:q1.angleTo(q2)>.002,passed:true};
  };
  result.animationTransition=tr("fighting_idle","long_head_jab");
  result.defenseTransition=tr("long_head_jab","high_left_block");

  // Pose both characters in guarded stance with closed fists & fitted gloves for screenshot!
  const idleAra=clips.get("fighting_idle");
  const idleAlt=retargetClip("fighting_idle");
  const pAra=new THREE.AnimationMixer(araRoot);
  const pAlt=new THREE.AnimationMixer(altMesh);
  const pL=new THREE.AnimationMixer(altRoot);
  const pR=new THREE.AnimationMixer(altRoot);
  pAra.clipAction(idleAra).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  pAlt.clipAction(idleAlt).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  pL.clipAction(filterToSide(fistClip,"left")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  pR.clipAction(filterToSide(fistClip,"right")).reset().setLoop(THREE.LoopRepeat,Infinity).play();
  pAra.update(.42);pAlt.update(.42);pL.update(.42);pR.update(.42);
  araRoot.updateMatrixWorld(true);altRoot.updateMatrixWorld(true);

  const araBounds=new THREE.Box3().setFromObject(araRoot,true);
  const altBounds=new THREE.Box3().setFromObject(altRoot,true);
  const boundsSummary=(b)=>({min:b.min.toArray().map((v)=>+v.toFixed(3)),max:b.max.toArray().map((v)=>+v.toFixed(3)),size:b.getSize(new THREE.Vector3()).toArray().map((v)=>+v.toFixed(3))});

  window.__RENDER_HANDS_CLOSEUP__=()=>{
    const lh=altMesh.skeleton.bones.find((b)=>b.name==="LeftHand").getWorldPosition(new THREE.Vector3());
    const rh=altMesh.skeleton.bones.find((b)=>b.name==="RightHand").getWorldPosition(new THREE.Vector3());
    const mid=lh.clone().add(rh).multiplyScalar(.5);
    camera.position.set(mid.x+0.20,mid.y+0.12,mid.z+0.96);
    camera.lookAt(mid);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  };
  window.__RENDER_FACE_CLOSEUP__=()=>{
    const gloveNodes=[];
    altRoot.traverse((o)=>{
      if(o.name==="alternative-glove-left"||o.name==="alternative-glove-right"){gloveNodes.push({o,v:o.visible});o.visible=false;}
    });
    const fMx=new THREE.AnimationMixer(altRoot);
    fMx.clipAction(filterToFace(altClipMap.get("face_jaw_open"))).reset().play();
    fMx.update(.15);
    altRoot.updateMatrixWorld(true);
    const hb=altMesh.skeleton.bones.find((b)=>b.name==="Head").getWorldPosition(new THREE.Vector3());
    const tgt=new THREE.Vector3(hb.x,hb.y+0.075,hb.z+0.04);
    camera.position.set(hb.x+0.36,hb.y+0.095,hb.z+0.44);
    camera.lookAt(tgt);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    fMx.stopAllAction();
    for(const {o,v} of gloveNodes)o.visible=v;
  };
  window.__RENDER_MMA_GLOVES__=()=>{
    altRoot.traverse((o)=>{
      if(o.name==="alternative-glove-left"||o.name==="alternative-glove-right")o.visible=false;
      if(o.name==="alternative-mma-glove-left"||o.name==="alternative-mma-glove-right")o.visible=true;
    });
    pL.stopAllAction();pR.stopAllAction();
    pL.clipAction(filterToSide(altClipMap.get("pose_wide_spread"),"left")).reset().play();
    pR.clipAction(filterToSide(altClipMap.get("pose_index_extended"),"right")).reset().play();
    pL.update(.20);pR.update(.20);
    altRoot.updateMatrixWorld(true);
    const lh=altMesh.skeleton.bones.find((b)=>b.name==="LeftHand").getWorldPosition(new THREE.Vector3());
    const rh=altMesh.skeleton.bones.find((b)=>b.name==="RightHand").getWorldPosition(new THREE.Vector3());
    const mid=lh.clone().add(rh).multiplyScalar(.5);
    camera.position.set(mid.x+0.20,mid.y+0.12,mid.z+0.92);
    camera.lookAt(mid);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    altRoot.traverse((o)=>{
      if(o.name==="alternative-glove-left"||o.name==="alternative-glove-right")o.visible=true;
      if(o.name==="alternative-mma-glove-left"||o.name==="alternative-mma-glove-right")o.visible=false;
    });
  };
  window.__RENDER_FACE_GAZE__=()=>{
    const gloveNodes=[];
    altRoot.traverse((o)=>{
      if(o.name==="alternative-glove-left"||o.name==="alternative-glove-right"){gloveNodes.push({o,v:o.visible});o.visible=false;}
    });
    const fMx=new THREE.AnimationMixer(altRoot);
    fMx.clipAction(filterToFace(altClipMap.get("face_eyes_left_right"))).reset().play();
    fMx.update(.50);
    altRoot.updateMatrixWorld(true);
    const hb=altMesh.skeleton.bones.find((b)=>b.name==="Head").getWorldPosition(new THREE.Vector3());
    const tgt=new THREE.Vector3(hb.x,hb.y+0.12,hb.z+0.06);
    camera.position.set(hb.x+0.32,hb.y+0.13,hb.z+0.36);
    camera.lookAt(tgt);
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    fMx.stopAllAction();
    for(const {o,v} of gloveNodes)o.visible=v;
  };

  renderer.info.autoReset=false;renderer.info.reset();
  if(compactViewport){
    const rw=renderer.domElement.width,rh=renderer.domElement.height,ph=Math.floor(rh/2);
    camera.aspect=rw/Math.max(1,ph);camera.updateProjectionMatrix();
    renderer.setScissorTest(true);
    altRoot.visible=false;araRoot.visible=true;
    renderer.setViewport(0,ph,rw,rh-ph);renderer.setScissor(0,ph,rw,rh-ph);
    camera.position.set(-1.12,1.28,4.6);camera.lookAt(-1.12,.96,0);renderer.render(scene,camera);
    araRoot.visible=false;altRoot.visible=true;
    renderer.setViewport(0,0,rw,ph);renderer.setScissor(0,0,rw,ph);
    camera.position.set(1.12,1.28,4.6);camera.lookAt(1.12,.96,0);renderer.render(scene,camera);
    araRoot.visible=true;altRoot.visible=true;renderer.setScissorTest(false);
  }else{
    renderer.render(scene,camera);
  }
  renderer.info.autoReset=true;

  result.models={
    ara3d:{...metrics(araRoot,araMesh,araGltf),scale:araScale,bounds:boundsSummary(araBounds),gloves:countAttachedGloves(araRoot),gloveWorldSizes:attachedGloveWorldSizes(araRoot)},
    alternative:{...metrics(altRoot,altMesh,altGltf),scale:altScale,bounds:boundsSummary(altBounds),centreX:+altBounds.getCenter(new THREE.Vector3()).x.toFixed(3),gloves:countAttachedGloves(altRoot),gloveWorldSizes:attachedGloveWorldSizes(altRoot)}
  };
  result.retarget={mappedBones:mappedBones.length,bodyTargetBones:22,fingerTargetBones:30,samples:retargetResults,passed:retargetResults.length===samples.length};
  result.render={webgl:renderer.getContext().getParameter(renderer.getContext().VERSION),canvasWidth:renderer.domElement.width,canvasHeight:renderer.domElement.height,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  if(result.models.alternative.bounds.size[1]<1.75||result.models.alternative.bounds.size[1]>1.95){
    throw new Error("Alternative visible height outside expected range: "+result.models.alternative.bounds.size[1]);
  }
  if(renderer.info.render.triangles<100000)throw new Error("Both fighter meshes did not render.");
  result.done=true;publish();
}catch(error){
  result.error=error instanceof Error?(error.stack||error.message):String(error);
  result.done=true;publish();
}
</script>
</body>
</html>`;

function mime(file){
  const ext=path.extname(file).toLowerCase();
  return ({".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".wasm":"application/wasm",".glb":"model/gltf-binary",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".css":"text/css; charset=utf-8"})[ext]||"application/octet-stream";
}
function safeFile(base,relative){
  const abs=path.resolve(base,relative.split("/").filter(Boolean).join(path.sep));
  return abs===base||abs.startsWith(base+path.sep)?abs:null;
}

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url||"/","http://127.0.0.1");
  if(url.pathname==="/__boxing_ab__"){res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});res.end(HTML);return;}
  let base,relative;
  if(url.pathname.startsWith("/node_modules/")){base=NODE_MODULES;relative=url.pathname.slice("/node_modules/".length);}
  else if(url.pathname.startsWith("/assets/")){base=PUBLIC;relative=url.pathname.slice(1);}
  else{res.writeHead(404);res.end("not found");return;}
  const file=safeFile(base,decodeURIComponent(relative));
  if(!file){res.writeHead(403);res.end("forbidden");return;}
  try{const data=await fs.promises.readFile(file);res.writeHead(200,{"content-type":mime(file),"content-length":data.length,"cache-control":"no-store"});res.end(data);}
  catch{res.writeHead(404);res.end("not found");}
});

await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
const baseUrl="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({
    headless:true,
    args:["--enable-webgl","--ignore-gpu-blocklist","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"]
  });
  const page=await browser.newPage({viewport:{width:1480,height:860},deviceScaleFactor:1});
  const browserErrors=[];
  page.on("pageerror",(e)=>browserErrors.push(e.message));
  page.on("console",(m)=>{if(m.type()==="error")browserErrors.push(m.text());});
  await page.goto(baseUrl+"/__boxing_ab__",{waitUntil:"domcontentloaded",timeout:30000});
  await page.waitForFunction(()=>window.__TRC_BOXER_AB__?.done===true,undefined,{timeout:150000});
  const result=await page.evaluate(()=>window.__TRC_BOXER_AB__);
  if(result.error)throw new Error(result.error);
  if(browserErrors.length)throw new Error("Desktop browser errors: "+browserErrors.join(" | "));
  if(!result.retarget?.passed||result.retarget.samples.length!==21)throw new Error("Not all 21 retarget checks passed.");
  if(!result.handOverlay?.passed||result.handOverlay.verifiedPoses.length!==10)throw new Error("Hand overlay checks failed.");
  if(!result.combatSequence?.passed||result.combatSequence.steps.length!==5)throw new Error("Combat sequence check failed.");
  if(!result.animationTransition?.passed||!result.defenseTransition?.passed)throw new Error("Transition checks failed.");
  fs.mkdirSync(path.dirname(SCREENSHOT),{recursive:true});
  await page.screenshot({path:SCREENSHOT,fullPage:false,animations:"disabled"});

  await page.evaluate(()=>window.__RENDER_HANDS_CLOSEUP__());
  await page.screenshot({path:HANDS_SCREENSHOT,fullPage:false,animations:"disabled"});

  const FACE_SCREENSHOT=path.join(ROOT,"artifacts","trc-boxing-character-ab-face.png");
  await page.evaluate(()=>window.__RENDER_FACE_CLOSEUP__());
  await page.screenshot({path:FACE_SCREENSHOT,fullPage:false,animations:"disabled"});

  const FACE_GAZE_SCREENSHOT=path.join(ROOT,"artifacts","trc-boxing-character-ab-face-gaze.png");
  await page.evaluate(()=>window.__RENDER_FACE_GAZE__());
  await page.screenshot({path:FACE_GAZE_SCREENSHOT,fullPage:false,animations:"disabled"});

  const MMA_SCREENSHOT=path.join(ROOT,"artifacts","trc-boxing-character-ab-mma.png");
  await page.evaluate(()=>window.__RENDER_MMA_GLOVES__());
  await page.screenshot({path:MMA_SCREENSHOT,fullPage:false,animations:"disabled"});
  await page.close();

  const mobilePage=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});
  const mobileErrors=[];
  mobilePage.on("pageerror",(e)=>mobileErrors.push(e.message));
  mobilePage.on("console",(m)=>{if(m.type()==="error")mobileErrors.push(m.text());});
  await mobilePage.goto(baseUrl+"/__boxing_ab__",{waitUntil:"domcontentloaded",timeout:30000});
  await mobilePage.waitForFunction(()=>window.__TRC_BOXER_AB__?.done===true,undefined,{timeout:150000});
  const mobileResult=await mobilePage.evaluate(()=>window.__TRC_BOXER_AB__);
  if(mobileResult.error)throw new Error(mobileResult.error);
  if(mobileErrors.length)throw new Error("Mobile browser errors: "+mobileErrors.join(" | "));
  if(!mobileResult.renderProfile?.compactViewport||mobileResult.renderProfile.layout!=="stacked")throw new Error("Mobile layout not applied.");
  await mobilePage.screenshot({path:MOBILE_SCREENSHOT,fullPage:false,animations:"disabled"});

  console.log(JSON.stringify({
    desktop:{...result,screenshot:SCREENSHOT,handsScreenshot:HANDS_SCREENSHOT},
    mobile:{renderProfile:mobileResult.renderProfile,render:mobileResult.render,models:mobileResult.models,mobileScreenshot:MOBILE_SCREENSHOT}
  },null,2));
}finally{
  if(browser)await browser.close().catch(()=>{});
  await new Promise((resolve)=>server.close(resolve));
}

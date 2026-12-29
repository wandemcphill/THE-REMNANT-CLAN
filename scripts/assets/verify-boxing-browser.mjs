#!/usr/bin/env node
/**
 * Headless browser smoke test for the production TRC MMA fighter.
 * Loads the public GLB through Three.js GLTFLoader, renders it using software
 * WebGL, then plays representative actions through THREE.AnimationMixer.
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PUBLIC = path.join(ROOT, "public");
const NODE_MODULES = path.join(ROOT, "node_modules");
const SCREENSHOT = path.join(ROOT, "artifacts", "trc-boxing-mma-browser-smoke.png");

const HTML = '<!doctype html>\n' +
'<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n' +
'<title>TRC boxing fighter browser smoke test</title>\n' +
'<style>html,body{margin:0;width:100%;height:100%;background:#090f1b;color:#e5e7eb;font:14px system-ui}#stage{width:100%;height:100%;display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:12px;padding:12px;box-sizing:border-box}canvas{width:100%;height:100%;border:1px solid #334155;border-radius:12px;background:#111827}#report{white-space:pre-wrap;overflow:auto;background:#111827;border:1px solid #334155;border-radius:12px;padding:12px}</style>\n' +
'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>\n' +
'</head><body><div id="stage"><div id="render"></div><pre id="report">Loading fighter GLB…</pre></div>\n' +
'<script>window.__TRC_BOXING_SMOKE__={done:false,error:null};window.addEventListener("error",e=>{window.__TRC_BOXING_SMOKE__={done:true,error:"Browser script error: "+e.message+" at "+e.filename+":"+e.lineno};});window.addEventListener("unhandledrejection",e=>{window.__TRC_BOXING_SMOKE__={done:true,error:"Unhandled rejection: "+String(e.reason)};});</script>\n' +
'<script type="module">\n' +
'import * as THREE from "three";\n' +
'import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";\n' +
'const reportNode=document.getElementById("report");\n' +
'const result={done:false,error:null,model:null,render:null,playback:[]};\n' +
'const publish=()=>{window.__TRC_BOXING_SMOKE__=result;reportNode.textContent=JSON.stringify(result,null,2);};\n' +
'try{\n' +
'const renderer=new THREE.WebGLRenderer({antialias:false,alpha:false,powerPreference:"low-power"});\n' +
'renderer.setPixelRatio(1);renderer.setSize(800,640,false);renderer.outputColorSpace=THREE.SRGBColorSpace;document.getElementById("render").appendChild(renderer.domElement);\n' +
'const scene=new THREE.Scene();scene.background=new THREE.Color("#111827");scene.add(new THREE.HemisphereLight(0xffffff,0x273449,2.1));\n' +
'const key=new THREE.DirectionalLight(0xffffff,3);key.position.set(3,5,6);scene.add(key);const fill=new THREE.DirectionalLight(0xc9dcff,1.1);fill.position.set(-4,2,-3);scene.add(fill);\n' +
'const camera=new THREE.PerspectiveCamera(32,800/640,0.01,100);const loader=new GLTFLoader();\n' +
"const [gltf,coreGltf]=await Promise.all([loader.loadAsync(\"/assets/boxing/characters/boxer_male_ara.glb\"),loader.loadAsync(\"/assets/boxing/animations/boxing_core_clips.glb\")]);const model=gltf.scene;model.scale.setScalar(0.82);\n" +
'const bounds=new THREE.Box3().setFromObject(model);const size=bounds.getSize(new THREE.Vector3());model.position.y-=bounds.min.y;bounds.setFromObject(model);const sphere=bounds.getBoundingSphere(new THREE.Sphere());scene.add(model);\n' +
'const fitDistance=sphere.radius/Math.sin(THREE.MathUtils.degToRad(camera.fov*0.5))*1.35;camera.position.set(sphere.center.x+0.08,sphere.center.y+0.08,sphere.center.z+fitDistance);camera.lookAt(sphere.center);renderer.render(scene,camera);\n' +
'const skinnedMeshes=[];const bones=new Map();model.traverse(object=>{if(object.isSkinnedMesh){skinnedMeshes.push(object);for(const bone of object.skeleton.bones)if(!bones.has(bone.name))bones.set(bone.name,bone);}});\n' +
'const prefix="trc-boxing-mixamo/";const packClips=gltf.animations.filter(clip=>clip.name.startsWith(prefix));\n' +
"result.model={url:\"/assets/boxing/characters/boxer_male_ara.glb\",skinnedMeshes:skinnedMeshes.length,joints:bones.size,heightMeters:Number(size.y.toFixed(3)),clips:packClips.length,coreClips:coreGltf.animations.length,totalAnimations:gltf.animations.length};\n" +
'const requiredBones=["Hips","Spine","Spine1","Spine2","Neck","Head","LeftArm","LeftForeArm","LeftHand","RightArm","RightForeArm","RightHand","LeftUpLeg","LeftLeg","LeftFoot","RightUpLeg","RightLeg","RightFoot"];\n' +
'const missingBones=requiredBones.filter(name=>!bones.has(name));if(skinnedMeshes.length===0||bones.size<65||missingBones.length)throw new Error("Rig validation failed: joints="+bones.size+", missing="+missingBones.join(","));\n' +
'if(packClips.length!==104||new Set(packClips.map(clip=>clip.name)).size!==104)throw new Error("Animation inventory invalid: "+packClips.length+"/104 unique clips");\n' +
"const clipById=new Map([...packClips.map(clip=>[clip.name.slice(prefix.length),clip]),...coreGltf.animations.map(clip=>[clip.name,clip])]);\n" +
"function physicalHandMotionScore(clip,hand){\n" +
" const prefix=hand===\"left\"?\"Left\":\"Right\";let score=0;\n" +
" for(const track of clip.tracks){\n" +
"  const nodeName=track.name.split(\".\")[0]?.replace(/^.*:/,\"\")??\"\";\n" +
"  if(nodeName!==prefix+\"Arm\"&&nodeName!==prefix+\"ForeArm\"&&nodeName!==prefix+\"Hand\")continue;\n" +
"  const size=track.getValueSize(),values=track.values;if(size<2||values.length<size*2)continue;\n" +
"  let peak=0;\n" +
"  for(let offset=size;offset<values.length;offset+=size){\n" +
"   if(track.name.endsWith(\".quaternion\")&&size===4){\n" +
"    const dot=values[0]*values[offset]+values[1]*values[offset+1]+values[2]*values[offset+2]+values[3]*values[offset+3];\n" +
"    peak=Math.max(peak,1-Math.min(1,Math.abs(dot)));\n" +
"   }else if(track.name.endsWith(\".position\")&&size===3){\n" +
"    peak=Math.max(peak,Math.hypot(values[offset]-values[0],values[offset+1]-values[1],values[offset+2]-values[2]));\n" +
"   }\n" +
"  }\n" +
"  score+=peak;\n" +
" }\n" +
" return score;\n" +
"}\n" +
"function clipHasPhysicalHand(clip,hand){\n" +
" const prefix=hand===\"left\"?\"Left\":\"Right\";\n" +
" return clip.tracks.some(track=>{const nodeName=track.name.split(\".\")[0]?.replace(/^.*:/,\"\")??\"\";return nodeName===prefix+\"Arm\"||nodeName===prefix+\"ForeArm\"||nodeName===prefix+\"Hand\";});\n" +
"}\n" +
"function shouldCorrectSourceHand(clip,expectedHand){\n" +
" const opposite=expectedHand===\"left\"?\"right\":\"left\";\n" +
" const expectedScore=physicalHandMotionScore(clip,expectedHand),oppositeScore=physicalHandMotionScore(clip,opposite);\n" +
" const expectedInactive=!clipHasPhysicalHand(clip,expectedHand)||(oppositeScore>0.12&&expectedScore<oppositeScore*0.38);\n" +
" return expectedInactive&&clipHasPhysicalHand(clip,opposite);\n" +
"}\n" +
"function mirrorClipForHand(source){\n" +
" const tracks=source.tracks.map(track=>{\n" +
"  const cloned=track.clone(),dot=cloned.name.indexOf(\".\"),node=dot>=0?cloned.name.slice(0,dot):cloned.name,prop=dot>=0?cloned.name.slice(dot):\"\";\n" +
"  let swapped=node;if(node.startsWith(\"Left\"))swapped=\"Right\"+node.slice(4);else if(node.startsWith(\"Right\"))swapped=\"Left\"+node.slice(5);\n" +
"  cloned.name=swapped+prop;\n" +
"  if(prop===\".quaternion\"){const values=cloned.values;for(let i=0;i<values.length;i+=4){values[i+1]=-values[i+1];values[i+2]=-values[i+2];}}\n" +
"  else if(prop===\".position\"&&swapped===\"Hips\"){const values=cloned.values;for(let i=0;i<values.length;i+=3)values[i]=-values[i];}\n" +
"  return cloned;\n" +
" });\n" +
" return new THREE.AnimationClip(source.name+\"__hand_corrected\",source.duration,tracks);\n" +
"}\n" +
"const samples=[{kind:\"left_jab\",id:\"m2m_fighting_left_jab\",expectedHand:\"left\",bones:[\"LeftArm\",\"LeftForeArm\",\"LeftHand\"]},{kind:\"right_cross\",id:\"m2m_punch_cross\",expectedHand:\"right\",bones:[\"RightArm\",\"RightForeArm\",\"RightHand\"]},{kind:\"left_hook\",id:\"mid_hook_punch_to_the_head\",expectedHand:\"left\",bones:[\"LeftArm\",\"LeftForeArm\",\"LeftHand\"]},{kind:\"right_hook\",id:\"long_hook_punch_to_the_head\",expectedHand:\"right\",bones:[\"RightArm\",\"RightForeArm\",\"RightHand\"]},{kind:\"left_uppercut\",id:\"bx_uppercut_left\",expectedHand:\"left\",bones:[\"LeftArm\",\"LeftForeArm\",\"LeftHand\"]},{kind:\"right_uppercut\",id:\"uppercut_to_the_body\",expectedHand:\"right\",bones:[\"RightArm\",\"RightForeArm\",\"RightHand\"]},{kind:\"left_body_hook\",id:\"hook_to_body\",expectedHand:\"left\",bones:[\"LeftArm\",\"LeftForeArm\",\"LeftHand\"]},{kind:\"right_body_hook\",id:\"long_hook_punch_to_body\",expectedHand:\"right\",bones:[\"RightArm\",\"RightForeArm\",\"RightHand\"]},{kind:\"guard\",id:\"high_center_block\",bones:[\"LeftArm\",\"RightArm\",\"LeftForeArm\",\"RightForeArm\"]},{kind:\"guard_pose\",id:\"bouncing_fight_idle_with_guard_up\",bones:[\"LeftArm\",\"RightArm\",\"LeftForeArm\",\"RightForeArm\"]},{kind:\"footwork\",id:\"walking_advancing_forward\",bones:[\"Hips\",\"LeftUpLeg\",\"RightUpLeg\",\"LeftLeg\",\"RightLeg\"]},{kind:\"knockdown\",id:\"knocked_out_falling_on_back\",bones:[\"Hips\",\"Spine\",\"Spine1\",\"LeftUpLeg\",\"RightUpLeg\"]},{kind:\"recovery\",id:\"getting_up_from_back\",bones:[\"Hips\",\"Spine\",\"Spine1\",\"LeftUpLeg\",\"RightUpLeg\"]},{kind:\"celebration\",id:\"celebration_backflip\",bones:[\"Hips\",\"Spine\",\"Spine1\",\"LeftArm\",\"RightArm\"]}];\n" +
'const mixer=new THREE.AnimationMixer(model);const bindPose=new Map();for(const [name,bone] of bones)bindPose.set(name,{position:bone.position.clone(),quaternion:bone.quaternion.clone(),scale:bone.scale.clone()});\n' +
'for(const sample of samples){\n' +
"const sourceClip=clipById.get(sample.id);if(!sourceClip)throw new Error(\"Missing browser playback sample: \"+sample.id);const sourceHandCorrected=Boolean(sample.expectedHand&&shouldCorrectSourceHand(sourceClip,sample.expectedHand));const clip=sourceHandCorrected?mirrorClipForHand(sourceClip):sourceClip;\n" +
"const trackNames=clip.tracks.map(track=>track.name);const expectedPrefix=sample.expectedHand?(sample.expectedHand===\"left\"?\"Left\":\"Right\"):null;const targeted=sample.bones.filter(bone=>(!expectedPrefix||bone.startsWith(expectedPrefix))&&trackNames.some(name=>name.startsWith(bone+\".\")));\n" +
"if(targeted.length===0)throw new Error(sample.id+\" has no browser-bindable channels for expected \"+(sample.expectedHand??sample.kind)+\" hand\");\n" +
'const rest=bindPose;\n' +
'mixer.stopAllAction();for(const [name,bone] of bones){const state=rest.get(name);bone.position.copy(state.position);bone.quaternion.copy(state.quaternion);bone.scale.copy(state.scale);}mixer.setTime(0);\n' +
'const action=mixer.clipAction(clip);action.reset();action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();\n' +
'let animatedBone=null;for(const fraction of [0.15,0.28,0.42,0.58,0.74,0.88]){mixer.setTime(Math.max(0.01,clip.duration*fraction));for(const name of targeted){const bone=bones.get(name);const state=rest.get(name);if(bone.quaternion.angleTo(state.quaternion)>0.004||bone.position.distanceTo(state.position)>0.004||bone.scale.distanceTo(state.scale)>0.004){animatedBone=name;break;}}if(animatedBone)break;}\n' +
"action.stop();result.playback.push({kind:sample.kind,clip:sample.id,expectedHand:sample.expectedHand??null,sourceHandCorrected,duration:Number(clip.duration.toFixed(3)),channels:clip.tracks.length,trackedBones:targeted,animatedBone:animatedBone,ok:Boolean(animatedBone)});\n" +
'if(!animatedBone)throw new Error("THREE.AnimationMixer did not move expected "+sample.kind+" bones for "+sample.id);\n' +
'}\n' +
'mixer.stopAllAction();for(const [name,bone] of bones){const state=bindPose.get(name);bone.position.copy(state.position);bone.quaternion.copy(state.quaternion);bone.scale.copy(state.scale);}mixer.setTime(0);renderer.render(scene,camera);\n' +
'const gl=renderer.getContext();const pixels=new Uint8Array(4*16*16);gl.readPixels(0,0,16,16,gl.RGBA,gl.UNSIGNED_BYTE,pixels);\n' +
'const visiblePixels=pixels.reduce((n,value,index)=>index%4===3&&value>0?n+1:n,0);result.render={webgl:gl.getParameter(gl.VERSION),canvasWidth:renderer.domElement.width,canvasHeight:renderer.domElement.height,nonTransparentPixels:visiblePixels,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};\n' +
'if(visiblePixels===0||renderer.info.render.triangles<50000)throw new Error("WebGL did not draw the fighter geometry (triangles="+renderer.info.render.triangles+")");result.done=true;publish();\n' +
'}catch(error){result.error=error instanceof Error?(error.stack||error.message):String(error);result.done=true;publish();}\n' +
'</script></body></html>';

function mime(file) {
  const ext=path.extname(file).toLowerCase();
  return ({".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".wasm":"application/wasm",".glb":"model/gltf-binary",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".css":"text/css; charset=utf-8"})[ext] || "application/octet-stream";
}
function safeFile(base,relative) {
  const abs=path.resolve(base,relative.split("/").filter(Boolean).join(path.sep));
  return abs===base||abs.startsWith(base+path.sep)?abs:null;
}
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url||"/","http://127.0.0.1");
  if(url.pathname==="/__boxing_smoke__"){res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});res.end(HTML);return;}
  let base,relative;
  if(url.pathname.startsWith("/node_modules/")){base=NODE_MODULES;relative=url.pathname.slice("/node_modules/".length);}
  else if(url.pathname.startsWith("/assets/")){base=PUBLIC;relative=url.pathname.slice(1);}
  else{res.writeHead(404);res.end("not found");return;}
  const file=safeFile(base,decodeURIComponent(relative));
  if(!file){res.writeHead(403);res.end("forbidden");return;}
  try{const content=await fs.promises.readFile(file);res.writeHead(200,{"content-type":mime(file),"content-length":content.length,"cache-control":"no-store"});res.end(content);}
  catch{res.writeHead(404);res.end("not found");}
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
const baseUrl="http://127.0.0.1:"+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,args:["--enable-webgl","--ignore-gpu-blocklist","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"]});
  const page=await browser.newPage({viewport:{width:1280,height:720}});const pageErrors=[];
  page.on("pageerror",error=>pageErrors.push(error.message));page.on("console",message=>{if(message.type()==="error")pageErrors.push(message.text());});
  await page.goto(baseUrl+"/__boxing_smoke__",{waitUntil:"domcontentloaded",timeout:30000});
  await page.waitForFunction(()=>window.__TRC_BOXING_SMOKE__?.done===true,{timeout:90000}).catch(async error=>{const state=await page.evaluate(()=>window.__TRC_BOXING_SMOKE__);throw new Error(error.message+"; browser state="+JSON.stringify(state)+"; page errors="+JSON.stringify(pageErrors));});
  const result=await page.evaluate(()=>window.__TRC_BOXING_SMOKE__);
  if(result.error)throw new Error(result.error);
  if(pageErrors.length)throw new Error("Browser console/page errors: "+pageErrors.join(" | "));
  if(result.model?.clips!==104)throw new Error("Browser did not load exactly 104 boxing animations");
  fs.mkdirSync(path.dirname(SCREENSHOT),{recursive:true});await page.screenshot({path:SCREENSHOT,fullPage:false,animations:"disabled"});
  console.log(JSON.stringify({...result,screenshot:SCREENSHOT},null,2));
}finally{
  if(browser)await browser.close().catch(()=>{});await new Promise(resolve=>server.close(resolve));
}

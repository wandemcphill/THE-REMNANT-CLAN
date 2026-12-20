#!/usr/bin/env node
/**
 * Converts the 33 actively referenced Surulere Nigerian architecture & road-kit
 * `.fbx` assets into self-contained, texture-embedded, git-tracked `.glb` files
 * under `public/assets/world/surulere-runtime/`.
 *
 * Uses Playwright + Three.js FBXLoader -> GLTFExporter, then optimizes textures
 * and geometry via @gltf-transform/core + sharp.
 */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { dedup, prune } from '@gltf-transform/functions';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const OUT_DIR = path.join(PUBLIC_DIR, 'assets', 'world', 'surulere-runtime');
fs.mkdirSync(OUT_DIR, { recursive: true });

export const SURULERE_CONVERSION_MAP = [
  // JAPA enterable houses (Unfurnished / HouseOnly)
  {
    slug: 'ng-face-me-i-face-you-unfurnished',
    source: '/assets/world/surulere/01_Houses/FaceMeIFaceYou/Compound_Unfurnished/NG_FaceMeIFaceYou_Compound_Unfurnished.fbx',
  },
  {
    slug: 'ng-bungalow-3bed-unfurnished',
    source: '/assets/world/surulere/01_Houses/Bungalow_3Bed/Compound_Unfurnished/NG_Bungalow_3Bed_Compound_Unfurnished.fbx',
  },
  {
    slug: 'ng-duplex-house-only',
    source: '/assets/world/surulere/01_Houses/Duplex/HouseOnly/NG_Duplex_HouseOnly.fbx',
  },
  {
    slug: 'ng-block-of-flats-3storey-unfurnished',
    source: '/assets/world/surulere/01_Houses/BlockOfFlats_3Storey/Compound_Unfurnished/NG_BlockOfFlats_3Storey_Compound_Unfurnished.fbx',
  },
  // Danfo lived-in compounds
  {
    slug: 'ng-bungalow-3bed-lived-in',
    source: '/assets/world/surulere/01_Houses/Bungalow_3Bed/Compound_LivedIn/NG_Bungalow_3Bed_Compound_LivedIn.fbx',
  },
  {
    slug: 'ng-face-me-i-face-you-lived-in',
    source: '/assets/world/surulere/01_Houses/FaceMeIFaceYou/Compound_LivedIn/NG_FaceMeIFaceYou_Compound_LivedIn.fbx',
  },
  {
    slug: 'ng-duplex-lived-in',
    source: '/assets/world/surulere/01_Houses/Duplex/Compound_LivedIn/NG_Duplex_Compound_LivedIn.fbx',
  },
  {
    slug: 'ng-block-of-flats-3storey-lived-in',
    source: '/assets/world/surulere/01_Houses/BlockOfFlats_3Storey/Compound_LivedIn/NG_BlockOfFlats_3Storey_Compound_LivedIn.fbx',
  },
  // Danfo compound props
  {
    slug: 'ng-prop-generator',
    source: '/assets/world/surulere/03_Furniture_Props/NG_Prop_generator.fbx',
  },
  {
    slug: 'ng-prop-water-tank',
    source: '/assets/world/surulere/03_Furniture_Props/NG_Prop_water_tank.fbx',
  },
  // Shared & JAPA/Danfo road kit pieces
  { slug: 'ng-road-rk-2lane', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_2Lane.fbx' },
  { slug: 'ng-road-rk-2lane-residential', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_2Lane_Residential.fbx' },
  { slug: 'ng-road-rk-two-way-faded', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_TwoWay_Faded.fbx' },
  { slug: 'ng-road-rk-junction-pad-8m', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Junction_Pad_8m.fbx' },
  { slug: 'ng-road-rk-corner90-r8', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Corner90_R8.fbx' },
  { slug: 'ng-road-rk-zebra-worn-7m', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Zebra_Worn_7m.fbx' },
  { slug: 'ng-road-rk-bus-bay-10m', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_BusBay_10m.fbx' },
  { slug: 'ng-road-rk-bus-stop-pulloff', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_BusStop_Pulloff.fbx' },
  { slug: 'ng-road-rk-edge-curb-bw', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Edge_curb_bw.fbx' },
  { slug: 'ng-road-rk-edge-open-drain', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Edge_open_drain.fbx' },
  { slug: 'ng-road-rk-road-kerb-bw', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_KerbBW.fbx' },
  { slug: 'ng-road-rk-road-gutter-covered', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_Gutter_Covered.fbx' },
  { slug: 'ng-road-rk-bollard-bw', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Bollard_BW.fbx' },
  { slug: 'ng-road-rk-div-painted', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Div_painted.fbx' },
  { slug: 'ng-road-rk-div-tyre', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Div_tyre.fbx' },
  { slug: 'ng-road-rk-parking-bay', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Parking_Bay.fbx' },
  { slug: 'ng-road-rk-street-sign', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Street_Sign.fbx' },
  { slug: 'ng-road-rk-pothole-decal', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Pothole_Decal.fbx' },
  { slug: 'ng-road-rk-sand-patch-a', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Sand_Patch_A.fbx' },
  { slug: 'ng-road-rk-shoulder-lane', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Shoulder_Lane.fbx' },
  { slug: 'ng-road-rk-shrub', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Shrub.fbx' },
  { slug: 'ng-road-rk-tree-palm', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Tree_Palm.fbx' },
  { slug: 'ng-road-rk-road-open-drain', source: '/assets/world/surulere/02_Road_Kit/Individual_Pieces/NG_Road_RK_Road_OpenDrain.fbx' },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.fbx': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      if (reqUrl === '/converter.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html>
<html>
<head>
  <script type="importmap">
  {
    "imports": {
      "three": "/three/build/three.module.js",
      "three/addons/": "/three/examples/jsm/"
    }
  }
  </script>
</head>
<body>
  <script type="module">
    import * as THREE from 'three';
    import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
    import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

    function toStandardMaterial(mat) {
      if (!mat) return new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.85, metalness: 0.05 });
      if (mat.isMeshStandardMaterial) return mat;
      const std = new THREE.MeshStandardMaterial({
        name: mat.name || '',
        color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
        map: mat.map || null,
        normalMap: mat.normalMap || null,
        alphaMap: mat.alphaMap || null,
        emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
        emissiveMap: mat.emissiveMap || null,
        transparent: Boolean(mat.transparent),
        opacity: typeof mat.opacity === 'number' ? mat.opacity : 1,
        alphaTest: mat.alphaTest || 0,
        side: mat.side ?? THREE.FrontSide,
        roughness: 0.82,
        metalness: 0.06,
      });
      if (std.map) {
        std.map.colorSpace = THREE.SRGBColorSpace;
      }
      return std;
    }

    window.__convertFbx = async (url) => {
      const manager = new THREE.LoadingManager();
      let texturesPending = 0;
      const texPromises = [];

      manager.setURLModifier((u) => {
        if (!u.includes('/surulere/01_Houses/') || !u.endsWith('.png') || u.includes('.fbm/')) return u;
        const match = u.match(/\\/([^/]+)\\/([^/]+)\\/([^/]+\\.png)$/);
        if (!match) return u;
        const folder = 'NG_' + match[1] + '_' + match[2] + '.fbm';
        return u.replace('/' + match[2] + '/' + match[3], '/' + match[2] + '/' + folder + '/' + match[3]);
      });

      const loader = new FBXLoader(manager);
      const loadedDone = new Promise((resolveLoad) => {
        manager.onLoad = () => resolveLoad();
        manager.onError = () => {};
      });

      const group = await loader.loadAsync(url);

      // Give image textures a brief tick to finish firing onLoad if any were queued
      await Promise.race([loadedDone, new Promise((r) => setTimeout(r, 4000))]);

      let meshCount = 0;
      let triCount = 0;
      group.traverse((obj) => {
        obj.visible = true;
        if (!obj.isMesh) return;
        meshCount += 1;
        const geom = obj.geometry;
        if (geom) {
          triCount += geom.index ? geom.index.count / 3 : (geom.attributes.position?.count || 0) / 3;
        }
        const masked = /bar|rail|security|gate|fence/i.test(obj.name || '');
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map((m) => {
            const sm = toStandardMaterial(m);
            if (masked || sm.alphaMap) { sm.alphaTest = Math.max(sm.alphaTest, 0.45); sm.transparent = false; }
            return sm;
          });
          if (obj.material.length === 0) {
            obj.material = toStandardMaterial(null);
          } else if (!geom || !geom.groups || geom.groups.length === 0) {
            obj.material = obj.material[0];
          } else {
            for (const g of geom.groups) {
              if (g.materialIndex == null || g.materialIndex < 0 || g.materialIndex >= obj.material.length) {
                g.materialIndex = 0;
              }
            }
          }
        } else {
          const sm = toStandardMaterial(obj.material);
          if (masked || sm.alphaMap) { sm.alphaTest = Math.max(sm.alphaTest, 0.45); sm.transparent = false; }
          obj.material = sm;
          if (geom && geom.groups && geom.groups.length > 0) {
            geom.clearGroups();
          }
        }
        // Check for zero/degenerate scale on node chain
        if (obj.scale.x === 0) obj.scale.x = 1;
        if (obj.scale.y === 0) obj.scale.y = 1;
        if (obj.scale.z === 0) obj.scale.z = 1;
      });

      const exporter = new GLTFExporter();
      const glbBuffer = await exporter.parseAsync(group, { binary: true, onlyVisible: false });
      const bytes = new Uint8Array(glbBuffer);
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return { base64: btoa(bin), meshCount, triCount: Math.round(triCount) };
    };
  </script>
</body>
</html>`);
        return;
      }

      let filePath;
      if (reqUrl.startsWith('/three/')) {
        filePath = path.join(ROOT, 'node_modules', 'three', reqUrl.slice('/three/'.length));
      } else {
        filePath = path.join(PUBLIC_DIR, reqUrl.replace(/^\/+/, ''));
      }

      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('Not found: ' + reqUrl);
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function optimizeGlbBuffer(rawBuf) {
  const io = new NodeIO();
  const doc = await io.readBinary(new Uint8Array(rawBuf));
  const preMeshes = doc.getRoot().listMeshes().length;
  await doc.transform(dedup());
  // Only run prune() when it does not drop all scene meshes (e.g., flat decal/junction pads)
  const docClone = await io.readBinary(await io.writeBinary(doc));
  await docClone.transform(prune());
  const finalDoc = docClone.getRoot().listMeshes().length > 0 || preMeshes === 0 ? docClone : doc;

  // Downscale oversized embedded textures (<= 512px for compact runtime GLBs) and compress opaque textures as JPEG
  for (const tex of finalDoc.getRoot().listTextures()) {
    const img = tex.getImage();
    if (!img || img.byteLength === 0) continue;
    try {
      const meta = await sharp(Buffer.from(img)).metadata();
      const maxDim = 512;
      let pipeline = sharp(Buffer.from(img));
      if ((meta.width || 0) > maxDim || (meta.height || 0) > maxDim) {
        pipeline = pipeline.resize(maxDim, maxDim, { fit: 'inside', withoutEnlargement: true });
      }
      const stats = await pipeline.clone().stats();
      const hasTransparency = Boolean(meta.hasAlpha && stats.channels[3] && stats.channels[3].min < 250);
      if (hasTransparency) {
        const outPng = await pipeline.png({ compressionLevel: 9, palette: true, quality: 80 }).toBuffer();
        tex.setImage(new Uint8Array(outPng));
        tex.setMimeType('image/png');
      } else {
        const outJpg = await pipeline.jpeg({ quality: 78, mozjpeg: true }).toBuffer();
        tex.setImage(new Uint8Array(outJpg));
        tex.setMimeType('image/jpeg');
      }
    } catch {
      // Keep original image if sharp cannot decode
    }
  }

  const outBytes = await io.writeBinary(finalDoc);
  return {
    bytes: Buffer.from(outBytes),
    textures: finalDoc.getRoot().listTextures().length,
    materials: finalDoc.getRoot().listMaterials().length,
    meshes: finalDoc.getRoot().listMeshes().length,
  };
}

async function main() {
  const { server, port } = await startStaticServer();
  const edgePath = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const launchOpts = fs.existsSync(edgePath)
    ? { executablePath: edgePath, headless: true }
    : { headless: true };

  const browser = await chromium.launch(launchOpts);
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('PAGEERROR:', e.message));

  await page.goto(`http://127.0.0.1:${port}/converter.html`, { waitUntil: 'networkidle' });

  let totalBytes = 0;
  const results = [];

  const filterSlug = process.argv[2] || null;
  const targets = filterSlug
    ? SURULERE_CONVERSION_MAP.filter((i) => i.slug === filterSlug)
    : SURULERE_CONVERSION_MAP;

  for (const item of targets) {
    const srcDisk = path.join(PUBLIC_DIR, item.source.replace(/^\/+/, ''));
    if (!fs.existsSync(srcDisk)) {
      throw new Error(`Missing source FBX: ${srcDisk}`);
    }
    const raw = await page.evaluate((u) => window.__convertFbx(u), item.source);
    const rawBuf = Buffer.from(raw.base64, 'base64');
    const opt = await optimizeGlbBuffer(rawBuf);
    if (opt.meshes === 0) {
      throw new Error(`Converted GLB has 0 meshes for ${item.slug} (raw tris=${raw.triCount})`);
    }
    const outPath = path.join(OUT_DIR, `${item.slug}.glb`);
    fs.writeFileSync(outPath, opt.bytes);
    totalBytes += opt.bytes.length;
    results.push({
      slug: item.slug,
      runtimeUrl: `/assets/world/surulere-runtime/${item.slug}.glb`,
      source: item.source,
      kb: +(opt.bytes.length / 1024).toFixed(1),
      meshes: opt.meshes,
      tris: raw.triCount,
      materials: opt.materials,
      textures: opt.textures,
    });
    console.log(`OK ${item.slug}.glb -> ${(opt.bytes.length / 1024).toFixed(1)} KB (meshes=${opt.meshes}, tris=${raw.triCount}, tex=${opt.textures})`);
  }

  console.log(`\nConverted ${results.length} Surulere models -> ${(totalBytes / 1048576).toFixed(2)} MB total`);

  await browser.close();
  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { BoardCoord, CheckersColor, CheckersMove, CheckersPiece } from "@/lib/games/checkers/types";
import { isDarkSquare } from "@/lib/games/checkers/engine";
import { type BoardSkinId, DEFAULT_BOARD_SKIN, getBoardSkin } from "@/lib/board-games/skins";
import { CheckersBoard2D } from "./CheckersBoard2D";

interface CheckersBoard3DProps {
  board: Array<Array<CheckersPiece | null>>;
  boardSize: 8 | 10;
  selectedCoord: BoardCoord | null;
  legalMoves: CheckersMove[];
  lastMove?: CheckersMove | null;
  orientation?: CheckersColor;
  fullScreen?: boolean;
  hintMove?: CheckersMove | null;
  skinId?: BoardSkinId;
  canInteract: boolean;
  onSquareClick: (row: number, col: number) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createProceduralWoodTexture(base: string, stripe: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = stripe;
  for (let i = 0; i < 48; i++) {
    ctx.globalAlpha = 0.08 + (i % 4) * 0.03;
    ctx.beginPath();
    const y = (i / 48) * 256;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(90, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function CheckersBoard3D({
  board,
  boardSize,
  selectedCoord,
  legalMoves,
  lastMove = null,
  orientation = "dark",
  fullScreen = false,
  hintMove = null,
  skinId = DEFAULT_BOARD_SKIN,
  canInteract,
  onSquareClick,
}: CheckersBoard3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef({ board, boardSize, selectedCoord, legalMoves, lastMove, orientation, skinId, canInteract, onSquareClick });
  propsRef.current = { board, boardSize, selectedCoord, legalMoves, lastMove, orientation, skinId, canInteract, onSquareClick };

  const syncSceneRef = useRef<(() => void) | null>(null);
  const syncThemeRef = useRef<((nextSkinId: BoardSkinId) => void) | null>(null);
  const syncViewRef = useRef<(() => void) | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const activeSkin = getBoardSkin(skinId);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const testCanvas = document.createElement("canvas");
    if (!testCanvas.getContext("webgl2") && !testCanvas.getContext("webgl")) {
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 620;
    const height = container.clientHeight || 520;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0d1218);
    scene.fog = new THREE.Fog(0x0d1218, 18, 40);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 80);
    camera.position.set(0, 9.6, orientation === "light" ? -8.8 : 8.8);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.minDistance = 7;
    controls.maxDistance = 18;
    controls.target.set(0, 0.1, 0);
    controls.update();

    scene.add(new THREE.HemisphereLight(0xd2e5ff, 0x261a12, 0.8));
    const key = new THREE.DirectionalLight(0xffe8c6, 2.2);
    key.position.set(6, 13, 7);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6.5;
    key.shadow.camera.right = 6.5;
    key.shadow.camera.top = 6.5;
    key.shadow.camera.bottom = -6.5;
    key.shadow.bias = -0.0005;
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x70a8ff, 0.7);
    rim.position.set(-7, 6, -6);
    scene.add(rim);

    const initialPal = getBoardSkin(propsRef.current.skinId).checkers3d;
    scene.background = new THREE.Color(initialPal.sceneBgHex);
    scene.fog = new THREE.Fog(initialPal.sceneBgHex, 18, 40);
    rim.color.setHex(initialPal.rimLightHex);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    let frameTex = createProceduralWoodTexture(initialPal.frameBaseHex, initialPal.frameStripeHex);
    let lightTex = createProceduralWoodTexture(initialPal.lightBaseHex, initialPal.lightStripeHex);
    let darkTex = createProceduralWoodTexture(initialPal.darkBaseHex, initialPal.darkStripeHex);
    frameTex.anisotropy = maxAniso;
    lightTex.anisotropy = maxAniso;
    darkTex.anisotropy = maxAniso;

    const frameMat = new THREE.MeshStandardMaterial({ map: frameTex, color: 0xffffff, roughness: 0.55, metalness: 0.08 });
    const lightSqMat = new THREE.MeshStandardMaterial({ map: lightTex, color: 0xffffff, roughness: 0.48, metalness: 0.04 });
    const darkSqMat = new THREE.MeshStandardMaterial({ map: darkTex, color: 0xffffff, roughness: 0.52, metalness: 0.05 });
    const inlayMat = new THREE.MeshStandardMaterial({
      color: initialPal.inlayHex,
      emissive: initialPal.inlayEmissiveHex,
      roughness: 0.25,
      metalness: 0.85,
    });
    const darkPieceMat = new THREE.MeshStandardMaterial({ color: initialPal.darkPieceHex, roughness: 0.28, metalness: 0.22 });
    const lightPieceMat = new THREE.MeshStandardMaterial({ color: initialPal.lightPieceHex, roughness: 0.32, metalness: 0.08 });
    const darkRingMat = new THREE.MeshStandardMaterial({ color: initialPal.darkRingHex, roughness: 0.25, metalness: 0.8 });
    const lightRingMat = new THREE.MeshStandardMaterial({ color: initialPal.lightRingHex, roughness: 0.3, metalness: 0.35 });
    const crownMat = new THREE.MeshStandardMaterial({ color: initialPal.kingCrownHex, roughness: 0.22, metalness: 0.85 });
    const highlightMat = new THREE.MeshStandardMaterial({
      color: initialPal.highlightHex,
      emissive: initialPal.highlightEmissiveHex,
      roughness: 0.3,
      metalness: 0.1,
    });
    const captureHighlightMat = new THREE.MeshStandardMaterial({
      color: initialPal.captureHex,
      emissive: initialPal.captureEmissiveHex,
      roughness: 0.25,
      metalness: 0.2,
    });

    const pieceProfile = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.36, 0),
      new THREE.Vector2(0.38, 0.05),
      new THREE.Vector2(0.35, 0.12),
      new THREE.Vector2(0.37, 0.15),
      new THREE.Vector2(0.32, 0.19),
      new THREE.Vector2(0.22, 0.17),
      new THREE.Vector2(0, 0.17),
    ];
    const sharedBodyGeo = new THREE.LatheGeometry(pieceProfile, 24);
    const sharedRingGeo = new THREE.TorusGeometry(0.28, 0.016, 8, 24);
    const sharedCrownBaseGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.07, 14);
    const sharedShadowGeo = new THREE.CircleGeometry(0.4, 20);
    const sharedShadowMat = new THREE.MeshBasicMaterial({
      color: 0x05070a,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });

    const boardSpan = 8.0;
    // Share board geometry across rebuilds. Previously a fresh square geometry
    // was allocated every time a player selected a piece, increasing GPU churn.
    const sharedSquareGeo = new THREE.BoxGeometry(0.99, 0.06, 0.99);
    const sharedCaptureRingGeo = new THREE.RingGeometry(0.28, 0.43, 24);
    const frameMesh = new THREE.Mesh(new THREE.BoxGeometry(boardSpan + 0.9, 0.32, boardSpan + 0.9), frameMat);
    frameMesh.position.y = -0.16;
    frameMesh.receiveShadow = true;
    scene.add(frameMesh);

    const brassInlay = new THREE.Mesh(new THREE.BoxGeometry(boardSpan + 0.16, 0.34, boardSpan + 0.16), inlayMat);
    brassInlay.position.y = -0.155;
    scene.add(brassInlay);

    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);

    let clickables: THREE.Object3D[] = [];
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
          else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const resetCameraView = () => {
      camera.position.set(0, 9.6, propsRef.current.orientation === "light" ? -8.8 : 8.8);
      controls.target.set(0, 0.1, 0);
      controls.update();
      requestRender();
    };

    const rebuildDynamicScene = () => {
      dynamicGroup.clear();
      clickables = [];

      const { board: curBoard, boardSize: sz, selectedCoord: sel, legalMoves: moves, lastMove: previousMove } = propsRef.current;
      const cellSize = boardSpan / sz;
      const pieceScale = cellSize * 0.95;
      const lastCapturedSet = new Set((previousMove?.captured ?? []).map((coord) => `${coord.row},${coord.col}`));

      const selMoves = sel ? moves.filter((m) => m.from.row === sel.row && m.from.col === sel.col) : [];
      const destMap = new Map(selMoves.map((m) => [`${m.to.row},${m.to.col}`, m]));
      const movableOriginSet = new Set(moves.map((m) => `${m.from.row},${m.from.col}`));
      const mandatoryCaptureActive = moves.some((move) => move.captured.length > 0);

      for (let r = 0; r < sz; r++) {
        for (let c = 0; c < sz; c++) {
          const x = (c - (sz - 1) / 2) * cellSize;
          const z = (r - (sz - 1) / 2) * cellSize;
          const dark = isDarkSquare(r, c);
          const key = `${r},${c}`;
          const targetMove = destMap.get(key);
          const piece = curBoard[r]?.[c];
          const isMovableOrigin = Boolean(piece && movableOriginSet.has(key));

          const mat = targetMove
            ? targetMove.captured.length > 0
              ? captureHighlightMat
              : highlightMat
            : isMovableOrigin
              ? highlightMat
              : dark
                ? darkSqMat
                : lightSqMat;

          const sqMesh = new THREE.Mesh(sharedSquareGeo, mat);
          sqMesh.scale.set(cellSize, 1, cellSize);
          sqMesh.position.set(x, 0.03, z);
          sqMesh.receiveShadow = true;
          sqMesh.userData = { row: r, col: c };
          dynamicGroup.add(sqMesh);
          if (dark) clickables.push(sqMesh);

          if (lastCapturedSet.has(key)) {
            const captureRing = new THREE.Mesh(sharedCaptureRingGeo, captureHighlightMat);
            captureRing.rotation.x = -Math.PI / 2;
            captureRing.position.set(x, 0.085, z);
            captureRing.scale.setScalar(cellSize);
            dynamicGroup.add(captureRing);
          }

          if (piece) {
            const pGroup = new THREE.Group();
            const isSel = sel?.row === r && sel?.col === c;
            pGroup.position.set(x, isSel ? 0.24 : 0.06, z);
            pGroup.scale.setScalar(pieceScale);

            const body = new THREE.Mesh(sharedBodyGeo, piece.color === "dark" ? darkPieceMat : lightPieceMat);
            body.castShadow = !isSoftwareGl;
            body.receiveShadow = true;
            body.userData = { row: r, col: c };
            pGroup.add(body);
            clickables.push(body);

            const ring = new THREE.Mesh(
              sharedRingGeo,
              isMovableOrigin && !isSel
                ? mandatoryCaptureActive ? captureHighlightMat : highlightMat
                : piece.color === "dark" ? darkRingMat : lightRingMat,
            );
            if (isMovableOrigin && !isSel) ring.scale.setScalar(1.18);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = 0.185;
            pGroup.add(ring);

            const sh = new THREE.Mesh(sharedShadowGeo, sharedShadowMat);
            sh.rotation.x = -Math.PI / 2;
            sh.position.y = 0.01;
            pGroup.add(sh);

            if (piece.isKing) {
              const crown = new THREE.Mesh(sharedCrownBaseGeo, crownMat);
              crown.position.y = 0.22;
              pGroup.add(crown);
            }

            dynamicGroup.add(pGroup);
          }
        }
      }

      requestRender();
    };

    const applySkinToScene = (nextSkinId: BoardSkinId) => {
      const p = getBoardSkin(nextSkinId).checkers3d;
      scene.background = new THREE.Color(p.sceneBgHex);
      scene.fog = new THREE.Fog(p.sceneBgHex, 18, 40);
      rim.color.setHex(p.rimLightHex);

      const nextFrameTex = createProceduralWoodTexture(p.frameBaseHex, p.frameStripeHex);
      const nextLightTex = createProceduralWoodTexture(p.lightBaseHex, p.lightStripeHex);
      const nextDarkTex = createProceduralWoodTexture(p.darkBaseHex, p.darkStripeHex);
      nextFrameTex.anisotropy = maxAniso;
      nextLightTex.anisotropy = maxAniso;
      nextDarkTex.anisotropy = maxAniso;

      frameTex.dispose();
      lightTex.dispose();
      darkTex.dispose();
      frameTex = nextFrameTex;
      lightTex = nextLightTex;
      darkTex = nextDarkTex;

      frameMat.map = frameTex;
      frameMat.needsUpdate = true;
      lightSqMat.map = lightTex;
      lightSqMat.needsUpdate = true;
      darkSqMat.map = darkTex;
      darkSqMat.needsUpdate = true;

      inlayMat.color.setHex(p.inlayHex);
      inlayMat.emissive.setHex(p.inlayEmissiveHex);
      darkPieceMat.color.setHex(p.darkPieceHex);
      lightPieceMat.color.setHex(p.lightPieceHex);
      darkRingMat.color.setHex(p.darkRingHex);
      lightRingMat.color.setHex(p.lightRingHex);
      crownMat.color.setHex(p.kingCrownHex);
      highlightMat.color.setHex(p.highlightHex);
      highlightMat.emissive.setHex(p.highlightEmissiveHex);
      captureHighlightMat.color.setHex(p.captureHex);
      captureHighlightMat.emissive.setHex(p.captureEmissiveHex);

      requestRender();
    };

    syncSceneRef.current = rebuildDynamicScene;
    syncThemeRef.current = applySkinToScene;
    syncViewRef.current = resetCameraView;
    rebuildDynamicScene();

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!propsRef.current.canInteract) return;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        const { row, col } = hits[0].object.userData as { row?: number; col?: number };
        if (typeof row === "number" && typeof col === "number") {
          propsRef.current.onSquareClick(row, col);
        }
      }
    };

    controls.addEventListener("change", requestRender);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 620;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.removeEventListener("change", requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      ro.disconnect();
      renderer.dispose();
      sharedSquareGeo.dispose();
      sharedCaptureRingGeo.dispose();
      frameTex.dispose();
      lightTex.dispose();
      darkTex.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    syncSceneRef.current?.();
  }, [board, boardSize, selectedCoord, legalMoves, lastMove]);

  useEffect(() => {
    syncThemeRef.current?.(skinId);
  }, [skinId]);

  useEffect(() => {
    syncViewRef.current?.();
  }, [orientation]);

  if (webglUnavailable) {
    return (
      <div className="space-y-2">
        <CheckersBoard2D
          board={board}
          boardSize={boardSize}
          selectedCoord={selectedCoord}
          legalMoves={legalMoves}
          lastMove={lastMove}
          flipped={orientation === "light"}
          fullScreen={fullScreen}
          hintMove={hintMove}
          skinId={skinId}
          canInteract={canInteract}
          onSquareClick={onSquareClick}
        />
        <p className="text-center text-xs text-[var(--trc-ink-muted)]">
          WebGL is disabled on this device — showing 2D tabletop instead.
        </p>
      </div>
    );
  }

  return (
    <div className={`relative mx-auto w-full ${fullScreen ? "max-w-none" : "max-w-[660px]"}`}>
      <div
        ref={mountRef}
        data-testid="checkers-3d-canvas"
        data-skin={activeSkin.id}
        className={`w-full overflow-hidden rounded-2xl border bg-[#0D1218] shadow-2xl transition-colors duration-200 ${fullScreen ? "h-[min(66dvh,720px)] min-h-[260px]" : "h-[380px] sm:h-[480px]"} ${activeSkin.checkers3d.canvasBorderClass}`}
        aria-label="Interactive 3D Checkers tabletop"
      />
      <p className="mt-2 text-center text-[11px] text-slate-400">
        3D Tabletop ({activeSkin.name}) · Tap a highlighted piece, then a highlighted destination · Drag to orbit camera
      </p>
    </div>
  );
}

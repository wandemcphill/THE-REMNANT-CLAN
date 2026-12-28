import * as THREE from "three";

export interface BoxingAdCreative {
  campaignId: string;
  advertiserName: string;
  headline: string;
  subheadline: string;
  creativeType: "static_canvas" | "static_image" | "video";
  assetUrl?: string;
  displayDurationSeconds: number;
  surfaces: string[];
  isHouseCreative: boolean;
}

const HOUSE_BOXING_PROMOS: readonly BoxingAdCreative[] = [
  {
    campaignId: "trc_bx_house_1",
    advertiserName: "THE REMNANT CLAN",
    headline: "TRC BOXING CHAMPIONSHIP",
    subheadline: "PRO RANKED FIGHT REQUESTS OPEN · BUILD YOUR 3-BOXER STABLE",
    creativeType: "static_canvas",
    displayDurationSeconds: 12,
    surfaces: [
      "boxing_ring_led",
      "boxing_arena_billboard",
      "boxing_arena_tv",
      "boxing_entrance_screen",
      "boxing_break_screen",
    ],
    isHouseCreative: true,
  },
  {
    campaignId: "trc_bx_house_2",
    advertiserName: "TRC HEAVYWEIGHT CROWN",
    headline: "ROAD TO THE HEAVYWEIGHT BELT",
    subheadline: "OFFICIAL PLATFORM CHAMPIONSHIP · FOLLOW & GIFT TOP CONTENDERS",
    creativeType: "static_canvas",
    displayDurationSeconds: 12,
    surfaces: [
      "boxing_ring_led",
      "boxing_arena_billboard",
      "boxing_arena_tv",
      "boxing_entrance_screen",
      "boxing_break_screen",
    ],
    isHouseCreative: true,
  },
];

export interface VenueAdSystemHandle {
  group: THREE.Group;
  loadApprovedCampaigns: () => Promise<void>;
  update: (timeSec: number, isLiveExchange: boolean) => void;
  dispose: () => void;
}

function drawCleanAdFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  creative: BoxingAdCreative,
  img: HTMLImageElement | null,
  timeSec: number,
  compactStrip: boolean,
): void {
  ctx.fillStyle = "#090f1c";
  ctx.fillRect(0, 0, w, h);

  if (img && img.complete && img.naturalWidth > 0) {
    const scale = Math.min(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  } else {
    // Sleek animated LED sweep without distracting strobe or clutter
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#0f172a");
    grad.addColorStop(0.5, "#1e293b");
    grad.addColorStop(1, "#090d16");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const sweep = ((timeSec * 90) % (w + 180)) - 180;
    const beam = ctx.createLinearGradient(sweep, 0, sweep + 160, 0);
    beam.addColorStop(0, "rgba(234, 179, 8, 0)");
    beam.addColorStop(0.5, "rgba(234, 179, 8, 0.14)");
    beam.addColorStop(1, "rgba(234, 179, 8, 0)");
    ctx.fillStyle = beam;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = compactStrip ? 3 : 5;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    if (compactStrip) {
      ctx.fillStyle = "#fde047";
      ctx.font = "900 28px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(creative.isHouseCreative ? "TRC" : `SPONSOR · ${creative.advertiserName}`, 24, h / 2);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "800 30px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(creative.headline.slice(0, 42), w / 2 + 80, h / 2);
    } else {
      ctx.fillStyle = "#fde047";
      ctx.font = "800 18px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        creative.isHouseCreative ? "THE REMNANT CLAN · OFFICIAL ARENA" : `SPONSORED · ${creative.advertiserName}`,
        w / 2,
        h * 0.24,
      );
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 34px system-ui, sans-serif";
      ctx.fillText(creative.headline.slice(0, 32), w / 2, h * 0.52);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 18px system-ui, sans-serif";
      ctx.fillText(creative.subheadline.slice(0, 56), w / 2, h * 0.76);
    }
  }
}

export function buildBoxingVenueAdSystem(): VenueAdSystemHandle {
  const group = new THREE.Group();
  group.name = "boxing_venue_ads";

  let campaigns: BoxingAdCreative[] = [...HOUSE_BOXING_PROMOS];
  const imgCache = new Map<string, HTMLImageElement>();
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];
  const reportedCampaigns = new Set<string>();

  function createSurface(w: number, h: number, cw: number, ch: number) {
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d")!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    disposableTexs.push(tex);
    disposableGeos.push(geo);
    disposableMats.push(mat);
    return { canvas, ctx, tex, geo, mat };
  }

  // A. Ring-side LED perimeter boards (mounted cleanly along apron below canvas Y=0.82 so ropes & fighters never clip!)
  const ledSurface = createSurface(6.4, 0.34, 1024, 96);
  for (const [x, z, ry] of [
    [0, 3.68, 0],
    [0, -3.68, Math.PI],
    [3.68, 0, Math.PI / 2],
    [-3.68, 0, -Math.PI / 2],
  ] as const) {
    const m = new THREE.Mesh(ledSurface.geo, ledSurface.mat);
    m.position.set(x, 0.86, z);
    m.rotation.y = ry;
    group.add(m);
  }

  // B. Large Arena Billboards mounted cleanly along mezzanine balcony rim
  // North wall flanks the walkout arch TV (y=4.95) symmetrically so zero overlap occurs!
  const billboardSurface = createSurface(7.6, 1.55, 512, 128);
  const northFlankGeo = new THREE.PlaneGeometry(5.6, 1.38);
  disposableGeos.push(northFlankGeo);
  for (const x of [-6.9, 6.9]) {
    const nm = new THREE.Mesh(northFlankGeo, billboardSurface.mat);
    nm.position.set(x, 6.35, -15.1);
    group.add(nm);
  }
  for (const [x, z, ry] of [
    [0, 15.1, Math.PI],
    [-15.1, 0, Math.PI / 2],
    [15.1, 0, -Math.PI / 2],
  ] as const) {
    const m = new THREE.Mesh(billboardSurface.geo, billboardSurface.mat);
    m.position.set(x, 6.35, z);
    m.rotation.y = ry;
    group.add(m);
  }

  // C. Arena Television Display Screen mounted on Walkout Stage Header Arch
  const tvSurface = createSurface(3.6, 1.35, 512, 224);
  const entranceTv = new THREE.Mesh(tvSurface.geo, tvSurface.mat);
  entranceTv.position.set(0, 4.95, -14.05);
  group.add(entranceTv);

  let lastDrawSec = -1;

  function pickCampaignForSurface(surfaceName: string, timeSec: number): BoxingAdCreative {
    const matching = campaigns.filter((c) => c.surfaces.includes(surfaceName));
    const pool = matching.length > 0 ? matching : [...HOUSE_BOXING_PROMOS];
    const idx = Math.floor(timeSec / Math.max(8, pool[0]?.displayDurationSeconds ?? 12)) % pool.length;
    return pool[idx];
  }

  function recordVisibleImpression(creative: BoxingAdCreative, surface: string): void {
    if (creative.isHouseCreative) return;
    const key = `${creative.campaignId}:${surface}`;
    if (reportedCampaigns.has(key)) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    reportedCampaigns.add(key);

    fetch("/api/arena/ads/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        interactionId: `bx_${key}_${Math.floor(Date.now() / 60000)}`,
        campaignId: creative.campaignId,
        kind: "impression",
        surface,
        renderedAtMs: Date.now(),
        tabVisible: true,
      }),
    }).catch(() => {});
  }

  return {
    group,
    async loadApprovedCampaigns() {
      try {
        const res = await fetch("/api/boxing/ads", { cache: "no-store" });
        const json = await res.json();
        if (res.ok && Array.isArray(json.campaigns) && json.campaigns.length > 0) {
          campaigns = json.campaigns.map((c: BoxingAdCreative) => ({ ...c, isHouseCreative: false }));
          for (const c of campaigns) {
            if (c.assetUrl && c.creativeType === "static_image" && !imgCache.has(c.assetUrl)) {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.src = c.assetUrl;
              imgCache.set(c.assetUrl, img);
            }
          }
        }
      } catch {
        campaigns = [...HOUSE_BOXING_PROMOS];
      }
    },
    update(timeSec, isLiveExchange) {
      if (timeSec - lastDrawSec < 0.35) return;
      lastDrawSec = timeSec;

      const ledCreative = pickCampaignForSurface("boxing_ring_led", timeSec);
      drawCleanAdFrame(
        ledSurface.ctx,
        ledSurface.canvas.width,
        ledSurface.canvas.height,
        ledCreative,
        ledCreative.assetUrl ? imgCache.get(ledCreative.assetUrl) ?? null : null,
        timeSec,
        true,
      );
      ledSurface.tex.needsUpdate = true;

      const bbCreative = pickCampaignForSurface("boxing_arena_billboard", timeSec);
      drawCleanAdFrame(
        billboardSurface.ctx,
        billboardSurface.canvas.width,
        billboardSurface.canvas.height,
        bbCreative,
        bbCreative.assetUrl ? imgCache.get(bbCreative.assetUrl) ?? null : null,
        timeSec,
        false,
      );
      billboardSurface.tex.needsUpdate = true;

      // TV commercial rotation pauses onto calm TRC emblem during live punch exchanges
      const tvCreative = isLiveExchange
        ? HOUSE_BOXING_PROMOS[0]
        : pickCampaignForSurface("boxing_break_screen", timeSec);
      drawCleanAdFrame(
        tvSurface.ctx,
        tvSurface.canvas.width,
        tvSurface.canvas.height,
        tvCreative,
        !isLiveExchange && tvCreative.assetUrl ? imgCache.get(tvCreative.assetUrl) ?? null : null,
        timeSec,
        false,
      );
      tvSurface.tex.needsUpdate = true;

      if (timeSec > 3) {
        recordVisibleImpression(ledCreative, "boxing_ring_led");
        recordVisibleImpression(bbCreative, "boxing_arena_billboard");
      }
    },
    dispose() {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTexs) t.dispose();
    },
  };
}

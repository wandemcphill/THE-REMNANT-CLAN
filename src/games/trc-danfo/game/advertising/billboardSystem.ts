/**
 * TRC Danfo — Live 3D Outdoor Advertising Billboard & Street Media Network
 *
 * Renders physical 3D steel-truss highway gantries, digital LED monopole billboards,
 * roadside boards, and street-level bus-shelter / digital kiosk lightboxes across Lagos.
 * Supports:
 * - Default live vacant state displaying "PLACE YOUR ADVERTS HERE" with animated LED sweep
 * - Live HTML5 Video playback (`THREE.VideoTexture`) from uploaded video files or remote video URLs
 * - Live Picture / Image display (`HTMLImageElement` cover-fitted onto live CanvasTexture) from uploaded pictures or URLs
 * - Animated procedural video-loop & scrolling LED ticker fallback
 * - Night floodlight illumination synced to Lagos world clock
 */

import * as THREE from 'three';
import type { AdCampaign, BillboardSlot, DistrictId, TimePhase } from '../../types';
import type { MaterialLibrary } from '../assets/proceduralMaterials';

export interface Billboard3DNode {
  slot: BillboardSlot;
  group: THREE.Group;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  canvasTexture: THREE.CanvasTexture;
  screenMaterial: THREE.MeshStandardMaterial;
  videoEl: HTMLVideoElement | null;
  videoTexture: THREE.VideoTexture | null;
  loadedImage: HTMLImageElement | null;
  loadedImageUrl: string | null;
  campaign: AdCampaign | null;
  lastRenderTime: number;
  impressionCooldownSec: number;
}

export interface BillboardSystem {
  nodes: Billboard3DNode[];
  updateCampaigns: (campaigns: AdCampaign[], currentDistrict?: DistrictId) => void;
  tick: (params: {
    elapsedSec: number;
    dt: number;
    playerX: number;
    playerZ: number;
    playerSpeedKmh: number;
    billboardEmissive: number;
    timePhase: TimePhase;
    trafficDensity: number;
    onImpressionEstimate: (campaignId: string, billboardId: string, impressions: number, videoPlays: number) => void;
  }) => void;
  dispose: () => void;
}

function isVideoMediaUrl(url: string, mediaType: AdCampaign['mediaType']): boolean {
  if (/\.(mp4|webm|ogg|mov)(\?|$)/i.test(url)) return true;
  if (url.startsWith('data:video/')) return true;
  if (url.startsWith('blob:') && mediaType === 'video_loop') return true;
  return false;
}

function isImageMediaUrl(url: string, mediaType: AdCampaign['mediaType']): boolean {
  if (/\.(png|jpe?g|webp|gif|avif|svg)(\?|$)/i.test(url)) return true;
  if (url.startsWith('data:image/')) return true;
  if (url.startsWith('blob:') && mediaType !== 'video_loop') return true;
  return false;
}

function drawVacantBillboardFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slot: BillboardSlot,
  elapsedSec: number,
) {
  // Deep charcoal LED backdrop with live moving golden scan sheen
  ctx.fillStyle = '#0f131b';
  ctx.fillRect(0, 0, w, h);

  // Subtle LED matrix grid lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }

  // Animated live LED highlight sweep
  const sweepX = ((elapsedSec * 110) % (w + 200)) - 200;
  const grad = ctx.createLinearGradient(sweepX, 0, sweepX + 180, 0);
  grad.addColorStop(0, 'rgba(244, 184, 6, 0)');
  grad.addColorStop(0.5, 'rgba(244, 184, 6, 0.14)');
  grad.addColorStop(1, 'rgba(244, 184, 6, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp amber border frame
  ctx.strokeStyle = '#f4b806';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  // Top live availability ribbon
  ctx.fillStyle = '#f4b806';
  ctx.font = 'bold 16px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('● LIVE LED VIDEO & PICTURE AD SLOT', w / 2, 46);

  // Primary requested text: "PLACE YOUR ADVERTS HERE"
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Barlow Condensed", sans-serif';
  ctx.fillText('PLACE YOUR ADVERTS HERE', w / 2, 126);

  // Location & upload prompt
  ctx.fillStyle = '#d1d5db';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${slot.name} · Video & Picture Ready`, w / 2, 174);

  // Bottom ticker prompt
  ctx.fillStyle = 'rgba(244, 184, 6, 0.16)';
  ctx.fillRect(14, h - 52, w - 28, 34);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.fillText(
    `OPEN OPS [TAB] → AD NETWORK TO UPLOAD VIDEO / IMAGE · ₦${slot.dailyRateNaira.toLocaleString()}/DAY`,
    w / 2,
    h - 30,
  );
  ctx.textAlign = 'left';
}

export function selectScheduledCampaignForSlot(
  campaigns: AdCampaign[],
  slot: BillboardSlot,
  currentDistrict?: DistrictId,
  currentDay = 1,
  rotationIndex = 0,
): AdCampaign | null {
  const active = campaigns.filter((c) => {
    const start = c.startDay ?? 1;
    const end = c.endDay ?? 365;
    return currentDay >= start && currentDay <= end;
  });

  const pickWeighted = (list: AdCampaign[]): AdCampaign | null => {
    if (list.length === 0) return null;
    if (list.length === 1) return list[0];
    const totalWeight = list.reduce((sum, c) => sum + Math.max(0.1, c.frequencyWeight ?? 1), 0);
    const cursor = (Math.abs(rotationIndex) % 1000) / 1000 * totalWeight;
    let acc = 0;
    for (const c of list) {
      acc += Math.max(0.1, c.frequencyWeight ?? 1);
      if (cursor <= acc) return c;
    }
    return list[0];
  };

  const slotMatches = active.filter((c) => c.billboardId === slot.id);
  if (slotMatches.length > 0) return pickWeighted(slotMatches);

  const activeDistrict = currentDistrict || slot.district;
  const districtMatches = active.filter(
    (c) =>
      c.targetScope === 'district' &&
      (c.targetDistrict === slot.district || c.targetDistrict === activeDistrict),
  );
  if (districtMatches.length > 0) return pickWeighted(districtMatches);

  const platformMatches = active.filter(
    (c) => c.targetScope === 'platform_wide' || c.billboardId === 'all',
  );
  return pickWeighted(platformMatches);
}

export function resolveCampaignForSlot(
  campaigns: AdCampaign[],
  slot: BillboardSlot,
  currentDistrict?: DistrictId,
): AdCampaign | null {
  return selectScheduledCampaignForSlot(campaigns, slot, currentDistrict, 1, 0);
}

function drawCampaignFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  campaign: AdCampaign | null,
  slot: BillboardSlot,
  elapsedSec: number,
  loadedImage: HTMLImageElement | null,
) {
  if (!campaign) {
    drawVacantBillboardFrame(ctx, w, h, slot, elapsedSec);
    return;
  }

  const bg = campaign.bgColor || '#151922';
  const accent = campaign.accentColor || '#f4b806';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // If a real Picture/Image was uploaded or provided via URL, render cover-fitted live!
  if (loadedImage && loadedImage.complete && loadedImage.naturalWidth > 0) {
    const imgRatio = loadedImage.naturalWidth / loadedImage.naturalHeight;
    const canvasRatio = w / h;
    let drawW = w;
    let drawH = h;
    let dx = 0;
    let dy = 0;
    if (imgRatio > canvasRatio) {
      drawH = h;
      drawW = h * imgRatio;
      dx = (w - drawW) * 0.5;
    } else {
      drawW = w;
      drawH = w / imgRatio;
      dy = (h - drawH) * 0.5;
    }
    ctx.drawImage(loadedImage, dx, dy, drawW, drawH);

    // Subtle bottom legibility gradient for headline/advertiser bar when present
    if (campaign.headline || campaign.advertiserName) {
      const scrim = ctx.createLinearGradient(0, h - 84, 0, h);
      scrim.addColorStop(0, 'rgba(10, 12, 16, 0)');
      scrim.addColorStop(1, 'rgba(10, 12, 16, 0.88)');
      ctx.fillStyle = scrim;
      ctx.fillRect(0, h - 84, w, 84);

      ctx.fillStyle = accent;
      ctx.font = 'bold 14px "IBM Plex Mono", monospace';
      ctx.fillText(campaign.advertiserName.toUpperCase(), 24, h - 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 26px "Barlow Condensed", sans-serif';
      ctx.fillText(campaign.headline, 24, h - 16);
    }

    ctx.fillStyle = accent;
    ctx.fillRect(0, h - 6, w, 6);
    return;
  }

  const advertiser = campaign.advertiserName || 'OUTDOOR ADVERTISER';
  const headline = campaign.headline || 'PLACE YOUR ADVERTS HERE';
  const tagline = campaign.tagline || `${slot.name} · Live Lagos Placement`;

  // Architectural accent bar
  const wave = campaign.mediaType === 'video_loop' ? Math.sin(elapsedSec * 2.2) * 14 : 0;
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 16, h);
  ctx.fillRect(0, h - 10, w, 10);

  // Subtle dynamic motion bar for digital video_loop
  if (campaign.mediaType === 'video_loop') {
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    const bandX = ((elapsedSec * 105) % (w + 180)) - 180;
    ctx.fillRect(bandX, 0, 96, h);
  }

  // Advertiser header
  ctx.fillStyle = accent;
  ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(advertiser.toUpperCase(), 38, 46);

  // Main headline
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Barlow Condensed", sans-serif';
  ctx.fillText(headline, 38, 112 + wave * 0.2);

  // Tagline (scrolling ticker when mediaType === 'scrolling_ticker')
  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  if (campaign.mediaType === 'scrolling_ticker') {
    const offset = ((elapsedSec * 72) % (w + 480)) - 120;
    ctx.fillText(tagline, w - offset, 168);
  } else {
    ctx.fillText(tagline, 38, 168);
  }

  // Format tag at bottom-right
  ctx.fillStyle = 'rgba(0,0,0,0.48)';
  ctx.fillRect(w - 195, h - 54, 175, 32);
  ctx.fillStyle = accent;
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.fillText(
    campaign.mediaType === 'video_loop'
      ? 'LIVE DIGITAL VIDEO'
      : campaign.mediaType === 'scrolling_ticker'
        ? 'LIVE LED TICKER'
        : 'LIVE DISPLAY AD',
    w - 182,
    h - 33,
  );
}

export function createBillboardSystem(
  scene: THREE.Scene,
  slots: BillboardSlot[],
  initialCampaigns: AdCampaign[],
  mats: MaterialLibrary,
  renderer: THREE.WebGLRenderer,
): BillboardSystem {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const nodes: Billboard3DNode[] = [];

  for (const slot of slots) {
    const group = new THREE.Group();
    group.position.set(slot.x, slot.y, slot.z);
    group.rotation.y = slot.rotationY;

    const { width, height } = slot.dimensionsM;
    const isGantry = slot.format === 'bridge_gantry';
    const isStreetPanel = slot.format === 'street_panel';
    const boardY = isGantry ? 8.2 : isStreetPanel ? 2.45 : 6.6;

    // Physical 3D support structure tailored by advertising medium
    if (isGantry) {
      // Twin roadside portal legs spanning over Ikorodu Road
      const legGeo = new THREE.CylinderGeometry(0.35, 0.42, boardY + 1.5, 10);
      const legL = new THREE.Mesh(legGeo, mats.carterSteel);
      legL.position.set(-width * 0.56, (boardY + 1.5) * 0.5, 0);
      const legR = legL.clone();
      legR.position.x = width * 0.56;
      const trussBeam = new THREE.Mesh(
        new THREE.BoxGeometry(width * 1.18, 0.55, 0.55),
        mats.carterSteel,
      );
      trussBeam.position.set(0, boardY, -0.35);
      group.add(legL, legR, trussBeam);
    } else if (isStreetPanel) {
      // Sleek street-level bus shelter lightbox / sidewalk digital totem kiosk
      const basePlinth = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.4, 0.45, 0.9),
        mats.concreteBridge,
      );
      basePlinth.position.y = 0.225;
      const postGeo = new THREE.BoxGeometry(0.18, boardY, 0.22);
      const postL = new THREE.Mesh(postGeo, mats.darkChassis);
      postL.position.set(-width * 0.46, boardY * 0.5, 0);
      const postR = postL.clone();
      postR.position.x = width * 0.46;
      group.add(basePlinth, postL, postR);
    } else {
      // Heavy monopole steel column + concrete base plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 1.8), mats.concreteBridge);
      plinth.position.y = 0.4;
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.48, boardY, 12),
        mats.carterSteel,
      );
      pole.position.y = boardY * 0.5;
      group.add(plinth, pole);
    }

    // Steel backing cabinet
    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.42, height + 0.42, 0.36),
      mats.darkChassis,
    );
    cabinet.position.set(0, boardY, -0.06);
    cabinet.castShadow = true;
    group.add(cabinet);

    // Overhead night floodlight arms (for elevated billboards & gantries)
    if (!isStreetPanel) {
      for (const fx of [-width * 0.3, 0, width * 0.3]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 1.1), mats.darkChassis);
        arm.position.set(fx, boardY + height * 0.5 + 0.25, 0.45);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.22), mats.streetlightBulb);
        lamp.position.set(fx, boardY + height * 0.5 + 0.18, 0.92);
        group.add(arm, lamp);
      }
    }

    // Live dynamic canvas surface
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const canvasTexture = new THREE.CanvasTexture(canvas);
    canvasTexture.colorSpace = THREE.SRGBColorSpace;
    canvasTexture.anisotropy = maxAniso;

    const screenMaterial = new THREE.MeshStandardMaterial({
      map: canvasTexture,
      emissiveMap: canvasTexture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.45,
      color: 0xffffff,
      roughness: 0.42,
      metalness: 0.05,
    });

    const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), screenMaterial);
    screenMesh.position.set(0, boardY, 0.14);
    group.add(screenMesh);

    // Double-sided rear panel so approaching opposite-lane traffic sees it too
    const backScreen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), screenMaterial);
    backScreen.position.set(0, boardY, -0.26);
    backScreen.rotation.y = Math.PI;
    group.add(backScreen);

    scene.add(group);

    const matched = initialCampaigns.find((c) => c.billboardId === slot.id) || null;
    drawCampaignFrame(ctx, 512, 256, matched, slot, 0, null);
    canvasTexture.needsUpdate = true;

    nodes.push({
      slot,
      group,
      canvas,
      ctx,
      canvasTexture,
      screenMaterial,
      videoEl: null,
      videoTexture: null,
      loadedImage: null,
      loadedImageUrl: null,
      campaign: matched,
      lastRenderTime: 0,
      impressionCooldownSec: 0,
    });
  }

  function attachMediaIfProvided(node: Billboard3DNode, campaign: AdCampaign | null) {
    // Cleanup previous video stream
    if (node.videoTexture) {
      node.videoTexture.dispose();
      node.videoTexture = null;
    }
    if (node.videoEl) {
      node.videoEl.pause();
      node.videoEl.src = '';
      node.videoEl = null;
    }

    const url = campaign?.mediaUrl?.trim() || '';

    // 1. Live Video Texture (supports .mp4/.webm/.ogg, data:video/, and uploaded blob: video files)
    if (campaign && url && isVideoMediaUrl(url, campaign.mediaType)) {
      node.loadedImage = null;
      node.loadedImageUrl = null;
      const video = document.createElement('video');
      video.src = url;
      video.crossOrigin = 'anonymous';
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.play().catch(() => {
        // Fallback to procedural canvas video loop if autoplay blocked or URL invalid
      });
      const vTex = new THREE.VideoTexture(video);
      vTex.colorSpace = THREE.SRGBColorSpace;
      node.videoEl = video;
      node.videoTexture = vTex;
      node.screenMaterial.map = vTex;
      node.screenMaterial.emissiveMap = vTex;
      node.screenMaterial.needsUpdate = true;
      return;
    }

    // Ensure canvasTexture is bound
    node.screenMaterial.map = node.canvasTexture;
    node.screenMaterial.emissiveMap = node.canvasTexture;
    node.screenMaterial.needsUpdate = true;

    // 2. Live Picture / Image Texture (supports uploaded data:image/, blob: image, or remote image URL)
    if (campaign && url && isImageMediaUrl(url, campaign.mediaType)) {
      if (node.loadedImageUrl !== url) {
        node.loadedImageUrl = url;
        node.loadedImage = null;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (node.loadedImageUrl !== url) return;
          node.loadedImage = img;
          drawCampaignFrame(node.ctx, 512, 256, node.campaign, node.slot, 0, img);
          node.canvasTexture.needsUpdate = true;
        };
        img.onerror = () => {
          if (node.loadedImageUrl === url) {
            node.loadedImage = null;
          }
        };
        img.src = url;
      }
      return;
    }

    node.loadedImage = null;
    node.loadedImageUrl = null;
  }

  // Attach any initial campaign media on mount
  for (const node of nodes) {
    if (node.campaign) {
      attachMediaIfProvided(node, node.campaign);
    }
  }

  return {
    nodes,
    updateCampaigns(campaigns: AdCampaign[], currentDistrict?: DistrictId) {
      for (const node of nodes) {
        const matched = resolveCampaignForSlot(campaigns, node.slot, currentDistrict);
        node.campaign = matched;
        attachMediaIfProvided(node, matched);
        drawCampaignFrame(node.ctx, 512, 256, matched, node.slot, 0, node.loadedImage);
        node.canvasTexture.needsUpdate = true;
      }
    },
    tick({
      elapsedSec,
      dt,
      playerX,
      playerZ,
      playerSpeedKmh,
      billboardEmissive,
      trafficDensity,
      onImpressionEstimate,
    }) {
      for (const node of nodes) {
        node.screenMaterial.emissiveIntensity = node.slot.nightIlluminated
          ? Math.max(0.42, billboardEmissive)
          : 0.22;

        // Keep live LED boards animating (~5Hz) both for vacant "PLACE YOUR ADVERTS HERE" sweep
        // and for procedural video_loop / scrolling_ticker campaigns without an active HTML5 video
        const shouldAnimateCanvas =
          !node.videoTexture &&
          (!node.campaign || (node.campaign.mediaType !== 'static' && !node.loadedImage));

        if (shouldAnimateCanvas && elapsedSec - node.lastRenderTime > 0.2) {
          node.lastRenderTime = elapsedSec;
          drawCampaignFrame(
            node.ctx,
            512,
            256,
            node.campaign,
            node.slot,
            elapsedSec,
            node.loadedImage,
          );
          node.canvasTexture.needsUpdate = true;
        }

        // Simulation-driven impression estimation when player or traffic passes within sightline
        node.impressionCooldownSec -= dt;
        if (node.campaign && node.impressionCooldownSec <= 0) {
          const dist = Math.hypot(playerX - node.slot.x, playerZ - node.slot.z);
          if (dist < 68) {
            const congestionBonus = playerSpeedKmh < 25 ? 1.55 : 1.0;
            const estImpressions = Math.max(
              1,
              Math.round(node.slot.trafficExposureFactor * (1 + trafficDensity) * congestionBonus),
            );
            const videoPlays = node.campaign.mediaType === 'video_loop' ? 1 : 0;
            onImpressionEstimate(node.campaign.id, node.slot.id, estImpressions, videoPlays);
            node.impressionCooldownSec = 8.0;
          }
        }
      }
    },
    dispose() {
      for (const node of nodes) {
        node.canvasTexture.dispose();
        node.screenMaterial.dispose();
        if (node.videoTexture) node.videoTexture.dispose();
        if (node.videoEl) {
          node.videoEl.pause();
          node.videoEl.src = '';
        }
      }
    },
  };
}

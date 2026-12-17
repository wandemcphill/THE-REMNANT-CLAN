/**
 * Real-Time Procedural 3D / Glossy HTML5 Canvas Gift Renderer.
 * Renders high-gloss, Phong-lit, metallic 3D gift sprites on Canvas (ZERO SVGs)
 * for Tier 1 & Tier 2 procedural gifts (Appreciation, Handshake, Friendship, Star, Fire, Suya),
 * supporting both live 60fps animation and static thumbnail snapshots.
 */

export function drawProcedural3DGift(
  ctx: CanvasRenderingContext2D,
  giftId: string,
  size: number,
  t: number // elapsed seconds
): void {
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.38;

  ctx.save();
  ctx.clearRect(0, 0, size, size);

  switch (giftId) {
    case 'appreciation': {
      // Faceted 3D Violet-Gold Crystal Heart with specular bloom
      const pulse = 1 + Math.sin(t * 4.5) * 0.05;
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);

      // Soft ambient halo
      const halo = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.28);
      halo.addColorStop(0, 'rgba(167, 139, 250, 0.55)');
      halo.addColorStop(0.55, 'rgba(212, 175, 55, 0.22)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
      ctx.fill();

      // Golden metallic crest ring
      const ringGrad = ctx.createLinearGradient(-r, -r, r, r);
      ringGrad.addColorStop(0, '#FFF5C2');
      ringGrad.addColorStop(0.5, '#D4AF37');
      ringGrad.addColorStop(1, '#8C5E10');
      ctx.strokeStyle = ringGrad;
      ctx.lineWidth = size * 0.036;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.stroke();

      // 3D Heart Shape
      const heartPath = (scale: number) => {
        ctx.beginPath();
        const s = r * 0.72 * scale;
        ctx.moveTo(0, s * 0.85);
        ctx.bezierCurveTo(-s * 1.25, s * 0.1, -s * 1.15, -s * 0.95, 0, -s * 0.3);
        ctx.bezierCurveTo(s * 1.15, -s * 0.95, s * 1.25, s * 0.1, 0, s * 0.85);
        ctx.closePath();
      };

      // Gold Bezel Heart
      heartPath(1.1);
      ctx.fillStyle = ringGrad;
      ctx.shadowColor = 'rgba(212,175,55,0.6)';
      ctx.shadowBlur = size * 0.06;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Crystal Amethyst Body
      heartPath(0.95);
      const crystalGrad = ctx.createRadialGradient(-r * 0.24, -r * 0.26, r * 0.06, 0, 0, r * 0.95);
      crystalGrad.addColorStop(0, '#F5F3FF');
      crystalGrad.addColorStop(0.28, '#A78BFA');
      crystalGrad.addColorStop(0.68, '#6D28D9');
      crystalGrad.addColorStop(1, '#2E1065');
      ctx.fillStyle = crystalGrad;
      ctx.fill();

      // Specular diamond reflection & glint
      ctx.fillStyle = 'rgba(255,255,255,0.52)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.26, -r * 0.26, r * 0.18, r * 0.09, -0.6, 0, Math.PI * 2);
      ctx.fill();

      drawStarGlint(ctx, -r * 0.35, -r * 0.36, r * 0.26 * (0.85 + Math.sin(t * 7) * 0.2), '#FFFFFF');
      drawStarGlint(ctx, r * 0.55, -r * 0.52, r * 0.16, '#FFF2B2');
      break;
    }

    case 'handshake': {
      // Emerald & Royal Gold 3D Clasp Emblem with energy ripples
      ctx.translate(cx, cy);
      const ripplePhase = (t * 0.9) % 1;

      const glow = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.25);
      glow.addColorStop(0, 'rgba(16, 185, 129, 0.52)');
      glow.addColorStop(0.55, 'rgba(212, 175, 55, 0.2)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.fill();

      // Expanding golden energy ripple
      ctx.strokeStyle = `rgba(245, 211, 123, ${(1 - ripplePhase) * 0.7})`;
      ctx.lineWidth = size * 0.02;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.72 + ripplePhase * 0.45), 0, Math.PI * 2);
      ctx.stroke();

      // 3D Sculpted Obsidian-Emerald Medallion
      const medGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 0.95);
      medGrad.addColorStop(0, '#34D399');
      medGrad.addColorStop(0.45, '#059669');
      medGrad.addColorStop(1, '#042F2E');
      ctx.fillStyle = medGrad;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
      ctx.fill();

      const goldGrad = ctx.createLinearGradient(-r, -r, r, r);
      goldGrad.addColorStop(0, '#FFF5C2');
      goldGrad.addColorStop(0.45, '#E5BA4C');
      goldGrad.addColorStop(1, '#8C5D0E');
      ctx.strokeStyle = goldGrad;
      ctx.lineWidth = size * 0.04;
      ctx.stroke();

      // Left & Right interlocking 3D metallic gauntlets/hands
      const squeeze = Math.sin(t * 5) * r * 0.04;
      ctx.save();
      ctx.translate(-squeeze, 0);
      ctx.fillStyle = goldGrad;
      roundRect(ctx, -r * 0.68, -r * 0.22, r * 0.78, r * 0.44, r * 0.18);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(squeeze, 0);
      const emHand = ctx.createLinearGradient(0, -r * 0.3, r * 0.7, r * 0.3);
      emHand.addColorStop(0, '#A7F3D0');
      emHand.addColorStop(0.5, '#10B981');
      emHand.addColorStop(1, '#065F46');
      ctx.fillStyle = emHand;
      roundRect(ctx, -r * 0.1, -r * 0.22, r * 0.78, r * 0.44, r * 0.18);
      ctx.fill();
      ctx.restore();

      // Interlocked golden knuckle ridges
      ctx.strokeStyle = '#FFF5C2';
      ctx.lineWidth = size * 0.022;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.12, i * r * 0.14);
        ctx.lineTo(r * 0.12, i * r * 0.14);
        ctx.stroke();
      }

      drawStarGlint(ctx, 0, -r * 0.48, r * 0.24, '#FFF7CC');
      break;
    }

    case 'friendship': {
      // Intertwined 3D Gold & Royal Indigo Torus Rings
      ctx.translate(cx, cy);
      const tilt = Math.sin(t * 3.2) * 0.14;
      ctx.rotate(tilt);

      const halo = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.28);
      halo.addColorStop(0, 'rgba(99, 102, 241, 0.5)');
      halo.addColorStop(0.55, 'rgba(212, 175, 55, 0.22)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
      ctx.fill();

      const draw3DRing = (ox: number, oy: number, c1: string, c2: string, c3: string, startA = 0, endA = Math.PI * 2) => {
        const g = ctx.createLinearGradient(ox - r * 0.6, oy - r * 0.6, ox + r * 0.6, oy + r * 0.6);
        g.addColorStop(0, c1);
        g.addColorStop(0.45, c2);
        g.addColorStop(1, c3);
        ctx.strokeStyle = g;
        ctx.lineWidth = size * 0.095;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ox, oy, r * 0.56, startA, endA);
        ctx.stroke();

        // Rim specular highlight
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = size * 0.018;
        ctx.beginPath();
        ctx.arc(ox, oy, r * 0.6, startA, endA);
        ctx.stroke();
      };

      // Back indigo ring
      draw3DRing(r * 0.34, 0, '#C7D2FE', '#4F46E5', '#1E1B4B');
      // Full gold ring
      draw3DRing(-r * 0.34, 0, '#FFF8D6', '#E5B94A', '#7C510B');
      // Front indigo interlock arc
      draw3DRing(r * 0.34, 0, '#C7D2FE', '#4F46E5', '#1E1B4B', -Math.PI * 0.82, Math.PI * 0.2);

      // Central bond diamond flash
      drawStarGlint(ctx, 0, 0, r * 0.36 * (0.9 + Math.sin(t * 6) * 0.14), '#FFFFFF');
      break;
    }

    case 'star': {
      // 3D Faceted Spinning Rising Star with volumetric beam
      ctx.translate(cx, cy);

      // Vertical radiant spotlight beam
      const beam = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
      beam.addColorStop(0, 'rgba(253, 230, 138, 0)');
      beam.addColorStop(0.5, 'rgba(253, 230, 138, 0.38)');
      beam.addColorStop(1, 'rgba(253, 230, 138, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(-r * 0.34, -size * 0.48, r * 0.68, size * 0.96);

      const spinX = Math.cos(t * 2.8);
      const scaleX = 0.62 + Math.abs(spinX) * 0.38;
      ctx.scale(scaleX, 1);

      const pts = 5;
      const outerR = r * 0.98;
      const innerR = r * 0.43;
      const verts: Array<[number, number]> = [];
      for (let i = 0; i < pts * 2; i += 1) {
        const a = (i * Math.PI) / pts - Math.PI / 2;
        const rad = i % 2 === 0 ? outerR : innerR;
        verts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }

      // Draw 10 individual 3D beveled triangles
      for (let i = 0; i < verts.length; i += 1) {
        const [x1, y1] = verts[i];
        const [x2, y2] = verts[(i + 1) % verts.length];
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.closePath();
        ctx.fillStyle = i % 2 === 0 ? '#FFF4BE' : '#B78114';
        if (i === 0 || i === 9) ctx.fillStyle = '#FFFFFF';
        if (i === 4 || i === 5) ctx.fillStyle = '#85580A';
        ctx.fill();
      }

      // Rim bevel outline
      ctx.strokeStyle = '#FFF7CC';
      ctx.lineWidth = size * 0.014;
      ctx.beginPath();
      verts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.stroke();

      drawStarGlint(ctx, 0, 0, r * 0.36, '#FFFFFF');
      break;
    }

    case 'fire': {
      // Volumetric Blazing Coral-Gold Arena Fire Column
      ctx.translate(cx, cy + r * 0.15);

      const heat = ctx.createRadialGradient(0, -r * 0.1, r * 0.1, 0, -r * 0.1, r * 1.35);
      heat.addColorStop(0, 'rgba(251, 146, 60, 0.62)');
      heat.addColorStop(0.55, 'rgba(244, 63, 94, 0.25)');
      heat.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = heat;
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r * 1.35, 0, Math.PI * 2);
      ctx.fill();

      const sway1 = Math.sin(t * 7) * r * 0.09;
      const sway2 = Math.cos(t * 9) * r * 0.07;

      // Outer crimson-coral flame
      const outer = ctx.createLinearGradient(0, -r * 1.15, 0, r * 0.78);
      outer.addColorStop(0, '#FDE047');
      outer.addColorStop(0.35, '#FB7185');
      outer.addColorStop(0.75, '#EA580C');
      outer.addColorStop(1, '#7C2D12');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.78);
      ctx.bezierCurveTo(-r * 0.95, r * 0.72, -r * 0.9, -r * 0.2, sway1, -r * 1.15);
      ctx.bezierCurveTo(r * 0.9, -r * 0.2, r * 0.95, r * 0.72, 0, r * 0.78);
      ctx.closePath();
      ctx.fill();

      // Middle gold flame
      const mid = ctx.createLinearGradient(0, -r * 0.75, 0, r * 0.72);
      mid.addColorStop(0, '#FFFBEB');
      mid.addColorStop(0.45, '#FBBF24');
      mid.addColorStop(1, '#EA580C');
      ctx.fillStyle = mid;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.72);
      ctx.bezierCurveTo(-r * 0.62, r * 0.62, -r * 0.58, -r * 0.05, sway2, -r * 0.78);
      ctx.bezierCurveTo(r * 0.58, -r * 0.05, r * 0.62, r * 0.62, 0, r * 0.72);
      ctx.closePath();
      ctx.fill();

      // White-hot core
      const core = ctx.createRadialGradient(0, r * 0.28, r * 0.04, 0, r * 0.25, r * 0.42);
      core.addColorStop(0, '#FFFFFF');
      core.addColorStop(0.6, '#FEF08A');
      core.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, r * 0.28, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'suya': {
      // Sizzling 3D Golden Suya Skewer with glowing coals & aromatic smoke
      ctx.translate(cx, cy);

      const glow = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.25);
      glow.addColorStop(0, 'rgba(234, 88, 12, 0.52)');
      glow.addColorStop(0.6, 'rgba(245, 158, 11, 0.18)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2);
      ctx.fill();

      // Rising aromatic smoke ribbons
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.45)';
      ctx.lineWidth = size * 0.022;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i += 1) {
        const wave = Math.sin(t * 4 + i * 2) * r * 0.08;
        ctx.beginPath();
        ctx.moveTo(i * r * 0.34, -r * 0.15);
        ctx.quadraticCurveTo(i * r * 0.34 + wave, -r * 0.6, i * r * 0.34 - wave, -r * 0.98);
        ctx.stroke();
      }

      ctx.rotate(-0.62 + Math.sin(t * 3.5) * 0.05);

      // Metallic gold skewer rod
      const rodGrad = ctx.createLinearGradient(-r, 0, r, 0);
      rodGrad.addColorStop(0, '#92400E');
      rodGrad.addColorStop(0.5, '#FFF3B8');
      rodGrad.addColorStop(1, '#D4AF37');
      ctx.strokeStyle = rodGrad;
      ctx.lineWidth = size * 0.04;
      ctx.beginPath();
      ctx.moveTo(-r * 1.05, 0);
      ctx.lineTo(r * 1.05, 0);
      ctx.stroke();

      // 3 Glossy spiced beef medallions + emerald pepper + crimson tomato slices
      const cuts = [
        { x: -r * 0.5, w: r * 0.34, h: r * 0.52, type: 'meat' },
        { x: -r * 0.24, w: r * 0.14, h: r * 0.38, type: 'green' },
        { x: 0, w: r * 0.38, h: r * 0.58, type: 'meat' },
        { x: r * 0.27, w: r * 0.14, h: r * 0.38, type: 'red' },
        { x: r * 0.52, w: r * 0.32, h: r * 0.48, type: 'meat' },
      ];
      for (const c of cuts) {
        const g = ctx.createRadialGradient(c.x - c.w * 0.2, -c.h * 0.2, 2, c.x, 0, c.h * 0.7);
        if (c.type === 'meat') {
          g.addColorStop(0, '#FB923C');
          g.addColorStop(0.45, '#9A3412');
          g.addColorStop(1, '#431407');
        } else if (c.type === 'green') {
          g.addColorStop(0, '#6EE7B7');
          g.addColorStop(1, '#065F46');
        } else {
          g.addColorStop(0, '#FCA5A5');
          g.addColorStop(1, '#991B1B');
        }
        ctx.fillStyle = g;
        roundRect(ctx, c.x - c.w * 0.5, -c.h * 0.5, c.w, c.h, c.w * 0.35);
        ctx.fill();
        if (c.type === 'meat') {
          ctx.strokeStyle = 'rgba(253,224,71,0.55)';
          ctx.lineWidth = size * 0.008;
          ctx.stroke();
        }
      }

      drawStarGlint(ctx, r * 0.6, -r * 0.4, r * 0.2, '#FDE047');
      break;
    }

    default: {
      // Fallback 3D golden emblem for dynamically extended custom gifts
      ctx.translate(cx, cy);
      const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.08, 0, 0, r);
      g.addColorStop(0, '#FFF7CC');
      g.addColorStop(0.5, '#D4AF37');
      g.addColorStop(1, '#784E0B');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
      drawStarGlint(ctx, 0, 0, r * 0.35, '#FFFFFF');
      break;
    }
  }

  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const rad = Math.min(radius, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawStarGlint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.quadraticCurveTo(0, 0, 0, radius);
  ctx.quadraticCurveTo(0, 0, -radius, 0);
  ctx.quadraticCurveTo(0, 0, 0, -radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

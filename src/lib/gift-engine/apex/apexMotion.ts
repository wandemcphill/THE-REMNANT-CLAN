/**
 * Apex (Tier 4) scene choreography. Ported unchanged from the studio gift stage so the five
 * apex animal gifts keep their bespoke motion inside the single TRC gift engine.
 * Presentation only: drives CSS transforms on the layered scene DOM built by `buildApexSceneNode`.
 */

function springOvershoot(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - Math.exp(-6.5 * t) * Math.cos(t * Math.PI * 2.35);
}

export function applyApexSceneMotion(
  scene: HTMLElement,
  giftId: string,
  p: number,
  lowData: boolean,
): void {


  const envPortal = scene.querySelector<HTMLElement>('.trc-t4-env-portal');
  const envImg = scene.querySelector<HTMLElement>('.trc-t4-env-img');
  const rimRing = scene.querySelector<HTMLElement>('.trc-t4-rim-ring');
  const animalLayer = scene.querySelector<HTMLElement>('.trc-t4-animal-layer');
  const fgLight = scene.querySelector<HTMLElement>('.trc-t4-fg-light');

  // Shared portal entrance & subtle floating presence
  const portalIn = Math.min(1, p / 0.16);
  const portalEase = 1 - Math.pow(1 - portalIn, 3);
  const portalOut = p > 0.86 ? Math.min(1, (p - 0.86) / 0.14) : 0;
  const portalScale = 0.72 + portalEase * 0.28 - portalOut * 0.08;
  const portalAlpha = Math.min(1, portalIn * 2.2) * (1 - portalOut * portalOut);

  // Default layer motion parameters (customized per animal & habitat below)
  let envScale = 1.06 + p * 0.12;
  let envTx = 0;
  let envTy = 0;

  let animTx = 0;
  let animTy = 0;
  let animRot = 0;
  let animRotYExtra = 0;
  let animRotXExtra = 0;
  let animScale = 1;
  let animAlpha = 1;

  let flashAlpha = 0;

  switch (giftId) {
    case 'polar-bear': {
      // 3-Attempt Ice Breakthrough Choreography:
      // Attempt 1 (p=0.04..0.15): Sub-ice strike #1 + recoil + crack flash
      // Attempt 2 (p=0.16..0.27): Harder strike #2 + deeper crack flash
      // Attempt 3 (p=0.28..0.44): MASSIVE final shatter & full 3D emergence with silver salmon!
      // Hero Showcase (p=0.44..1.0): Commanding Frost Monarch 3D pose
      envScale = 1.08 + p * 0.14;
      envTx = Math.sin(p * Math.PI * 2.2) * -6;

      if (p < 0.15) {
        // Attempt 1: lunge upward beneath the ice, hit at p=0.09, recoil back down
        const t = p / 0.15;
        const strike1 = Math.sin(Math.min(1, Math.max(0, (p - 0.03) / 0.12)) * Math.PI);
        animTy = 152 - strike1 * 56;
        animScale = 0.72 + strike1 * 0.11;
        animRot = strike1 * -4.5;
        animRotXExtra = strike1 * 12;
        animAlpha = 0.24 + strike1 * 0.36;
        envTy = 4 - strike1 * 7;
        flashAlpha = p >= 0.07 && p <= 0.13 ? Math.sin(((p - 0.07) / 0.06) * Math.PI) * 0.42 : 0;
        void t;
      } else if (p < 0.27) {
        // Attempt 2: stronger second strike from beneath the ice, hit at p=0.21, recoil
        const strike2 = Math.sin(((p - 0.15) / 0.12) * Math.PI);
        animTy = 134 - strike2 * 84;
        animScale = 0.78 + strike2 * 0.16;
        animRot = strike2 * 5.2;
        animRotXExtra = strike2 * 16;
        animAlpha = 0.36 + strike2 * 0.44;
        envTy = 5 - strike2 * 11;
        flashAlpha = p >= 0.19 && p <= 0.25 ? Math.sin(((p - 0.19) / 0.06) * Math.PI) * 0.62 : 0;
      } else if (p < 0.44) {
        // Attempt 3: FINAL SHATTER — explodes through the ice with spring overshoot!
        const t = (p - 0.27) / 0.17;
        const ease = springOvershoot(t);
        animTy = 112 * (1 - ease) - Math.sin(t * Math.PI) * 26;
        animScale = 0.84 + ease * 0.24 + Math.sin(t * Math.PI) * 0.08;
        animRot = (1 - ease) * -8 + Math.sin(t * Math.PI * 2) * 2.5;
        animRotYExtra = (1 - ease) * -28;
        animRotXExtra = (1 - ease) * 18;
        animAlpha = Math.min(1, 0.7 + t * 1.4);
        envTy = -6 * ease;
        flashAlpha = Math.sin(t * Math.PI) * 0.88;
      } else {
        // Commanding 3D Frost Monarch showcase holding the silver salmon
        const t = p - 0.44;
        animTy = Math.sin(t * Math.PI * 3.4) * -7;
        animRot = Math.sin(t * Math.PI * 2.4) * 2.0;
        animRotYExtra = Math.sin(t * Math.PI * 2.6) * 12;
        animScale = 1.06 + Math.sin(t * Math.PI * 3.8) * 0.028;
        envTy = -6 - t * 6;
        flashAlpha = Math.max(0, Math.sin(t * Math.PI * 3.2) * 0.16);
      }
      break;
    }

    case 'komodo-dragon': {
      // Heavy 3D prowling lunge across volcanic shore -> fierce intimidation snap at p=0.55
      envScale = 1.06 + p * 0.13;
      envTx = -12 + p * 24;
      envTy = Math.sin(p * Math.PI * 2) * 4;

      if (p < 0.22) {
        const t = p / 0.22;
        const ease = 1 - Math.pow(1 - t, 2.5);
        animTx = (1 - ease) * 104;
        animTy = (1 - ease) * 28 - Math.sin(t * Math.PI) * 12;
        animRot = (1 - ease) * 6;
        animRotYExtra = (1 - ease) * 26;
        animScale = 0.78 + ease * 0.27;
        animAlpha = Math.min(1, t * 2.8);
        flashAlpha = t > 0.65 ? Math.sin(((t - 0.65) / 0.35) * Math.PI) * 0.5 : 0;
      } else {
        const t = p - 0.22;
        const lunge =
          p >= 0.54 && p <= 0.66
            ? Math.sin(((p - 0.54) / 0.12) * Math.PI)
            : 0;
        animTx = Math.sin(t * Math.PI * 3.2) * 6 - lunge * 16;
        animTy = Math.sin(t * Math.PI * 4.2) * -4 - lunge * 6;
        animRot = Math.sin(t * Math.PI * 3.2) * 2.4 - lunge * 3.0;
        animRotYExtra = Math.sin(t * Math.PI * 2.4) * 14 - lunge * 12;
        animScale = 1.04 + Math.sin(t * Math.PI * 3.8) * 0.024 + lunge * 0.09;
        flashAlpha = lunge * 0.58;
      }
      break;
    }

    case 'panda': {
      // Joyful 3D bounding tumble entrance -> plush royal bamboo showcase
      envScale = 1.05 + p * 0.11;
      envTx = 8 - p * 16;
      envTy = -4 + p * 8;

      if (p < 0.24) {
        const t = p / 0.24;
        const ease = 1 - Math.pow(1 - t, 2.3);
        animTx = (1 - ease) * -92;
        animTy = (1 - ease) * 30 - Math.sin(t * Math.PI) * 38;
        animRot = (1 - ease) * -12;
        animRotYExtra = (1 - ease) * -32;
        animScale = 0.78 + ease * 0.25;
        animAlpha = Math.min(1, t * 2.8);
      } else if (p < 0.34) {
        const t = (p - 0.24) / 0.1;
        const settle = Math.sin(t * Math.PI);
        animTy = settle * 8;
        animScale = 1.03 + settle * 0.05;
        flashAlpha = settle * 0.42;
      } else {
        const t = p - 0.34;
        animTy = Math.sin(t * Math.PI * 4.2) * -7;
        animRot = Math.sin(t * Math.PI * 3.6) * 3.2;
        animRotYExtra = Math.sin(t * Math.PI * 2.8) * 14;
        animScale = 1.03 + Math.sin(t * Math.PI * 4.2) * 0.026;
        flashAlpha = Math.max(0, Math.sin(t * Math.PI * 3) * 0.16);
      }
      break;
    }

    case 'dolphin': {
      // Graceful 3D diagonal ocean wave breach with shimmering spin arc
      envScale = 1.07 + p * 0.13;
      envTx = -10 + p * 22;
      envTy = 8 - p * 15;

      if (p < 0.34) {
        const t = p / 0.34;
        const ease = 1 - Math.pow(1 - t, 2.2);
        animTx = (1 - ease) * -102;
        animTy = (1 - ease) * 82 - Math.sin(t * Math.PI) * 58;
        animRot = -18 * (1 - t) - Math.sin(t * Math.PI) * 7;
        animRotYExtra = (1 - ease) * -34 + Math.sin(t * Math.PI) * 14;
        animScale = 0.76 + ease * 0.29;
        animAlpha = Math.min(1, t * 2.8);
        flashAlpha = Math.sin(t * Math.PI) * 0.62;
      } else {
        const t = p - 0.34;
        animTx = Math.sin(t * Math.PI * 2.8) * 11;
        animTy = Math.sin(t * Math.PI * 3.8) * -11;
        animRot = Math.cos(t * Math.PI * 3.8) * 3.8;
        animRotYExtra = Math.sin(t * Math.PI * 2.6) * 16;
        animScale = 1.05 + Math.sin(t * Math.PI * 3.2) * 0.03;
        flashAlpha = Math.max(0, Math.sin(t * Math.PI * 4) * 0.2);
      }
      break;
    }

    case 'black-jaguar': {
      // Moonlit stealth emerge -> explosive 3D apex pounce -> predatory stalk + second strike
      envScale = 1.06 + p * 0.14;
      envTy = p < 0.2 ? 6 : 6 - Math.min(1, (p - 0.2) / 0.2) * 14;
      envTx = Math.sin(p * Math.PI * 2.2) * 6;

      if (p < 0.16) {
        const t = p / 0.16;
        animTx = -24 * (1 - t * 0.3);
        animTy = 38 * (1 - t * 0.2);
        animScale = 0.75 + t * 0.11;
        animRot = -4;
        animRotYExtra = -20 * (1 - t);
        animAlpha = 0.55 + t * 0.45;
      } else if (p < 0.3) {
        const t = (p - 0.16) / 0.14;
        const ease = springOvershoot(t);
        animTx = -16 * (1 - ease);
        animTy = 30 * (1 - ease) - Math.sin(t * Math.PI) * 24;
        animRot = -4 * (1 - ease) + Math.sin(t * Math.PI) * 3.0;
        animRotYExtra = Math.sin(t * Math.PI) * 18;
        animScale = 0.86 + ease * 0.22 + Math.sin(t * Math.PI) * 0.07;
        flashAlpha = Math.sin(t * Math.PI) * 0.72;
      } else {
        const t = p - 0.3;
        const strike =
          p >= 0.56 && p <= 0.67
            ? Math.sin(((p - 0.56) / 0.11) * Math.PI)
            : 0;
        animTx = Math.sin(t * Math.PI * 2.8) * 6;
        animTy = Math.sin(t * Math.PI * 3.6) * -5.5 - strike * 9;
        animRot = Math.sin(t * Math.PI * 2.8) * 2.0;
        animRotYExtra = Math.sin(t * Math.PI * 2.5) * 14 + strike * 14;
        animScale = 1.06 + Math.sin(t * Math.PI * 3.8) * 0.026 + strike * 0.09;
        flashAlpha = strike * 0.62;
      }
      break;
    }
  }

  // Apply transforms to layered 3D elements
  const raysEl = scene.querySelector<HTMLElement>('.trc-t4-rays');
  const tiltY = Math.sin(p * Math.PI * 2.4) * 7.5;
  const tiltX = Math.cos(p * Math.PI * 2.0) * 3.2;

  if (raysEl && !lowData) {
    const raySpin = p * 58;
    const rayAlpha = portalAlpha * (0.62 + flashAlpha * 0.44);
    const rayScale = portalScale * (1.06 + flashAlpha * 0.16);
    raysEl.style.opacity = rayAlpha.toFixed(3);
    raysEl.style.transform = `scale(${rayScale.toFixed(3)}) rotate(${raySpin.toFixed(1)}deg)`;
  }

  if (envPortal) {
    envPortal.style.opacity = portalAlpha.toFixed(3);
    envPortal.style.transform = lowData
      ? `scale(${portalScale.toFixed(3)})`
      : `perspective(1000px) rotateY(${(tiltY * 0.5).toFixed(2)}deg) rotateX(${(tiltX * 0.5).toFixed(2)}deg) scale(${portalScale.toFixed(3)})`;
  }

  if (envImg) {
    if (lowData) {
      envImg.style.transform = 'scale(1.06)';
    } else {
      envImg.style.transform = `translate3d(${envTx.toFixed(1)}px, ${envTy.toFixed(1)}px, 0) scale(${envScale.toFixed(3)})`;
    }
  }

  if (rimRing && !lowData) {
    const ringPulse = portalScale * (1 + Math.sin(p * Math.PI * 5) * 0.02 + flashAlpha * 0.05);
    rimRing.style.opacity = (portalAlpha * 0.92).toFixed(3);
    rimRing.style.transform = `perspective(1000px) rotateY(${(tiltY * 0.7).toFixed(2)}deg) rotateX(${(tiltX * 0.7).toFixed(2)}deg) scale(${ringPulse.toFixed(3)})`;
  }

  if (animalLayer) {
    const exitScale = 1 - portalOut * 0.08;
    const finalAlpha = animAlpha * (1 - portalOut * portalOut);
    const totalRotY = tiltY + animRotYExtra;
    const totalRotX = tiltX + animRotXExtra;
    animalLayer.style.opacity = finalAlpha.toFixed(3);
    animalLayer.style.transform = lowData
      ? `translate3d(${animTx.toFixed(1)}px, ${animTy.toFixed(1)}px, 0) rotate(${animRot.toFixed(2)}deg) scale(${(animScale * exitScale).toFixed(3)})`
      : `perspective(960px) translate3d(${animTx.toFixed(1)}px, ${animTy.toFixed(1)}px, 36px) rotateY(${totalRotY.toFixed(2)}deg) rotateX(${totalRotX.toFixed(2)}deg) rotateZ(${animRot.toFixed(2)}deg) scale(${(animScale * exitScale).toFixed(3)})`;
  }

  if (fgLight && !lowData) {
    fgLight.style.opacity = Math.max(0, Math.min(0.88, flashAlpha)).toFixed(3);
    fgLight.style.transform = `scale(${(0.95 + flashAlpha * 0.22).toFixed(3)})`;
  }
}

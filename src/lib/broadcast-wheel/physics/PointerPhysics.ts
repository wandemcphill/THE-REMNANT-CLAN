/**
 * Mechanical 12 o'clock flapper pointer physics.
 * Uses a damped spring oscillator so the pointer physically deflects on every
 * passing chrome divider peg and snaps back with authentic broadcast bounce.
 */
export class PointerPhysics {
  /** Current pointer deflection angle in radians (negative = deflected left by clockwise peg). */
  private deflection = 0;
  /** Angular velocity of the pointer in rad/s. */
  private velocity = 0;
  /** Visual glow pulse [0..1] triggered when a peg strikes the flapper. */
  private impactFlash = 0;

  // Mechanical spring tuning
  private readonly stiffness = 340;
  private readonly damping = 16;
  private readonly maxDeflection = -0.68; // ~39 degrees max kick

  /**
   * Called each time a chrome divider peg passes the 12 o'clock pointer.
   */
  public onPegHit(wheelAngularVelocity: number): void {
    // Normalize wheel speed (typical peak ~16-24 rad/s)
    const speedFactor = Math.min(1, Math.abs(wheelAngularVelocity) / 14);

    // Deflect flapper counter-clockwise (pushed by clockwise-moving peg)
    const targetKick = -(0.22 + 0.42 * speedFactor);
    if (this.deflection > targetKick) {
      this.deflection = Math.max(this.maxDeflection, targetKick);
    }

    // Add snap impulse for crisp flick-back
    const impulse = -(3.8 + 7.5 * speedFactor);
    this.velocity = Math.max(-18, Math.min(this.velocity, impulse));
    this.impactFlash = Math.min(1, 0.5 + 0.5 * speedFactor);
  }

  public step(dt: number, reducedMotion = false): void {
    const clampedDt = Math.max(0, Math.min(dt, 0.05));

    if (reducedMotion) {
      // Gentle damped settle in reduced-motion mode
      this.deflection *= Math.exp(-14 * clampedDt);
      this.velocity = 0;
      this.impactFlash = Math.max(0, this.impactFlash - clampedDt * 4.5);
      return;
    }

    // Sub-step spring integration for rock-solid stability
    const subSteps = 2;
    const h = clampedDt / subSteps;
    for (let i = 0; i < subSteps; i++) {
      const springForce = -this.stiffness * this.deflection;
      const dampingForce = -this.damping * this.velocity;
      const accel = springForce + dampingForce;

      this.velocity += accel * h;
      this.deflection += this.velocity * h;

      // Physical mechanical stop on the right side (prevent excessive over-swing)
      if (this.deflection > 0.14) {
        this.deflection = 0.14;
        this.velocity *= -0.35;
      } else if (this.deflection < this.maxDeflection) {
        this.deflection = this.maxDeflection;
        this.velocity *= -0.2;
      }
    }

    this.impactFlash = Math.max(0, this.impactFlash - clampedDt * 5.0);
  }

  public getDeflection(): number {
    return this.deflection;
  }

  public getImpactFlash(): number {
    return this.impactFlash;
  }

  public reset(): void {
    this.deflection = 0;
    this.velocity = 0;
    this.impactFlash = 0;
  }
}

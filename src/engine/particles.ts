// High-performance PixiJS v8 GPU additive particle pool (zero GC churn per frame).
import { Container, Graphics, Sprite, Texture } from 'pixi.js';

interface Particle {
  sp: Sprite;
  vx: number;
  vy: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  drag: number;
}

export class ParticlePool {
  readonly container = new Container();
  private pool: Particle[] = [];
  private active: Particle[] = [];
  private tex: Texture | null = null;

  init(renderer: { generateTexture: (target: Graphics) => Texture }) {
    // Crisp radial glow dot generated once on GPU
    const g = new Graphics();
    g.circle(16, 16, 16).fill({ color: 0xffffff, alpha: 0.15 });
    g.circle(16, 16, 10).fill({ color: 0xffffff, alpha: 0.45 });
    g.circle(16, 16, 4.5).fill({ color: 0xffffff, alpha: 1 });
    this.tex = renderer.generateTexture(g);
    g.destroy();

    for (let i = 0; i < 650; i++) {
      const sp = new Sprite(this.tex);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      sp.visible = false;
      this.container.addChild(sp);
      this.pool.push({ sp, vx: 0, vy: 0, age: 0, life: 1, startScale: 1, endScale: 0, drag: 0.96 });
    }
  }

  emit(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: number,
    life: number,
    startScale: number,
    endScale = 0.05,
    drag = 0.96,
  ) {
    const p = this.pool.pop();
    if (!p) return;
    p.sp.position.set(x, y);
    p.sp.tint = color;
    p.sp.alpha = 1;
    p.sp.scale.set(startScale);
    p.sp.visible = true;
    p.vx = vx;
    p.vy = vy;
    p.age = 0;
    p.life = life;
    p.startScale = startScale;
    p.endScale = endScale;
    p.drag = drag;
    this.active.push(p);
  }

  burst(x: number, y: number, count: number, speed: number, color: number, scale = 1.1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.emit(
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        i % 3 === 0 ? 0xffffff : color,
        0.35 + Math.random() * 0.45,
        scale * (0.6 + Math.random() * 0.8),
        0.04,
        0.93,
      );
    }
  }

  update(dt: number) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.age += dt;
      if (p.age >= p.life) {
        p.sp.visible = false;
        this.pool.push(p);
        this.active.splice(i, 1);
        continue;
      }
      const k = p.age / p.life;
      const damp = Math.pow(p.drag, dt * 60);
      p.vx *= damp;
      p.vy *= damp;
      p.sp.x += p.vx * dt;
      p.sp.y += p.vy * dt;
      p.sp.alpha = 1 - k * k;
      const sc = p.startScale + (p.endScale - p.startScale) * k;
      p.sp.scale.set(sc);
    }
  }
}

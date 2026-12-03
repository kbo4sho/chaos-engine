/* Ring slot layout is stable for direct typed-array uploads. Colors are packed
 * RGBA (red in the high byte); styles identify the existing Canvas effects. */
globalThis.ChaosParticles = (() => {
  const NORMAL = 0, DUST = 1, CONFETTI = 2, FLASH = 3, STRING = 4, TRAIL = 5;
  const palette = new Map();
  const colors = [];
  const rgba = [];

  function colorIndex(css = '#00ff41') {
    let index = palette.get(css);
    if (index !== undefined) return index;
    index = colors.length;
    palette.set(css, index);
    colors.push(css);
    let color = 0xffffffff;
    if (css[0] === '#') {
      const hex = css.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        color = 0;
        for (let i = 0; i < 4; i++) color = (color << 8) | (i < hex.length ? parseInt(hex[i], 16) * 17 : 255);
      } else if (hex.length === 6 || hex.length === 8) {
        color = parseInt(hex, 16);
        if (hex.length === 6) color = (color << 8) | 255;
      }
    }
    rgba.push(color >>> 0);
    return index;
  }

  class ParticlePool {
    constructor(capacity = 65536) {
      this.capacity = capacity;
      this.limit = capacity;
      this.length = 0;
      this.dropped = 0;
      this.x = new Float32Array(capacity);
      this.y = new Float32Array(capacity);
      this.vx = new Float32Array(capacity);
      this.vy = new Float32Array(capacity);
      this.life = new Float32Array(capacity);
      this.size = new Float32Array(capacity);
      this.spin = new Float32Array(capacity);
      this.alpha = new Float32Array(capacity);
      this.color = new Uint32Array(capacity);
      this.style = new Uint8Array(capacity);
      this.paletteIndex = new Uint32Array(capacity);
      this.fields = [this.x, this.y, this.vx, this.vy, this.life, this.size, this.spin, this.alpha,
        this.color, this.style, this.paletteIndex];
    }

    emit(x, y, vx, vy, life, css, size, style = NORMAL, spin = 0, alpha = 1) {
      if (this.length >= this.limit) {
        this.dropped++;
        return false;
      }
      const i = this.length++;
      const color = colorIndex(css);
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = vx;
      this.vy[i] = vy;
      this.life[i] = life;
      this.size[i] = size;
      this.spin[i] = style === CONFETTI && !spin ? Math.random() * Math.PI * 2 : spin;
      this.alpha[i] = alpha;
      this.color[i] = rgba[color];
      this.style[i] = style;
      this.paletteIndex[i] = color;
      return true;
    }

    remove(index) {
      if (index < 0 || index >= this.length) return;
      const last = --this.length;
      for (let field = 0; field < this.fields.length; field++) {
        const values = this.fields[field];
        values[index] = values[last];
      }
    }

    clear() {
      this.length = 0;
      this.dropped = 0;
    }

    update(dt) {
      const frames = dt * 60;
      const dustDragX = 0.96 ** frames, dustDragY = 0.95 ** frames;
      const confettiDrag = 0.99 ** frames, stringDrag = 0.98 ** frames;
      const trailFade = 0.92 ** frames;
      for (let i = this.length - 1; i >= 0; i--) {
        const life = this.life[i] - dt;
        const style = this.style[i];
        if (life <= 0 || (style === TRAIL && this.alpha[i] < 0.02)) {
          this.remove(i);
          continue;
        }
        this.life[i] = life;
        if (style === TRAIL) {
          this.alpha[i] *= trailFade;
          continue;
        }
        this.x[i] += this.vx[i] * frames;
        this.y[i] += this.vy[i] * frames;
        this.vy[i] += 0.1 * frames;
        if (style === DUST) {
          this.vx[i] *= dustDragX;
          this.vy[i] *= dustDragY;
          this.size[i] += 0.15 * frames;
        } else if (style === CONFETTI) {
          this.vx[i] *= confettiDrag;
          this.vy[i] += Math.sin(this.x[i] * 0.1) * 0.03 * frames;
          this.spin[i] += 0.15 * frames;
        } else if (style === STRING) {
          this.vx[i] *= stringDrag;
          this.spin[i] += 0.08 * frames;
        }
      }
    }
  }

  return { ParticlePool, colors, rgba, colorIndex, NORMAL, DUST, CONFETTI, FLASH, STRING, TRAIL };
})();

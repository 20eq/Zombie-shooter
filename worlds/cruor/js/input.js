// Pointer-lock mouse + keyboard input for the first-person world.
// Falls back to drag-to-look when pointer lock is unavailable.
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.mouseDown = false;
    this.pressPending = false;
    this.locked = false;
    this.sensitivity = 0.0022;
    this.dragging = false;
    this.onPause = null;
    this.onReload = null;
    this.onDash = null;
    this.onWeapon = null;
    this.onLockChange = null;

    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === 'p' || k === 'escape') this.onPause?.();
      if (k === 'r') this.onReload?.();
      if (k === ' ') { this.onDash?.(); e.preventDefault(); }
      if (k === '1') this.onWeapon?.('pistol');
      if (k === '2') this.onWeapon?.('shotgun');
      if (k === '3') this.onWeapon?.('rifle');
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      this.onLockChange?.(this.locked);
    });

    document.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.lookDX += e.movementX * this.sensitivity;
        this.lookDY += e.movementY * this.sensitivity;
      } else if (this.dragging) {
        this.lookDX += e.movementX * this.sensitivity;
        this.lookDY += e.movementY * this.sensitivity;
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.mouseDown = true;
        this.pressPending = true;
        this.dragging = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) { this.mouseDown = false; this.dragging = false; }
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Touch: drag anywhere to look, tap the fire button to shoot
    let touchId = null, lastX = 0, lastY = 0;
    this.canvas.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      touchId = t.identifier; lastX = t.clientX; lastY = t.clientY;
      e.preventDefault();
    }, { passive: false });
    this.canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === touchId) {
          this.lookDX += (t.clientX - lastX) * this.sensitivity * 1.4;
          this.lookDY += (t.clientY - lastY) * this.sensitivity * 1.4;
          lastX = t.clientX; lastY = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    this.canvas.addEventListener('touchend', () => { touchId = null; });

    const fireBtn = document.getElementById('fire-btn');
    if (fireBtn) {
      fireBtn.addEventListener('touchstart', (e) => {
        this.mouseDown = true; this.pressPending = true; e.preventDefault();
      }, { passive: false });
      fireBtn.addEventListener('touchend', () => { this.mouseDown = false; });
    }
  }

  requestLock() {
    try { this.canvas.requestPointerLock?.(); } catch { /* ignore */ }
  }

  get forward() {
    let v = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) v += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) v -= 1;
    return v;
  }

  get strafe() {
    let v = 0;
    if (this.keys.has('d') || this.keys.has('arrowright')) v += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) v -= 1;
    return v;
  }

  get sprint() { return this.keys.has('shift'); }
  get shooting() { return this.mouseDown; }

  consumeLook() {
    const out = { dx: this.lookDX, dy: this.lookDY };
    this.lookDX = 0;
    this.lookDY = 0;
    return out;
  }

  consumePress() {
    const v = this.pressPending;
    this.pressPending = false;
    return v;
  }

  releaseAll() {
    this.keys.clear();
    this.mouseDown = false;
    this.pressPending = false;
    this.dragging = false;
  }
}

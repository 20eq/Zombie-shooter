// Keyboard + mouse + touch input. Exposes a simple state object.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.mousePressed = false; // true for one frame after click
    this.touchMove = { x: 0, y: 0, active: false };
    this.touchAim = { x: 0, y: 0, active: false, shooting: false };
    this.touchFireHeld = false;
    this.touchFirePressed = false;
    this.isTouch = false;
    this.onPause = null;
    this.onReload = null;
    this.onDash = null;
    this.onWeapon = null;
    this.onTouchDetected = null;

    this.isTouch = this._guessTouch();
    this._bind();
    this._detectTouch();
  }

  /** Best-effort touch capability guess before any touch event arrives. */
  _guessTouch() {
    try {
      if (navigator.maxTouchPoints > 0) return true;
      if (window.matchMedia?.('(pointer: coarse)').matches) return true;
      if ('ontouchstart' in window) return true;
    } catch { /* ignore */ }
    return false;
  }

  /**
   * The touch sticks start hidden, so rely on a window-level listener to notice
   * the first touch anywhere on the page, not just on the hidden controls.
   */
  _detectTouch() {
    const onFirstTouch = () => {
      if (!this.isTouch) {
        this.isTouch = true;
        this.onTouchDetected?.();
      }
    };
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: false });
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') onFirstTouch();
    }, { passive: true });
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

    this.canvas.addEventListener('mousemove', (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - r.left;
      this.mouseY = e.clientY - r.top;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.mouseDown = true; this.mousePressed = true; }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this._bindTouch();
  }

  _bindStick(el, state) {
    if (!el) return;
    const knob = el.querySelector('.stick-knob');
    let id = null;
    const handle = (t) => {
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = (t.clientX - cx) / (rect.width / 2);
      let dy = (t.clientY - cy) / (rect.height / 2);
      const len = Math.hypot(dx, dy);
      if (len > 1) { dx /= len; dy /= len; }
      state.x = dx; state.y = dy; state.active = true;
      if (knob) knob.style.transform = `translate(calc(-50% + ${dx * 30}px), calc(-50% + ${dy * 30}px))`;
    };
    const reset = () => {
      id = null; state.x = 0; state.y = 0; state.active = false;
      if (state === this.touchAim) state.shooting = false;
      if (knob) knob.style.transform = 'translate(-50%, -50%)';
    };
    el.addEventListener('touchstart', (e) => {
      this.isTouch = true;
      id = e.changedTouches[0].identifier;
      handle(e.changedTouches[0]);
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) handle(t);
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) reset();
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }

  _bindTouch() {
    this._bindStick(document.getElementById('stick-move'), this.touchMove);
    const aimStick = document.getElementById('stick-aim');
    this._bindStick(aimStick, this.touchAim);

    // Aim stick pushed past ~30% also fires
    aimStick?.addEventListener('touchmove', () => {
      const m = Math.hypot(this.touchAim.x, this.touchAim.y);
      this.touchAim.shooting = m > 0.3;
      if (this.touchAim.shooting) this.touchFirePressed = true;
    });
    aimStick?.addEventListener('touchstart', () => {
      const m = Math.hypot(this.touchAim.x, this.touchAim.y);
      this.touchAim.shooting = m > 0.3;
    });
    aimStick?.addEventListener('touchend', () => { this.touchAim.shooting = false; });

    const fireBtn = document.getElementById('fire-btn');
    if (fireBtn) {
      fireBtn.addEventListener('touchstart', (e) => {
        this.isTouch = true;
        this.touchFireHeld = true;
        this.touchFirePressed = true;
        e.preventDefault();
      }, { passive: false });
      fireBtn.addEventListener('touchend', () => { this.touchFireHeld = false; });
      fireBtn.addEventListener('touchcancel', () => { this.touchFireHeld = false; });
      fireBtn.addEventListener('mousedown', () => { this.touchFireHeld = true; this.touchFirePressed = true; });
      fireBtn.addEventListener('mouseup', () => { this.touchFireHeld = false; });
    }
  }

  get moveVector() {
    let x = 0, y = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.touchMove.active) { x = this.touchMove.x; y = this.touchMove.y; }
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { x, y };
  }

  get sprinting() {
    return this.keys.has('shift');
  }

  get shooting() {
    return this.mouseDown || this.touchAim.shooting || this.touchFireHeld;
  }

  /** True for one frame after a press (mouse click or touch fire). */
  consumePress() {
    const v = this.mousePressed || this.touchFirePressed;
    this.mousePressed = false;
    this.touchFirePressed = false;
    return v;
  }
}

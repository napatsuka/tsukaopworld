export type Action = 'run' | 'jump' | 'enter' | 'use' | 'fire' | 'aim' | 'reload' | 'horn' | 'radio' | 'map' | 'back' | 'next' | 'prev' | 'w1' | 'w2' | 'w3' | 'w4' | 'w5' | 'w6' | 'w7' | 'w8' | 'w9' | 'w10' | 'wheel' | 'pause' | 'cam' | 'walk';
const KEYS: Record<string, Action> = { ShiftLeft: 'run', ShiftRight: 'run', Space: 'jump', KeyF: 'enter', Enter: 'enter', KeyE: 'use', KeyR: 'reload', KeyH: 'horn', KeyQ: 'radio', KeyM: 'map', KeyC: 'back', KeyV: 'cam', KeyZ: 'walk', Digit1: 'w1', Digit2: 'w2', Digit3: 'w3', Digit4: 'w4', Digit5: 'w5', Digit6: 'w6', Digit7: 'w7', Digit8: 'w8', Digit9: 'w9', Digit0: 'w10', Tab: 'wheel', KeyP: 'pause', Escape: 'pause' };
const PAD: [number, Action][] = [[0, 'jump'], [1, 'reload'], [2, 'use'], [3, 'enter'], [4, 'prev'], [5, 'next'], [10, 'horn'], [11, 'back'], [12, 'radio'], [8, 'map'], [9, 'pause']];

/** Merges keyboard, mouse, gamepad and touch into one set of actions. */
export class Input {
  moveX = 0; moveY = 0; gas = 0; lookX = 0; lookY = 0; lastLook = -99; touch = false; pad = false;
  tMoveX = 0; tMoveY = 0; tGas = 0;
  private keys = new Set<string>(); private held = new Set<Action>(); private down = new Set<Action>(); private src = new Map<string, Action>(); private padPrev = new Set<Action>(); private mx = 0; private my = 0;
  locked = false; onLockLost: () => void = () => {};
  constructor(private el: HTMLElement) {
    addEventListener('keydown', e => { if ((e.target as HTMLElement)?.tagName === 'INPUT') return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); const a = KEYS[e.code]; if (a) this.set(a, true, e.code); });
    addEventListener('keyup', e => { this.keys.delete(e.code); const a = KEYS[e.code]; if (a) this.set(a, false, e.code); });
    addEventListener('blur', () => { this.keys.clear(); this.held.clear(); this.src.clear(); });
    addEventListener('mousemove', e => { if (this.locked) { this.mx += e.movementX; this.my += e.movementY; } });
    el.addEventListener('mousedown', e => { if (this.touch) return; if (!this.locked) { this.lock(); return; } this.set(e.button === 2 ? 'aim' : e.button === 1 ? 'back' : 'fire', true, 'm' + e.button); });
    addEventListener('mouseup', e => { const a = this.src.get('m' + e.button); if (a) this.set(a, false, 'm' + e.button); });
    el.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { if (this.locked) this.down.add(e.deltaY > 0 ? 'next' : 'prev'); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === el; if (was && !this.locked) this.onLockLost(); });
  }
  lock() { if (this.touch) return; try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => {}); } catch { /* not available */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  set(a: Action, on: boolean, source = 'touch:' + a) { if (on) { if (!this.held.has(a)) this.down.add(a); this.held.add(a); this.src.set(source, a); } else { this.src.delete(source); if (![...this.src.values()].includes(a)) this.held.delete(a); } }
  /** Ends everything held by one kind of control. */
  letGo(prefix: string) { for (const [s, a] of [...this.src]) if (s.startsWith(prefix)) this.set(a, false, s); }
  is(a: Action) { return this.held.has(a); }
  hit(a: Action) { return this.down.has(a); }
  key(c: string) { return this.keys.has(c); }
  addLook(x: number, y: number) { this.mx += x; this.my += y; }
  poll(sens: number, dt: number, time: number) {
    const k = this.keys; let x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let gas = y, lx = this.mx * .0024 * sens, ly = this.my * .0024 * sens; this.mx = this.my = 0;
    const p = navigator.getGamepads?.().find(g => g && g.connected);
    if (p) { const dz = (v: number) => Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86, ax = p.axes.map(dz); if (ax.some(v => v) || p.buttons.some(b => b.pressed)) this.pad = true;
      x += ax[0] ?? 0; y -= ax[1] ?? 0; gas += (p.buttons[7]?.value ?? 0) - (p.buttons[6]?.value ?? 0); lx += (ax[2] ?? 0) * dt * 3 * sens; ly += (ax[3] ?? 0) * dt * 2.2 * sens;
      const now = new Set<Action>(); for (const [b, a] of PAD) if (p.buttons[b]?.pressed) now.add(a); if (p.buttons[7]?.pressed) now.add('fire'); if (p.buttons[6]?.pressed) now.add('aim'); if (p.buttons[10]?.pressed) now.add('run');
      for (const a of now) if (!this.padPrev.has(a)) this.set(a, true, 'pad:' + a); for (const a of this.padPrev) if (!now.has(a)) this.set(a, false, 'pad:' + a); this.padPrev = now; }
    x += this.tMoveX; y += this.tMoveY; gas += this.tGas; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    this.moveX = x; this.moveY = y; this.gas = Math.max(-1, Math.min(1, gas)); this.lookX = lx; this.lookY = ly; if (Math.abs(lx) + Math.abs(ly) > .002) this.lastLook = time;
  }
  endFrame() { this.down.clear(); }
}

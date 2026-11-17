/** Keep gameplay paused until the intended canvas actually owns pointer lock. */
export class PointerControls {
  constructor({ canvas, session, ui, document = globalThis.document, window = globalThis.window, now = () => performance.now() }) {
    this.canvas = canvas; this.session = session; this.ui = ui;
    this.document = document; this.now = now;
    this.pending = false; this.requestId = 0; this.lastUnlock = -Infinity;
    canvas.addEventListener('click', () => {
      if (session.state === 'play' && document.pointerLockElement !== canvas) void this.resume();
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) {
        if (this.pending && !document.hidden && session.state === 'paused') this._locked();
        else if (session.state !== 'play') document.exitPointerLock?.();
      } else {
        this.lastUnlock = now();
        if (session.state === 'play') this.pause('滑鼠已釋放。點擊繼續返回遊戲。');
      }
    });
    document.addEventListener('pointerlockerror', () => {
      if (this.pending && !this._promiseRequest) this._failed('未能鎖定滑鼠。請點擊繼續重試。');
    });
    window.addEventListener('blur', () => {
      if (session.state === 'play' || this.pending) this.pause('已暫停。返回視窗後，點擊繼續。');
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (session.state === 'play' || this.pending)) this.pause('已暫停。返回視窗後，點擊繼續。');
    });
  }

  pause(reason = '點擊繼續返回遊戲。') {
    if (!['play', 'paused'].includes(this.session.state)) return;
    this.pending = false; this.requestId++;
    this.session.setState('paused');
    this.ui.clickHint?.(false); this.ui.prompt?.(null); this.ui.pauseHint?.(reason);
    if (this.document.pointerLockElement === this.canvas) this.document.exitPointerLock?.();
  }

  _locked() {
    this.pending = false;
    this.session.setState('play');
    this.ui.clickHint?.(false);
    this.canvas.focus?.({ preventScroll: true });
  }

  _failed(reason) {
    this.pending = false;
    if (this.session.state === 'paused') {
      this.session.setState('paused');
      this.ui.pauseHint?.(reason);
    }
  }

  async resume({ fromEscape = false } = {}) {
    if (this.pending || this.document.hidden || !['play', 'paused'].includes(this.session.state)) return false;
    // Some browsers dispatch the same Esc after pointerlockchange. Never consume it twice.
    if (fromEscape && this.now() - this.lastUnlock < 200) return false;
    if (this.session.story.flag.ended) {
      // Let the ending timeline advance without enabling player input.
      this.session.setState('play');
      this.ui.clickHint?.(false); this.ui.prompt?.(null);
      return true;
    }
    if (this.document.pointerLockElement === this.canvas) { this._locked(); return true; }
    const id = ++this.requestId;
    this.pending = true; this.session.setState('paused');
    this.ui.pauseHint?.('正在鎖定滑鼠……');
    const request = async (raw) => {
      this._promiseRequest = true;
      const result = raw ? this.canvas.requestPointerLock({ unadjustedMovement: true }) : this.canvas.requestPointerLock();
      this._promiseRequest = Boolean(result?.then);
      await result;
    };
    try {
      if (typeof this.canvas.requestPointerLock !== 'function') throw new Error('Pointer lock unavailable');
      try { await request(true); }
      catch (error) {
        if (error?.name !== 'NotSupportedError' || id !== this.requestId) throw error;
        await request(false);
      }
      if (id !== this.requestId || this.document.hidden) {
        if (this.document.pointerLockElement === this.canvas) this.document.exitPointerLock?.();
        return false;
      }
      if (this.document.pointerLockElement === this.canvas) { this._locked(); return true; }
      return false; // Legacy APIs complete through pointerlockchange/error events.
    } catch {
      if (id === this.requestId) this._failed('未能鎖定滑鼠。請點擊繼續重試，或使用 Chrome／Edge。');
      return false;
    }
  }
}

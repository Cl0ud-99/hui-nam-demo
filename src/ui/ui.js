const $ = (s) => document.querySelector(s);

export class UI {
  constructor() {
    this.menu = $('#menu');
    this.hud = $('#hud');
    this.promptEl = $('#prompt');
    this.reticle = $('#reticle');
    this.objectiveEl = $('#objective');
    this.objText = $('#objtext');
    this.subtitleEl = $('#subtitle');
    this.roomEl = $('#roomname');
    this.fadeEl = $('#fade');
    this.bootEl = $('#boot');
    this.bootBar = $('#boot .bar i');
    this.paused = $('#paused');
    this.letterbox = $('#letterbox');
    this.pvTitle = $('#pvtitle');
    this.endcard = $('#endcard');
    this.perfEl = $('#perf');
    this.clickhint = $('#clickhint');
    this._paused = false;
    this._timers = {
      sub: { id: null, due: 0, remaining: 0, active: false, onExpire: null },
      room: { id: null, due: 0, remaining: 0, active: false, onExpire: null },
      obj: { id: null, due: 0, remaining: 0, active: false, onExpire: null },
    };
  }

  _armTimer(timer) {
    if (!timer.active) return;
    timer.due = Date.now() + timer.remaining;
    timer.id = setTimeout(() => {
      timer.id = null;
      timer.due = 0;
      timer.remaining = 0;
      timer.active = false;
      const onExpire = timer.onExpire;
      timer.onExpire = null;
      onExpire?.();
    }, timer.remaining);
  }

  _scheduleTimer(name, ms, onExpire) {
    const timer = this._timers[name];
    if (timer.id !== null) clearTimeout(timer.id);
    timer.id = null;
    timer.remaining = Math.max(0, Number(ms) || 0);
    timer.onExpire = onExpire;
    timer.active = true;
    if (!this._paused) this._armTimer(timer);
  }

  _cancelTimer(name) {
    const timer = this._timers[name];
    if (timer.id !== null) clearTimeout(timer.id);
    timer.id = null;
    timer.due = 0;
    timer.remaining = 0;
    timer.active = false;
    timer.onExpire = null;
  }

  _pauseTimer(timer) {
    if (!timer.active) return;
    if (timer.id !== null) {
      clearTimeout(timer.id);
      timer.id = null;
      timer.remaining = Math.max(0, timer.due - Date.now());
      timer.due = 0;
    }
  }

  _resumeTimer(timer) {
    if (!timer.active) return;
    if (timer.remaining <= 0) {
      const onExpire = timer.onExpire;
      timer.remaining = 0;
      timer.active = false;
      timer.onExpire = null;
      onExpire?.();
      return;
    }
    this._armTimer(timer);
  }

  setPaused(v) {
    const paused = Boolean(v);
    if (paused === this._paused) {
      this.pausedOn(paused);
      return;
    }
    this._paused = paused;
    for (const timer of Object.values(this._timers)) {
      if (paused) this._pauseTimer(timer);
      else this._resumeTimer(timer);
    }
    this.pausedOn(paused);
  }

  boot(p) { if (this.bootBar) this.bootBar.style.width = `${Math.round(p * 100)}%`; }
  bootDone() { this.bootEl.classList.add('hide'); setTimeout(() => this.bootEl.style.display = 'none', 1200); }

  menuShow(v) {
    this.menu.classList.toggle('hide', !v);
    if (v) { this.hud.classList.remove('on'); this.endcard.classList.remove('on'); }
  }

  hudOn(v) { this.hud.classList.toggle('on', v); }

  prompt(text) {
    if (!text) { this.promptEl.classList.remove('on'); this.reticle.classList.remove('hot'); return; }
    this.promptEl.innerHTML = `<span class="key">E</span>${text}`;
    this.promptEl.classList.add('on');
    this.reticle.classList.add('hot');
  }

  objective(text, hold = 0) {
    if (!text) {
      this._cancelTimer('obj');
      this.objectiveEl.classList.remove('on');
      return;
    }
    this.objText.textContent = text;
    this.objectiveEl.classList.add('on');
    this._cancelTimer('obj');
    if (hold > 0) {
      this._scheduleTimer('obj', hold, () => this.objectiveEl.classList.remove('on'));
    }
  }

  subtitle(text, ms = 4200) {
    this.subtitleEl.textContent = text;
    this.subtitleEl.classList.add('on');
    this._scheduleTimer('sub', ms, () => this.subtitleEl.classList.remove('on'));
  }

  room(name) {
    this.roomEl.textContent = name;
    this.roomEl.classList.add('on');
    this._scheduleTimer('room', 4200, () => this.roomEl.classList.remove('on'));
  }

  fade(to, ms = 800) {
    return new Promise((res) => {
      this.fadeEl.style.transition = `opacity ${ms}ms ease`;
      this.fadeEl.style.opacity = String(to);
      setTimeout(res, ms);
    });
  }

  fadeInstant(v) { this.fadeEl.style.transition = 'none'; this.fadeEl.style.opacity = String(v); }

  letterboxOn(v) { this.letterbox.classList.toggle('on', v); }

  pvTitleShow(zh, en) {
    if (!zh) { this.pvTitle.classList.remove('on'); return; }
    this.pvTitle.querySelector('.zh').textContent = zh;
    this.pvTitle.querySelector('.en').textContent = en || '';
    this.pvTitle.classList.add('on');
  }

  endcardOn(v) { this.endcard.classList.toggle('on', v); }
  pausedOn(v) { this.paused.classList.toggle('on', v); }
  clickHint(v) { this.clickhint.classList.toggle('on', v); }
  perfOn(v) { this.perfEl.classList.toggle('on', v); }
  perf(text) { this.perfEl.textContent = text; }
}

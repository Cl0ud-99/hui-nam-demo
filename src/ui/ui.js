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
    this.pauseHintEl = $('#pausehint');
    this._promptText = null;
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

  bindSettings(settings) {
    this._settingsCleanup?.();
    const dialog = $('#settings');
    const controls = [...(dialog?.querySelectorAll?.('[data-setting]') || [])];
    const outputs = [...(dialog?.querySelectorAll?.('[data-setting-output]') || [])];
    const listeners = [];
    const listen = (element, type, handler, options) => {
      element?.addEventListener?.(type, handler, options);
      listeners.push(() => element?.removeEventListener?.(type, handler, options));
    };
    const sync = (value) => {
      for (const control of controls) {
        const key = control.dataset.setting;
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue;
        if (control.type === 'checkbox') control.checked = value[key];
        else control.value = String(value[key]);
        if (key === 'volume') control.setAttribute?.('aria-valuetext', Math.round(value.volume * 100) + '%');
        if (key === 'sensitivity') control.setAttribute?.('aria-valuetext', value.sensitivity.toFixed(2) + ' 倍');
      }
      for (const output of outputs) {
        if (output.dataset.settingOutput === 'volume') output.textContent = Math.round(value.volume * 100) + '%';
        if (output.dataset.settingOutput === 'sensitivity') output.textContent = value.sensitivity.toFixed(2) + '×';
      }
      document.documentElement?.style?.setProperty?.('--subtitlesize', String(value.subtitleScale));
      document.documentElement?.classList?.toggle('reduce-motion', value.reduceMotion);
      this.subtitleEl.hidden = !value.subtitles;
      const mode = $('#modelabel');
      if (mode) mode.textContent = value.gentle ? '溫和' : '普通';
    };
    for (const control of controls) {
      const update = () => {
        const key = control.dataset.setting;
        if (!Object.prototype.hasOwnProperty.call(settings.value, key)) return;
        const value = control.type === 'checkbox' ? control.checked : Number(control.value);
        settings.update({ [key]: value });
        sync(settings.value);
      };
      listen(control, 'input', update);
      listen(control, 'change', update);
    }
    const restoreFocus = () => {
      const trigger = this._settingsTrigger;
      this._settingsTrigger = null;
      if (trigger?.isConnected !== false) trigger?.focus?.({ preventScroll: true });
    };
    const open = (trigger, help = false) => {
      if (!dialog || dialog.open || typeof dialog.showModal !== 'function') return;
      this._settingsTrigger = trigger;
      this.onSettingsOpen?.();
      dialog.showModal();
      const scroll = dialog.querySelector('.settings-scroll');
      if (scroll) scroll.scrollTop = 0;
      if (help) {
        const section = dialog.querySelector('#settings-controls');
        section?.focus?.({ preventScroll: true });
        section?.scrollIntoView?.({ block: 'start' });
      }
    };
    for (const button of document.querySelectorAll?.('[data-act="settings"], [data-act="help"]') || []) {
      if (!['settings', 'help'].includes(button.dataset.act)) continue;
      listen(button, 'click', (event) => {
        event.stopImmediatePropagation?.();
        open(button, button.dataset.act === 'help');
      }, true);
    }
    // Keep native keyboard defaults (Tab, arrows, Escape), isolated from game hotkeys.
    listen(dialog, 'keydown', (event) => {
      event.stopPropagation();
      if (event.key !== 'Tab') return;
      const focusable = [...dialog.querySelectorAll('button,input,select,textarea,[tabindex]')]
        .filter((el) => !el.disabled && !el.hidden && el.tabIndex >= 0 && el.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    }, true);
    listen(dialog, 'keyup', (event) => event.stopPropagation(), true);
    listen(dialog, 'close', restoreFocus);
    const unsubscribe = settings.subscribe(sync);
    sync(settings.value);
    this._settingsCleanup = () => {
      unsubscribe();
      for (const remove of listeners) remove();
      this._settingsCleanup = null;
    };
    return this._settingsCleanup;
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
    this.menu.inert = !v;
    if (v) { this.hud.classList.remove('on'); this.endcard.classList.remove('on'); }
  }

  hudOn(v) { this.hud.classList.toggle('on', v); }

  prompt(text) {
    if (!text) { this._promptText = null; this.promptEl.classList.remove('on'); this.reticle.classList.remove('hot'); return; }
    const message = String(text);
    if (message !== this._promptText) {
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = 'E';
      this.promptEl.textContent = message;
      this.promptEl.prepend(key);
      this._promptText = message;
    }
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
  pauseHint(text) { if (this.pauseHintEl) this.pauseHintEl.textContent = text ? String(text) : ''; }
  pausedOn(v) { this.paused.classList.toggle('on', v); this.paused.inert = !v; }
  clickHint(v) { this.clickhint.classList.toggle('on', v); }
  perfOn(v) { this.perfEl.classList.toggle('on', v); }
  perf(text) { this.perfEl.textContent = text; }
}

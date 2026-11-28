// ---------------------------------------------------------------------------
// hud.js — every piece of DOM the player reads: crystal count, selected block,
// crumble countdown, void warning, and the title / pause / end screens.
// One job: turn game state into screen state; it never touches the world.
// ---------------------------------------------------------------------------

import { blockName, blockColorHex } from './blocks.js';

export class Hud {
  constructor() {
    this.el = {
      hud: document.getElementById('hud'),
      crystalCount: document.getElementById('crystal-count'),
      selName: document.getElementById('sel-name'),
      selSwatch: document.getElementById('sel-swatch'),
      crumbleFill: document.getElementById('crumble-fill'),
      crumbleSecs: document.getElementById('crumble-secs'),
      voidWarning: document.getElementById('void-warning'),
      title: document.getElementById('title'),
      titleSeed: document.getElementById('title-seed'),
      over: document.getElementById('over'),
      overTitle: document.getElementById('over-title'),
      overSub: document.getElementById('over-sub'),
      overStats: document.getElementById('over-stats'),
      pause: document.getElementById('pause'),
      flash: document.getElementById('flash'),
      toast: document.getElementById('toast'),
    };
    this.flashTimer = 0;
    this.toastTimer = 0;
    this.warnOn = false;
    this.lastPercent = -1;
  }

  setSelected(id) {
    this.el.selName.textContent = blockName(id);
    const hex = blockColorHex(id).toString(16).padStart(6, '0');
    this.el.selSwatch.style.background = '#' + hex;
  }

  setCrystals(n, total) {
    this.el.crystalCount.textContent = n + ' / ' + total;
  }

  setCountdown(fraction) {
    const clamped = Math.max(0, Math.min(1, fraction));
    const percent = Math.round(clamped * 100);
    if (percent !== this.lastPercent) {
      this.el.crumbleFill.style.width = percent + '%';
      this.lastPercent = percent;
    }
    this.el.crumbleFill.classList.toggle('hot', clamped < 0.28);
  }

  setCountdownSeconds(seconds) {
    this.el.crumbleSecs.textContent = Math.max(0, seconds).toFixed(1) + 's';
  }

  setVoidWarning(on) {
    if (on === this.warnOn) return;
    this.warnOn = on;
    this.el.voidWarning.classList.toggle('on', on);
  }

  flashCrumble() {
    this.el.flash.classList.add('on');
    this.el.toast.classList.add('on');
    this.flashTimer = 0.35;
    this.toastTimer = 0.9;
  }

  // Timers for the transient effects; called every frame.
  update(dt) {
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.el.flash.classList.remove('on');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.el.toast.classList.remove('on');
    }
  }

  showTitle(seed) {
    this.el.title.classList.remove('hidden');
    this.el.over.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.el.titleSeed.textContent = seed === undefined ? '' : 'WORLD SEED ' + seed;
    this.setVoidWarning(false);
  }

  showPlay() {
    this.el.title.classList.add('hidden');
    this.el.over.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
    this.setVoidWarning(false);
  }

  showPause(on) {
    this.el.pause.classList.toggle('hidden', !on);
  }

  showEnd(result) {
    this.el.hud.classList.add('hidden');
    this.el.pause.classList.add('hidden');
    this.el.over.classList.remove('hidden');
    this.el.overTitle.classList.toggle('won', result.won);
    this.el.overTitle.classList.toggle('lost', !result.won);
    this.el.overTitle.textContent = result.won ? 'THE ISLES HOLD' : 'YOU FELL';
    this.el.overSub.textContent = result.won
      ? 'Every glow crystal is yours and there is still ground under your feet.'
      : 'The void took you. The isles kept crumbling without you.';

    const rows = [
      ['SCORE', String(result.score)],
      ['CRYSTALS', result.crystals + ' / ' + result.total],
      ['TIME ALIVE', result.seconds.toFixed(1) + 's'],
      ['BLOCKS MINED', String(result.mined)],
      ['BLOCKS PLACED', String(result.placed)],
      ['FINAL ISLAND SIZE', result.islandSize + ' blocks (' + result.percent + '%)'],
    ];
    this.el.overStats.innerHTML = rows
      .map(([k, v]) => '<span class="k">' + k + '</span><span class="v">' + v + '</span>')
      .join('');
  }
}

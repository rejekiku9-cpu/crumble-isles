// The 2D canvas overlay: title screen, HUD (crystals, crumble meter, hotbar,
// void warning), the field guide and the game-over card.

import { BLOCK_DEFS, HOTBAR } from './blocks.js';

const FONT = 'ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1;
    this.height = 1;
    this.scale = 1;
    this.startButton = { x: 0, y: 0, w: 0, h: 0 };
    this.restartButton = { x: 0, y: 0, w: 0, h: 0 };
    this.message = '';
    this.messageUntil = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.scale = Math.max(0.66, Math.min(1.5, Math.min(this.width / 1280, this.height / 800)));
  }

  notify(text) {
    this.message = text;
    this.messageUntil = performance.now() + 1600;
  }

  hitStart(x, y) {
    const b = this.startButton;
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  hitRestart(x, y) {
    const b = this.restartButton;
    return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
  }

  draw(state) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (state.mode === 'title') {
      this.drawTitle(state);
    } else {
      this.drawHud(state);
      if (state.mode === 'over') this.drawEnd(state, false);
      else if (state.mode === 'won') this.drawEnd(state, true);
      else if (!state.locked) this.drawPaused();
    }
    this.drawMessage(state.time);
  }

  drawHud(state) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const s = this.scale;
    const t = state.time;

    this.drawVignette(state.nearVoid && state.mode === 'play', t, false);
    this.drawCrosshair(state);

    // ---- crystals, top left ----
    const crystalCount = state.crystals;
    const total = state.total;
    ctx.save();
    ctx.translate(26 * s, 26 * s);
    this.diamond(ctx, 12 * s, 14 * s, 10 * s, '#8ff2e0', '#2b6b6b');
    ctx.fillStyle = '#eafcff';
    ctx.font = `700 ${28 * s}px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${crystalCount}`, 32 * s, 14 * s);
    ctx.fillStyle = 'rgba(190, 230, 236, 0.65)';
    ctx.font = `600 ${12 * s}px ${FONT}`;
    ctx.fillText(`/ ${total}  LUMEN CRYSTALS`, 32 * s + ctx.measureText(`${crystalCount}`).width + 34 * s, 15 * s);
    ctx.restore();

    // ---- crumble meter, top centre ----
    const barW = 330 * s;
    const barH = 30 * s;
    const barX = W / 2 - barW / 2;
    const barY = 16 * s;
    const fraction = Math.max(0, Math.min(1, state.timer / state.cycle));
    ctx.save();
    this.panel(ctx, barX, barY, barW, barH, 10 * s, 'rgba(8, 14, 20, 0.66)', 'rgba(120, 170, 190, 0.35)');
    ctx.beginPath();
    ctx.rect(barX + 2, barY + 2, (barW - 4) * fraction, barH - 4);
    ctx.clip();
    const fill = state.warning ? 'rgba(255, 107, 74, 0.55)' : 'rgba(111, 224, 200, 0.45)';
    ctx.fillStyle = fill;
    ctx.fillRect(barX + 2, barY + 2, barW - 4, barH - 4);
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${13 * s}px ${FONT}`;
    if (state.warning) {
      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(t * 8));
      ctx.fillStyle = `rgba(255, 168, 148, ${pulse})`;
      ctx.fillText('THE RIM IS LETTING GO', W / 2, barY + barH / 2);
    } else {
      ctx.fillStyle = 'rgba(214, 246, 240, 0.92)';
      ctx.fillText(`RIM FALLS IN ${state.timer.toFixed(1)}s`, W / 2, barY + barH / 2);
    }
    ctx.restore();

    // ---- island facts, top right ----
    const minutes = Math.floor(state.playTime / 60);
    const seconds = Math.floor(state.playTime % 60);
    const clock = `${minutes}:${String(seconds).padStart(2, '0')}`;
    ctx.save();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${12 * s}px ${FONT}`;
    ctx.fillStyle = 'rgba(190, 228, 236, 0.6)';
    ctx.fillText('ISLAND', W - 26 * s, 20 * s);
    ctx.fillText('TIME', W - 26 * s, 52 * s);
    ctx.font = `700 ${17 * s}px ${FONT}`;
    ctx.fillStyle = 'rgba(240, 252, 255, 0.92)';
    ctx.fillText(`${state.islandBlocks} blocks`, W - 26 * s, 34 * s);
    ctx.fillText(clock, W - 26 * s, 66 * s);
    ctx.restore();

    // ---- hotbar ----
    this.drawHotbar(state);

    // ---- field guide ----
    if (state.bookOpen) this.drawFieldGuide(state);

    // ---- void edge warning ----
    if (state.nearVoid && state.mode === 'play') {
      const pulse = 0.5 + 0.5 * Math.abs(Math.sin(t * 5));
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `800 ${15 * s}px ${FONT}`;
      ctx.fillStyle = `rgba(255, 126, 96, ${0.6 + 0.4 * pulse})`;
      ctx.fillText('EDGE OF THE VOID — STEP BACK', W / 2, H - 148 * s);
      ctx.restore();
    }
  }

  drawHotbar(state) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const s = this.scale;
    const slot = 64 * s;
    const gap = 10 * s;
    const count = HOTBAR.length;
    const totalW = count * slot + (count - 1) * gap;
    const startX = W / 2 - totalW / 2;
    const y = H - slot - 26 * s;

    ctx.save();
    for (let i = 0; i < count; i++) {
      const item = HOTBAR[i];
      const x = startX + i * (slot + gap);
      const selected = state.selected === item.id;
      const def = BLOCK_DEFS[item.id];

      this.panel(
        ctx, x, y, slot, slot, 8 * s,
        selected ? 'rgba(28, 52, 58, 0.9)' : 'rgba(8, 14, 20, 0.62)',
        selected ? 'rgba(143, 242, 224, 0.95)' : 'rgba(120, 170, 190, 0.3)'
      );

      // block swatch
      ctx.fillStyle = item.swatch;
      ctx.fillRect(x + 12 * s, y + 12 * s, slot - 24 * s, slot - 34 * s);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 12 * s, y + 12 * s, slot - 24 * s, slot - 34 * s);

      // quantity
      ctx.fillStyle = '#f2fbff';
      ctx.font = `700 ${14 * s}px ${FONT}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${state.inventory[item.id] || 0}`, x + slot - 9 * s, y + slot - 7 * s);

      // key hint
      ctx.fillStyle = selected ? 'rgba(190, 255, 240, 0.9)' : 'rgba(170, 205, 215, 0.55)';
      ctx.font = `700 ${11 * s}px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(item.key, x + 8 * s, y + 6 * s);
    }

    // selected block label
    const def = BLOCK_DEFS[state.selected];
    if (def) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = `700 ${13 * s}px ${FONT}`;
      ctx.fillStyle = 'rgba(223, 251, 249, 0.9)';
      ctx.fillText(def.name.toUpperCase(), W / 2, y - 10 * s);
      ctx.font = `400 ${11 * s}px ${FONT}`;
      ctx.fillStyle = 'rgba(178, 216, 218, 0.55)';
      ctx.fillText('1-5 select · E field guide · M mute', W / 2, y + slot + 20 * s);
    }
    ctx.restore();
  }

  drawTitle(state) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const s = this.scale;

    const shade = ctx.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(6, 12, 18, 0.86)');
    shade.addColorStop(0.55, 'rgba(6, 12, 18, 0.55)');
    shade.addColorStop(1, 'rgba(4, 8, 14, 0.8)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);

    const cx = W / 2;
    const top = H * 0.14;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(143, 242, 224, 0.82)';
    ctx.font = `700 ${12 * s}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${5 * s}px`;
    ctx.fillText('A VOXEL SANDBOX WITH A DISAPPEARING FLOOR', cx, top);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    ctx.fillStyle = '#f4fbff';
    ctx.font = `800 ${92 * s}px ${SERIF}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${6 * s}px`;
    ctx.fillText('CRUMBLE', cx, top + 86 * s);
    ctx.fillStyle = '#8ff2e0';
    ctx.fillText('ISLES', cx, top + 172 * s);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    ctx.fillStyle = 'rgba(214, 238, 242, 0.78)';
    ctx.font = `400 ${15 * s}px ${FONT}`;
    ctx.fillText('The rim of your island falls into the void every 12 seconds.', cx, top + 216 * s);
    ctx.fillText('Bridge to the six islets and bring back all 14 lumen crystals.', cx, top + 240 * s);

    const controls = [
      ['WASD', 'move'], ['SHIFT', 'sprint'], ['SPACE', 'jump'],
      ['MOUSE', 'look'], ['LMB', 'mine'], ['RMB', 'build'],
      ['1-5', 'select'], ['E', 'guide'],
    ];
    ctx.font = `600 ${11 * s}px ${FONT}`;
    const chipW = 78 * s;
    const chipH = 26 * s;
    const perRow = 4;
    const totalChips = controls.length;
    const gridW = perRow * chipW + (perRow - 1) * 8 * s;
    const gridX = cx - gridW / 2;
    const gridY = top + 272 * s;
    controls.forEach((pair, i) => {
      const col = i % perRow;
      const row = Math.floor(i / perRow);
      const x = gridX + col * (chipW + 8 * s);
      const y = gridY + row * (chipH + 8 * s);
      this.panel(ctx, x, y, chipW, chipH, 6 * s, 'rgba(12, 24, 30, 0.6)', 'rgba(110, 160, 175, 0.3)');
      ctx.textAlign = 'left';
      ctx.fillStyle = '#9df7e6';
      ctx.font = `700 ${10 * s}px ${FONT}`;
      ctx.fillText(pair[0], x + 8 * s, y + 9 * s);
      ctx.fillStyle = 'rgba(210, 234, 238, 0.7)';
      ctx.font = `400 ${10 * s}px ${FONT}`;
      ctx.fillText(pair[1], x + 8 * s, y + 17 * s);
      ctx.textAlign = 'center';
    });

    const bw = 300 * s;
    const bh = 58 * s;
    const bx = cx - bw / 2;
    const by = gridY + 2 * (chipH + 8 * s) + 26 * s;
    this.startButton = { x: bx, y: by, w: bw, h: bh };
    this.panel(ctx, bx, by, bw, bh, 9 * s, 'rgba(46, 148, 132, 0.92)', 'rgba(180, 255, 243, 0.9)');
    ctx.fillStyle = '#03211f';
    ctx.font = `800 ${18 * s}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${2 * s}px`;
    ctx.fillText('START THE DESCENT', cx, by + bh / 2);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    ctx.fillStyle = 'rgba(170, 205, 210, 0.5)';
    ctx.font = `400 ${11 * s}px ${FONT}`;
    ctx.fillText(`seed “${state.seed}” · click the button or press ENTER`, cx, by + bh + 24 * s);
    ctx.restore();
  }

  drawEnd(state, won) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const s = this.scale;

    ctx.fillStyle = won ? 'rgba(6, 24, 24, 0.72)' : 'rgba(6, 8, 14, 0.76)';
    ctx.fillRect(0, 0, W, H);

    const w = 480 * s;
    const h = 330 * s;
    const x = W / 2 - w / 2;
    const y = H / 2 - h / 2;
    this.panel(ctx, x, y, w, h, 12 * s, 'rgba(10, 20, 26, 0.92)', won ? 'rgba(143, 242, 224, 0.6)' : 'rgba(255, 120, 96, 0.45)');

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = won ? '#8ff2e0' : '#ff8a70';
    ctx.font = `800 ${30 * s}px ${SERIF}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${3 * s}px`;
    ctx.fillText(won ? 'EVERY CRYSTAL GATHERED' : 'YOU FELL INTO THE VOID', W / 2, y + 58 * s);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    ctx.fillStyle = 'rgba(200, 232, 236, 0.6)';
    ctx.font = `400 ${12 * s}px ${FONT}`;
    ctx.fillText(won ? 'The isles hold their light again.' : 'The isles keep what falls.', W / 2, y + 84 * s);

    const rows = [
      ['CRYSTALS', `${state.crystals} / ${state.total}`],
      ['TIME ALIVE', this.formatTime(state.playTime)],
      ['ISLAND LEFT', `${state.islandBlocks} blocks`],
      ['SCORE', `${state.score}`],
    ];
    rows.forEach((row, i) => {
      const ry = y + 122 * s + i * 34 * s;
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(160, 200, 208, 0.62)';
      ctx.font = `600 ${12 * s}px ${FONT}`;
      ctx.fillText(row[0], x + 48 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#edfcff';
      ctx.font = `700 ${17 * s}px ${FONT}`;
      ctx.fillText(row[1], x + w - 48 * s, ry);
    });

    const bw = 280 * s;
    const bh = 46 * s;
    const bx = W / 2 - bw / 2;
    const by = y + h - 78 * s;
    this.restartButton = { x: bx, y: by, w: bw, h: bh };
    this.panel(ctx, bx, by, bw, bh, 8 * s, 'rgba(32, 74, 78, 0.95)', 'rgba(143, 242, 224, 0.55)');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d8fff8';
    ctx.font = `700 ${14 * s}px ${FONT}`;
    ctx.fillText('PRESS ENTER TO REBUILD', W / 2, by + bh / 2);
    ctx.restore();
  }

  drawPaused() {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const s = this.scale;
    ctx.fillStyle = 'rgba(4, 8, 12, 0.45)';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e9fbff';
    ctx.font = `800 ${24 * s}px ${FONT}`;
    ctx.fillText('CLICK TO LOOK AROUND', W / 2, H / 2 - 8 * s);
    ctx.fillStyle = 'rgba(180, 214, 218, 0.6)';
    ctx.font = `400 ${12 * s}px ${FONT}`;
    ctx.fillText('ESC releases the mouse · the rim keeps falling either way', W / 2, H / 2 + 22 * s);
    ctx.restore();
  }

  drawFieldGuide(state) {
    const ctx = this.ctx;
    const W = this.width;
    const s = this.scale;
    const w = 300 * s;
    const rowH = 46 * s;
    const h = 74 * s + HOTBAR.length * rowH + 96 * s;
    const x = W - w - 24 * s;
    const y = 104 * s;

    this.panel(ctx, x, y, w, h, 10 * s, 'rgba(8, 16, 22, 0.88)', 'rgba(110, 170, 175, 0.4)');
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8ff2e0';
    ctx.font = `700 ${12 * s}px ${FONT}`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${3 * s}px`;
    ctx.fillText('FIELD GUIDE', x + 20 * s, y + 26 * s);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

    HOTBAR.forEach((item, i) => {
      const def = BLOCK_DEFS[item.id];
      const ry = y + 54 * s + i * rowH;
      ctx.fillStyle = item.swatch;
      ctx.fillRect(x + 20 * s, ry, 22 * s, 22 * s);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 20 * s, ry, 22 * s, 22 * s);
      ctx.fillStyle = '#e8fbff';
      ctx.font = `700 ${13 * s}px ${FONT}`;
      ctx.fillText(`${def.name}  ×${state.inventory[item.id] || 0}`, x + 52 * s, ry + 7 * s);
      ctx.fillStyle = 'rgba(168, 204, 210, 0.62)';
      ctx.font = `400 ${11 * s}px ${FONT}`;
      ctx.fillText(item.hint, x + 52 * s, ry + 21 * s);
    });

    const ty = y + 54 * s + HOTBAR.length * rowH + 12 * s;
    ctx.fillStyle = 'rgba(255, 150, 120, 0.9)';
    ctx.font = `700 ${11 * s}px ${FONT}`;
    ctx.fillText('THE TWIST', x + 20 * s, ty);
    ctx.fillStyle = 'rgba(190, 220, 224, 0.72)';
    ctx.font = `400 ${11 * s}px ${FONT}`;
    this.wrapText(ctx, 'Anything with void under it and void beside it drops on the next crumble. Thin bridges are borrowed time.', x + 20 * s, ty + 18 * s, w - 40 * s, 15 * s);
    ctx.restore();
  }

  drawCrosshair(state) {
    if (state.mode !== 'play') return;
    const ctx = this.ctx;
    const cx = this.width / 2;
    const cy = this.height / 2;
    const s = this.scale;
    ctx.save();
    ctx.strokeStyle = 'rgba(6, 14, 16, 0.55)';
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 8 * s, cy); ctx.lineTo(cx - 3 * s, cy);
    ctx.moveTo(cx + 3 * s, cy); ctx.lineTo(cx + 8 * s, cy);
    ctx.moveTo(cx, cy - 8 * s); ctx.lineTo(cx, cy - 3 * s);
    ctx.moveTo(cx, cy + 3 * s); ctx.lineTo(cx, cy + 8 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(235, 255, 253, 0.9)';
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
    ctx.restore();
  }

  drawVignette(strong, time, red) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const pulse = 0.55 + 0.45 * Math.abs(Math.sin(time * 4));
    if (!strong && !red) return;
    const gradient = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.68);
    gradient.addColorStop(0, 'rgba(255, 60, 30, 0)');
    gradient.addColorStop(1, `rgba(190, 34, 18, ${0.34 * pulse})`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
  }

  drawMessage(time) {
    if (!this.message || performance.now() > this.messageUntil) return;
    const ctx = this.ctx;
    const s = this.scale;
    const left = (this.messageUntil - performance.now()) / 1600;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, left * 2));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${15 * s}px ${FONT}`;
    ctx.fillStyle = 'rgba(255, 200, 150, 0.95)';
    ctx.fillText(this.message, this.width / 2, this.height / 2 - 60 * s);
    ctx.restore();
  }

  panel(ctx, x, y, w, h, radius, fill, stroke) {
    this.roundRect(ctx, x, y, w, h, radius);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  diamond(ctx, cx, cy, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx + r * 0.78, cy);
    ctx.lineTo(cx, cy + r);
    ctx.lineTo(cx - r * 0.78, cy);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    let cursor = y;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, cursor);
        line = word;
        cursor += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cursor);
  }

  formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }
}

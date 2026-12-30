import { CMP_PRESETS } from '../data/tours.js';
import { clamp } from '../core/math.js';

export function createCompareModal({ $, getSelected }) {
  let cmpId = 'giants';
  let cmpExtra = null;

  function pickCmpPreset(e) {
    if (!e) return 'giants';
    if (e.cat === 'Galaxies & Clusters') return 'galaxies';
    if (e.cat === 'Stars' || e.name === 'Sun') return 'stars';
    if (e.radius >= 2e7) return 'giants';
    return 'rocky';
  }

  function closeCompare() {
    $('compare').style.display = 'none';
  }

  function drawCompare() {
    const preset = CMP_PRESETS.find(p => p.id === cmpId) || CMP_PRESETS[1];
    const tabs = $('cmpTabs');
    tabs.innerHTML = '';
    CMP_PRESETS.forEach(p => {
      const b = document.createElement('button');
      b.textContent = p.label;
      if (p.id === cmpId) b.className = 'on';
      b.onclick = () => { cmpId = p.id; cmpExtra = null; drawCompare(); };
      tabs.appendChild(b);
    });
    const close = document.createElement('button');
    close.textContent = '×';
    close.onclick = closeCompare;
    tabs.appendChild(close);

    const list = preset.items.map(([n, r, c, k]) => ({ n, r, c, k }));
    if (cmpExtra && !list.some(x => x.n.toLowerCase() === cmpExtra.n.toLowerCase())) {
      list.push(cmpExtra);
      list.sort((a, b) => a.r - b.r);
    }

    const canvas = $('cmpCanvas');
    const dprC = Math.min(devicePixelRatio || 1, 2);
    const W = canvas.clientWidth || 860;
    const H = canvas.clientHeight || 340;
    canvas.width = Math.round(W * dprC);
    canvas.height = Math.round(H * dprC);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dprC, 0, 0, dprC, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const maxR = Math.max(...list.map(x => x.r));
    const pad = 40;
    const gap = 24;
    const halfW = it => it.r * (it.k === 'ring' ? 1.78 : 1);
    const sumW = list.reduce((s, x) => s + halfW(x) * 2, 0);
    const maxH = (H - 118) / 2;
    const availW = W - pad * 2 - gap * (list.length - 1);
    const pxPerR = Math.min(maxH / maxR, availW / sumW);
    let x = pad + (W - pad * 2 - (sumW * pxPerR + gap * (list.length - 1))) / 2;
    const cy = H / 2 - 18;

    const placed = list.map(it => {
      const rad = Math.max(2.5, it.r * pxPerR);
      const hw = Math.max(rad, halfW(it) * pxPerR);
      const cx = x + hw;
      x += hw * 2 + gap;
      return { it, rad, cx, lx: cx };
    });

    // Relax label X positions so small stars/planets never collide
    const minGap = 70;
    for (let iter = 0; iter < 12; iter++) {
      for (let i = 0; i < placed.length - 1; i++) {
        const d = placed[i + 1].lx - placed[i].lx;
        if (d < minGap) {
          const push = (minGap - d) * 0.5;
          placed[i].lx -= push;
          placed[i + 1].lx += push;
        }
      }
      placed[0].lx = Math.max(46, placed[0].lx);
      placed[placed.length - 1].lx = Math.min(W - 46, placed[placed.length - 1].lx);
      for (let i = placed.length - 2; i >= 0; i--) {
        if (placed[i + 1].lx - placed[i].lx < minGap) placed[i].lx = placed[i + 1].lx - minGap;
      }
      for (let i = 0; i < placed.length; i++) placed[i].lx = clamp(placed[i].lx, 46, W - 46);
    }

    const labelY = H - 30;
    placed.forEach(({ it, rad, cx, lx }) => {
      if (it.k === 'ring' || it.k === 'ice') {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(it.k === 'ice' ? 1.3 : -0.22);
        ctx.strokeStyle = it.k === 'ice' ? 'rgba(150,190,220,.55)' : 'rgba(230,207,152,.65)';
        ctx.lineWidth = it.k === 'ice' ? 1.4 : Math.max(2, rad * 0.14);
        ctx.beginPath();
        ctx.ellipse(0, 0, rad * (it.k === 'ice' ? 1.6 : 1.75), rad * (it.k === 'ice' ? 0.24 : 0.3), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      const gr = ctx.createRadialGradient(cx - rad * 0.32, cy - rad * 0.32, rad * 0.08, cx, cy, rad);
      if (it.k === 'star') {
        gr.addColorStop(0, '#fff8e7');
        gr.addColorStop(0.55, it.c);
        gr.addColorStop(1, '#3a1208');
      } else if (it.k === 'gal') {
        gr.addColorStop(0, '#fff6e3');
        gr.addColorStop(0.45, it.c);
        gr.addColorStop(1, 'rgba(20,30,60,.15)');
      } else {
        gr.addColorStop(0, '#f4f7ff');
        gr.addColorStop(0.28, it.c);
        gr.addColorStop(1, '#0c1220');
      }
      ctx.beginPath();
      if (it.k === 'gal') ctx.ellipse(cx, cy, rad, rad * 0.38, 0, 0, Math.PI * 2);
      else ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = gr;
      ctx.fill();
      if (it.k === 'star') {
        ctx.save();
        ctx.shadowColor = it.c;
        ctx.shadowBlur = 18;
        ctx.fill();
        ctx.restore();
      }
      const topY = Math.min(labelY - 14, cy + (it.k === 'gal' ? rad * 0.38 : rad) + 8);
      if (Math.abs(lx - cx) > 1.5 || labelY - 14 - topY > 12) {
        ctx.strokeStyle = 'rgba(140,165,220,.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, topY);
        ctx.lineTo(lx, labelY - 13);
        ctx.stroke();
      }
      ctx.fillStyle = '#dfe6f3';
      ctx.font = '600 11px Inter,system-ui,sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(it.n, lx, labelY);
      ctx.fillStyle = '#8392b5';
      ctx.font = '10px Inter,system-ui,sans-serif';
      const dStr = preset.unit === 'km'
        ? (it.r * 2 >= 1e6 ? (it.r * 2 / 1e6).toFixed(2) + 'M km' : Math.round(it.r * 2).toLocaleString() + ' km')
        : preset.unit === 'R☉'
          ? (it.r < 10 ? it.r.toFixed(2) : Math.round(it.r)) + ' R☉'
          : Math.round(it.r * 2 / 1000).toLocaleString() + 'k ly';
      ctx.fillText(dStr, lx, labelY + 14);
    });

    const ratio = maxR / Math.min(...list.map(a => a.r));
    $('cmpNote').textContent = preset.note + '  (Largest is ' + (ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)) + '× widest across vs. smallest.)';
  }

  function openCompare(e) {
    cmpId = pickCmpPreset(e);
    cmpExtra = null;
    if (e && e.radius > 0 && !e.anchor && (e.body || e.kind === 'star' || e.kind === 'galaxy' || e.cat === 'Stars' || e.cat === 'Galaxies & Clusters' || e.name === 'Sun')) {
      const p = CMP_PRESETS.find(x => x.id === cmpId);
      const rv = e.radius / p.scale;
      if (Number.isFinite(rv) && rv > 0 && rv < 1e5) {
        cmpExtra = { n: e.name.replace(' (Gargantua view)', ''), r: rv, c: e.color || '#7ea2ff', k: p.id === 'stars' ? 'star' : p.id === 'galaxies' ? 'gal' : undefined };
      }
    }
    $('compare').style.display = 'flex';
    drawCompare();
  }

  $('tCompare').onclick = () => openCompare(getSelected());
  $('compare').onclick = ev => { if (ev.target === $('compare')) closeCompare(); };

  return { openCompare, closeCompare, drawCompare, isOpen: () => $('compare').style.display === 'flex' };
}

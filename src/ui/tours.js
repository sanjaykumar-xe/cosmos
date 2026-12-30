import { TOURS } from '../data/tours.js';
import { clamp } from '../core/math.js';

export function createTourController({ $, byName, findCatalog, entities, flyTo, setDrawer, setTourMenu, isHudHidden }) {
  let tour = null;

  function planetSystemTour(e) {
    const root = e?.parent || e;
    if (!root || !root.body) return null;
    const kids = entities.filter(x => x.parent === root || (root.name === 'Earth' && x.l2));
    if (!kids.length) return null;
    const stops = [[root.name], ...kids.map(k => [k.name])];
    return { id: 'sys-' + root.name.toLowerCase(), name: root.name + ' System', desc: stops.length + ' bodies', dwell: 6.5, stops };
  }

  const tourStopTarget = st => byName[st[0]] || findCatalog(st[0], true);

  function syncTourBar() {
    const on = !!tour;
    $('tour').classList.toggle('on', on);
    $('tourLbl').textContent = on ? 'Stop' : 'Grand Tour';
    $('tourBar').style.display = on && !isHudHidden() ? 'flex' : 'none';
    if (on) {
      const label = tour.stops[tour.i][0].replace(' (Gargantua view)', '');
      $('tourName').innerHTML = `<b>${tour.name} ·</b>${label}<small>(${tour.i + 1}/${tour.stops.length})</small>`;
      $('tourPause').textContent = tour.paused ? '▶' : '❚❚';
      $('tourProgFill').style.width = clamp(tour.wait / tour.dwell * 100, 0, 100).toFixed(1) + '%';
    }
  }

  function stopTour() {
    tour = null;
    syncTourBar();
  }

  function goTourStop(idx) {
    if (!tour) return;
    tour.i = (idx + tour.stops.length) % tour.stops.length;
    tour.wait = 0;
    const st = tour.stops[tour.i];
    const target = tourStopTarget(st);
    if (target) flyTo(target, st[1]);
    syncTourBar();
  }

  function startTour(t) {
    setTourMenu(false);
    setDrawer(false);
    tour = { name: t.name, stops: t.stops, i: 0, wait: 0, paused: false, dwell: t.dwell || 6.5 };
    goTourStop(0);
  }

  function renderTourMenu() {
    const list = $('tourList');
    list.innerHTML = '';
    for (const t of TOURS) {
      const b = document.createElement('button');
      b.className = 'tourOpt';
      b.innerHTML = `<span class="tMeta"><strong>${t.name}</strong><em>${t.desc}</em></span><span class="tCount">${t.stops.length}</span>`;
      b.onclick = () => startTour(t);
      list.appendChild(b);
    }
  }

  renderTourMenu();
  $('tour').onclick = () => { if (tour) { stopTour(); return; } setTourMenu(!$('tourMenu').classList.contains('open')); };
  $('tourPrev').onclick = () => goTourStop(tour ? tour.i - 1 : 0);
  $('tourNext').onclick = () => goTourStop(tour ? tour.i + 1 : 0);
  $('tourPause').onclick = () => { if (!tour) return; tour.paused = !tour.paused; syncTourBar(); };
  $('tourStop').onclick = stopTour;

  return {
    planetSystemTour,
    startTour,
    stopTour,
    goTourStop,
    syncTourBar,
    isActive: () => !!tour,
    tick: (dt, inFlight) => {
      if (!tour || inFlight) return;
      if (!tour.paused) {
        tour.wait += dt;
        if (tour.wait > tour.dwell) goTourStop(tour.i + 1);
      }
      if (tour) $('tourProgFill').style.width = clamp(tour.wait / tour.dwell * 100, 0, 100).toFixed(1) + '%';
    }
  };
}

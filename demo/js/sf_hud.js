// sf_hud.js — flight HUD: speed, altitude, shields, throttle, heading, damage state, messages.
// All of the look is invented (the original HUD uses Cels/ art). Numbers are the original units.
(function (root) {
  'use strict';
  const SF = root.SF;

  class Hud {
    constructor(el) {
      this.el = el;
      el.innerHTML =
        '<div class="row"><span class="lbl">SPEED</span><span id="h-spd" class="val"></span><span class="unit">cells/s</span></div>' +
        '<div class="row"><span class="lbl">ALT</span><span id="h-alt" class="val"></span><span class="unit">cells AGL</span></div>' +
        '<div class="row"><span class="lbl">SHIELDS</span><span class="bar"><i id="h-shb"></i></span><span id="h-sh" class="unit"></span></div>' +
        '<div class="row"><span class="lbl">THRUST</span><span class="bar thr"><i id="h-thb"></i></span><span id="h-thr" class="unit"></span></div>' +
        '<div class="row"><span class="lbl">HDG</span><span id="h-hdg" class="val"></span><span id="h-pit" class="unit"></span></div>' +
        '<div class="row"><span id="h-state" class="state"></span></div>';
      this.q = (id) => el.querySelector('#' + id);
      this.msgEl = document.getElementById('message');
      this.msgT = 0;
    }
    message(text, ticks) {
      this.msgEl.textContent = text; this.msgEl.style.opacity = 1; this.msgT = ticks || 50;
    }
    tick() { if (this.msgT > 0 && --this.msgT === 0) this.msgEl.style.opacity = 0; }

    update(ship, ctrl) {
      const deg = (r) => SF.rotDelta(r & SF.ROT_LIMIT) / SF.ROT * 360;
      // 4096 speed units = 1 cell per frame; 25 frames a second
      this.q('h-spd').textContent = (ship.speed / 4096 * SF.TICK_HZ).toFixed(1) + '  [' + ship.speed + ']';
      this.q('h-alt').textContent = (ship.z - ship.groundCells()).toFixed(2) + '  (' + ship.z.toFixed(1) + ' ASL)';
      const max = ship.maxShields, sh = Math.max(0, ship.shields);
      const shb = this.q('h-shb');
      shb.style.width = Math.min(100, sh / max * 100) + '%';
      shb.style.background = sh < 32 ? '#ff5a4a' : sh < max / 2 ? '#ffc04a' : '#5fd38a';
      this.q('h-sh').textContent = sh + ' / ' + max + (ship.god ? '  GOD' : '');
      this.q('h-thb').style.width = (ship.thrust_control > 0 ? ship.thrust_control / 1024 * 100 : 0) + '%';
      this.q('h-thr').textContent = (ctrl.thrustLock ? 'LOCK ' : '') + 'eng ' + ship.perf.engine + ' ctl ' + ship.perf.control;
      const hdg = ((ship.x_rot / SF.ROT) * 360 + 360) % 360;
      this.q('h-hdg').textContent = hdg.toFixed(0).padStart(3, '0') + '°';
      this.q('h-pit').textContent = 'pitch ' + deg(ship.y_rot).toFixed(0) + '°  roll ' + deg(ship.z_rot).toFixed(0) + '°';
      const st = this.q('h-state');
      if (ship.dead) { st.textContent = 'DESTROYED'; st.className = 'state bad'; }
      else if (ship.damage) {
        st.textContent = 'DAMAGE ' + SF.DAMAGE_NAMES[ship.damage & 127].toUpperCase() + ((ship.damage & 256) ? '  · HILL BOUNCE' : '') + '  ' + ship.damage_counter;
        st.className = 'state warn';
      } else if (ship.z > 100) { st.textContent = 'CEILING'; st.className = 'state warn'; }
      else { st.textContent = ''; st.className = 'state'; }
    }
  }
  SF.Hud = Hud;
})(typeof window !== 'undefined' ? window : globalThis);

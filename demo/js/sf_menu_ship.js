// sf_menu_ship.js — the page SHIP of the front end (DOM only, invented; T-051): the pilot's own ship with every part, its level, the crystals that
// are missing and its recipe, on the title menu, in the briefing and in the pause menu. What a ship is and what a level is worth: sf_hangar.js.
// The picture is the real ship, drawn by sf_main.js (showroom) behind the free part of the page. CHEAT MODE puts a − and a + on every part and
// marks the ship until RESET SHIP. The full list of recipes is the page CRYSTALS of the help (SF.panels.recipeRows): one source for both.
(function (root) {
  'use strict';
  const SF = root.SF, H = SF.hangar, esc = SF.esc;
  const TEXT = {
    laser: ['LASER', 'Your main gun. It never runs dry. More levels give more beams and stronger ones.'],
    shields: ['SHIELDS', 'What keeps you alive. They come back slowly by themselves. A hard hit can cost a level.'],
    engine: ['ENGINE', 'Top speed, and how quickly you get there.'],
    control: ['CONTROL', 'How quickly the ship answers and turns.'],
    atg: ['ATG MISSILES', 'Air to ground. Fire one when the frame round the target turns yellow.'],
    ata: ['ATA MISSILES', 'Air to air. Fire one when the frame round the target turns yellow.'],
    bomb: ['MEGA BOMBS', 'Fall down and tear a hole into the land. Fly on, quickly.'],
    beam: ['BEAM LASER', 'A stream that bends to its target. One point is used up a moment.'],
    multi: ['MULTI MISSILES', 'One shot, a missile for every target in front of you.'],
    mine: ['MINES', 'Stay behind you and go for the enemy who follows.'],
    ecm: ['ECM', 'Destroys every missile in the air, yours too.'],
    pods: ['WING PODS', 'Small gunships that fly beside you and fire when you do. Four at the most.'],
  };
  const STEP = { atg: 10, ata: 10, bomb: 5, beam: 100, multi: 5, mine: 5, ecm: 5 }, MAX = { pods: 4 }; for (const [k, , , max] of H.STOCKS) MAX[k] = max;
  const PARTS = H.LEVELS.concat(H.STOCKS.map((q) => q[0]), ['pods']);
  // the recipes of a part, out of the one list of the game
  const AWARD = { laser: ['weapon', 0], atg: ['weapon', 1], ata: ['weapon', 2], bomb: ['weapon', 3], beam: ['weapon', 4], multi: ['weapon', 5], mine: ['weapon', 6], ecm: ['weapon', 7], shields: ['performance', 'SHIELDS'], engine: ['performance', 'ENGINE'], control: ['performance', 'CONTROL'], pods: ['wingpod', null] };
  const recipes = (k, traps) => SF.CRYSTAL_AWARDS.filter((a) => { const q = AWARD[k]; if (a.fn !== q[0]) return false; if (a.fn === 'wingpod') return !traps; const id = a.fn === 'weapon' ? a.p[0] : a.p[1], n = a.fn === 'weapon' ? a.p[2] : a.p[0]; return id === q[1] && (n < 0) === !!traps; });
  // how many crystals of a recipe the rack holds already, from its start (the newest is on the right)
  function lit(seq, rack) {
    const s = seq.filter(Boolean); for (let k = s.length - 1; k > 0; k--) { let same = true; for (let i = 0; i < k; i++) if (rack[4 - k + i] !== s[i]) same = false; if (same) return k; }
    return 0;
  }
  const gems = (seq, rack) => { const n = rack ? lit(seq, rack) : 0; return '<span class="sf-gems">' + seq.filter(Boolean).map((c, i) => '<i class="sf-gem' + (i < n ? ' sf-lit' : '') + '">' + SF.crystalSvg(c) + '</i>').join('') + '</span>'; };
  const colour = (k) => (SF.CRYSTAL_COLOURS || [])[H.FILLS.indexOf(k)] || '#7fe9ff', crystal = (k) => SF.CRYSTAL_NAMES[H.FILLS.indexOf(k)].toLowerCase();
  const more = (n, k) => n + ' more ' + crystal(k) + ' crystal' + (n === 1 ? '' : 's');
  SF.shipRecipes = { recipes, lit };                   // (tests)

  Object.assign(SF.FrontEnd.prototype, {
    h_ship() {
      const S = this.h.ship(), s = S.ship, level = (k) => k !== 'pods' && H.LEVELS.indexOf(k) >= 0, n = (k) => (level(k) ? s[k] : k === 'pods' ? s.pods : s.stock[k]);
      const row = (k, i) => {
        const L = level(k), v = n(k), need = L ? H.need(v) : H.BAR[k] ? H.BAR[k].need : 0, have = s.xp[k] || 0, r = recipes(k)[0];
        const pips = L ? '<span class="sf-pips">' + [1, 2, 3, 4, 5, 6, 7].map((q) => '<u class="' + (q <= v ? 'sf-on' : '') + '"></u>').join('') + '</span><b class="sf-lv">' + v + '</b>' : '<b class="sf-lv sf-st">' + v + '</b>';
        const bar = need ? '<span class="sf-xp" style="--c:' + colour(k) + '"><u><s style="width:' + Math.round(100 * have / need) + '%"></s></u><em title="' + more(need - have, k) + '"><i class="sf-gem">' + SF.crystalSvg(H.FILLS.indexOf(k)) + '</i>' + (need - have) + ' more</em></span>' : '<span class="sf-xp"><em>' + (L ? 'as good as it gets' : '') + '</em></span>';
        return '<div class="sf-part' + (i === 0 ? ' sf-first' : '') + (i === H.LEVELS.length ? ' sf-gap' : '') + (v ? '' : ' sf-zero') + '" role="button" data-act="part:' + k + '"><span class="sf-pn">' + TEXT[k][0] + '</span>' +
          (s.cheat ? '<em class="sf-pm" data-d="-1">&minus;</em>' : '') + pips + (s.cheat ? '<em class="sf-pm" data-d="1">+</em>' : '') + bar + gems(r.seq, s.rack) + '</div>';
      };
      const note = !S.on ? 'waits for CLASSIC or MODERN' : S.flying ? 'the ship you fly now' : 'every flight starts with it';
      return this.frame('<div class="sf-head">YOUR SHIP<i>' + (s.cheat ? '<b class="sf-cheat">CHEAT</b> ' : '') + note + '</i></div>' +
        '<div class="sf-cols"><div class="sf-list sf-scroll sf-parts"><div class="sf-parthead"><span>PART</span><span>LEVEL</span><span>EVERY CRYSTAL OF ITS COLOUR FILLS IT</span><span>OR AT ONCE: THESE IN A ROW</span></div>' + PARTS.map(row).join('') + '</div>' +
        '<div class="sf-shipside"><div class="sf-shipview"><span class="sf-shipcap" id="sf-shipcap"></span><span class="sf-rackline">RACK ' + s.rack.map((c) => '<i class="sf-gem">' + (c ? SF.crystalSvg(c) : '') + '</i>').join('') + '</span></div><div class="sf-side sf-infobox"><div id="sf-info"></div></div></div></div>' +
        '<div class="sf-foot">' + this.btn('back', 'BACK', '', 'sf-small') + this.btn('recipes', 'ALL RECIPES', '', 'sf-small') + this.btn(s.cheat ? 'shipfull' : 'shipcheat', s.cheat ? 'ALL FULL' : 'CHEAT MODE', '', 'sf-small') + this.btn('shipreset', 'RESET SHIP', '', 'sf-small') + '</div>',
      'sf-full sf-shipp', '<b>&uarr;&darr;</b> choose &nbsp; ' + (s.cheat ? '<b>&larr;&rarr;</b> less / more &nbsp; ' : '<b>ENTER</b> all recipes &nbsp; ') + '<b>ESC</b> back');
    },
    i_ship(a) {
      const S = this.h.ship(), s = S.ship; if (SF.garage) SF.garage.part = a && a.indexOf('part:') === 0 ? a.slice(5) : '';      // (that part of the ship comes to the front)
      if (a === 'shipcheat') return '<h2>CHEAT MODE</h2><p>Puts a &minus; and a + on every part, so you can build any ship you like. It works at once, also in the middle of a flight.</p><p>The ship carries a CHEAT mark from then on. Missions still count, with a small CHEAT beside the score. RESET SHIP takes the mark away.</p>';
      if (a === 'shipfull') return '<h2>ALL FULL</h2><p>Every part at level 7, every weapon in stock and four wing pods.</p>';
      if (a === 'shipreset') return '<h2>RESET SHIP</h2><p>Back to the basic ship everybody starts with. It asks first.</p>' + (s.cheat ? '<p>The CHEAT mark goes away too.</p>' : '');
      if (a === 'recipes') return '<h2>ALL RECIPES</h2><p>The 21 combinations of crystals, with the three traps.</p>';
      if (a.indexOf('part:') !== 0) return '<h2>YOUR SHIP</h2><p>Fly through crystals to make it better. It stays yours: in missions, battles and free roam, and also when you lose.</p>' + (S.on ? '' : '<p class="sf-warn">ORIGINAL 1995 flies the ship of 1995. This one waits for CLASSIC or MODERN.</p>');
      const k = a.slice(5), L = H.LEVELS.indexOf(k) >= 0, v = L ? s[k] : 0, need = L ? H.need(v) : H.BAR[k] ? H.BAR[k].need : 0, have = s.xp[k] || 0; if (!TEXT[k]) return '';
      let t = '<h2>' + TEXT[k][0] + (L ? ' ' + v + ' <small>of 7</small>' : '') + '</h2><p>' + esc(TEXT[k][1]) + '</p>';
      if (L) { const q = H.next(k, v); t += '<table class="sf-facts"><tr><td>NOW</td><td>' + esc(q.now) + '</td></tr>' + (q.next ? '<tr><td>LEVEL ' + (v + 1) + '</td><td>' + esc(q.next) + '</td></tr>' : '') + '</table>'; }
      if (need) t += '<p>' + (L ? 'Every ' + crystal(k) + ' crystal counts. ' + more(need - have, k) + ' for the next level.' : more(need - have, k) + ' for +' + H.BAR[k].give + '.') + '</p>'; else if (L) t += '<p>Full. What you collect goes to your weakest part now.</p>';
      t += '<p class="sf-dim">' + (L || H.BAR[k] ? 'Or catch these' : 'Catch these') + ', in this order:</p>' + recipes(k).map((r) => '<div class="sf-recipe">' + gems(r.seq, s.rack) + '<span>' + esc(r.name) + '</span></div>').join('') + recipes(k, true).map((r) => '<div class="sf-recipe sf-trapped">' + gems(r.seq, s.rack) + '<span>' + esc(r.name) + '</span></div>').join('');
      return t + (S.on ? '' : '<p class="sf-warn">ORIGINAL 1995 flies the ship of 1995. This one waits for CLASSIC or MODERN.</p>');
    },
    n_ship(d, a) { if (a.indexOf('part:') === 0) this.part(a.slice(5), d); else this.nav(d); return true; },
    // one step on a part (only in cheat mode)
    part(k, d) {
      const s = this.h.ship().ship; if (!s.cheat || !TEXT[k]) return false;
      if (H.LEVELS.indexOf(k) >= 0) { const v = Math.max(H.LOW[k], Math.min(H.TOP, s[k] + d)); if (v !== s[k]) s.xp[k] = 0; s[k] = v; } else if (k === 'pods') s.pods = Math.max(0, Math.min(4, s.pods + d)); else s.stock[k] = Math.max(0, Math.min(MAX[k], s.stock[k] + d * STEP[k]));
      this.h.setShip(s); this.redraw(); return true;
    },
    moreShip(a, d) {
      if (a.indexOf('part:') === 0) { if (!this.part(a.slice(5), d === undefined ? 1 : d)) this.act('recipes'); return true; }
      switch (a) {
        case 'shipcheat': this.question('CHEAT MODE?', 'You can set every part as you like. The ship carries a CHEAT mark until you reset it.', 'TURN IT ON', 'NO', () => { const s = this.h.ship().ship; s.cheat = true; this.h.setShip(s); }); return true;
        case 'shipfull': { const s = H.full(this.h.ship().ship); s.cheat = true; this.h.setShip(s); this.redraw(); return true; }
        case 'shipreset': this.question('RESET YOUR SHIP?', 'It goes back to the basic ship. All levels, weapons and crystals are gone.', 'RESET IT', 'KEEP IT', () => this.h.setShip(H.bare())); return true;
        default: return false;
      }
    },
  });
})(typeof window !== 'undefined' ? window : globalThis);

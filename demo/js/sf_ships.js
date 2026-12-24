// sf_ships.js — the original's "ships" linked list (Ship_Struct.h, SF_ARMLink.s): one list for everything that
// flies and is updated after the player — explosion sections (M3), bonus crystals and parachutes (M4), weapons
// and wing pods (M5). Kept in the original order: inserted sorted by x_pos (armlink_sorttolist), re-sorted every
// frame in collision_update (armlink_resortlist), updated front to back (Update_Frame.c). MAX_SHIPS = 64.
// Entries are plain objects in the original fixed point (x/y uint32, 1 << 24 per cell; z int32 above the floor).
(function (root) {
  'use strict';
  const SF = root.SF;

  // Ship_Struct.h classes: type >> 4. SECTION / SHIP_SECTION are added to a static / ship graphic type.
  SF.SHIP_CLASS = { PLAYERS_SHIP: 0, SMALL_SHIP: 1, BIG_SHIP: 2, BONUS: 3, PARACHUTE: 4, SATELLITE: 5, WEAPON: 6, CAR: 7 };
  SF.SECTION = 256; SF.SHIP_SECTION = 512;
  // Draw_Land.c:160: a ship with its cloaking device on is drawn, and can be locked, only while who_hit_me > 0: in the frame in which
  // a shot or a ship hits it
  SF.isCloaked = function (e) { const s = e.sdb, w = e.whoHit; return !!(s && s.cloak) && !(typeof w === 'object' ? w !== null : w > 0); };
  SF.MAX_SHIPS = 64;

  class ShipList {
    constructor() { this.held = []; this.items = []; this.clear(); }
    clear() {
      this.items.length = 0; this._cur = -1; this.hasPlayer = false; this.held.length = 0;
      // the item an entry got in the C's array (e.slot): a free one is taken from a stack, 0 first, the one freed last goes first
      // (armlink_initialise, armlink_deleteitem). slots: who had it last, dead or alive
      this.slots = []; this.free = [];
      for (let i = SF.MAX_SHIPS - 2; i >= 0; i--) this.free.push(i);
    }
    // what a raw pointer to `e` reads now: the entry that has its item, or `e` itself as it was when it died. References that are no
    // entry (null, a grid ref, a flight path) stay what they are
    now(e) { return e !== null && typeof e === 'object' && e.slot !== undefined ? this.slots[e.slot] || e : e; }
    // slots in use: live entries + suspended ones (the dead player's ship keeps its item while suspended)
    get count() { let n = this.held.length; for (const e of this.items) if (e.alive) n++; return n; }
    // armlink_suspenditem: unlinked from the chain (no pass, sort or collision sees it), the item stays allocated
    suspend(e) {
      const i = this.items.indexOf(e);
      if (i < 0) return;
      this.items.splice(i, 1);
      if (this._cur >= 0 && i <= this._cur) this._cur--;    // the pass goes on with the next item (temp_ship)
      e.alive = false; e.suspended = true; this.held.push(e);
    }
    // armlink_releaseitem: linked back at the FRONT of the chain (the next resort puts it in its place)
    release(e) {
      const h = this.held.indexOf(e);
      if (h >= 0) this.held.splice(h, 1);
      e.alive = true; e.suspended = false;
      this.items.unshift(e);
      if (this._cur >= 0) this._cur++;
    }
    // armlink_sorttolist: NULL (no slot) when the list is full; else inserted after the last item whose current
    // signed x_pos is <= key. Of the original's 64 items one is the end marker (armlink_initialise, status 2):
    // 63 for entries, the player's ship included. Since M5 the player's ship is an entry (addPlayer); lists
    // without it (the M3 oracle tests) keep its slot reserved: 62 usable. Deleted entries free their slot at once.
    add(e, sortKey) {
      const items = this.items;
      if (this.count + (this.hasPlayer ? 0 : 1) >= SF.MAX_SHIPS - 1 && !(this.spare && this.spare(e))) return null;      // (spare: sf_crystals.js, longCrystals)
      const key = sortKey !== undefined ? sortKey | 0 : e.x | 0;
      // walk back over the live chain only (deleted entries wait in items for the next sweep; the C unlinks at once)
      let at = items.length;
      while (at > 0 && (items[at - 1].alive === false || (items[at - 1].x | 0) > key)) at--;
      items.splice(at, 0, e);
      if (this._cur >= 0 && at <= this._cur) this._cur++;   // inserted behind the update cursor: not updated now
      e.alive = true;
      e.slot = this.free.pop(); this.slots[e.slot] = e;
      return e;
    }
    // war_addmissionships -> add_ship(player): the player's ship record joins the list like any ship
    addPlayer(rec) { this.hasPlayer = true; return this.add(rec, rec.x | 0); }
    // armlink_deleteitem (control_registerdeath for dead ships): dead entries are skipped and swept later
    remove(e) { if (e.alive) this.free.push(e.slot); e.alive = false; }
    sweep() { const it = this.items; let w = 0; for (let i = 0; i < it.length; i++) if (it[i].alive) it[w++] = it[i]; it.length = w; }
    resort() { this.sweep(); SF.resortList(this.items); }
    // the walkable entries (alive, not suspended) in list order: what armcol_collisioncheck sees
    live() { const out = []; for (const e of this.items) if (e.alive) out.push(e); return out; }
    // Update_Frame.c ships loop: front to back; entries added ahead of the cursor during the pass are updated in
    // the same pass, entries added behind it are not (the original's "might or might not be updated this frame")
    each(fn) {
      const it = this.items;
      for (this._cur = 0; this._cur < it.length; this._cur++) { const e = it[this._cur]; if (e.alive) fn(e); }
      this._cur = -1;
    }
  }
  SF.ShipList = ShipList;
})(typeof window !== 'undefined' ? window : globalThis);

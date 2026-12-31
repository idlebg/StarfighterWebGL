// sf_models_ship.js — the player's fighter: sculpted hull, canopy, swept wings, twin engines + plasma exhaust plumes.
// from antigravity/src/models_ship.js: geometry copied verbatim (upload(gl) -> return the MeshBuilder). Ours: the
// whole model is scaled to the original fighter's length (0.28 cells, T-023; see SHIP_MODEL_SCALE below), so collision
// size and camera clip are unchanged; the exhaust plumes follow thrust_control (drawn by sf_fx.js). The model itself is invented
// (the original's 67-node mesh is in SF_Resources/Graphics).
(function (SF) {
  'use strict';

  const HARDPOINTS = {
    LEFT_LASER: [-4.52, -0.10, -1.42],
    RIGHT_LASER: [4.52, -0.10, -1.42],
    LEFT_ENGINE: [-1.18, 0.06, 2.96],
    RIGHT_ENGINE: [1.18, 0.06, 2.96],
    LEFT_WINGTIP: [-5.35, -0.06, 1.52],
    RIGHT_WINGTIP: [5.35, -0.06, 1.52]
  };

  // Helper: 8-point chined hexagonal/octagonal fuselage cross-section at z
  function hullRing(z, halfW, chineW, topY, chineY, botY) {
    return [
      [0, topY, z],
      [halfW * 0.62, topY * 0.85, z],
      [chineW, chineY, z],
      [halfW * 0.78, botY * 0.85, z],
      [0, botY, z],
      [-halfW * 0.78, botY * 0.85, z],
      [-chineW, chineY, z],
      [-halfW * 0.62, topY * 0.85, z]
    ];
  }

  // Helper: 6-point beveled airfoil cross-section along X span
  function airfoilRing(x, yCenter, zLead, zTrail, halfThick) {
    const chord = zTrail - zLead;
    const zPeakF = zLead + chord * 0.24;
    const zPeakB = zLead + chord * 0.72;
    return [
      [x, yCenter, zLead],                       // Sharp leading edge
      [x, yCenter + halfThick, zPeakF],          // Upper forward bevel
      [x, yCenter + halfThick * 0.82, zPeakB],   // Upper aft deck
      [x, yCenter, zTrail],                      // Sharp trailing edge
      [x, yCenter - halfThick * 0.72, zPeakB],   // Lower aft belly
      [x, yCenter - halfThick * 0.88, zPeakF]    // Lower forward bevel
    ];
  }

  function buildFighterMesh() {
    const mb = new SF.MeshBuilder();
    const TEX_GLASS = 2;
    const TEX_METAL = 3;
    const TEX_SHIP = 4;

    // 1. Lofted Chined Stealth-Arcade Center Fuselage (Nose -5.5 -> Tail +2.65)
    mb.setMaterial(0.37, 0.50, 0.43, 1, 0.0, 0.40, 0.0, TEX_SHIP, 2, 2);
    mb.addLoftedRings([
      hullRing(-5.35, 0.06, 0.09,  0.02, -0.04, -0.08), // Sharp nose tip base
      hullRing(-4.10, 0.30, 0.44,  0.18, -0.02, -0.22), // Forebody chines
      hullRing(-2.55, 0.56, 0.76,  0.40,  0.02, -0.34), // Forward cockpit sill
      hullRing(-0.95, 0.72, 0.92,  0.52,  0.05, -0.38), // Mid cockpit
      hullRing( 0.85, 0.74, 0.90,  0.58,  0.08, -0.36), // Dorsal spine
      hullRing( 2.20, 0.66, 0.80,  0.52,  0.08, -0.30), // Rear dorsal emblem deck
      hullRing( 2.75, 0.52, 0.62,  0.38,  0.06, -0.22)  // Aft center tail fairing
    ], true, true);

    // Metallic sensor nose spike
    mb.setMaterial(0.32, 0.38, 0.38, 1, 0, 0.25, 0, TEX_METAL);
    mb.push().translate(0, -0.04, -5.68).rotateX(-Math.PI * 0.5)
      .addCylinder(0.08, 0.015, 0.72, 8, 'Y').pop();

    // Rear center vent grille between twin engines
    mb.setMaterial(0.18, 0.20, 0.24, 1, 0, 0.5, 0, TEX_METAL);
    mb.push().translate(0, 0.06, 2.74).addBox(0.84, 0.34, 0.16).pop();

    // 2. Framed Reflective Canopy + Subtle Pilot & HUD Interior
    // Dark cockpit tub & pilot silhouette
    mb.setMaterial(0.10, 0.13, 0.16, 1, 0, 0.8, 0, 0);
    mb.push().translate(0, 0.48, -1.35).addBox(0.68, 0.22, 1.55).pop();
    mb.setMaterial(0.22, 0.26, 0.30, 1, 0, 0.5, 0, TEX_METAL);
    mb.push().translate(0, 0.66, -1.05).addBox(0.34, 0.34, 0.26).pop(); // Pilot headrest
    mb.push().translate(0, 0.64, -1.25).addSphere(0.16, 6, 8).pop();    // Pilot flight helmet
    // Glowing cyan holographic HUD combiner inside windshield
    mb.setMaterial(0.28, 0.92, 1.0, 0.85, 1.9, 0.1, 0.8, 0);
    mb.push().translate(0, 0.63, -1.85).rotateX(-0.45).addBox(0.32, 0.18, 0.03).pop();

    // Sculpted teardrop tinted-glass canopy
    mb.setMaterial(0.10, 0.20, 0.28, 0.80, 0.06, 0.06, 1.0, 0);
    mb.addLoftedRings([
      hullRing(-2.55, 0.16, 0.20, 0.44, 0.40, 0.38),
      hullRing(-1.95, 0.38, 0.44, 0.78, 0.52, 0.42),
      hullRing(-1.20, 0.44, 0.50, 0.92, 0.58, 0.46),
      hullRing(-0.40, 0.36, 0.42, 0.78, 0.56, 0.50),
      hullRing( 0.25, 0.22, 0.26, 0.60, 0.54, 0.52)
    ], true, true);

    // Armored canopy bow arch frame
    mb.setMaterial(0.26, 0.36, 0.31, 1, 0, 0.35, 0, TEX_SHIP);
    mb.push().translate(0, 0.74, -1.48).rotateX(0.15).addBox(0.92, 0.08, 0.12).pop();
    mb.push().translate(0, 0.86, -1.05).addBox(0.08, 0.12, 1.65).pop();

    // 3. Iconic Dorsal Glowing Yellow Ring Emblem + Tactical Hash Marks
    mb.setMaterial(1.0, 0.80, 0.16, 1, 0.62, 0.3, 0, 0);
    mb.push().translate(0, 0.56, 1.48).rotateX(-0.05).addTorus(0.42, 0.068, 20, 8).pop();
    for (const dx of [-0.18, 0, 0.18]) {
      mb.push().translate(dx, 0.58, 0.84).addBox(0.07, 0.05, 0.22).pop();
      mb.push().translate(dx, 0.53, 2.12).addBox(0.07, 0.05, 0.20).pop();
    }

    // 4. Chamfered Side Air Intakes & Deep Recessed Twin Cylindrical Engine Nacelles
    for (const side of [-1, 1]) {
      const ex = side * 1.18;

      // Sculpted octagonal engine nacelle cowling (-1.25 -> +2.68)
      mb.setMaterial(0.34, 0.46, 0.40, 1, 0, 0.42, 0, TEX_SHIP, 2, 2);
      const nacelleRings = [];
      const zStops = [
        { z: -1.35, r: 0.42 },
        { z: -0.75, r: 0.56 },
        { z:  1.15, r: 0.58 },
        { z:  2.45, r: 0.54 }
      ];
      for (const st of zStops) {
        const ring = [];
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          ring.push([ex + Math.cos(a) * st.r * 0.96, 0.06 + Math.sin(a) * st.r * 0.92, st.z]);
        }
        nacelleRings.push(ring);
      }
      mb.addLoftedRings(nacelleRings, true, true);

      // Dark recessed forward air intake cavity + cyan splitter vane
      mb.setMaterial(0.10, 0.12, 0.15, 1, 0, 0.65, 0, TEX_METAL);
      mb.push().translate(ex, 0.06, -1.38).addCylinder(0.35, 0.35, 0.14, 10, 'Z').pop();
      mb.setMaterial(0.32, 0.88, 1.0, 1, 1.2, 0.2, 0, 0);
      mb.push().translate(ex, 0.06, -1.42).addBox(0.56, 0.05, 0.12).pop();

      // Segmented gunmetal afterburner nozzle shroud (z = 2.45 .. 3.02)
      mb.setMaterial(0.28, 0.31, 0.36, 1, 0, 0.26, 0, TEX_METAL);
      mb.push().translate(ex, 0.06, 2.72).addCylinder(0.52, 0.43, 0.62, 14, 'Z', false).pop();

      // Deep dark inner exhaust barrel with a scorched rim: what glows in it is the flame (plumes below), as on HIGH
      mb.setMaterial(0.08, 0.07, 0.10, 1, 0, 0.8, 0, 0);
      mb.push().translate(ex, 0.06, 2.66).addCylinder(0.38, 0.38, 0.12, 12, 'Z').pop();

      mb.setMaterial(0.20, 0.13, 0.10, 1, 0.03, 0.7, 0, 0);
      mb.push().translate(ex, 0.06, 2.92).rotateX(Math.PI * 0.5)
        .addTorus(0.36, 0.062, 16, 6).pop();

      mb.setMaterial(0.62, 0.13, 0.03, 1, 0.55, 0.95, 0, 0);
      mb.push().translate(ex, 0.06, 2.78).addCylinder(0.28, 0.26, 0.10, 12, 'Z').pop();

      // Dual canted vertical tail stabilizers + crimson tip flash
      mb.setMaterial(0.36, 0.49, 0.42, 1, 0, 0.40, 0, TEX_SHIP);
      mb.addLoftedRings([
        airfoilRing(side * 1.28, 0.52, 0.85, 2.45, 0.085),
        airfoilRing(side * 1.66, 1.56, 1.48, 2.38, 0.045)
      ], false, true);

      mb.setMaterial(0.62, 0.10, 0.09, 1, 0.08, 0.42, 0, TEX_METAL);
      mb.addLoftedRings([
        airfoilRing(side * 1.66, 1.56, 1.48, 2.38, 0.045),
        airfoilRing(side * 1.74, 1.76, 1.62, 2.35, 0.030)
      ], false, true);

      // Subtle lower ventral stability strakes
      mb.setMaterial(0.38, 0.46, 0.44, 1, 0, 0.35, 0, TEX_METAL);
      mb.push().translate(ex, -0.52, 1.95).rotateZ(side * 0.24)
        .addTaperedBox(0.08, 1.15, 0.05, 0.65, 0.38).pop();
    }

    // 5. Wide Swept Beveled Airfoil Wings + Red Stripes + Yellow Rings + Twin Laser Pods
    for (const side of [-1, 1]) {
      // Main olive-green beveled airfoil wing ( segmented so red stripe is flush!)
      const rRoot  = airfoilRing(side * 1.52,  0.02, -0.75, 1.98, 0.14);
      const rInStr = airfoilRing(side * 2.45, -0.01, -0.42, 1.88, 0.115);
      const rOutSt = airfoilRing(side * 3.22, -0.03, -0.14, 1.80, 0.095);
      const rMid   = airfoilRing(side * 4.45, -0.05,  0.28, 1.68, 0.072);
      const rTip   = airfoilRing(side * 5.35, -0.06,  0.62, 1.56, 0.042);

      mb.setMaterial(0.36, 0.49, 0.42, 1, 0, 0.40, 0, TEX_SHIP, 2, 1);
      mb.addLoftedRings([rRoot, rInStr], true, false);

      // Flush crimson tactical wing stripe band
      mb.setMaterial(0.62, 0.10, 0.09, 1, 0.06, 0.42, 0, TEX_METAL);
      mb.addLoftedRings([rInStr, rOutSt], false, false);

      // Outer wing panel to beveled wingtip
      mb.setMaterial(0.36, 0.49, 0.42, 1, 0, 0.40, 0, TEX_SHIP, 2, 1);
      mb.addLoftedRings([rOutSt, rMid, rTip], false, true);

      // Dark wingtip nav fairing + strobe light
      mb.setMaterial(0.28, 0.32, 0.36, 1, 0, 0.3, 0, TEX_METAL);
      mb.push().translate(side * 5.38, -0.06, 1.10).addBox(0.10, 0.09, 0.96).pop();
      mb.setMaterial(side < 0 ? 1.0 : 0.25, side < 0 ? 0.22 : 1.0, 0.35, 1, 2.0, 0.1, 0, 0);
      mb.push().translate(side * 5.43, -0.06, 0.72).addSphere(0.065, 6, 6).pop();

      // Wing upper-surface glowing yellow squadron ring emblem
      mb.setMaterial(1.0, 0.80, 0.16, 1, 0.55, 0.3, 0, 0);
      mb.push().translate(side * 3.88, 0.045, 0.92).rotateZ(side * -0.02)
        .addTorus(0.31, 0.046, 16, 6).pop();

      // Under-wing tactical missile pylon + racked ordnance detail
      mb.setMaterial(0.34, 0.38, 0.42, 1, 0, 0.35, 0, TEX_METAL);
      mb.push().translate(side * 2.85, -0.22, 0.55).addBox(0.12, 0.24, 0.95).pop();
      mb.setMaterial(0.86, 0.88, 0.92, 1, 0, 0.3, 0, TEX_METAL);
      mb.push().translate(side * 2.85, -0.36, 0.45).addCylinder(0.10, 0.10, 1.15, 8, 'Z').pop();
      mb.setMaterial(0.92, 0.24, 0.16, 1, 0.1, 0.3, 0, 0);
      mb.push().translate(side * 2.85, -0.36, -0.24).addCylinder(0.10, 0.01, 0.28, 8, 'Z').pop();

      // Sculpted Wing-Mounted Twin Laser Barrel Pod (aligned to HARDPOINTS ±4.52, -0.10, -1.42)
      mb.setMaterial(0.36, 0.42, 0.46, 1, 0, 0.26, 0, TEX_METAL);
      mb.push().translate(side * 4.52, -0.10, 0.28).addBox(0.32, 0.26, 1.45).pop();
      mb.push().translate(side * 4.52, -0.10, -0.78).addCylinder(0.13, 0.10, 1.25, 10, 'Z').pop();
      // Barrel cooling collar + glowing magenta emitter tip
      mb.setMaterial(0.20, 0.24, 0.28, 1, 0, 0.3, 0, TEX_METAL);
      mb.push().translate(side * 4.52, -0.10, -1.15).addCylinder(0.15, 0.15, 0.22, 10, 'Z').pop();
      mb.setMaterial(1.0, 0.38, 0.90, 1, 2.2, 0.1, 0, 0);
      mb.push().translate(side * 4.52, -0.10, -1.44).addCylinder(0.095, 0.04, 0.18, 10, 'Z').pop();
    }

    return mb;
  }

  function buildExhaustConeMesh() {
    const mb = new SF.MeshBuilder();
    // Outer blue-violet plasma plume sheath
    mb.setMaterial(0.56, 0.42, 1.0, 0.58, 2.3, 0.1, 0, 0);
    mb.push().translate(0, 0, 0.55).addCylinder(0.34, 0.015, 1.1, 12, 'Z', false).pop();
    // Mid cyan-magenta shock sleeve
    mb.setMaterial(0.45, 0.82, 1.0, 0.72, 2.6, 0.1, 0, 0);
    mb.push().translate(0, 0, 0.38).addCylinder(0.24, 0.02, 0.76, 10, 'Z', false).pop();
    // Brilliant white-amber inner Mach diamond core
    mb.setMaterial(1.0, 0.90, 0.62, 0.96, 3.2, 0.1, 0, 0);
    mb.push().translate(0, 0, 0.24).addCylinder(0.15, 0.01, 0.48, 8, 'Z', false).pop();
    return mb;
  }

  function buildMissileMesh() {
    const mb = new SF.MeshBuilder();
    mb.setMaterial(0.88, 0.90, 0.94, 1, 0, 0.28, 0, 3);
    mb.push().addCylinder(0.26, 0.26, 2.5, 10, 'Z').pop();
    mb.setMaterial(0.95, 0.26, 0.18, 1, 0.2, 0.3, 0, 0);
    mb.push().translate(0, 0, -1.62).addCylinder(0.26, 0.02, 0.78, 10, 'Z').pop();
    mb.setMaterial(0.92, 0.72, 0.22, 1, 0.1, 0.38, 0, 0);
    mb.push().translate(0, 0, 0.92).addBox(1.15, 0.08, 0.62).pop();
    mb.push().translate(0, 0, 0.92).addBox(0.08, 1.15, 0.62).pop();
    mb.setMaterial(1.0, 0.68, 0.20, 1, 2.8, 0.1, 0, 0);
    mb.push().translate(0, 0, 1.30).addSphere(0.25, 6, 8).pop();
    return mb;
  }

  // Size of the original (ships record 0, its mesh decoded from SF_Resources/Graphics/EARTH, T-023): 0.2804 cells long
  // (nose 0.187 ahead of the centre, tail 0.094 behind), 0.405 wide, 0.094 high; clip_size 0.281. This model is 9.07
  // units long with the same 2 : 1 split (nose tip -6.04, nozzle shroud 3.03), so one uniform scale puts nose, tail and
  // wing guns (x 4.52 -> 0.1395 cells, original 0.140) where the original has them; the wingspan stays 0.34.
  SF.SHIP_LENGTH = 0.2804;
  const MODEL_LEN = 9.07;
  SF.SHIP_MODEL_SCALE = function () { return SF.SHIP_LENGTH * SF.CELL / MODEL_LEN; };

  SF.shipModels = { HARDPOINTS, buildFighterMesh, buildExhaustConeMesh, buildMissileMesh };

  // Group with the fighter + two additive exhaust plumes. userData.setThrust(throttle 0..1, time s) animates them.
  // Local axes as in sf_player.js: right +X, up +Y, nose -Z.
  SF.buildFighter = function () {
    const s = SF.SHIP_MODEL_SCALE();
    const group = new THREE.Group();
    group.rotation.order = 'YXZ';
    const hull = SF.gfx.buildModel(buildFighterMesh(), s, { emissive: [1.15, 1.05, 0.85] });
    SF.gfx.castShadow(hull); if (SF.shipSkin) SF.shipSkin.dress(hull);
    group.add(hull);
    const pa = new THREE.Vector3(), pb = new THREE.Vector3();
    group.userData.hardpoints = HARDPOINTS;
    group.userData.scale = s;
    // engine plumes are one-frame beams of the particle layer (sf_fx.js kind 3): length and width follow the throttle
    group.userData.plumes = function (fx, thr, time) {
      // short and hot while cruising, long only at full thrust (it takes a moment to grow): nothing under the ship is hidden from behind
      const z = group.userData.size || 1, dt = Math.min(0.1, Math.max(0, time - (group.userData.burnT || 0))), B = group.userData.burn = SF.clamp((group.userData.burn || 0) + (thr > 0.85 ? dt / 0.22 : -dt / 0.30), 0, 1), k = B * B * (3 - 2 * B); group.userData.burnT = time;
      const len = (0.55 + thr * 1.9 + k * 3.6) * (0.93 + 0.09 * Math.sin(time * 52.0) + 0.04 * Math.sin(time * 131.0)), w = 1.15 + 0.45 * k;
      // glowing metal while cruising, blue-white at full thrust; the megaship's fire is blue at any time (the colours of sf_ship_view.js)
      const g = SF.shipMega ? SF.shipMega.light : 0, hue = (a, b, c) => (a + (b - a) * k) * (1 - g) + c * g, R = hue(1.0, 0.62, 0.20), G = hue(0.36, 0.52, 0.46), L = hue(0.09, 1.0, 1.0);
      for (const hp of [HARDPOINTS.LEFT_ENGINE, HARDPOINTS.RIGHT_ENGINE]) {
        group.localToWorld(pa.set(hp[0] * s, hp[1] * s, (hp[2] - 0.15) * s)); group.localToWorld(pb.set(hp[0] * s, hp[1] * s, (hp[2] + len) * s));
        fx.spawnBeam(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, w * s * z, R, G, L, 1e-4, 0.34 + thr * 0.22 + k * 0.36, 3);
      }
      group.localToWorld(pa.set(0, 0, 4.4 * s)); fx.glow(pa.x, pa.y, pa.z, 7 + thr * 3 + 6 * k, R, G, L, 0.12 + thr * 0.30 + 0.85 * k);
    };
    return group;
  };
})(window.SF = window.SF || {});

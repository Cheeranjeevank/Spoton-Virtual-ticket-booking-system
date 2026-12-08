/**
 * theatre3d.js — SpotOn 3D Cinema Architecture & Multi-Angle Engine
 * Exports:
 *   - Theatre3DViewer         (compact preview widget with Aerial / Seat / Total switcher)
 *   - FullWindowTheatreViewer (simultaneous 3-viewport split renderer: 1. Aerial, 2. Seat, 3. Total)
 *   - computeSeatMetrics      (viewing angle, distance & comfort score helper)
 *   - CAT_COLOR, CAT_LABEL
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

export const CAT_COLOR = {
  VIP:     0xD4AF37,
  Premium: 0x8B5CF6,
  Normal:  0x3DA84A,
};

export const CAT_LABEL = {
  VIP:     '👑 VIP',
  Premium: '💎 Premium',
  Normal:  '🎬 Normal',
};

const BRAND_CORAL = 0xF84464;
const SCREEN_Z    = -13.5;
const FIRST_ROW_Z = 1.6;
const ROW_DEPTH   = 1.55;
const COL_WIDTH   = 0.88;
const AISLE_GAP   = 0.95;
const RISER_STEP  = 0.25;

/* ═══════════════════════════════════════════════════════════════════════
   COORDINATE & TELEMETRY HELPERS
   ═══════════════════════════════════════════════════════════════════════ */
export function seatWorldPos(rowIdx, colIdx, totalRows, totalCols) {
  const halfCols  = (totalCols - 1) / 2;
  const splitIdx  = Math.floor(totalCols / 2);
  const offsetX   = colIdx < splitIdx
    ? (colIdx - halfCols) * COL_WIDTH - AISLE_GAP / 2
    : (colIdx - halfCols) * COL_WIDTH + AISLE_GAP / 2;

  return {
    x: offsetX,
    y: rowIdx * RISER_STEP + 0.42,
    z: FIRST_ROW_Z + rowIdx * ROW_DEPTH,
  };
}

export function computeSeatMetrics(rowIdx, colIdx, totalRows, totalCols) {
  const pos = seatWorldPos(rowIdx, colIdx, totalRows, totalCols);
  const dx  = pos.x;
  const dz  = pos.z - SCREEN_Z;
  const dy  = 4.6 - (pos.y + 0.85);

  const distM     = Math.hypot(dx, dz);
  const horizRad  = Math.atan2(dx, dz);
  const horizDeg  = Math.round(Math.abs(horizRad * 180 / Math.PI));
  const elevDeg   = Math.round(Math.atan2(dy, dz) * 180 / Math.PI);

  const sideText  = horizDeg <= 3 ? 'Dead Center' : dx < 0 ? `${horizDeg}° Left` : `${horizDeg}° Right`;

  const rowNorm   = totalRows <= 1 ? 0.5 : rowIdx / (totalRows - 1);
  const colNorm   = totalCols <= 1 ? 0 : Math.abs((colIdx / (totalCols - 1)) * 2 - 1);

  /* Optimal sweet spot sits around rows 45%–75% back and centered */
  const depthPenalty = Math.abs(rowNorm - 0.62) * 28;
  const sidePenalty  = colNorm * 16;
  const score        = Math.max(66, Math.min(99, Math.round(99 - depthPenalty - sidePenalty)));

  let verdict = 'Balanced View';
  if (score >= 92) verdict = 'Sweet Spot';
  else if (rowNorm < 0.25) verdict = 'Close Immersive';
  else if (rowNorm > 0.78) verdict = 'Wide Panoramic';

  return {
    distanceM: distM.toFixed(1),
    sideText,
    elevDeg,
    score,
    verdict,
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   SHARED CINEMA HALL BUILDER
   ═══════════════════════════════════════════════════════════════════════ */
class CinemaWorld {
  constructor(opts = {}) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0D0D1A);
    this.scene.fog        = new THREE.FogExp2(0x0D0D1A, 0.0045);

    this.rows          = opts.rows || ['A', 'B', 'C', 'D', 'E'];
    this.seatsPerRow   = opts.seatsPerRow || 8;
    this.rowToCategory = opts.rowToCategory || {};
    this.screenTags    = Array.isArray(opts.screenTags) ? opts.screenTags : [];
    this.movieTitle    = opts.movieTitle || 'SpotOn Cinema';
    this.venueName     = opts.venueName  || 'SpotOn Hall';
    this.screenName    = opts.screenName || 'Dolby Screen';

    this.isIMAX  = this.screenTags.some(t => /imax/i.test(t)) || /imax/i.test(this.screenName);
    this.isDolby = this.screenTags.some(t => /dolby/i.test(t)) || /dolby/i.test(this.screenName);

    this.seatMeshes   = new Map(); // seatId -> { cushion, back, headStrip, cat, rowIdx, colIdx }
    this.beaconGroup  = new THREE.Group();
    this.beaconPool   = [];
    this._phase       = 0;

    this._initMaterials();
    this._buildHall();
  }

  _initMaterials() {
    this.mats = {
      cushionNormal:   new THREE.MeshStandardMaterial({
        color: 0x22C55E, emissive: 0x0B3D1D, emissiveIntensity: 0.35, roughness: 0.56, metalness: 0.08,
      }),
      cushionPremium:  new THREE.MeshStandardMaterial({
        color: 0x8B5CF6, emissive: 0x351878, emissiveIntensity: 0.38, roughness: 0.54, metalness: 0.10,
      }),
      cushionVIP:      new THREE.MeshStandardMaterial({
        color: 0xEAB308, emissive: 0x5C3D02, emissiveIntensity: 0.36, roughness: 0.52, metalness: 0.14,
      }),
      cushionBooked:   new THREE.MeshStandardMaterial({
        color: 0x6B2737, emissive: 0x260B12, emissiveIntensity: 0.25, roughness: 0.85, metalness: 0.04,
      }),
      cushionLocked:   new THREE.MeshStandardMaterial({
        color: 0xF59E0B, emissive: 0x78350F, emissiveIntensity: 0.45, roughness: 0.65,
      }),
      cushionRecommended: new THREE.MeshStandardMaterial({
        color: 0x06B6D4, emissive: 0x0E7490, emissiveIntensity: 0.62, roughness: 0.42,
      }),
      cushionFriend:   new THREE.MeshStandardMaterial({
        color: 0x38BDF8, emissive: 0x0369A1, emissiveIntensity: 0.68, roughness: 0.42,
      }),
      cushionHovered:  new THREE.MeshStandardMaterial({
        color: 0xFF85A1, emissive: 0xF84464, emissiveIntensity: 0.60, roughness: 0.40,
      }),
      cushionSelected: new THREE.MeshStandardMaterial({
        color: BRAND_CORAL, emissive: 0xFF2E54, emissiveIntensity: 0.85, roughness: 0.32,
      }),
      armrest:         new THREE.MeshStandardMaterial({ color: 0x232336, roughness: 0.65, metalness: 0.22 }),
      cupholder:       new THREE.MeshStandardMaterial({ color: 0x94A3B8, roughness: 0.3, metalness: 0.7 }),
      headStripVIP:    new THREE.MeshStandardMaterial({ color: 0xFEF08A, emissive: CAT_COLOR.VIP, emissiveIntensity: 0.55 }),
      headStripPrem:   new THREE.MeshStandardMaterial({ color: 0xDDD6FE, emissive: CAT_COLOR.Premium, emissiveIntensity: 0.50 }),
      headStripNorm:   new THREE.MeshStandardMaterial({ color: 0xBBF7D0, emissive: CAT_COLOR.Normal, emissiveIntensity: 0.45 }),
      headStripBooked: new THREE.MeshStandardMaterial({ color: 0x4A1D28, roughness: 0.85 }),
      headStripRec:    new THREE.MeshStandardMaterial({ color: 0xCCFBF1, emissive: 0x06B6D4, emissiveIntensity: 0.78 }),
      headStripFriend: new THREE.MeshStandardMaterial({ color: 0xE0F2FE, emissive: 0x38BDF8, emissiveIntensity: 0.82 }),
      headStripSel:    new THREE.MeshStandardMaterial({ color: 0xFFFFFF, emissive: BRAND_CORAL, emissiveIntensity: 0.9 }),
    };
  }

  _catMaterials(cat) {
    if (cat === 'VIP')     return [this.mats.cushionVIP,     this.mats.headStripVIP];
    if (cat === 'Premium') return [this.mats.cushionPremium, this.mats.headStripPrem];
    return [this.mats.cushionNormal, this.mats.headStripNorm];
  }

  _hallDims() {
    const totalRows = Math.max(this.rows.length, 5);
    const perRow    = Math.max(this.seatsPerRow, 6);
    const hallHalfW = Math.max(this.isIMAX ? 11.2 : 9.5, (perRow * COL_WIDTH + AISLE_GAP) / 2 + (this.isIMAX ? 3.5 : 2.8));
    const backZ     = FIRST_ROW_Z + totalRows * ROW_DEPTH + 4.5;
    const ceilY     = Math.max(this.isIMAX ? 10.6 : 8.8, totalRows * RISER_STEP + (this.isIMAX ? 7.2 : 5.8));
    return { totalRows, perRow, hallHalfW, backZ, ceilY };
  }

  _buildHall() {
    const sc = this.scene;
    const { totalRows, hallHalfW, backZ, ceilY } = this._hallDims();
    const hallW   = hallHalfW * 2;
    const hallLen = backZ - (SCREEN_Z - 2.5);
    const midZ    = (backZ + SCREEN_Z - 2.5) / 2;

    /* Main plush cinema floor carpet */
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x2D1022, emissive: 0x11050D, emissiveIntensity: 0.4, roughness: 0.92, metalness: 0.04,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallLen), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, midZ);
    floor.receiveShadow = true;
    sc.add(floor);

    /* Ceiling */
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0x111122, roughness: 0.92 });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(hallW, hallLen), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, ceilY, midZ);
    sc.add(ceil);

    /* Ceiling acoustic coves & Dolby Atmos overhead speakers */
    const coveColor = this.isIMAX ? 0x1D4ED8 : 0x4A1D4E;
    const coveMat = new THREE.MeshStandardMaterial({
      color: 0x242442, emissive: coveColor, emissiveIntensity: 0.62, roughness: 0.7,
    });
    const speakerMat = new THREE.MeshStandardMaterial({ color: 0x11111C, roughness: 0.5, metalness: 0.4 });
    for (let z = SCREEN_Z + 4; z < backZ - 2; z += 4.5) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(hallW - 1.2, 0.16, 0.36), coveMat);
      beam.position.set(0, ceilY - 0.1, z);
      sc.add(beam);

      if (this.isDolby) {
        [-hallHalfW * 0.42, 0, hallHalfW * 0.42].forEach(sx => {
          const pod = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.48), speakerMat);
          pod.position.set(sx, ceilY - 0.28, z);
          sc.add(pod);
        });
      }
    }

    /* Side walls + vertical acoustic panels + warm sconces */
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x16162B, roughness: 0.85 });
    const ribMat  = new THREE.MeshStandardMaterial({ color: 0x241B38, roughness: 0.75 });
    const sconceMat = new THREE.MeshStandardMaterial({
      color: 0xFFA4B6, emissive: BRAND_CORAL, emissiveIntensity: 1.0,
    });

    [-1, 1].forEach(side => {
      const wx = side * hallHalfW;
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(hallLen, ceilY + 0.5), wallMat);
      wall.position.set(wx, ceilY / 2, midZ);
      wall.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      sc.add(wall);

      for (let z = SCREEN_Z + 3; z < backZ - 1; z += 3.2) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, ceilY - 0.6, 0.7), ribMat);
        rib.position.set(wx - side * 0.09, ceilY / 2, z);
        sc.add(rib);

        const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.3, 0.1), sconceMat);
        sconce.position.set(wx - side * 0.21, 3.8, z);
        sc.add(sconce);
      }
    });

    /* Back wall + projection booth window */
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(hallW, ceilY + 0.5), wallMat);
    backWall.position.set(0, ceilY / 2, backZ);
    backWall.rotation.y = Math.PI;
    sc.add(backWall);

    const boothWin = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 0.9),
      new THREE.MeshBasicMaterial({ color: 0x7BA4FF, transparent: true, opacity: 0.5 })
    );
    boothWin.position.set(0, ceilY - 1.3, backZ - 0.05);
    boothWin.rotation.y = Math.PI;
    sc.add(boothWin);

    /* Volumetric projector beam cone */
    const beamLen = Math.hypot(backZ - SCREEN_Z, (ceilY - 1.3) - 4.7);
    const beamGeo = new THREE.ConeGeometry(4.2, beamLen, 24, 1, true);
    beamGeo.translate(0, -beamLen / 2, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xA8C8FF,
      transparent: true,
      opacity: 0.032,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, ceilY - 1.3, backZ - 0.15);
    beam.lookAt(0, 4.7, SCREEN_Z);
    sc.add(beam);

    /* Screen stage, risers, seats, lights */
    this._buildScreen(hallW, hallHalfW);
    this._buildRisersAndAisles(totalRows, hallW);
    this._buildSeats();
    this._buildLighting(hallHalfW, backZ, ceilY);

    /* Selected-seat beacons sit on Layer 1 (shown in Aerial & Total, hidden in Seat View) */
    sc.add(this.beaconGroup);
  }

  _buildScreen(hallW, hallHalfW) {
    const sc = this.scene;
    const screenW = Math.min(this.isIMAX ? 21.8 : 18.6, hallW - (this.isIMAX ? 1.2 : 2.2));
    const screenH = this.isIMAX ? 9.2 : 7.4;
    const curveD  = this.isIMAX ? 1.65 : 1.0;
    const screenY = this.isIMAX ? 5.55 : 4.75;

    /* Matte stage apron beneath screen */
    const stageMat = new THREE.MeshStandardMaterial({ color: 0x0A0A14, roughness: 0.9 });
    const stage = new THREE.Mesh(new THREE.BoxGeometry(hallW, 0.75, 2.2), stageMat);
    stage.position.set(0, 0.375, SCREEN_Z + 0.6);
    sc.add(stage);

    /* Subtle stage footlight bar (IMAX laser cyan-blue or SpotOn coral) */
    const footLightBar = new THREE.Mesh(
      new THREE.BoxGeometry(screenW * 0.92, 0.06, 0.08),
      new THREE.MeshBasicMaterial({ color: this.isIMAX ? 0x38BDF8 : BRAND_CORAL, transparent: true, opacity: 0.8 })
    );
    footLightBar.position.set(0, 0.78, SCREEN_Z + 1.55);
    sc.add(footLightBar);

    /* Curved black backing frame */
    const frameGeo = this._makeCurvedPlane(screenW + 0.9, screenH + 0.7, 36, curveD + 0.05);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x04040A, roughness: 0.95 });
    const frameMesh = new THREE.Mesh(frameGeo, frameMat);
    frameMesh.position.set(0, screenY, SCREEN_Z - 0.12);
    sc.add(frameMesh);

    /* Side acoustic velvet curtains */
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0x5C122A, emissive: 0x1C040B, emissiveIntensity: 0.4, roughness: 0.85,
    });
    [-1, 1].forEach(side => {
      const cw = Math.max(0.8, hallHalfW - screenW / 2 - 0.1);
      const curtain = new THREE.Mesh(new THREE.BoxGeometry(cw, screenH + 1.4, 0.4), curtainMat);
      curtain.position.set(side * (screenW / 2 + cw / 2 + 0.2), screenY, SCREEN_Z + 0.55);
      sc.add(curtain);

      /* Exit sign */
      const exitSign = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.32, 0.08),
        new THREE.MeshBasicMaterial({ color: 0x22C55E })
      );
      exitSign.position.set(side * (hallHalfW - 0.8), 2.3, SCREEN_Z + 2.2);
      sc.add(exitSign);
    });

    /* Curved cinema screen surface with non-mirrored canvas texture */
    this._screenTex = this._createScreenTexture();
    this._screenMat = new THREE.MeshStandardMaterial({
      map: this._screenTex,
      emissiveMap: this._screenTex,
      emissive: new THREE.Color(0xFFFFFF),
      emissiveIntensity: 0.95,
      roughness: 0.65,
      metalness: 0.04,
    });
    const screenGeo = this._makeCurvedPlane(screenW, screenH, 36, curveD);
    this._screenMesh = new THREE.Mesh(screenGeo, this._screenMat);
    this._screenMesh.position.set(0, screenY, SCREEN_Z);
    sc.add(this._screenMesh);

    /* Dynamic screen bounce light onto auditorium */
    this._screenLight = new THREE.PointLight(this.isIMAX ? 0x60A5FA : 0x7DA8FF, this.isIMAX ? 3.8 : 3.2, 36, 1.35);
    this._screenLight.position.set(0, screenY, SCREEN_Z + 2.2);
    sc.add(this._screenLight);
  }

  _makeCurvedPlane(width, height, segs, curveDepth) {
    const geo = new THREE.PlaneGeometry(width, height, segs, 1);
    const pos = geo.attributes.position;
    const halfW = width / 2;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getX(i) / halfW;
      pos.setZ(i, (t * t) * curveDepth);
    }
    geo.computeVertexNormals();
    return geo;
  }

  _createScreenTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 512;
    const cx = cv.getContext('2d');

    const bg = cx.createRadialGradient(512, 230, 40, 512, 256, 620);
    bg.addColorStop(0, '#1C2E68');
    bg.addColorStop(0.45, '#1D133C');
    bg.addColorStop(1, '#080B1A');
    cx.fillStyle = bg;
    cx.fillRect(0, 0, 1024, 512);

    const glow = cx.createRadialGradient(512, 260, 10, 512, 260, 340);
    glow.addColorStop(0, 'rgba(248, 68, 100, 0.34)');
    glow.addColorStop(1, 'rgba(248, 68, 100, 0)');
    cx.fillStyle = glow;
    cx.fillRect(0, 0, 1024, 512);

    cx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    cx.fillRect(0, 0, 1024, 42);
    cx.fillRect(0, 470, 1024, 42);

    cx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    cx.lineWidth = 3;
    const m = 56;
    cx.strokeRect(m, m, 1024 - m * 2, 512 - m * 2);

    cx.font = '800 26px "Nunito", Arial, sans-serif';
    cx.fillStyle = '#F84464';
    cx.textAlign = 'center';
    cx.fillText('SPOTON • 180° SCREEN PREVIEW', 512, 165);

    const title = (this.movieTitle || 'NOW SHOWING').toUpperCase().slice(0, 26);
    cx.font = '900 58px "Nunito", Arial, sans-serif';
    cx.fillStyle = '#FFFFFF';
    cx.shadowColor = 'rgba(248, 68, 100, 0.65)';
    cx.shadowBlur = 24;
    cx.fillText(title, 512, 255);
    cx.shadowBlur = 0;

    cx.font = '600 24px "Nunito", Arial, sans-serif';
    cx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    cx.fillText(`${this.venueName}  •  ${this.screenName}`, 512, 330);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildRisersAndAisles(totalRows, hallW) {
    const sc = this.scene;
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x22142B, roughness: 0.85 });
    const stepEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xFBBF24, emissive: 0xD97706, emissiveIntensity: 0.65,
    });
    const ledMat  = new THREE.MeshStandardMaterial({
      color: 0xFF8FA3, emissive: BRAND_CORAL, emissiveIntensity: 0.9,
    });

    const aisleX = this.seatsPerRow % 2 === 1 ? -COL_WIDTH * 0.5 : 0;

    for (let r = 0; r < totalRows; r++) {
      const topY = r * RISER_STEP;
      const z    = FIRST_ROW_Z + r * ROW_DEPTH;

      if (topY > 0) {
        const riser = new THREE.Mesh(
          new THREE.BoxGeometry(hallW - 0.3, topY + 0.04, ROW_DEPTH + 0.08),
          stepMat
        );
        riser.position.set(0, topY / 2, z + 0.05);
        riser.receiveShadow = true;
        sc.add(riser);

        /* Warm LED step edge along front of each tiered riser */
        const nosing = new THREE.Mesh(new THREE.BoxGeometry(hallW - 0.6, 0.035, 0.05), stepEdgeMat);
        nosing.position.set(0, topY + 0.02, z - ROW_DEPTH * 0.48);
        sc.add(nosing);
      }

      [-AISLE_GAP * 0.46, AISLE_GAP * 0.46].forEach(dx => {
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, ROW_DEPTH * 0.82), ledMat);
        led.position.set(aisleX + dx, topY + 0.03, z);
        sc.add(led);
      });

      const rowName = this.rows[r] || String.fromCharCode(65 + r);
      const badgeTex = this._makeRowBadgeTexture(rowName);
      const badgeMat = new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true });
      const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), badgeMat);
      badge.rotation.x = -Math.PI / 2;
      badge.position.set(aisleX, topY + 0.035, z);
      sc.add(badge);
    }
  }

  _makeRowBadgeTexture(letter) {
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const cx = cv.getContext('2d');
    cx.fillStyle = 'rgba(20, 20, 34, 0.9)';
    cx.beginPath();
    cx.arc(32, 32, 26, 0, Math.PI * 2);
    cx.fill();
    cx.strokeStyle = 'rgba(248, 68, 100, 0.7)';
    cx.lineWidth = 3;
    cx.stroke();
    cx.font = '800 30px Arial, sans-serif';
    cx.fillStyle = '#FFFFFF';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText(letter, 32, 33);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  _buildSeats() {
    const sc        = this.scene;
    const totalRows = this.rows.length;
    const perRow    = this.seatsPerRow;

    const cushionGeo = new THREE.BoxGeometry(0.66, 0.14, 0.58);
    const backGeo    = new THREE.BoxGeometry(0.66, 0.70, 0.12);
    const stripGeo   = new THREE.BoxGeometry(0.48, 0.07, 0.13);
    const armGeo     = new THREE.BoxGeometry(0.08, 0.18, 0.48);
    const legGeo     = new THREE.BoxGeometry(0.10, 0.36, 0.12);

    this.rows.forEach((rowName, r) => {
      const cat = this.rowToCategory[rowName] || 'Normal';
      const [cushMat, stripMat] = this._catMaterials(cat);

      for (let c = 0; c < perRow; c++) {
        const seatId = `${rowName}${c + 1}`;
        const pos    = seatWorldPos(r, c, totalRows, perRow);

        const cushion = new THREE.Mesh(cushionGeo, cushMat);
        cushion.position.set(pos.x, pos.y + 0.05, pos.z);
        cushion.castShadow = true;
        sc.add(cushion);

        /* Backrest sits BEHIND cushion (+Z), tilted slightly backwards */
        const back = new THREE.Mesh(backGeo, cushMat);
        back.position.set(pos.x, pos.y + 0.42, pos.z + 0.28);
        back.rotation.x = 0.10;
        back.castShadow = true;
        sc.add(back);

        const headStrip = new THREE.Mesh(stripGeo, stripMat);
        headStrip.position.set(pos.x, pos.y + 0.78, pos.z + 0.31);
        headStrip.rotation.x = 0.10;
        sc.add(headStrip);

        [-0.35, 0.35].forEach(dx => {
          const arm = new THREE.Mesh(armGeo, this.mats.armrest);
          arm.position.set(pos.x + dx, pos.y + 0.22, pos.z + 0.04);
          sc.add(arm);
        });
        const stand = new THREE.Mesh(legGeo, this.mats.armrest);
        stand.position.set(pos.x, pos.y - 0.18, pos.z + 0.06);
        sc.add(stand);

        this.seatMeshes.set(seatId, { cushion, back, headStrip, cat, rowIdx: r, colIdx: c });
      }
    });
  }

  _buildLighting(hallHalfW, backZ, ceilY) {
    const sc = this.scene;

    sc.add(new THREE.HemisphereLight(0xDCE6FF, 0x3D1C2E, 1.35));
    sc.add(new THREE.AmbientLight(0x5B6790, 0.85));

    const domeGeo = new THREE.SphereGeometry(0.16, 8, 8);
    const domeMat = new THREE.MeshBasicMaterial({ color: 0xFFF3D6 });

    const lightCols = [-hallHalfW * 0.55, 0, hallHalfW * 0.55];
    const lightZs   = [FIRST_ROW_Z + 1, (FIRST_ROW_Z + backZ) * 0.55, backZ - 3];

    lightCols.forEach(x => {
      lightZs.forEach(z => {
        const pt = new THREE.PointLight(0xFFE4C4, 2.4, 26, 1.3);
        pt.position.set(x, ceilY - 0.25, z);
        sc.add(pt);

        const dome = new THREE.Mesh(domeGeo, domeMat);
        dome.position.set(x, ceilY - 0.08, z);
        sc.add(dome);
      });
    });

    const rearFill = new THREE.DirectionalLight(0xCBD5E1, 0.85);
    rearFill.position.set(0, ceilY, backZ);
    sc.add(rearFill);
  }

  syncSeatStates({ bookedSet, lockedSet, selectedSeats, hoveredSeatId, recommendedSet, friendMap }) {
    const selectedSet = new Set((selectedSeats || []).map(s => s.seat || s));
    const recSet      = recommendedSet instanceof Set ? recommendedSet : new Set(recommendedSet || []);
    const frMap       = friendMap instanceof Map ? friendMap : new Map();

    this.seatMeshes.forEach((parts, seatId) => {
      let cMat, sMat;
      if (selectedSet.has(seatId)) {
        cMat = this.mats.cushionSelected;
        sMat = this.mats.headStripSel;
      } else if (hoveredSeatId === seatId) {
        cMat = this.mats.cushionHovered;
        sMat = this.mats.headStripSel;
      } else if (frMap.has(seatId)) {
        cMat = this.mats.cushionFriend;
        sMat = this.mats.headStripFriend;
      } else if (bookedSet && bookedSet.has(seatId)) {
        cMat = this.mats.cushionBooked;
        sMat = this.mats.headStripBooked;
      } else if (lockedSet && lockedSet.has(seatId)) {
        cMat = this.mats.cushionLocked;
        sMat = this.mats.headStripBooked;
      } else if (recSet.has(seatId)) {
        cMat = this.mats.cushionRecommended;
        sMat = this.mats.headStripRec;
      } else {
        [cMat, sMat] = this._catMaterials(parts.cat);
      }
      parts.cushion.material   = cMat;
      parts.back.material      = cMat;
      parts.headStrip.material = sMat;
    });

    this._syncBeacons(selectedSet, hoveredSeatId, frMap, recSet);
  }

  _syncBeacons(selectedSet, hoveredSeatId, frMap, recSet) {
    while (this.beaconGroup.children.length > 0) {
      const child = this.beaconGroup.children[0];
      this.beaconGroup.remove(child);
      if (child.material && child.material.map) child.material.map.dispose();
      if (child.material) child.material.dispose();
      if (child.geometry) child.geometry.dispose();
    }
    this.beaconPool = [];

    const targets = new Map();
    selectedSet.forEach(s => targets.set(s, { label: s, kind: 'selected', color: BRAND_CORAL }));
    if (hoveredSeatId && !targets.has(hoveredSeatId)) {
      targets.set(hoveredSeatId, { label: hoveredSeatId, kind: 'hover', color: 0xFF9EBB });
    }
    if (frMap) {
      frMap.forEach((friendName, s) => {
        if (!targets.has(s)) {
          targets.set(s, { label: `${s}·${String(friendName).slice(0, 6)}`, kind: 'friend', color: 0x38BDF8 });
        }
      });
    }
    if (recSet) {
      recSet.forEach(s => {
        if (!targets.has(s)) {
          targets.set(s, { label: `★${s}`, kind: 'rec', color: 0x06B6D4 });
        }
      });
    }

    const totalRows = this.rows.length;
    const perRow    = this.seatsPerRow;

    targets.forEach((meta, seatId) => {
      const parts = this.seatMeshes.get(seatId);
      if (!parts) return;
      const isSelected = meta.kind === 'selected';
      const pos = seatWorldPos(parts.rowIdx, parts.colIdx, totalRows, perRow);

      const ringGeo = new THREE.RingGeometry(0.40, 0.52, 24);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: meta.color, side: THREE.DoubleSide, transparent: true, opacity: isSelected ? 0.95 : 0.72,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(pos.x, pos.y + 0.02, pos.z);
      ring.layers.set(1);
      this.beaconGroup.add(ring);

      const pillarGeo = new THREE.CylinderGeometry(0.05, 0.14, 1.4, 12, 1, true);
      const pillarMat = new THREE.MeshBasicMaterial({
        color: meta.color, transparent: true, opacity: isSelected ? 0.36 : 0.24, side: THREE.DoubleSide,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(pos.x, pos.y + 1.35, pos.z);
      pillar.layers.set(1);
      this.beaconGroup.add(pillar);

      const sprite = this._makeSeatSprite(meta.label, meta.kind);
      sprite.position.set(pos.x, pos.y + 2.25, pos.z);
      sprite.layers.set(1);
      this.beaconGroup.add(sprite);

      this.beaconPool.push({ ring, pillar, sprite, baseY: pos.y + 2.25 });
    });
  }

  _makeSeatSprite(label, kind) {
    const cv = document.createElement('canvas');
    cv.width = 180;
    cv.height = 72;
    const cx = cv.getContext('2d');

    cx.fillStyle = kind === 'selected'
      ? '#F84464'
      : kind === 'friend'
        ? '#0284C7'
        : kind === 'rec'
          ? '#0891B2'
          : 'rgba(20, 20, 35, 0.9)';
    cx.beginPath();
    if (cx.roundRect) {
      cx.roundRect(8, 8, 164, 52, 26);
    } else {
      cx.rect(8, 8, 164, 52);
    }
    cx.fill();
    cx.strokeStyle = '#FFFFFF';
    cx.lineWidth = 3;
    cx.stroke();

    cx.font = '900 28px "Nunito", Arial, sans-serif';
    cx.fillStyle = '#FFFFFF';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText(label, 90, 35);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp  = new THREE.Sprite(mat);
    sp.scale.set(1.38, 0.56, 1);
    return sp;
  }

  animate(dt) {
    this._phase += dt;
    const flicker = 0.86 + Math.sin(this._phase * 4.5) * 0.06 + Math.sin(this._phase * 1.9) * 0.06;
    if (this._screenMat)   this._screenMat.emissiveIntensity = flicker;
    if (this._screenLight) this._screenLight.intensity       = 3.1 * flicker;

    const pulse = 1 + Math.sin(this._phase * 4.2) * 0.1;
    const bob   = Math.sin(this._phase * 3.0) * 0.14;
    this.beaconPool.forEach(b => {
      b.ring.scale.set(pulse, pulse, 1);
      b.sprite.position.y = b.baseY + bob;
    });
  }

  getOverviewMetrics() {
    const { totalRows, hallHalfW, backZ, ceilY } = this._hallDims();
    const centerZ = FIRST_ROW_Z + ((totalRows - 1) * ROW_DEPTH) / 2;
    return {
      totalRows,
      hallHalfW,
      backZ,
      ceilY,
      centerZ,
      aerialCenterZ: (SCREEN_Z + backZ) / 2 + 1.0,
    };
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   1. COMPACT SIDEBAR VIEWER (hover + quick 3-angle preview)
   ═══════════════════════════════════════════════════════════════════════ */
export class Theatre3DViewer {
  constructor(containerId, opts = {}) {
    this.container = document.getElementById(containerId);
    if (!this.container) throw new Error(`Theatre3DViewer: #${containerId} not found`);

    const W = this.container.clientWidth  || 380;
    const H = this.container.clientHeight || 240;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(W, H);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.container.appendChild(this.renderer.domElement);

    this.world  = new CinemaWorld(opts);
    this.camera = new THREE.PerspectiveCamera(74, W / H, 0.1, 140);

    this._mode       = 'seat'; // 'seat' | 'aerial' | 'total'
    this._panYaw     = 0;
    this._panPitch   = 0.08;
    this._isDragging = false;
    this._lastX      = 0;
    this._lastY      = 0;
    this._rowIdx     = Math.floor((opts.rows?.length || 5) / 2);
    this._colIdx     = Math.floor((opts.seatsPerRow || 8) / 2);
    this._paused     = false;
    this._clock      = new THREE.Clock();

    this._applyCamera();
    this._bindEvents();
    this._animate();
  }

  setState({ rows, seatsPerRow, rowToCategory, screenTags, bookedSet, lockedSet, selectedSeats, hoveredSeatId, recommendedSet, friendMap }) {
    const tagsChanged = Array.isArray(screenTags) && JSON.stringify(screenTags) !== JSON.stringify(this.world.screenTags);
    if ((rows && seatsPerRow && (rows.length !== this.world.rows.length || seatsPerRow !== this.world.seatsPerRow)) || tagsChanged) {
      this.world = new CinemaWorld({
        rows: rows || this.world.rows,
        seatsPerRow: seatsPerRow || this.world.seatsPerRow,
        rowToCategory: rowToCategory || this.world.rowToCategory,
        screenTags: screenTags || this.world.screenTags,
        movieTitle: this.world.movieTitle,
        venueName:  this.world.venueName,
        screenName: this.world.screenName,
      });
    }
    this.world.syncSeatStates({ bookedSet, lockedSet, selectedSeats, hoveredSeatId, recommendedSet, friendMap });
  }

  setSeat(rowIdx, colIdx) {
    this._rowIdx   = rowIdx;
    this._colIdx   = colIdx;
    this._panYaw   = 0;
    this._panPitch = this._mode === 'aerial' ? 1.28 : this._mode === 'total' ? 0.34 : 0.08;
    this._applyCamera();
  }

  setMode(mode) {
    this._mode = mode || 'seat';
    this._panYaw = 0;
    this._panPitch = mode === 'aerial' ? 1.28 : mode === 'total' ? 0.34 : 0.08;
    this._applyCamera();
  }

  _applyCamera() {
    const ov = this.world.getOverviewMetrics();
    if (this._mode === 'aerial') {
      this.camera.fov = 52;
      this.camera.layers.enable(0);
      this.camera.layers.enable(1);
      const r = Math.max(19, ov.totalRows * 1.65 + 10);
      const x = Math.sin(this._panYaw) * r * Math.cos(this._panPitch);
      const z = ov.aerialCenterZ + Math.cos(this._panYaw) * r * Math.cos(this._panPitch);
      const y = Math.max(8, r * Math.sin(this._panPitch));
      this.camera.position.set(x, y, z);
      this.camera.lookAt(0, 0.8, ov.aerialCenterZ - 1.5);
    } else if (this._mode === 'total') {
      this.camera.fov = 62;
      this.camera.layers.enable(0);
      this.camera.layers.enable(1);
      const r = Math.max(18, ov.totalRows * 1.4 + 12);
      const yaw = 0.52 + this._panYaw;
      const pitch = Math.max(0.12, Math.min(0.95, this._panPitch));
      this.camera.position.set(
        Math.sin(yaw) * r * Math.cos(pitch),
        2.6 + Math.sin(pitch) * r,
        (ov.centerZ - 2.0) + Math.cos(yaw) * r * Math.cos(pitch)
      );
      this.camera.lookAt(0, 2.5, (SCREEN_Z + ov.centerZ) * 0.45);
    } else {
      this.camera.fov = 76;
      this.camera.layers.set(0);
      const pos = seatWorldPos(this._rowIdx, this._colIdx, this.world.rows.length, this.world.seatsPerRow);
      this.camera.position.set(pos.x, pos.y + 0.85, pos.z + 0.08);
      const base = new THREE.Vector3(0, 4.6, SCREEN_Z).sub(this.camera.position).normalize();
      const cosY = Math.cos(this._panYaw), sinY = Math.sin(this._panYaw);
      const rx = base.x * cosY - base.z * sinY;
      const rz = base.x * sinY + base.z * cosY;
      const ry = Math.max(-0.45, Math.min(0.55, base.y + this._panPitch));
      this.camera.lookAt(this.camera.position.x + rx, this.camera.position.y + ry, this.camera.position.z + rz);
    }
    this.camera.updateProjectionMatrix();
  }

  _bindEvents() {
    const el = this.renderer.domElement;
    el.style.cursor = 'grab';

    el.addEventListener('pointerdown', e => {
      this._isDragging = true;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    });
    const endDrag = () => {
      this._isDragging = false;
      el.style.cursor = 'grab';
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('pointermove', e => {
      if (!this._isDragging) return;
      const dx = e.clientX - this._lastX;
      const dy = e.clientY - this._lastY;
      this._lastX = e.clientX;
      this._lastY = e.clientY;
      this._panYaw -= dx * 0.006;
      if (this._mode === 'seat') {
        this._panYaw = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this._panYaw));
        this._panPitch = Math.max(-0.35, Math.min(0.45, this._panPitch + dy * 0.004));
      } else {
        this._panPitch = Math.max(0.2, Math.min(1.48, this._panPitch + dy * 0.005));
      }
      this._applyCamera();
    });

    this._ro = new ResizeObserver(() => this._onResize());
    this._ro.observe(this.container);
  }

  _onResize() {
    const W = this.container.clientWidth;
    const H = this.container.clientHeight || 240;
    if (!W || !H) return;
    this.renderer.setSize(W, H);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
  }

  pause()  { this._paused = true; }
  resume() {
    this._paused = false;
    this._clock.getDelta();
    this._onResize();
  }

  _animate() {
    this._animId = requestAnimationFrame(() => this._animate());
    if (this._paused) return;
    const dt = Math.min(this._clock.getDelta(), 0.1);
    this.world.animate(dt);
    this.renderer.render(this.world.scene, this.camera);
  }

  destroy() {
    if (this._animId) cancelAnimationFrame(this._animId);
    if (this._ro) this._ro.disconnect();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   2. FULL-WINDOW 3-ANGLE VIEWER (1. Aerial, 2. Seat, 3. Total Theatre)
   Uses ONE WebGLRenderer with scissor/viewport for 3 independent cameras!
   ═══════════════════════════════════════════════════════════════════════ */
export class FullWindowTheatreViewer {
  constructor(canvasHostId, opts = {}) {
    this.host = document.getElementById(canvasHostId);
    if (!this.host) throw new Error(`FullWindowTheatreViewer: #${canvasHostId} not found`);

    const W = Math.max(this.host.clientWidth, 320);
    const H = Math.max(this.host.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(W, H);
    this.renderer.setClearColor(0x0B0B14, 1);
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    this.host.prepend(this.renderer.domElement);

    this.world = new CinemaWorld(opts);

    this.cams = {
      aerial: new THREE.PerspectiveCamera(50, 1, 0.2, 160),
      seat:   new THREE.PerspectiveCamera(78, 1, 0.1, 140),
      total:  new THREE.PerspectiveCamera(62, 1, 0.2, 160),
    };
    this.cams.aerial.layers.enable(0);
    this.cams.aerial.layers.enable(1);
    this.cams.seat.layers.set(0);
    this.cams.total.layers.enable(0);
    this.cams.total.layers.enable(1);

    this.ctrl = {
      aerial: { yaw: 0.0,  pitch: 1.32, zoom: 1.0 },
      seat:   { yaw: 0.0,  pitch: 0.06, rowIdx: 2, colIdx: 3 },
      total:  { yaw: 0.54, pitch: 0.36, zoom: 1.0 },
    };

    this.panes   = {};
    this._paused = true;
    this._clock  = new THREE.Clock();

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.host);
    this._animate();
  }

  attachPanes(paneMap) {
    this.panes = paneMap;
    Object.entries(paneMap).forEach(([key, el]) => {
      if (el) this._bindPaneInput(el, key);
    });
  }

  _bindPaneInput(el, key) {
    let dragging = false;
    let lx = 0, ly = 0;

    el.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
    });
    const endDrag = () => {
      dragging = false;
      el.style.cursor = 'grab';
    };
    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lx;
      const dy = e.clientY - ly;
      lx = e.clientX;
      ly = e.clientY;
      const st = this.ctrl[key];
      if (!st) return;

      if (key === 'seat') {
        st.yaw   = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, st.yaw - dx * 0.0055));
        st.pitch = Math.max(-0.35, Math.min(0.45, st.pitch + dy * 0.004));
      } else if (key === 'aerial') {
        st.yaw   = Math.max(-1.4, Math.min(1.4, st.yaw - dx * 0.006));
        st.pitch = Math.max(0.65, Math.min(1.52, st.pitch + dy * 0.005));
      } else {
        st.yaw   -= dx * 0.006;
        st.pitch = Math.max(0.10, Math.min(1.15, st.pitch + dy * 0.005));
      }
    });
    el.addEventListener('wheel', e => {
      if (key === 'seat') return;
      e.preventDefault();
      const st = this.ctrl[key];
      st.zoom = Math.max(0.55, Math.min(1.65, st.zoom + e.deltaY * 0.001));
    }, { passive: false });
  }

  resetCamera(key) {
    if (key === 'aerial') Object.assign(this.ctrl.aerial, { yaw: 0.0, pitch: 1.32, zoom: 1.0 });
    if (key === 'seat')   Object.assign(this.ctrl.seat,   { yaw: 0.0, pitch: 0.06 });
    if (key === 'total')  Object.assign(this.ctrl.total,  { yaw: 0.54, pitch: 0.36, zoom: 1.0 });
  }

  setState({ rows, seatsPerRow, rowToCategory, screenTags, bookedSet, lockedSet, selectedSeats, focusSeat, recommendedSet, friendMap }) {
    const tagsChanged = Array.isArray(screenTags) && JSON.stringify(screenTags) !== JSON.stringify(this.world.screenTags);
    if ((rows && seatsPerRow && (rows.length !== this.world.rows.length || seatsPerRow !== this.world.seatsPerRow)) || tagsChanged) {
      this.world = new CinemaWorld({
        rows: rows || this.world.rows,
        seatsPerRow: seatsPerRow || this.world.seatsPerRow,
        rowToCategory: rowToCategory || this.world.rowToCategory,
        screenTags: screenTags || this.world.screenTags,
        movieTitle: this.world.movieTitle,
        venueName:  this.world.venueName,
        screenName: this.world.screenName,
      });
    }
    this.world.syncSeatStates({
      bookedSet,
      lockedSet,
      selectedSeats,
      hoveredSeatId: focusSeat?.seat,
      recommendedSet,
      friendMap,
    });
    if (focusSeat) {
      this.ctrl.seat.rowIdx = focusSeat.rowIdx ?? 0;
      this.ctrl.seat.colIdx = focusSeat.colIdx ?? 0;
      this.ctrl.seat.yaw    = 0;
      this.ctrl.seat.pitch  = 0.06;
    }
  }

  _updateCameras() {
    const ov = this.world.getOverviewMetrics();

    {
      const st = this.ctrl.aerial;
      const r  = Math.max(21, ov.totalRows * 1.7 + 12) * st.zoom;
      const x  = Math.sin(st.yaw) * r * Math.cos(st.pitch);
      const z  = ov.aerialCenterZ + Math.cos(st.yaw) * r * Math.cos(st.pitch);
      const y  = Math.max(8, r * Math.sin(st.pitch));
      this.cams.aerial.position.set(x, y, z);
      this.cams.aerial.lookAt(0, 0.8, ov.aerialCenterZ - 1.2);
    }

    {
      const st  = this.ctrl.seat;
      const pos = seatWorldPos(st.rowIdx, st.colIdx, this.world.rows.length, this.world.seatsPerRow);
      this.cams.seat.position.set(pos.x, pos.y + 0.85, pos.z + 0.08);
      const base = new THREE.Vector3(0, 4.6, SCREEN_Z).sub(this.cams.seat.position).normalize();
      const cosY = Math.cos(st.yaw), sinY = Math.sin(st.yaw);
      const rx = base.x * cosY - base.z * sinY;
      const rz = base.x * sinY + base.z * cosY;
      const ry = Math.max(-0.45, Math.min(0.55, base.y + st.pitch));
      this.cams.seat.lookAt(
        this.cams.seat.position.x + rx,
        this.cams.seat.position.y + ry,
        this.cams.seat.position.z + rz
      );
    }

    {
      const st = this.ctrl.total;
      const r  = Math.max(19, ov.totalRows * 1.45 + 13) * st.zoom;
      const x  = Math.sin(st.yaw) * r * Math.cos(st.pitch);
      const z  = (ov.centerZ - 2.0) + Math.cos(st.yaw) * r * Math.cos(st.pitch);
      const y  = 2.6 + Math.sin(st.pitch) * r;
      this.cams.total.position.set(x, y, z);
      this.cams.total.lookAt(0, 2.5, (SCREEN_Z + ov.centerZ) * 0.45);
    }
  }

  resize() {
    const W = this.host.clientWidth;
    const H = this.host.clientHeight;
    if (!W || !H) return;
    this.renderer.setSize(W, H);
  }

  pause()  { this._paused = true; }
  resume() {
    this._paused = false;
    this._clock.getDelta();
    requestAnimationFrame(() => this.resize());
  }

  _animate() {
    this._animId = requestAnimationFrame(() => this._animate());
    if (this._paused) return;

    const dt = Math.min(this._clock.getDelta(), 0.1);
    this.world.animate(dt);
    this._updateCameras();

    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    if (!canvasRect.width || !canvasRect.height) return;

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, canvasRect.width, canvasRect.height);
    this.renderer.clear(true, true, false);
    this.renderer.setScissorTest(true);

    ['aerial', 'seat', 'total'].forEach(key => {
      const pane = this.panes[key];
      const cam  = this.cams[key];
      if (!pane || !cam) return;

      const rect = pane.getBoundingClientRect();
      if (rect.width <= 2 || rect.height <= 2) return;

      const left   = Math.round(rect.left - canvasRect.left);
      const bottom = Math.round(canvasRect.bottom - rect.bottom);
      const width  = Math.round(rect.width);
      const height = Math.round(rect.height);

      cam.aspect = width / Math.max(height, 1);
      cam.updateProjectionMatrix();

      this.renderer.setViewport(left, bottom, width, height);
      this.renderer.setScissor(left, bottom, width, height);
      this.renderer.clearDepth();
      this.renderer.render(this.world.scene, cam);
    });
  }

  destroy() {
    if (this._animId) cancelAnimationFrame(this._animId);
    if (this._ro) this._ro.disconnect();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

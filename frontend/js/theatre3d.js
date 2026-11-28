/**
 * Theatre3DViewer — SpotOn 3D Seat Preview
 * Uses Three.js to render a realistic cinema interior.
 * Camera is placed at the selected seat's position looking toward the screen.
 * User can drag/touch to pan left/right (±90°).
 *
 * Usage:
 *   const viewer = new Theatre3DViewer('containerId', { totalRows: 8, seatsPerRow: 10 });
 *   viewer.setSeat(rowIndex, colIndex, totalRows, totalCols, 'VIP');
 *   viewer.destroy();
 */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

/* ─── category colours ───────────────────────────────────────────── */
const CAT_COLOR = {
  VIP:     0xD4AF37,
  Premium: 0x8B5CF6,
  Normal:  0x3DA84A,
};
const CAT_LABEL = {
  VIP:     '👑 VIP',
  Premium: '💎 Premium',
  Normal:  '🎬 Normal',
};

export class Theatre3DViewer {
  /**
   * @param {string} containerId – id of the wrapper <div>
   * @param {{ totalRows?: number, seatsPerRow?: number }} opts
   */
  constructor(containerId, opts = {}) {
    this.container = document.getElementById(containerId);
    if (!this.container) throw new Error(`Theatre3DViewer: element #${containerId} not found`);

    this.opts = {
      totalRows:   opts.totalRows   || 10,
      seatsPerRow: opts.seatsPerRow || 12,
    };

    /* Pan state */
    this._panAngle  = 0;   // radians, ±π/2
    this._isDragging = false;
    this._lastX      = 0;

    /* Current seat */
    this._rowIdx = 0;
    this._colIdx = 0;
    this._category = 'Normal';

    this._init();
  }

  /* ══════════════════════════════════════════════
     INIT
  ══════════════════════════════════════════════ */
  _init() {
    const W = this.container.clientWidth  || 380;
    const H = this.container.clientHeight || 240;

    /* Renderer */
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(W, H);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping       = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.container.appendChild(this.renderer.domElement);

    /* Scene */
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x08080F);
    this.scene.fog         = new THREE.Fog(0x08080F, 18, 45);

    /* Camera (placed at seat position, looking at screen) */
    this.camera = new THREE.PerspectiveCamera(75, W / H, 0.1, 100);

    /* Build geometry */
    this._buildTheatre();

    /* Lighting */
    this._buildLighting();

    /* Screen emissive glow update */
    this._buildScreenContent();

    /* Events */
    this._bindEvents();

    /* Start render loop */
    this._animId = null;
    this._animate();
  }

  /* ══════════════════════════════════════════════
     GEOMETRY
  ══════════════════════════════════════════════ */
  _buildTheatre() {
    const sc = this.scene;

    /* ── Floor ── */
    const floorGeo  = new THREE.PlaneGeometry(30, 30);
    const floorMat  = new THREE.MeshStandardMaterial({
      color: 0x0D0D18, roughness: 1, metalness: 0,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    sc.add(floor);

    /* ── Stepped risers (raked seating) ── */
    const stepMat = new THREE.MeshStandardMaterial({ color: 0x111120, roughness: 0.9 });
    for (let r = 0; r < 12; r++) {
      const riserH = r * 0.14;
      const riserZ = 3 + r * 1.6;
      const riser  = new THREE.Mesh(new THREE.BoxGeometry(28, 0.08, 1.4), stepMat);
      riser.position.set(0, riserH, riserZ);
      riser.receiveShadow = true;
      sc.add(riser);
    }

    /* ── Ceiling ── */
    const ceilGeo  = new THREE.PlaneGeometry(30, 30);
    const ceilMat  = new THREE.MeshStandardMaterial({ color: 0x0A0A17, roughness: 1 });
    const ceil = new THREE.Mesh(ceilGeo, ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 7;
    sc.add(ceil);

    /* ── Side walls ── */
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x101023, roughness: 0.95 });
    [-14, 14].forEach((x, side) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(30, 9), wallMat);
      wall.position.set(x, 3.5, 0);
      wall.rotation.y = side === 0 ? Math.PI / 2 : -Math.PI / 2;
      wall.receiveShadow = true;
      sc.add(wall);

      /* Wall strips / accent moulding */
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 6, 28),
        new THREE.MeshStandardMaterial({ color: 0x1A1A33, roughness: 0.8 })
      );
      strip.position.set(x * 0.98, 3, 0);
      sc.add(strip);
    });

    /* ── Back wall ── */
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(30, 9), wallMat);
    backWall.position.set(0, 3.5, 22);
    backWall.rotation.y = Math.PI;
    sc.add(backWall);

    /* ── Cinema screen ── */
    this._buildScreen();

    /* ── Seat grid ── */
    this._seatMeshes = [];
    this._buildSeats();

    /* ── Aisle strip lights ── */
    this._buildAisleStrips();
  }

  /* ── Screen ─────────────────────────────────── */
  _buildScreen() {
    const sc = this.scene;

    /* Screen surround frame */
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x060610, roughness: 1 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(16.4, 7.4, 0.2), frameMat);
    frame.position.set(0, 4.6, -12.5);
    sc.add(frame);

    /* Screen surface (emissive) */
    this._screenMat = new THREE.MeshStandardMaterial({
      color: 0x103070,
      emissive: new THREE.Color(0x0A1E55),
      emissiveIntensity: 1.0,
      roughness: 1,
      metalness: 0,
    });
    const screenGeo = new THREE.PlaneGeometry(15.5, 6.8);
    this._screenMesh = new THREE.Mesh(screenGeo, this._screenMat);
    this._screenMesh.position.set(0, 4.5, -12.3);
    sc.add(this._screenMesh);

    /* SpotOn logo text – a glowing plane overlay */
    /* (Canvas texture for the logo text on screen) */
    const logoTex = this._makeLogoTexture();
    const logoMat = new THREE.MeshBasicMaterial({ map: logoTex, transparent: true });
    const logoMesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), logoMat);
    logoMesh.position.set(0, 4.5, -12.28);
    sc.add(logoMesh);

    /* Screen glow (point light in front of screen) */
    this._screenLight = new THREE.PointLight(0x4488FF, 2.5, 20);
    this._screenLight.position.set(0, 4.5, -11.5);
    sc.add(this._screenLight);

    /* Rectangular spotlight from projector booth */
    const proj = new THREE.SpotLight(0xDDEEFF, 1.2, 30, Math.PI / 7, 0.4, 1);
    proj.position.set(0, 7, 18);
    proj.target = this._screenMesh;
    proj.castShadow = true;
    sc.add(proj);
    sc.add(proj.target);
  }

  _makeLogoTexture() {
    const cv  = document.createElement('canvas');
    cv.width  = 512;
    cv.height = 128;
    const cx  = cv.getContext('2d');
    cx.clearRect(0, 0, 512, 128);
    cx.font      = 'bold 72px "Nunito", Arial, sans-serif';
    cx.fillStyle = 'rgba(248,68,100,0.85)';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.shadowColor  = 'rgba(248,68,100,0.6)';
    cx.shadowBlur   = 20;
    cx.fillText('SpotOn', 256, 64);
    const t = new THREE.CanvasTexture(cv);
    return t;
  }

  /* ── Seat grid ───────────────────────────────── */
  _buildSeats() {
    const sc = this.scene;
    const { totalRows, seatsPerRow } = this.opts;

    /* Seat geometry shared */
    const cushionGeo = new THREE.BoxGeometry(0.72, 0.1, 0.65);
    const backGeo    = new THREE.BoxGeometry(0.72, 0.65, 0.1);
    const legGeo     = new THREE.BoxGeometry(0.08, 0.35, 0.08);

    const seatMat = new THREE.MeshStandardMaterial({ color: 0x1A1A30, roughness: 0.8 });

    for (let r = 0; r < totalRows; r++) {
      for (let c = 0; c < seatsPerRow; c++) {
        const pos = this._seatWorldPos(r, c, totalRows, seatsPerRow);

        /* Cushion */
        const cushion = new THREE.Mesh(cushionGeo, seatMat);
        cushion.position.set(pos.x, pos.y + 0.05, pos.z);
        cushion.castShadow = true;
        sc.add(cushion);
        this._seatMeshes.push({ mesh: cushion, r, c });

        /* Back */
        const back = new THREE.Mesh(backGeo, seatMat);
        back.position.set(pos.x, pos.y + 0.42, pos.z - 0.28);
        sc.add(back);

        /* Legs */
        [-0.28, 0.28].forEach(dx => {
          const leg = new THREE.Mesh(legGeo, seatMat);
          leg.position.set(pos.x + dx, pos.y - 0.17, pos.z + 0.1);
          sc.add(leg);
        });
      }
    }
  }

  /* ── Aisle light strips ───────────────────────── */
  _buildAisleStrips() {
    const sc = this.scene;
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0x1C0A20,
      emissive: new THREE.Color(0x4A0A5E),
      emissiveIntensity: 0.6,
    });
    for (let r = 0; r < 12; r++) {
      const z = 3 + r * 1.6;
      [-5.5, 5.5].forEach(x => {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 1.3), stripMat);
        strip.position.set(x, 0.04 + r * 0.14, z);
        sc.add(strip);
      });
    }
  }

  /* ══════════════════════════════════════════════
     LIGHTING
  ══════════════════════════════════════════════ */
  _buildLighting() {
    const sc = this.scene;

    /* Ambient — dim bluish */
    sc.add(new THREE.AmbientLight(0x0A0A20, 0.6));

    /* Ceiling downlights */
    const ceilLightMat = new THREE.MeshStandardMaterial({
      color: 0xFFFFFF,
      emissive: new THREE.Color(0xCCDDFF),
      emissiveIntensity: 0.4,
    });
    [[-8, 6.8, 5], [0, 6.8, 5], [8, 6.8, 5],
     [-8, 6.8, 12], [0, 6.8, 12], [8, 6.8, 12]].forEach(([x, y, z]) => {
      const pt = new THREE.PointLight(0xBBCCFF, 0.5, 10, 2);
      pt.position.set(x, y, z);
      sc.add(pt);

      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), ceilLightMat);
      dome.position.set(x, y, z);
      sc.add(dome);
    });

    /* Warm fill from behind camera */
    const fillLight = new THREE.DirectionalLight(0x443322, 0.3);
    fillLight.position.set(0, 5, 20);
    sc.add(fillLight);
  }

  /* ══════════════════════════════════════════════
     SCREEN CONTENT ANIMATION (flicker)
  ══════════════════════════════════════════════ */
  _buildScreenContent() {
    this._screenPhase = 0;
  }

  _animateScreen(dt) {
    this._screenPhase += dt * 0.8;
    const flicker = 0.85 + Math.sin(this._screenPhase * 7.3) * 0.05
                         + Math.sin(this._screenPhase * 3.1) * 0.08;
    if (this._screenMat) {
      this._screenMat.emissiveIntensity = flicker;
    }
    if (this._screenLight) {
      this._screenLight.intensity = 2.3 * flicker;
    }
  }

  /* ══════════════════════════════════════════════
     SEAT POSITION HELPERS
  ══════════════════════════════════════════════ */
  /**
   * Convert grid (rowIdx, colIdx) → 3-D world position.
   * Row 0 = front row (closest to screen, z ≈ 2)
   * Row n-1 = back row (z ≈ 20)
   */
  _seatWorldPos(rowIdx, colIdx, totalRows, totalCols) {
    const rowDepth  = 1.6;                   // metres between rows
    const colWidth  = 0.9;                   // metres between seats
    const aisleGap  = 0.6;                   // extra gap at centre aisle

    const halfCols  = (totalCols - 1) / 2;
    const halfRows  = (totalRows - 1) / 2;

    /* Raked height increases toward the back */
    const rowProgress = rowIdx / Math.max(totalRows - 1, 1);
    const riserHeight = rowIdx * 0.14;

    /* Slight left-right offset for the aisle gap */
    const colOffset = colIdx < totalCols / 2
      ? (colIdx - halfCols) * colWidth - aisleGap / 2
      : (colIdx - halfCols) * colWidth + aisleGap / 2;

    return {
      x: colOffset,
      y: riserHeight + 0.45,       // seat surface height
      z: 2.5 + rowIdx * rowDepth,  // depth from screen
    };
  }

  /* ══════════════════════════════════════════════
     PUBLIC API
  ══════════════════════════════════════════════ */
  /**
   * Update camera to show view from the given seat.
   * @param {number} rowIdx    0-based row (0 = front)
   * @param {number} colIdx    0-based column
   * @param {number} totalRows total row count
   * @param {number} totalCols total column count
   * @param {string} category  'VIP' | 'Premium' | 'Normal'
   */
  setSeat(rowIdx, colIdx, totalRows, totalCols, category) {
    /* update opts for seat builder (doesn't rebuild geometry – seats built once) */
    this._rowIdx    = rowIdx;
    this._colIdx    = colIdx;
    this._category  = category || 'Normal';
    this._panAngle  = 0;        // reset pan

    const pos = this._seatWorldPos(rowIdx, colIdx, totalRows, totalCols);

    /* Sit eye at head height above seat cushion */
    this.camera.position.set(pos.x, pos.y + 0.75, pos.z + 0.3);

    /* Look toward screen */
    this._targetLookAt = new THREE.Vector3(0, 4.5, -12.3);

    /* Highlight the chosen seat */
    this._highlightSeat(rowIdx, colIdx, category);

    /* Trigger camera lerp */
    this._camLerpDone = false;
  }

  /* Apply current pan + lerp to look target */
  _updateCamera() {
    if (!this._targetLookAt) return;

    /* Pan: rotate the look-at point around the camera on the Y axis */
    const base  = this._targetLookAt.clone().sub(this.camera.position).normalize();
    const angle = this._panAngle;
    const panned = new THREE.Vector3(
      base.x * Math.cos(angle) - base.z * Math.sin(angle),
      base.y,
      base.x * Math.sin(angle) + base.z * Math.cos(angle)
    );
    const lookTarget = this.camera.position.clone().add(panned);
    this.camera.lookAt(lookTarget);
  }

  /* Colour selected seat's cushion in category colour */
  _highlightSeat(rowIdx, colIdx, category) {
    const catHex = CAT_COLOR[category] || CAT_COLOR.Normal;
    this._seatMeshes.forEach(({ mesh, r, c }) => {
      if (r === rowIdx && c === colIdx) {
        mesh.material = new THREE.MeshStandardMaterial({
          color: catHex,
          emissive: new THREE.Color(catHex),
          emissiveIntensity: 0.4,
          roughness: 0.5,
        });
      } else {
        mesh.material = new THREE.MeshStandardMaterial({ color: 0x1A1A30, roughness: 0.8 });
      }
    });
  }

  /* ══════════════════════════════════════════════
     RENDER LOOP
  ══════════════════════════════════════════════ */
  _clock = new THREE.Clock();

  _animate() {
    this._animId = requestAnimationFrame(() => this._animate());
    const dt = this._clock.getDelta();
    this._animateScreen(dt);
    this._updateCamera();
    this.renderer.render(this.scene, this.camera);
  }

  /* ══════════════════════════════════════════════
     INPUT EVENTS
  ══════════════════════════════════════════════ */
  _bindEvents() {
    const el = this.renderer.domElement;

    el.addEventListener('mousedown', e => {
      this._isDragging = true;
      this._lastX = e.clientX;
      el.style.cursor = 'grabbing';
      e.preventDefault();
    });
    document.addEventListener('mouseup', () => {
      this._isDragging = false;
      el.style.cursor = 'grab';
    });
    document.addEventListener('mousemove', e => {
      if (!this._isDragging) return;
      const dx = e.clientX - this._lastX;
      this._lastX = e.clientX;
      this._panAngle -= dx * 0.005;
      this._panAngle = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this._panAngle));
    });

    el.addEventListener('touchstart', e => {
      this._isDragging = true;
      this._lastX = e.touches[0].clientX;
    });
    el.addEventListener('touchend', () => { this._isDragging = false; });
    el.addEventListener('touchmove', e => {
      if (!this._isDragging) return;
      const dx = e.touches[0].clientX - this._lastX;
      this._lastX = e.touches[0].clientX;
      this._panAngle -= dx * 0.005;
      this._panAngle = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this._panAngle));
      e.preventDefault();
    }, { passive: false });

    /* Responsive resize */
    this._resizeObserver = new ResizeObserver(() => this._onResize());
    this._resizeObserver.observe(this.container);

    el.style.cursor = 'grab';
    el.style.display = 'block';
    el.style.width   = '100%';
    el.style.height  = '100%';
  }

  _onResize() {
    const W = this.container.clientWidth;
    const H = this.container.clientHeight || 240;
    this.renderer.setSize(W, H);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
  }

  /* ══════════════════════════════════════════════
     CLEANUP
  ══════════════════════════════════════════════ */
  destroy() {
    if (this._animId) cancelAnimationFrame(this._animId);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
  }
}

export { CAT_COLOR, CAT_LABEL };

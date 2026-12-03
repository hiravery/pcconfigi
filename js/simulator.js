// 3D Симулятор большого леса (1000x1000м), роя из 5 БПЛА, ИИ, рации, сирены, прокладки пути и наземных групп
class SarSimulator {
  constructor() {
    this.container = document.getElementById('sim-canvas-container');
    this.hudCanvas = document.getElementById('hud-ai-canvas');
    this.hudCtx = this.hudCanvas ? this.hudCanvas.getContext('2d') : null;
    this.mapCanvas = document.getElementById('tactical-map');
    this.mapCtx = this.mapCanvas ? this.mapCanvas.getContext('2d') : null;

    this.scene = null;
    this.camera = null;
    this.quadCameras = [];
    this.renderer = null;
    this.isInitialized = false;

    this.keys = {};
    this.virtualKeys = {};
    this.isDraggingMouse = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
    this.camPitch = -0.18;

    this.config = {
      frame: 'standard',
      batteryCap: 8000,
      hasThermal: true,
      rescueMethod: 'medkit',
      windSpeed: 3.2,
      timeOfDay: 'dusk',
      weather: 'clear',
      rthReserve: 20
    };

    // Рой из 6 БПЛА: 4 разведдрона (СТРИЖ-1..4) + 2 дрона-спасателя (АТЛАНТ-1..2)
    this.activeUavIndex = 0;
    this.multiView = false;
    this.uavs = [
      this.createUavState(0, '1. СТРИЖ-1', 'scout', new THREE.Vector3(-8, 0.56, -5)),
      this.createUavState(1, '2. СТРИЖ-2', 'scout', new THREE.Vector3(8, 0.56, -5)),
      this.createUavState(2, '3. СТРИЖ-3', 'scout', new THREE.Vector3(-8, 0.56, 5)),
      this.createUavState(3, '4. СТРИЖ-4', 'scout', new THREE.Vector3(8, 0.56, 5)),
      this.createUavState(4, '5. АТЛАНТ-1', 'rescue', new THREE.Vector3(-3, 0.56, 8)),
      this.createUavState(5, '6. АТЛАНТ-2', 'rescue', new THREE.Vector3(3, 0.56, 8))
    ];

    // Сектора большого леса (±420 м), разделенные на сетку 6x6 квадратов
    this.gridSize = 6;
    this.gridCells = [];
    for (let r = 0; r < this.gridSize; r++) {
      for (let c = 0; c < this.gridSize; c++) {
        this.gridCells.push({ r, c, state: 'unscanned' }); // 'unscanned' | 'clear' | 'found'
      }
    }
    this.sectors = [
      { id: 'NW', label: 'СЕКТОР А (СЗ)', cx: -210, cz: -210 },
      { id: 'NE', label: 'СЕКТОР Б (СВ)', cx: 210, cz: -210 },
      { id: 'SW', label: 'СЕКТОР В (ЮЗ)', cx: -210, cz: 210 },
      { id: 'SE', label: 'СЕКТОР Г (ЮВ)', cx: 210, cz: 210 }
    ];

    // Озера и открытые лужайки/поля
    this.lakes = [
      { x: 115, z: 125, r: 44 },
      { x: -130, z: 65, r: 34 }
    ];
    this.meadows = [
      { x: -65, z: -85, r: 38 },
      { x: 140, z: -90, r: 42 },
      { x: 45, z: 215, r: 46 }
    ];

    this.camModes = ['RGB + ИИ-ДЕТЕКТОР', 'ТЕПЛОВИЗОР FLIR', 'ИИ-СКАН ДЫМА'];
    this.camModeIdx = 0;
    this.viewModes = ['ОТ 3-ГО ЛИЦА', 'FPV ПИЛОТА', 'ПОДВЕС ВНИЗ'];
    this.viewModeIdx = 0;

    this.envMaterials = {};
    this.thermalActive = false;

    this.trees = [];
    this.animals = [];
    this.victims = [];
    this.smokeParticles = [];
    this.rainSystem = null;
    this.fireLight = null;
    this.cargoDrops = [];
    this.laserLine = null;
    this.laserTimer = 0;
    this.dispatches = [];

    // Наземные группы (2 машины МЧС, квадроцикл, мотоцикл, пешие отряды)
    this.groundUnits = [];

    // Вертолет финальной эвакуации
    this.helicopter = {
      mesh: null,
      rotor: null,
      tailRotor: null,
      active: false,
      landed: false,
      pos: new THREE.Vector3(-280, 55, -280)
    };

    this.mission = {
      step: 1,
      startTime: null,
      elapsedSec: 0,
      smokeConf: 0,
      thermalConf: 0,
      animalConf: 0,
      detectedVictimId: null,
      pendingVerdict: null, // { uavIdx, victimId }
      dismissedUntil: {}
    };

    this.sunLight = null;
    this.ambientLight = null;
    this.lastTime = performance.now();
  }

  createUavState(id, name, role, startPos) {
    return {
      id,
      name,
      role,
      startPos: startPos.clone(),
      pos: startPos.clone(),
      vel: new THREE.Vector3(),
      yaw: 0,
      pitch: 0,
      roll: 0,
      hull: 100,
      maxHull: 100,
      battery: 100,
      isFlying: false,
      isCharging: false,
      rthActive: false,
      autoRthTriggered: false,
      inspectTargetId: null,
      hoverHoldTargetId: null,
      stayOverVictimId: null,
      routeTargetId: null,
      escortUnitId: null,
      escortAfterChargeVictimId: null,
      patrolWaypoints: [],
      patrolIdx: 0,
      thermalBoost: false,
      hasCargo: role === 'rescue',
      mesh: null,
      spotlight: null
    };
  }

  init() {
    if (this.isInitialized || !this.container) return;

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b2632);
    this.scene.fog = new THREE.FogExp2(0x1b2632, 0.0028);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.2, 1200);
    for (let i = 0; i < 4; i++) {
      this.quadCameras.push(new THREE.PerspectiveCamera(60, w / h, 0.2, 900));
    }

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.setupLighting();
    this.buildSkyAndClouds();
    this.buildTerrain();
    this.buildLakesAndMeadows();
    this.buildHelipad();
    this.spawnVictimsAndCampfire();
    this.buildDenseForest();
    this.spawnWildAnimals();
    this.buildDrones();
    this.buildGroundUnits();
    this.buildMedevacHelicopter();
    this.buildRainSystem();
    this.createLaserBeam();
    this.bindControls();
    this.applyWeather(this.config.weather);
    this.renderOrientations();
    this.renderDispatches();

    this.isInitialized = true;
    this.resize();
    this.loop();
  }

  setupLighting() {
    this.ambientLight = new THREE.AmbientLight(0x8fa8c2, 0.38);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0x98bede, 0x1b2b18, 0.52);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe4c4, 1.15);
    this.sunLight.position.set(140, 190, 100);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
  }

  buildSkyAndClouds() {
    this.clouds = [];
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ec,
      roughness: 1.0,
      transparent: true,
      opacity: 0.72
    });
    const puffGeo = new THREE.DodecahedronGeometry(16, 1);

    for (let i = 0; i < 24; i++) {
      const grp = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set((p - 1) * 14, (p % 2) * 3, (Math.random() - 0.5) * 8);
        puff.scale.set(1.3, 0.45, 1.0);
        grp.add(puff);
      }
      grp.position.set((Math.random() - 0.5) * 880, 175 + Math.random() * 35, (Math.random() - 0.5) * 880);
      this.clouds.push(grp);
      this.scene.add(grp);
    }

    // Солнце и Луна на небосводе
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(18, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xffe4a0 })
    );
    this.sunMesh.position.set(280, 220, -240);
    this.scene.add(this.sunMesh);

    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(12, 20, 20),
      new THREE.MeshBasicMaterial({ color: 0xdbe8ff })
    );
    this.moonMesh.position.set(-240, 200, -220);
    this.moonMesh.visible = false;
    this.scene.add(this.moonMesh);
  }

  isOnTrail(x, z) {
    if (Math.hypot(x, z) < 12) return false;
    // Извилистые лесные тропинки от базы вглубь секторов
    const d1 = Math.abs(z - Math.sin(x * 0.015) * 35);
    const d2 = Math.abs(x - Math.sin(z * 0.014) * 38);
    return d1 < 3.6 || d2 < 3.6;
  }

  getTerrainHeight(x, z) {
    const dist = Math.hypot(x, z);
    if (dist < 18) return 0;

    // Понижение рельефа под озера
    for (const lk of this.lakes) {
      const ld = Math.hypot(x - lk.x, z - lk.z);
      if (ld < lk.r + 6) {
        const t = Math.max(0, 1 - ld / (lk.r + 6));
        return -2.4 * t;
      }
    }

    const blend = Math.min(1, (dist - 18) / 24);
    const h = Math.sin(x * 0.018) * Math.cos(z * 0.018) * 5.2 + Math.sin(x * 0.05 + z * 0.04) * 1.6;
    return h * blend;
  }

  buildTerrain() {
    const geo = new THREE.PlaneGeometry(1000, 1000, 110, 110);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = [];

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getTerrainHeight(x, z);
      pos.setY(i, y);

      let inMeadow = false;
      for (const m of this.meadows) {
        if (Math.hypot(x - m.x, z - m.z) < m.r) {
          inMeadow = true;
          break;
        }
      }

      const shade = 0.85 + Math.sin(x * 0.06) * 0.08;
      if (y < -0.3) {
        // Песчаный берег озера
        colors.push(0.32 * shade, 0.29 * shade, 0.21 * shade);
      } else if (this.isOnTrail(x, z)) {
        // Лесная грунтовая тропинка
        colors.push(0.36 * shade, 0.29 * shade, 0.20 * shade);
      } else if (inMeadow) {
        // Светлое поле / лужайка
        colors.push(0.22 * shade, 0.34 * shade, 0.16 * shade);
      } else {
        colors.push(0.11 * shade, 0.21 * shade, 0.13 * shade);
      }
    }

    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const floorTex = window.SarTextures.createForestFloor();
    this.envMaterials.groundRgb = new THREE.MeshStandardMaterial({
      map: floorTex,
      bumpMap: floorTex,
      bumpScale: 0.35,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02
    });
    this.envMaterials.groundThermal = new THREE.MeshBasicMaterial({ color: 0x0b1629 });

    const ground = new THREE.Mesh(geo, this.envMaterials.groundRgb);
    ground.receiveShadow = true;
    this.envMaterials.groundMesh = ground;
    this.scene.add(ground);
  }

  buildLakesAndMeadows() {
    this.waterNormalTex = window.SarTextures.createWaterNormal();
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x16425b,
      normalMap: this.waterNormalTex,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.08,
      metalness: 0.62,
      transparent: true,
      opacity: 0.9
    });
    const rockGeo = new THREE.DodecahedronGeometry(1.3, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x4c5359, roughness: 0.88 });

    this.lakes.forEach((lk) => {
      const water = new THREE.Mesh(new THREE.CircleGeometry(lk.r, 48), waterMat);
      water.rotation.x = -Math.PI / 2;
      water.position.set(lk.x, -0.55, lk.z);
      water.receiveShadow = true;
      this.scene.add(water);

      // Прибрежные валуны вокруг озера
      for (let b = 0; b < 14; b++) {
        const ang = (b / 14) * Math.PI * 2 + Math.random() * 0.2;
        const rx = lk.x + Math.cos(ang) * (lk.r + 1.5);
        const rz = lk.z + Math.sin(ang) * (lk.r + 1.5);
        const rock = new THREE.Mesh(rockGeo, rockMat);
        const s = 0.6 + Math.random() * 1.1;
        rock.scale.set(s * 1.4, s * 0.65, s);
        rock.position.set(rx, this.getTerrainHeight(rx, rz) + 0.15, rz);
        rock.rotation.set(Math.random(), Math.random(), Math.random());
        this.scene.add(rock);
      }
    });

    // Текущая река, впадающая в озеро
    const riverPoints = [];
    for (let rz = -420; rz <= 420; rz += 28) {
      const rx = 115 + Math.sin(rz * 0.012) * 48;
      riverPoints.push(new THREE.Vector3(rx, -0.45, rz));
    }
    const riverCurve = new THREE.CatmullRomCurve3(riverPoints);
    const riverGeo = new THREE.TubeGeometry(riverCurve, 64, 9.5, 6, false);
    riverGeo.scale(1, 0.08, 1);
    const riverMesh = new THREE.Mesh(riverGeo, waterMat);
    riverMesh.position.y = -0.35;
    riverMesh.receiveShadow = true;
    this.scene.add(riverMesh);
  }

  // Построение маршрута для наземной техники (A* с обходом водоемов и густых деревьев)
  computeSafeGroundPath(sx, sz, tx, tz) {
    const N = 56;
    const half = 420;
    const step = (half * 2) / N; // 15 м на клетку

    const toIdx = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + half) / step)));
    const toCoord = (i) => -half + (i + 0.5) * step;

    const sc = toIdx(sx);
    const sr = toIdx(sz);
    const tc = toIdx(tx);
    const tr = toIdx(tz);

    // Оценка проходимости каждой клетки (водоемы заблокированы, густые деревья - высокая цена/блок)
    const costGrid = new Float32Array(N * N);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const cx = toCoord(c);
        const cz = toCoord(r);
        let blocked = false;
        for (const lk of this.lakes) {
          if (Math.hypot(cx - lk.x, cz - lk.z) < lk.r + 9) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          costGrid[r * N + c] = 9999;
          continue;
        }
        let treeCount = 0;
        for (let t = 0; t < this.trees.length; t++) {
          const trObj = this.trees[t];
          if (Math.abs(trObj.x - cx) < 9 && Math.abs(trObj.z - cz) < 9) {
            treeCount++;
          }
        }
        // Начальную и конечную клетки всегда оставляем проходимыми
        if ((r === sr && c === sc) || (r === tr && c === tc)) {
          costGrid[r * N + c] = 1;
        } else if (treeCount >= 4) {
          costGrid[r * N + c] = 9999; // Непроходимая чаща
        } else {
          costGrid[r * N + c] = 1 + treeCount * 2.5;
        }
      }
    }

    const startKey = sr * N + sc;
    const goalKey = tr * N + tc;
    const gScore = new Float32Array(N * N).fill(Infinity);
    const fScore = new Float32Array(N * N).fill(Infinity);
    const cameFrom = new Int32Array(N * N).fill(-1);
    const closed = new Uint8Array(N * N);

    gScore[startKey] = 0;
    fScore[startKey] = Math.hypot(tc - sc, tr - sr);
    const open = [startKey];

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414]
    ];

    let iter = 0;
    while (open.length > 0 && iter < 4000) {
      iter++;
      let bestIdx = 0;
      for (let i = 1; i < open.length; i++) {
        if (fScore[open[i]] < fScore[open[bestIdx]]) bestIdx = i;
      }
      const curr = open.splice(bestIdx, 1)[0];
      if (curr === goalKey) break;
      closed[curr] = 1;

      const cr = Math.floor(curr / N);
      const cc = curr % N;

      for (const [dc, dr, dCost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= N || nr < 0 || nr >= N) continue;
        const nKey = nr * N + nc;
        if (closed[nKey]) continue;

        const cellCost = costGrid[nKey];
        if (cellCost >= 9000) continue;

        const tentativeG = gScore[curr] + dCost * cellCost;
        if (tentativeG < gScore[nKey]) {
          cameFrom[nKey] = curr;
          gScore[nKey] = tentativeG;
          fScore[nKey] = tentativeG + Math.hypot(tc - nc, tr - nr);
          if (!open.includes(nKey)) open.push(nKey);
        }
      }
    }

    // Восстановление зигзагообразного пути
    const path = [];
    let cur = goalKey;
    if (cameFrom[cur] !== -1) {
      while (cur !== -1 && cur !== startKey) {
        const r = Math.floor(cur / N);
        const c = cur % N;
        const wx = toCoord(c);
        const wz = toCoord(r);
        path.push(new THREE.Vector3(wx, this.getTerrainHeight(wx, wz), wz));
        cur = cameFrom[cur];
      }
      path.reverse();
    } else {
      // Резервный обходной путь по дуге, если чаща слишком плотная
      const mx = (sx + tx) / 2 + (sz - tz) * 0.25;
      const mz = (sz + tz) / 2 + (tx - sx) * 0.25;
      path.push(new THREE.Vector3(mx, this.getTerrainHeight(mx, mz), mz));
      path.push(new THREE.Vector3(tx, this.getTerrainHeight(tx, tz), tz));
    }
    return path;
  }

  buildHelipad() {
    const padGroup = new THREE.Group();
    const padTex = window.SarTextures.createHelipad();
    const padBase = new THREE.Mesh(
      new THREE.CylinderGeometry(10.5, 11.0, 0.24, 40),
      new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.82, metalness: 0.08 })
    );
    padBase.position.y = 0.08;
    padBase.receiveShadow = true;
    padGroup.add(padBase);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const lightMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x4e9a65 })
      );
      lightMesh.position.set(Math.cos(ang) * 9.8, 0.24, Math.sin(ang) * 9.8);
      padGroup.add(lightMesh);
    }

    this.scene.add(padGroup);
  }

  spawnVictimsAndCampfire() {
    this.victims = [];
    // Выбираем 3 разных случайных сектора из 4 (А, Б, В, Г) для спавна людей
    const sectorCoords = [
      { label: 'Сектор А (СЗ)', sx: -1, sz: -1 },
      { label: 'Сектор Б (СВ)', sx: 1, sz: -1 },
      { label: 'Сектор В (ЮЗ)', sx: -1, sz: 1 },
      { label: 'Сектор Г (ЮВ)', sx: 1, sz: 1 }
    ].sort(() => Math.random() - 0.5);

    const presets = [
      {
        id: 1,
        name: 'Соколов И.В. (44 г.)',
        brief: `${sectorCoords[0].label}. Красная куртка, развел сигнальный костер.`,
        coatColor: 0xd94444,
        x: sectorCoords[0].sx * (140 + Math.random() * 140),
        z: sectorCoords[0].sz * (140 + Math.random() * 140),
        hasFire: true,
        conscious: true,
        needsMedkit: false,
        radioMsg: 'Ушиб ноги, идти не могу, но в сознании. Жду у костра.',
        terrainType: 'car_plus_foot',
        recommendedUnit: 'МЧС-1 + ПЕШАЯ ГРУППА'
      },
      {
        id: 2,
        name: 'Морозова Е.А. (29 л.)',
        brief: `${sectorCoords[1].label}. Синяя ветровка, укрылась в глубокой чаще.`,
        coatColor: 0x3b78b8,
        x: sectorCoords[1].sx * (150 + Math.random() * 150),
        z: sectorCoords[1].sz * (150 + Math.random() * 150),
        hasFire: false,
        conscious: false,
        needsMedkit: true,
        radioMsg: 'БЕЗ СОЗНАНИЯ. На звуковой сигнал не реагирует. Срочно нужна аптечка!',
        terrainType: 'quad_moto',
        recommendedUnit: 'КВАДРОЦИКЛ / МОТО'
      },
      {
        id: 3,
        name: 'Громов П.Н. (67 л.)',
        brief: `${sectorCoords[2].label}. Оранжевый жилет, сбился с просеки.`,
        coatColor: 0xe68a2e,
        x: sectorCoords[2].sx * (160 + Math.random() * 150),
        z: sectorCoords[2].sz * (160 + Math.random() * 150),
        hasFire: false,
        conscious: true,
        needsMedkit: false,
        radioMsg: 'Я в порядке, но заблудился и замерз. Связь по рации держу.',
        terrainType: 'car',
        recommendedUnit: 'МАШИНА МЧС-2'
      }
    ];

    presets.forEach((p) => {
      const ty = this.getTerrainHeight(p.x, p.z);
      const pos = new THREE.Vector3(p.x, ty, p.z);

      const victimGroup = new THREE.Group();
      const rgbCoat = new THREE.MeshStandardMaterial({ color: p.coatColor, roughness: 0.7 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262d35, roughness: 0.85 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xe0b596, roughness: 0.6 });
      const packMat = new THREE.MeshStandardMaterial({ color: 0x3b4436, roughness: 0.8 });
      const thermalHot = new THREE.MeshBasicMaterial({ color: 0xfff3cc });

      const bodyPivot = new THREE.Group();
      // Ноги
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.82, 7), pantsMat);
      legL.position.set(-0.14, 0.41, 0);
      const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.82, 7), pantsMat);
      legR.position.set(0.14, 0.41, 0);
      bodyPivot.add(legL, legR);

      // Куртка / торс + рюкзак
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.26), rgbCoat);
      torso.position.set(0, 1.12, 0);
      torso.userData.rgbMat = rgbCoat;
      bodyPivot.add(torso);

      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.18), packMat);
      pack.position.set(0, 1.14, 0.2);
      pack.userData.rgbMat = packMat;
      bodyPivot.add(pack);

      // Голова
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), skinMat);
      head.position.set(0, 1.62, 0);
      head.userData.rgbMat = skinMat;
      bodyPivot.add(head);

      // Руки (шарнир для махания дрону!)
      const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.58, 7), rgbCoat);
      armL.position.set(-0.32, 1.25, 0);
      armL.userData.rgbMat = rgbCoat;
      const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.58, 7), rgbCoat);
      armR.position.set(0.32, 1.25, 0);
      armR.userData.rgbMat = rgbCoat;
      bodyPivot.add(armL, armR);

      legL.userData.rgbMat = pantsMat;
      legR.userData.rgbMat = pantsMat;

      if (!p.conscious) {
        bodyPivot.rotation.x = Math.PI / 2;
        bodyPivot.position.y = 0.22;
      }
      victimGroup.add(bodyPivot);
      victimGroup.position.set(p.x + (p.hasFire ? 1.6 : 0), ty, p.z + (p.hasFire ? 1.2 : 0));
      this.scene.add(victimGroup);

      const beaconGroup = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.6, 3.2, 32),
        new THREE.MeshBasicMaterial({ color: 0xd99b26, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.3;
      beaconGroup.add(ring);

      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 70, 8),
        new THREE.MeshBasicMaterial({ color: 0xd99b26, transparent: true, opacity: 0.4 })
      );
      pillar.position.y = 35;
      beaconGroup.add(pillar);

      beaconGroup.position.copy(pos);
      beaconGroup.visible = false;
      this.scene.add(beaconGroup);

      if (p.hasFire) {
        const logs = new THREE.Mesh(
          new THREE.CylinderGeometry(0.6, 0.75, 0.35, 7),
          new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.9 })
        );
        logs.position.set(p.x, ty + 0.15, p.z);
        this.scene.add(logs);

        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.5, 1.25, 8),
          new THREE.MeshBasicMaterial({ color: 0xff6a1a })
        );
        flame.position.set(p.x, ty + 0.7, p.z);
        this.scene.add(flame);

        this.fireLight = new THREE.PointLight(0xff6622, 3.5, 28);
        this.fireLight.position.set(p.x, ty + 1.4, p.z);
        this.scene.add(this.fireLight);

        const smokeMat = new THREE.MeshBasicMaterial({ color: 0xc8d2dc, transparent: true, opacity: 0.45 });
        const smokeGeo = new THREE.SphereGeometry(1.1, 8, 8);
        for (let i = 0; i < 36; i++) {
          const sp = new THREE.Mesh(smokeGeo, smokeMat.clone());
          sp.position.set(p.x, ty + 1.0 + i * 1.4, p.z);
          sp.userData = {
            origin: pos,
            age: i / 36,
            offsetX: (Math.random() - 0.5) * 0.7,
            offsetZ: (Math.random() - 0.5) * 0.7
          };
          this.smokeParticles.push(sp);
          this.scene.add(sp);
        }
      }

      const gpsLat = (56.8421 + p.z * 0.00018).toFixed(4);
      const gpsLon = (60.6512 + p.x * 0.00025).toFixed(4);

      this.victims.push({
        id: p.id,
        name: p.name,
        brief: p.brief,
        hasFire: p.hasFire,
        conscious: p.conscious,
        needsMedkit: p.needsMedkit,
        radioMsg: p.radioMsg,
        terrainType: p.terrainType,
        recommendedUnit: p.recommendedUnit,
        pos,
        gpsText: `${gpsLat}° N, ${gpsLon}° E`,
        status: 'missing', // 'missing' | 'confirmed' | 'assessed' | 'route_laid' | 'rescued'
        radioGiven: false,
        medkitDropped: false,
        routeLaid: false,
        mesh: victimGroup,
        bodyPivot,
        armL,
        armR,
        torsoMesh: torso,
        headMesh: head,
        rgbMat: rgbCoat,
        thermalMat: thermalHot,
        beaconGroup
      });
    });
  }

  buildDenseForest() {
    this.trees = [];
    const barkTex = window.SarTextures.createBark();
    const needleTex = window.SarTextures.createPineNeedles();
    const dummy = new THREE.Object3D();

    const trunkThermal = new THREE.MeshBasicMaterial({ color: 0x162945 });
    const foliageThermal = new THREE.MeshBasicMaterial({ color: 0x12223b });

    // 1. РЕАЛИСТИЧНЫЕ ЕЛИ (1100 шт, 4 яруса + уникальный цветовой паттерн для каждой елки)
    const SPRUCE_COUNT = 1100;
    const spruceTrunkMat = new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 0.15, roughness: 0.92 });
    const spruceLeafMat = new THREE.MeshStandardMaterial({ map: needleTex, roughness: 0.86 });
    const spTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.48, 4.8, 8), spruceTrunkMat, SPRUCE_COUNT);
    const spC1 = new THREE.InstancedMesh(new THREE.ConeGeometry(3.0, 4.8, 7), spruceLeafMat, SPRUCE_COUNT);
    const spC2 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.4, 4.4, 7), spruceLeafMat, SPRUCE_COUNT);
    const spC3 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.8, 3.8, 7), spruceLeafMat, SPRUCE_COUNT);
    const spC4 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 3.2, 7), spruceLeafMat, SPRUCE_COUNT);

    // 2. СОСНЫ (650 шт - высокий голый ствол, раскидистая крона наверху)
    const PINE_COUNT = 650;
    const pineTrunkMat = new THREE.MeshStandardMaterial({ color: 0x6b442b, map: barkTex, roughness: 0.9 });
    const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0x264c2b, map: needleTex, roughness: 0.86 });
    const pnTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.42, 9.5, 8), pineTrunkMat, PINE_COUNT);
    const pnCrown1 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.7, 1), pineLeafMat, PINE_COUNT);
    const pnCrown2 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.0, 1), pineLeafMat, PINE_COUNT);

    // 3. БЕРЕЗЫ / ЛИСТВЕННЫЕ (500 шт - светлый ствол, округлая крона)
    const BIRCH_COUNT = 500;
    const birchTrunkMat = new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.85 });
    const birchLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b6128, roughness: 0.82 });
    const brTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.32, 7.0, 8), birchTrunkMat, BIRCH_COUNT);
    const brCrown1 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(2.5, 1), birchLeafMat, BIRCH_COUNT);
    const brCrown2 = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.9, 1), birchLeafMat, BIRCH_COUNT);

    this.envMaterials.treeGroups = [
      { mesh: spTrunks, rgb: spruceTrunkMat, thermal: trunkThermal },
      { mesh: spC1, rgb: spruceLeafMat, thermal: foliageThermal },
      { mesh: spC2, rgb: spruceLeafMat, thermal: foliageThermal },
      { mesh: spC3, rgb: spruceLeafMat, thermal: foliageThermal },
      { mesh: spC4, rgb: spruceLeafMat, thermal: foliageThermal },
      { mesh: pnTrunks, rgb: pineTrunkMat, thermal: trunkThermal },
      { mesh: pnCrown1, rgb: pineLeafMat, thermal: foliageThermal },
      { mesh: pnCrown2, rgb: pineLeafMat, thermal: foliageThermal },
      { mesh: brTrunks, rgb: birchTrunkMat, thermal: trunkThermal },
      { mesh: brCrown1, rgb: birchLeafMat, thermal: foliageThermal },
      { mesh: brCrown2, rgb: birchLeafMat, thermal: foliageThermal }
    ];

    const isFreeSpot = (x, z) => {
      if (Math.hypot(x, z) < 22) return false;
      if (this.isOnTrail(x, z)) return false;
      for (const lk of this.lakes) if (Math.hypot(x - lk.x, z - lk.z) < lk.r + 5) return false;
      for (const m of this.meadows) if (Math.hypot(x - m.x, z - m.z) < m.r - 4) return false;
      for (const v of this.victims) if (Math.hypot(x - v.pos.x, z - v.pos.z) < 9) return false;
      return true;
    };

    const tmpColor = new THREE.Color();
    let sPlaced = 0;
    for (let i = 0; i < SPRUCE_COUNT * 2.5 && sPlaced < SPRUCE_COUNT; i++) {
      const x = (Math.random() - 0.5) * 860;
      const z = (Math.random() - 0.5) * 860;
      if (!isFreeSpot(x, z)) continue;
      const y = this.getTerrainHeight(x, z);
      const sc = 0.88 + Math.random() * 0.9;
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set((Math.random() - 0.5) * 0.04, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.04);
      dummy.position.set(x, y + 2.4 * sc, z); dummy.updateMatrix(); spTrunks.setMatrixAt(sPlaced, dummy.matrix);
      dummy.position.set(x, y + 4.8 * sc, z); dummy.updateMatrix(); spC1.setMatrixAt(sPlaced, dummy.matrix);
      dummy.rotation.y += 0.5;
      dummy.position.set(x, y + 7.2 * sc, z); dummy.updateMatrix(); spC2.setMatrixAt(sPlaced, dummy.matrix);
      dummy.rotation.y += 0.5;
      dummy.position.set(x, y + 9.4 * sc, z); dummy.updateMatrix(); spC3.setMatrixAt(sPlaced, dummy.matrix);
      dummy.position.set(x, y + 11.4 * sc, z); dummy.updateMatrix(); spC4.setMatrixAt(sPlaced, dummy.matrix);

      // Уникальный цветовой паттерн каждой елки
      tmpColor.setHSL(0.32 + (Math.random() - 0.5) * 0.05, 0.42 + Math.random() * 0.2, 0.22 + Math.random() * 0.14);
      spC1.setColorAt(sPlaced, tmpColor);
      spC2.setColorAt(sPlaced, tmpColor);
      spC3.setColorAt(sPlaced, tmpColor);
      spC4.setColorAt(sPlaced, tmpColor);

      this.trees.push({ x, z, y, radius: 2.1 * sc, height: 13.5 * sc });
      sPlaced++;
    }
    spTrunks.count = spC1.count = spC2.count = spC3.count = spC4.count = sPlaced;
    [spC1, spC2, spC3, spC4].forEach((m) => { if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    this.scene.add(spTrunks, spC1, spC2, spC3, spC4);

    let pPlaced = 0;
    for (let i = 0; i < PINE_COUNT * 2.5 && pPlaced < PINE_COUNT; i++) {
      const x = (Math.random() - 0.5) * 860;
      const z = (Math.random() - 0.5) * 860;
      if (!isFreeSpot(x, z)) continue;
      const y = this.getTerrainHeight(x, z);
      const sc = 0.9 + Math.random() * 0.7;
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.position.set(x, y + 4.75 * sc, z); dummy.updateMatrix(); pnTrunks.setMatrixAt(pPlaced, dummy.matrix);
      dummy.scale.set(sc * 1.2, sc * 0.65, sc * 1.2);
      dummy.position.set(x, y + 9.8 * sc, z); dummy.updateMatrix(); pnCrown1.setMatrixAt(pPlaced, dummy.matrix);
      dummy.position.set(x + 0.8 * sc, y + 10.8 * sc, z - 0.5 * sc); dummy.updateMatrix(); pnCrown2.setMatrixAt(pPlaced, dummy.matrix);
      this.trees.push({ x, z, y, radius: 1.8 * sc, height: 12.2 * sc });
      pPlaced++;
    }
    pnTrunks.count = pnCrown1.count = pnCrown2.count = pPlaced;
    this.scene.add(pnTrunks, pnCrown1, pnCrown2);

    let brPlaced = 0;
    for (let i = 0; i < BIRCH_COUNT * 2.5 && brPlaced < BIRCH_COUNT; i++) {
      const x = (Math.random() - 0.5) * 860;
      const z = (Math.random() - 0.5) * 860;
      if (!isFreeSpot(x, z)) continue;
      const y = this.getTerrainHeight(x, z);
      const sc = 0.85 + Math.random() * 0.65;
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.position.set(x, y + 3.5 * sc, z); dummy.updateMatrix(); brTrunks.setMatrixAt(brPlaced, dummy.matrix);
      dummy.scale.set(sc * 1.1, sc * 1.0, sc * 1.1);
      dummy.position.set(x, y + 7.2 * sc, z); dummy.updateMatrix(); brCrown1.setMatrixAt(brPlaced, dummy.matrix);
      dummy.position.set(x - 0.7 * sc, y + 8.6 * sc, z + 0.5 * sc); dummy.updateMatrix(); brCrown2.setMatrixAt(brPlaced, dummy.matrix);
      this.trees.push({ x, z, y, radius: 1.7 * sc, height: 10.5 * sc });
      brPlaced++;
    }
    brTrunks.count = brCrown1.count = brCrown2.count = brPlaced;
    this.scene.add(brTrunks, brCrown1, brCrown2);

    // Кусты и подлесок (900 шт)
    const BUSH_COUNT = 900;
    const bushGeo = new THREE.DodecahedronGeometry(1.05, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0x264d2b, roughness: 0.9 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, BUSH_COUNT);
    let bPlaced = 0;

    for (let i = 0; i < BUSH_COUNT * 2 && bPlaced < BUSH_COUNT; i++) {
      const bx = (Math.random() - 0.5) * 840;
      const bz = (Math.random() - 0.5) * 840;
      if (Math.hypot(bx, bz) < 20) continue;
      let inLake = false;
      for (const lk of this.lakes) {
        if (Math.hypot(bx - lk.x, bz - lk.z) < lk.r + 3) { inLake = true; break; }
      }
      if (inLake) continue;

      const by = this.getTerrainHeight(bx, bz);
      const bs = 0.65 + Math.random() * 1.1;
      dummy.position.set(bx, by + 0.55 * bs, bz);
      dummy.scale.set(bs * 1.25, bs * 0.8, bs * 1.15);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.updateMatrix();
      bushes.setMatrixAt(bPlaced, dummy.matrix);
      bPlaced++;
    }
    bushes.count = bPlaced;
    this.scene.add(bushes);

    // Поваленные деревья (валежник) для реализма лесного массива
    const logGeo = new THREE.CylinderGeometry(0.24, 0.3, 5.5, 7);
    logGeo.rotateZ(Math.PI / 2);
    const logs = new THREE.InstancedMesh(logGeo, spruceTrunkMat, 60);
    for (let i = 0; i < 60; i++) {
      const lx = (Math.random() - 0.5) * 780;
      const lz = (Math.random() - 0.5) * 780;
      if (Math.hypot(lx, lz) < 25) continue;
      const ly = this.getTerrainHeight(lx, lz);
      dummy.position.set(lx, ly + 0.25, lz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.updateMatrix();
      logs.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(logs);

    // 4500 пучков сочной зеленой 3D-травы с уникальным оттенком
    const GRASS_COUNT = 4500;
    const grassGeo = new THREE.ConeGeometry(0.32, 0.95, 4);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x3f7a2c, roughness: 0.88 });
    const grass = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_COUNT);
    const gColor = new THREE.Color();
    let gPlaced = 0;
    for (let i = 0; i < GRASS_COUNT * 2 && gPlaced < GRASS_COUNT; i++) {
      const gx = (Math.random() - 0.5) * 820;
      const gz = (Math.random() - 0.5) * 820;
      if (Math.hypot(gx, gz) < 14 || this.isOnTrail(gx, gz)) continue;
      let inLake = false;
      for (const lk of this.lakes) if (Math.hypot(gx - lk.x, gz - lk.z) < lk.r + 2) { inLake = true; break; }
      if (inLake) continue;
      const gy = this.getTerrainHeight(gx, gz);
      const gs = 0.7 + Math.random() * 0.9;
      dummy.position.set(gx, gy + 0.35 * gs, gz);
      dummy.scale.set(gs, gs, gs);
      dummy.rotation.set((Math.random() - 0.5) * 0.2, Math.random() * Math.PI, (Math.random() - 0.5) * 0.2);
      dummy.updateMatrix();
      grass.setMatrixAt(gPlaced, dummy.matrix);
      gColor.setHSL(0.28 + (Math.random() - 0.5) * 0.05, 0.52 + Math.random() * 0.2, 0.32 + Math.random() * 0.14);
      grass.setColorAt(gPlaced, gColor);
      gPlaced++;
    }
    grass.count = gPlaced;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    this.scene.add(grass);
  }

  spawnWildAnimals() {
    this.animals = [];
    const deerMat = new THREE.MeshStandardMaterial({ color: 0x7a5638, roughness: 0.85 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0xc2b29b, roughness: 0.7 });
    const boarMat = new THREE.MeshStandardMaterial({ color: 0x3b2d24, roughness: 0.9 });
    const foxMat = new THREE.MeshStandardMaterial({ color: 0xc75b24, roughness: 0.8 });
    const animalThermal = new THREE.MeshBasicMaterial({ color: 0xffb347 });

    const speciesList = ['deer', 'boar', 'fox'];

    for (let i = 0; i < 12; i++) {
      const sp = speciesList[i % 3];
      const ang = (i / 12) * Math.PI * 2 + 0.25;
      const dist = 55 + Math.random() * 240;
      const ax = Math.cos(ang) * dist;
      const az = Math.sin(ang) * dist;
      const ay = this.getTerrainHeight(ax, az);

      const grp = new THREE.Group();
      const legs = [];
      const mat = sp === 'deer' ? deerMat : sp === 'boar' ? boarMat : foxMat;

      if (sp === 'deer') {
        // Олень / Лось с шеей, ушами, 4 ногами и ветвистыми рогами
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.58, 1.45), mat);
        body.position.y = 1.05;
        grp.add(body);

        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.65, 8), mat);
        neck.position.set(0, 1.45, -0.62);
        neck.rotation.x = 0.45;
        grp.add(neck);

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.52), mat);
        head.position.set(0, 1.78, -0.88);
        grp.add(head);

        // Рога
        [-0.14, 0.14].forEach((axOff) => {
          const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.45, 6), antlerMat);
          ant.position.set(axOff, 2.08, -0.78);
          ant.rotation.z = axOff > 0 ? -0.35 : 0.35;
          grp.add(ant);
          const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.25, 5), antlerMat);
          branch.position.set(axOff * 1.6, 2.15, -0.84);
          branch.rotation.x = -0.5;
          grp.add(branch);
        });

        [[-0.2, -0.5], [0.2, -0.5], [-0.2, 0.5], [0.2, 0.5]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.85, 6), mat);
          leg.position.set(lx, 0.45, lz);
          grp.add(leg);
          legs.push(leg);
        });
      } else if (sp === 'boar') {
        // Кабан с пятачком, клыками и короткими ногами
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.58, 1.25), mat);
        body.position.y = 0.62;
        grp.add(body);

        const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.38, 8), mat);
        snout.rotation.x = Math.PI / 2;
        snout.position.set(0, 0.58, -0.78);
        grp.add(snout);

        [[-0.22, -0.4], [0.22, -0.4], [-0.22, 0.4], [0.22, 0.4]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.42, 6), mat);
          leg.position.set(lx, 0.22, lz);
          grp.add(leg);
          legs.push(leg);
        });
      } else {
        // Лиса с пушистым хвостом и острыми ушами
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.34, 0.95), mat);
        body.position.y = 0.52;
        grp.add(body);

        const head = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.38, 6), mat);
        head.rotation.x = -Math.PI / 2;
        head.position.set(0, 0.62, -0.62);
        grp.add(head);

        const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 0.68, 7), mat);
        tail.rotation.x = 1.15;
        tail.position.set(0, 0.52, 0.72);
        grp.add(tail);

        [[-0.12, -0.32], [0.12, -0.32], [-0.12, 0.32], [0.12, 0.32]].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.4, 6), mat);
          leg.position.set(lx, 0.2, lz);
          grp.add(leg);
          legs.push(leg);
        });
      }

      grp.position.set(ax, ay, az);
      this.scene.add(grp);

      this.animals.push({
        species: sp,
        mesh: grp,
        legs,
        rgbMat: mat,
        thermalMat: animalThermal,
        pos: grp.position,
        dirAngle: Math.random() * Math.PI * 2,
        speed: sp === 'fox' ? 2.4 : sp === 'deer' ? 2.0 : 1.5,
        walkPhase: Math.random() * 6
      });
    }
  }

  buildDrones() {
    this.uavs.forEach((uav, idx) => {
      if (uav.mesh) this.scene.remove(uav.mesh);
      uav.mesh = window.createDetailedDrone({
        role: uav.role,
        frameType: this.config.frame,
        hasPayload: idx >= 4 ? uav.hasCargo : false
      });
      uav.mesh.position.copy(uav.pos);

      const spot = new THREE.SpotLight(0xdceaf7, 0, 65, Math.PI / 6, 0.4, 1);
      spot.position.set(0, -0.35, -0.5);
      spot.target.position.set(0, -14, -10);
      uav.mesh.add(spot);
      uav.mesh.add(spot.target);
      uav.spotlight = spot;

      this.scene.add(uav.mesh);
    });
  }

  buildGroundUnits() {
    this.groundUnits = [];
    const specs = [
      { id: 'car1', name: 'МЧС-1 (Внедорожник)', type: 'car', speed: 14, color: 0xd99b26, start: new THREE.Vector3(12, 0, -10) },
      { id: 'car2', name: 'МЧС-2 (Внедорожник)', type: 'car', speed: 14, color: 0xd99b26, start: new THREE.Vector3(12, 0, 10) },
      { id: 'quad1', name: 'КВАДРО-1 / МОТО', type: 'quad', speed: 18, color: 0x4d9e9e, start: new THREE.Vector3(-12, 0, 10) }
    ];

    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.35, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x181b1e, roughness: 0.85 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a3040, roughness: 0.15, metalness: 0.8 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.4 });

    specs.forEach((s) => {
      const grp = new THREE.Group();
      const isCar = s.type === 'car';

      // Шасси и кузов
      const chassis = new THREE.Mesh(
        new THREE.BoxGeometry(isCar ? 2.15 : 1.25, isCar ? 0.75 : 0.48, isCar ? 4.4 : 2.1),
        new THREE.MeshStandardMaterial({ color: isCar ? 0xe0e4e8 : s.color, roughness: 0.4, metalness: 0.15 })
      );
      chassis.position.y = isCar ? 0.85 : 0.65;
      chassis.castShadow = true;
      grp.add(chassis);

      if (isCar) {
        // Полоса МЧС и кабина со стеклами
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 4.44), stripeMat);
        stripe.position.y = 0.85;
        grp.add(stripe);

        const cab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 2.5), new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.35 }));
        cab.position.set(0, 1.55, -0.35);
        grp.add(cab);

        const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.52, 2.54), glassMat);
        windshield.position.set(0, 1.58, -0.35);
        grp.add(windshield);
      }

      // 4 колеса
      const wx = isCar ? 1.05 : 0.65;
      const wz = isCar ? 1.45 : 0.72;
      [[-wx, wz], [wx, wz], [-wx, -wz], [wx, -wz]].forEach(([x, z]) => {
        const wMesh = new THREE.Mesh(wheelGeo, wheelMat);
        if (!isCar) wMesh.scale.set(0.75, 0.75, 0.75);
        wMesh.position.set(x, isCar ? 0.45 : 0.34, z);
        grp.add(wMesh);
      });

      // Проблесковый маячок (красный/синий)
      const beaconR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.32), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
      beaconR.position.set(-0.25, isCar ? 2.02 : 1.05, isCar ? -0.35 : 0);
      const beaconB = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.32), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      beaconB.position.set(0.25, isCar ? 2.02 : 1.05, isCar ? -0.35 : 0);
      grp.add(beaconR, beaconB);

      // Фары
      const headLight = new THREE.SpotLight(0xfff4d6, 1.8, 35, Math.PI / 5, 0.5, 1);
      headLight.position.set(0, isCar ? 0.9 : 0.7, isCar ? 2.2 : 1.1);
      headLight.target.position.set(0, 0, 18);
      grp.add(headLight);
      grp.add(headLight.target);

      grp.position.copy(s.start);
      this.scene.add(grp);

      // Пешая группа (скрыта до высадки из машины)
      const footGrp = new THREE.Group();
      for (let m = 0; m < 3; m++) {
        const medic = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.28, 1.35, 8),
          new THREE.MeshStandardMaterial({ color: 0xd9534f })
        );
        medic.position.set((m - 1) * 0.9, 0.7, (m % 2) * 0.6);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshStandardMaterial({ color: 0xe68a2e }));
        head.position.set((m - 1) * 0.9, 1.52, (m % 2) * 0.6);
        footGrp.add(medic, head);
      }
      footGrp.visible = false;
      this.scene.add(footGrp);

      this.groundUnits.push({
        id: s.id,
        name: s.name,
        type: s.type,
        speed: s.speed,
        startPos: s.start.clone(),
        pos: s.start.clone(),
        mesh: grp,
        beaconR,
        beaconB,
        footMesh: footGrp,
        footPos: s.start.clone(),
        footActive: false,
        targetVictimId: null,
        carryingVictimId: null,
        reservedForVictimId: null,
        returningToBase: false,
        status: 'БАЗА'
      });
    });
  }

  buildMedevacHelicopter() {
    const heli = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.35, metalness: 0.2 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc93b2b, roughness: 0.4 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x222930, roughness: 0.45 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a3040, roughness: 0.1, metalness: 0.85 });

    const fuselage = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.1, 6.4), bodyMat);
    fuselage.position.y = 1.8;
    fuselage.castShadow = true;
    heli.add(fuselage);

    const medStripe = new THREE.Mesh(new THREE.BoxGeometry(2.66, 0.45, 6.44), stripeMat);
    medStripe.position.y = 1.65;
    heli.add(medStripe);

    const nose = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.5, 1.8), glassMat);
    nose.position.set(0, 1.75, -3.5);
    heli.add(nose);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 5.2), bodyMat);
    tail.position.set(0, 2.0, 5.4);
    heli.add(tail);

    // Посадочные лыжи
    [-1.15, 1.15].forEach((sx) => {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 5.2, 8), darkMat);
      skid.rotation.x = Math.PI / 2;
      skid.position.set(sx, 0.25, -0.4);
      heli.add(skid);
    });

    const rotor = new THREE.Group();
    rotor.position.set(0, 3.1, 0);
    const bladeA = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.08, 0.38), darkMat);
    const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 12.5), darkMat);
    rotor.add(bladeA, bladeB);
    heli.add(rotor);

    const tailRotor = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.22), darkMat);
    tailRotor.position.set(0.45, 2.15, 7.8);
    heli.add(tailRotor);

    const searchLight = new THREE.SpotLight(0xfff4d6, 2.5, 90, Math.PI / 5, 0.4, 1);
    searchLight.position.set(0, 0.9, -3.0);
    searchLight.target.position.set(0, -15, -5);
    heli.add(searchLight);
    heli.add(searchLight.target);

    heli.position.copy(this.helicopter.pos);
    heli.visible = false;
    this.scene.add(heli);
    this.helicopter.mesh = heli;
    this.helicopter.rotor = rotor;
    this.helicopter.tailRotor = tailRotor;
  }

  buildRainSystem() {
    const count = 500;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 1] = Math.random() * 45;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0x9ab8d4, size: 0.25, transparent: true, opacity: 0.65 });
    this.rainSystem = new THREE.Points(geo, mat);
    this.rainSystem.visible = false;
    this.scene.add(this.rainSystem);
  }

  createLaserBeam() {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const mat = new THREE.LineBasicMaterial({ color: 0xff3b30, linewidth: 2 });
    this.laserLine = new THREE.Line(geo, mat);
    this.laserLine.visible = false;
    this.scene.add(this.laserLine);
  }

  fireLaserVisual(fromPos, toPos) {
    if (!this.laserLine) return;
    const posAttr = this.laserLine.geometry.attributes.position;
    posAttr.setXYZ(0, fromPos.x, fromPos.y - 0.3, fromPos.z);
    posAttr.setXYZ(1, toPos.x, toPos.y + 1.0, toPos.z);
    posAttr.needsUpdate = true;
    this.laserLine.visible = true;
    this.laserTimer = 1.8;
  }

  setThermalMode(enabled) {
    this.thermalActive = enabled;
    if (!this.scene) return;
    if (enabled) {
      this.scene.background.setHex(0x060c18);
      this.scene.fog.color.setHex(0x060c18);
      this.envMaterials.groundMesh.material = this.envMaterials.groundThermal;
      if (this.envMaterials.treeGroups) {
        this.envMaterials.treeGroups.forEach((tg) => (tg.mesh.material = tg.thermal));
      }
      this.victims.forEach((v) => {
        v.mesh.traverse((c) => { if (c.isMesh) c.material = v.thermalMat; });
      });
      this.animals.forEach((a) => {
        a.mesh.traverse((child) => {
          if (child.isMesh) child.material = a.thermalMat;
        });
      });
    } else {
      this.applyWeather(this.config.weather);
      this.envMaterials.groundMesh.material = this.envMaterials.groundRgb;
      if (this.envMaterials.treeGroups) {
        this.envMaterials.treeGroups.forEach((tg) => (tg.mesh.material = tg.rgb));
      }
      this.victims.forEach((v) => {
        v.mesh.traverse((c) => { if (c.isMesh && c.userData.rgbMat) c.material = c.userData.rgbMat; });
      });
      this.animals.forEach((a) => {
        a.mesh.traverse((child) => {
          if (child.isMesh) child.material = a.rgbMat;
        });
      });
    }
  }

  applyWeather(mode) {
    this.config.weather = mode;
    if (!this.scene || this.thermalActive) return;
    if (this.rainSystem) this.rainSystem.visible = mode === 'rain';
    if (mode === 'fog') this.scene.fog.density = 0.014;
    else if (mode === 'rain') {
      this.scene.fog.density = 0.009;
      this.config.windSpeed = Math.max(this.config.windSpeed, 8.5);
    } else this.scene.fog.density = 0.0028;
    this.applyTimeOfDay(this.config.timeOfDay);
  }

  applyTimeOfDay(mode) {
    this.config.timeOfDay = mode;
    if (!this.scene || this.thermalActive) return;
    if (mode === 'day') {
      this.scene.background.setHex(0x6da4d8);
      this.scene.fog.color.setHex(0x6da4d8);
      this.ambientLight.intensity = 0.55;
      if (this.hemiLight) this.hemiLight.intensity = 0.7;
      this.sunLight.color.setHex(0xfff5d6);
      this.sunLight.intensity = 1.35;
      this.sunLight.position.set(160, 220, 110);
      if (this.sunMesh) { this.sunMesh.visible = true; this.sunMesh.position.set(280, 240, -240); }
      if (this.moonMesh) this.moonMesh.visible = false;
    } else if (mode === 'night') {
      this.scene.background.setHex(0x060a14);
      this.scene.fog.color.setHex(0x060a14);
      this.ambientLight.intensity = 0.2;
      if (this.hemiLight) this.hemiLight.intensity = 0.25;
      this.sunLight.color.setHex(0x8fb4e6);
      this.sunLight.intensity = 0.45;
      this.sunLight.position.set(-160, 180, -140);
      if (this.sunMesh) this.sunMesh.visible = false;
      if (this.moonMesh) this.moonMesh.visible = true;
    } else {
      // Сумерки / Золотой час
      this.scene.background.setHex(0x28384a);
      this.scene.fog.color.setHex(0x28384a);
      this.ambientLight.intensity = 0.42;
      if (this.hemiLight) this.hemiLight.intensity = 0.55;
      this.sunLight.color.setHex(0xffc988);
      this.sunLight.intensity = 1.1;
      this.sunLight.position.set(180, 120, -160);
      if (this.sunMesh) { this.sunMesh.visible = true; this.sunMesh.position.set(320, 110, -260); }
      if (this.moonMesh) this.moonMesh.visible = false;
    }
  }

  bindControls() {
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const simTab = document.getElementById('tab-sim');
      if (!simTab || !simTab.classList.contains('active')) return;

      const gameCodes = [
        'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF',
        'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'
      ];
      if (gameCodes.includes(e.code)) {
        e.preventDefault();
        window.droneAudio.resume();
      }
      if (!this.keys[e.code]) {
        this.keys[e.code] = true;
        this.handleKeyPressOnce(e.code);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener('blur', () => {
      this.keys = {};
      this.virtualKeys = {};
      this.isDraggingMouse = false;
    });

    this.container.addEventListener('pointerdown', (e) => {
      window.droneAudio.resume();
      if (this.multiView) {
        const rect = this.container.getBoundingClientRect();
        const col = (e.clientX - rect.left) / rect.width < 0.5 ? 0 : 1;
        const row = (e.clientY - rect.top) / rect.height < 0.5 ? 0 : 1;
        this.switchUav(row * 2 + col);
        this.toggleMultiView(false);
        return;
      }
      this.isDraggingMouse = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('pointerup', () => {
      this.isDraggingMouse = false;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDraggingMouse || this.multiView) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.uavs[this.activeUavIndex].yaw -= dx * 0.0055;
      this.camPitch = Math.max(-0.85, Math.min(0.45, this.camPitch - dy * 0.004));
    });

    window.addEventListener('resize', () => this.resize());

    document.querySelectorAll('.pad-btn').forEach((btn) => {
      const code = btn.dataset.key;
      const down = (ev) => {
        ev.preventDefault();
        window.droneAudio.resume();
        this.virtualKeys[code] = true;
        btn.classList.add('active');
        if (code === 'Space') this.ensureTakeoff();
      };
      const up = () => {
        this.virtualKeys[code] = false;
        btn.classList.remove('active');
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointerleave', up);
    });
  }

  handleKeyPressOnce(code) {
    if (code === 'Space') this.ensureTakeoff();
    else if (code === 'KeyT') this.cycleCamMode();
    else if (code === 'KeyC') this.cycleViewMode();
    else if (code === 'KeyM') this.toggleMultiView();
    else if (code === 'KeyG') this.confirmVerdict();
    else if (code === 'KeyV') this.triggerWakeupSiren();
    else if (code === 'KeyH') this.dispatchRescuerDrone();
    else if (code === 'KeyB') this.toggleRTH();
    else if (code === 'Digit1') this.switchUav(0);
    else if (code === 'Digit2') this.switchUav(1);
    else if (code === 'Digit3') this.switchUav(2);
    else if (code === 'Digit4') this.switchUav(3);
    else if (code === 'Digit5') this.switchUav(4);
    else if (code === 'Digit6') this.switchUav(5);
  }

  isPressed(code) {
    return Boolean(this.keys[code] || this.virtualKeys[code]);
  }

  ensureTakeoff() {
    const uav = this.uavs[this.activeUavIndex];
    if (uav.hull <= 0) return;
    if (!uav.isFlying) {
      uav.isFlying = true;
      uav.pos.y = Math.max(uav.pos.y, 1.5);
      uav.vel.y = 4.0;
      if (!this.mission.startTime) this.mission.startTime = performance.now();
      this.log(`${uav.name}: взлет выполнен.`, 'ok');
      window.droneAudio.playPing();
    }
  }

  toggleTakeoffLand() {
    const uav = this.uavs[this.activeUavIndex];
    if (!uav.isFlying) this.ensureTakeoff();
    else {
      uav.rthActive = false;
      uav.inspectTargetId = null;
      uav.routeTargetId = null;
      uav.patrolWaypoints = [];
      uav.vel.y = -3.0;
      this.log(`${uav.name}: снижение на посадку.`);
    }
  }

  switchUav(index) {
    if (index < 0 || index >= this.uavs.length) return;
    this.activeUavIndex = index;
    for (let i = 0; i < 6; i++) {
      const btn = document.getElementById(`select-uav-${i + 1}`);
      if (btn) btn.classList.toggle('active', i === index);
    }
    this.log(`Управление: ${this.uavs[index].name}.`);
    window.droneAudio.playPing();
  }

  toggleMultiView(forceState) {
    this.multiView = typeof forceState === 'boolean' ? forceState : !this.multiView;
    const btn = document.getElementById('btn-multi-view');
    if (btn) btn.classList.toggle('btn-accent', this.multiView);
    window.droneAudio.playTone(820, 0.06);
  }

  launchSwarmBySectors() {
    if (!this.mission.startTime) this.mission.startTime = performance.now();
    this.mission.step = Math.max(this.mission.step, 2);

    [0, 1, 2, 3].forEach((idx) => {
      const uav = this.uavs[idx];
      const sec = this.sectors[idx];
      uav.isFlying = true;
      uav.rthActive = false;
      uav.inspectTargetId = null;
      uav.hoverHoldTargetId = null;
      uav.pos.y = Math.max(uav.pos.y, 1.8);

      // Точная змейка по всем 9 мини-секторам (3x3) своего квадранта, начиная от ближайшего к базе
      const cellW = 840 / this.gridSize;
      const dirX = sec.cx < 0 ? -1 : 1;
      const dirZ = sec.cz < 0 ? -1 : 1;
      const waypoints = [];
      for (let row = 0; row < 3; row++) {
        const z = dirZ * (row + 0.5) * cellW;
        for (let colStep = 0; colStep < 3; colStep++) {
          const col = row % 2 === 0 ? colStep : 2 - colStep;
          const x = dirX * (col + 0.5) * cellW;
          waypoints.push(new THREE.Vector3(x, 36, z));
        }
      }
      uav.patrolWaypoints = waypoints;
      uav.patrolIdx = 0;
    });

    this.toggleMultiView(true);
    this.log('Все 4 разведдрона (СТРИЖ-1..4) вылетели на поиски в свои сектора. Включен 4-экранный монитор [M].', 'ok');
    window.droneAudio.playPing();
  }

  // Автоматическая проверка ИИ на всех летающих смотрителях -> запрос на вердикт оператора
  checkScoutDetections() {
    if (this.mission.pendingVerdict) return;
    const now = performance.now();

    for (let i = 0; i < 4; i++) {
      const uav = this.uavs[i];
      if (!uav.isFlying) continue;

      for (const v of this.victims) {
        if (v.status !== 'missing') continue;
        const dismissedAt = this.mission.dismissedUntil[v.id] || 0;
        if (now < dismissedAt) continue;

        const dist = uav.pos.distanceTo(v.pos);
        const detectRange = uav.thermalBoost ? 140 : (v.hasFire ? 115 : 85);
        if (dist <= detectRange) {
          // Дрон останавливается в секторе, поворачивается к объекту и запрашивает доступ/вердикт
          uav.hoverHoldTargetId = v.id;
          uav.vel.multiplyScalar(0.1);
          const dx = v.pos.x - uav.pos.x;
          const dz = v.pos.z - uav.pos.z;
          uav.yaw = Math.atan2(-dx, -dz);

          this.mission.pendingVerdict = { uavIdx: i, victimId: v.id };
          const banner = document.getElementById('ai-verdict-banner');
          const title = document.getElementById('verdict-title');
          const sub = document.getElementById('verdict-sub');
          if (banner && title && sub) {
            title.textContent = `ЗАПРОС ДОСТУПА (${uav.name}): ОБНАРУЖЕН ПОХОЖИЙ ОБЪЕКТ`;
            sub.textContent = `${v.hasFire ? 'Признак: костер / дым + тепло.' : 'Признак: тепловая сигнатура.'} Дистанция: ${dist.toFixed(0)} м. Борт завис и смотрит на цель.`;
            banner.classList.remove('hidden');
          }
          this.log(`ЗАПРОС ДОСТУПА: ${uav.name} остановился в секторе, навел камеру на объект #${v.id} (${dist.toFixed(0)} м).`, 'warn');
          window.droneAudio.playPing();
          return;
        }
      }
    }
  }

  viewVerdictCamera() {
    if (!this.mission.pendingVerdict) return;
    const { uavIdx, victimId } = this.mission.pendingVerdict;
    const uav = this.uavs[uavIdx];
    const victim = this.victims.find((v) => v.id === victimId);
    if (!uav || !victim) return;

    this.toggleMultiView(false);
    this.switchUav(uavIdx);
    this.viewModeIdx = 1; // FPV камера
    document.getElementById('hud-view-mode').textContent = this.viewModes[1];

    // Направляем камеру дрона прямо на найденный объект
    const dx = victim.pos.x - uav.pos.x;
    const dz = victim.pos.z - uav.pos.z;
    uav.yaw = Math.atan2(-dx, -dz);
    this.camPitch = -0.35;
    this.log(`Камера ${uav.name} наведена на объект #${victim.id}. Дайте вердикт: Подтвердить или Отклонить.`);
  }

  confirmVerdict() {
    if (!this.mission.pendingVerdict) {
      this.lockTarget();
      return;
    }
    const { uavIdx, victimId } = this.mission.pendingVerdict;
    this.uavs[uavIdx].hoverHoldTargetId = null;
    this.switchUav(uavIdx);
    this.mission.detectedVictimId = victimId;
    this.mission.pendingVerdict = null;
    const banner = document.getElementById('ai-verdict-banner');
    if (banner) banner.classList.add('hidden');
    this.lockTarget();
  }

  rejectVerdict() {
    if (!this.mission.pendingVerdict) return;
    const { uavIdx, victimId } = this.mission.pendingVerdict;
    this.uavs[uavIdx].hoverHoldTargetId = null;
    this.mission.dismissedUntil[victimId] = performance.now() + 25000;
    this.mission.pendingVerdict = null;
    const banner = document.getElementById('ai-verdict-banner');
    if (banner) banner.classList.add('hidden');
    this.log(`Вердикт оператора: запрос по объекту #${victimId} отклонен. ${this.uavs[uavIdx].name} продолжает змейку.`);
  }

  // Шаг 1: Оператор подтверждает ИИ-находку -> Смотритель подлетает и оценивает состояние
  lockTarget() {
    const uav = this.uavs[this.activeUavIndex];
    const vid = this.mission.detectedVictimId;
    if (!vid) {
      this.log('Наведите камеру на объект, похожий на человека, и нажмите [G] для подтверждения.', 'warn');
      window.droneAudio.playAlert();
      return;
    }

    const victim = this.victims.find((v) => v.id === vid);
    if (!victim) return;

    const slantDist = uav.pos.distanceTo(victim.pos);
    this.fireLaserVisual(uav.pos, victim.pos);
    document.getElementById('ai-laser-dist').textContent = `${slantDist.toFixed(1)} м`;
    document.getElementById('ai-target-gps').textContent = victim.gpsText;

    if (victim.status === 'missing') {
      victim.status = 'confirmed';
      victim.beaconGroup.visible = true;
      this.mission.step = Math.max(this.mission.step, 3);

      // Смотритель летит к человеку оценить состояние и передать рацию
      uav.patrolWaypoints = [];
      uav.inspectTargetId = victim.id;

      this.dispatches.push({
        id: this.dispatches.length + 1,
        victimId: victim.id,
        name: victim.name,
        gps: victim.gpsText,
        dist: slantDist.toFixed(1),
        status: 'ОЦЕНКА СМОТРИТЕЛЕМ'
      });
      this.renderOrientations();
      this.renderDispatches();

      this.log(`Подтверждено [G]: ${victim.name}. ${uav.name} снижается для оценки состояния и передачи рации.`, 'ok');
      window.droneAudio.playPing();
    }
  }

  completeScoutInspection(victim, uav) {
    if (victim.status !== 'confirmed') return;
    uav.inspectTargetId = null;

    const ticket = this.dispatches.find((d) => d.victimId === victim.id);

    if (victim.conscious) {
      // На момент прилета сразу строится зигзагообразный маршрут для машины МЧС в обход озер и чащи
      victim.radioGiven = true;
      victim.routeLaid = true;
      victim.groundPath = this.computeSafeGroundPath(0, 0, victim.pos.x, victim.pos.z);
      victim.status = 'route_laid';
      if (ticket) ticket.status = `РАЦИЯ + МАРШРУТ ПОСТРОЕН (${victim.recommendedUnit})`;
      this.log(`[РАДИО от ${victim.name}]: "${victim.radioMsg}"`, 'ok');
      this.log(`${uav.name} передал рацию, проложил обходной маршрут (${victim.groundPath.length} точек) и возвращается на базу.`, 'ok');
      uav.escortAfterChargeVictimId = victim.id;
      uav.rthActive = true;
      this.processDispatchQueue();
    } else {
      // Если человек без сознания — резервируем (приватизируем) за ним ближайшую машину с наивысшим приоритетом!
      victim.status = 'assessed';
      uav.stayOverVictimId = victim.id;
      const freeUnit = this.groundUnits.find((g) => g.status === 'БАЗА' && !g.reservedForVictimId);
      if (freeUnit) freeUnit.reservedForVictimId = victim.id;

      if (ticket) ticket.status = 'БЕЗ СОЗНАНИЯ [ПРИОРИТЕТ] - ВЫЛЕТЕЛ АТЛАНТ';
      this.log(`[ПРИОРИТЕТ] ${victim.name} БЕЗ СОЗНАНИЯ! Машина зарезервирована, вылетает дрон с аптечкой.`, 'crit');
      window.droneAudio.playAlert();
      this.dispatchRescuerDrone(victim);
    }

    this.renderOrientations();
    this.renderDispatches();
  }

  // Звуковой сигнал для попытки разбудить человека без сознания
  triggerWakeupSiren() {
    window.droneAudio.playSiren();
    const unconscious = this.victims.find((v) => v.status === 'assessed' && !v.conscious);
    if (!unconscious) {
      this.log('Звуковой сигнал подан. Рядом нет пострадавших без сознания.', 'warn');
      return;
    }

    if (Math.random() > 0.55) {
      unconscious.conscious = true;
      unconscious.radioGiven = true;
      unconscious.radioMsg = 'Очнулся от звука сирены! Сильная слабость, но слышу вас по рации.';
      const ticket = this.dispatches.find((d) => d.victimId === unconscious.id);
      if (ticket) ticket.status = 'ОЧНУЛСЯ / РАЦИЯ ПЕРЕДАНА';
      this.log(`[РАДИО от ${unconscious.name}]: "${unconscious.radioMsg}"`, 'ok');
    } else {
      this.log(`Звуковой сигнал [V]: ${unconscious.name} не реагирует! Срочно отправьте дрона-спасателя с аптечкой [H].`, 'crit');
    }
    this.renderOrientations();
    this.renderDispatches();
  }

  // Дрон-спасатель (4 или 5) сбрасывает аптечку (если без сознания) и прокладывает путь для техники
  dispatchRescuerDrone(specificVictim = null) {
    const needRoute = specificVictim || this.victims.find((v) => v.status === 'assessed' && !v.routeLaid);
    if (!needRoute) {
      this.log('Нет целей, ожидающих дрон с аптечкой или прокладку пути.', 'warn');
      window.droneAudio.playAlert();
      return;
    }

    const rescuer = this.uavs[4].routeTargetId ? this.uavs[5] : this.uavs[4];
    rescuer.isFlying = true;
    rescuer.rthActive = false;
    rescuer.patrolWaypoints = [];
    rescuer.pos.y = Math.max(rescuer.pos.y, 1.8);
    rescuer.routeTargetId = needRoute.id;
    this.mission.step = Math.max(this.mission.step, 4);

    this.log(`${rescuer.name} вылетел к ${needRoute.name} с аптечкой и для прокладки маршрута МЧС.`, 'ok');
    window.droneAudio.playPing();
  }

  completeRouteLaying(victim, rescuerUav) {
    victim.routeLaid = true;
    victim.groundPath = this.computeSafeGroundPath(0, 0, victim.pos.x, victim.pos.z);
    victim.status = 'route_laid';
    rescuerUav.routeTargetId = null;

    if (!victim.conscious || victim.needsMedkit) {
      victim.medkitDropped = true;
      this.spawnParachuteDrop(rescuerUav.pos.clone());
      window.droneAudio.playDrop();
      this.log(`${rescuerUav.name} доставил аптечку для ${victim.name} и проложил обходной маршрут (${victim.groundPath.length} точек).`, 'ok');
    }

    // Дрон с аптечкой остается ждать наземную группу и возвращается обратно ВМЕСТЕ с группой!
    rescuerUav.escortPendingVictimId = victim.id;
    rescuerUav.hoverHoldTargetId = victim.id;

    // Как только дрон с аптечкой подлетел, дрон-смотритель, который нашел человека, улетает на базу!
    this.uavs.forEach((u) => {
      if (u.stayOverVictimId === victim.id) {
        u.stayOverVictimId = null;
        u.rthActive = true;
        this.log(`${u.name} сдал смену дрону с аптечкой и улетает на базу.`, 'ok');
      }
    });

    const ticket = this.dispatches.find((d) => d.victimId === victim.id);
    if (ticket) ticket.status = `АПТЕЧКА ДОСТАВЛЕНА / МАРШРУТ ГОТОВ (${victim.recommendedUnit})`;

    this.renderOrientations();
    this.renderDispatches();
    this.processDispatchQueue();
  }

  // Приоритетная очередь отправки техники (сначала БЕЗ СОЗНАНИЯ, но свободные машины отправляются ВСЕГДА)
  processDispatchQueue() {
    const waitingVictims = this.victims
      .filter(
        (v) =>
          v.status === 'route_laid' &&
          !this.groundUnits.some((g) => g.targetVictimId === v.id || g.carryingVictimId === v.id)
      )
      .sort((a, b) => (a.conscious === b.conscious ? 0 : a.conscious ? 1 : -1));

    for (const v of waitingVictims) {
      // Считаем сколько пострадавших без сознания еще не имеют выехавшей машины
      const unconsciousNeedCount = this.victims.filter(
        (other) =>
          !other.conscious &&
          other.status !== 'rescued' &&
          other.status !== 'missing' &&
          other.id !== v.id &&
          !this.groundUnits.some((g) => g.targetVictimId === other.id || g.carryingVictimId === other.id)
      ).length;

      const freeUnits = this.groundUnits.filter((g) => g.status === 'БАЗА');
      // Для человека в сознании отправляем машину всегда, если есть хотя бы (unconsciousNeedCount + 1) свободных машин (или нет ждущих без сознания)
      if (v.conscious && freeUnits.length <= unconsciousNeedCount) {
        continue;
      }

      let unit = this.groundUnits.find((g) => g.status === 'БАЗА' && g.reservedForVictimId === v.id);
      if (!unit) {
        if (v.terrainType === 'quad_moto') {
          unit = this.groundUnits.find((g) => g.type === 'quad' && g.status === 'БАЗА' && !g.reservedForVictimId);
        } else {
          unit = this.groundUnits.find((g) => g.type === 'car' && g.status === 'БАЗА' && !g.reservedForVictimId);
        }
        if (!unit) unit = this.groundUnits.find((g) => g.status === 'БАЗА' && !g.reservedForVictimId);
        if (!unit) unit = this.groundUnits.find((g) => g.status === 'БАЗА');
      }

      if (unit) {
        unit.reservedForVictimId = null;
        const readyEscort =
          this.uavs.find((u) => u.escortPendingVictimId === v.id) ||
          this.uavs.find((u) => u.escortAfterChargeVictimId === v.id && !u.isFlying && u.battery >= 95) ||
          this.uavs.find((u) => u.role === 'rescue' && !u.escortUnitId && !u.routeTargetId) ||
          this.uavs.find((u) => !u.escortUnitId && !u.routeTargetId && !u.inspectTargetId && !u.stayOverVictimId);
        this.dispatchGroundUnit(v, readyEscort || null);
      }
    }
  }

  // Выезд техники (только после прокладки пути!) + сопровождение дроном
  dispatchGroundUnit(specificVictim = null, preferredEscort = null) {
    const readyVictim = specificVictim || this.victims.find((v) => v.status === 'route_laid');
    if (!readyVictim) {
      this.log('Сначала дрон-спасатель должен проложить путь [H]!', 'warn');
      window.droneAudio.playAlert();
      return;
    }

    // Не отправляем вторую машину к тому же пострадавшему
    if (this.groundUnits.some((g) => g.targetVictimId === readyVictim.id || g.carryingVictimId === readyVictim.id)) {
      return;
    }

    let unit = null;
    if (readyVictim.terrainType === 'quad_moto') {
      unit = this.groundUnits.find((u) => u.type === 'quad' && u.status === 'БАЗА');
    } else {
      unit = this.groundUnits.find((u) => u.type === 'car' && u.status === 'БАЗА');
    }
    if (!unit) unit = this.groundUnits.find((u) => u.status === 'БАЗА');
    if (!unit) {
      this.log('Все наземные группы уже на выезде!', 'warn');
      return;
    }

    unit.targetVictimId = readyVictim.id;
    unit.pathWaypoints = (readyVictim.groundPath || [readyVictim.pos]).map((p) => p.clone());
    unit.pathIdx = 0;
    unit.status = 'В ПУТИ';
    readyVictim.status = 'en_route';
    this.mission.step = 5;
    const dTicket = this.dispatches.find((d) => d.victimId === readyVictim.id);
    if (dTicket) dTicket.status = `${unit.name}: В ПУТИ`;

    // Дрон с аптечкой (если у цели) или вернувшийся смотритель после подзарядки сопровождает группу!
    const medkitEscort = this.uavs.find((u) => u.escortPendingVictimId === readyVictim.id);
    const escort =
      preferredEscort ||
      medkitEscort ||
      this.uavs.find((u) => u.escortAfterChargeVictimId === readyVictim.id && !u.isFlying && u.battery >= 95) ||
      (!this.uavs[4].escortUnitId && !this.uavs[4].routeTargetId ? this.uavs[4] : null) ||
      (!this.uavs[5].escortUnitId && !this.uavs[5].routeTargetId ? this.uavs[5] : null) ||
      this.uavs.find((u) => !u.escortUnitId && !u.routeTargetId && !u.inspectTargetId && !u.stayOverVictimId) ||
      this.uavs[4];

    escort.isFlying = true;
    escort.isCharging = false;
    escort.rthActive = false;
    escort.patrolWaypoints = [];
    escort.routeTargetId = null;
    escort.hoverHoldTargetId = null;
    escort.escortPendingVictimId = null;
    escort.escortAfterChargeVictimId = null;
    escort.pos.y = Math.max(escort.pos.y, 1.8);
    escort.escortUnitId = unit.id;

    document.getElementById('vehicle-status-tag').textContent = `${unit.name}: В ПУТИ`;
    this.renderOrientations();
    this.renderDispatches();
    this.log(`${unit.name} выехал по проложенному пути к ${readyVictim.name}. ${escort.name} сопровождает сверху.`, 'ok');
    window.droneAudio.playPing();
  }

  spawnParachuteDrop(startPos) {
    const grp = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.35, 0.55),
      new THREE.MeshStandardMaterial({ color: 0xb83232 })
    );
    grp.add(box);

    const chute = new THREE.Mesh(
      new THREE.SphereGeometry(1.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xd99b26, side: THREE.DoubleSide })
    );
    chute.position.y = 1.2;
    grp.add(chute);

    grp.position.copy(startPos);
    this.scene.add(grp);
    this.cargoDrops.push(grp);
  }

  cycleCamMode() {
    if (!this.config.hasThermal && this.camModeIdx === 0) this.camModeIdx = 2;
    else this.camModeIdx = (this.camModeIdx + 1) % this.camModes.length;
    this.setThermalMode(this.camModeIdx === 1);
    document.getElementById('hud-cam-mode').textContent = this.camModes[this.camModeIdx];
    window.droneAudio.playTone(760, 0.06);
  }

  cycleViewMode() {
    this.viewModeIdx = (this.viewModeIdx + 1) % this.viewModes.length;
    document.getElementById('hud-view-mode').textContent = this.viewModes[this.viewModeIdx];
    window.droneAudio.playTone(640, 0.06);
  }

  toggleRTH() {
    const uav = this.uavs[this.activeUavIndex];
    if (!uav.isFlying) return;
    uav.inspectTargetId = null;
    uav.routeTargetId = null;
    uav.escortUnitId = null;
    uav.patrolWaypoints = [];
    uav.rthActive = !uav.rthActive;
    this.log(uav.rthActive ? `${uav.name}: автовозврат RTH.` : `${uav.name}: RTH отменен.`, 'warn');
    window.droneAudio.playPing();
  }

  openDebrief() {
    const rescued = this.victims.filter((v) => v.status === 'rescued').length;
    const avgHull = Math.round(this.uavs.reduce((s, u) => s + (u.hull / u.maxHull) * 100, 0) / this.uavs.length);
    const avgBat = Math.round(this.uavs.reduce((s, u) => s + u.battery, 0) / this.uavs.length);

    let grade = 'ТРЕБУЕТСЯ ПОВТОРНЫЙ ВЫЛЕТ';
    if (rescued === 3 && avgHull >= 85) grade = 'ОТЛИЧНО (100 / 100)';
    else if (rescued >= 2) grade = 'ХОРОШО (80 / 100)';
    else if (rescued >= 1) grade = 'УДОВЛЕТВОРИТЕЛЬНО (60 / 100)';

    document.getElementById('debrief-grade').textContent = grade;
    document.getElementById('debrief-rescued').textContent = `${rescued} / ${this.victims.length}`;
    document.getElementById('debrief-dispatches').textContent = `${this.dispatches.length}`;
    document.getElementById('debrief-time').textContent = document.getElementById('mission-timer').textContent;
    document.getElementById('debrief-hull').textContent = `${avgHull}%`;
    document.getElementById('debrief-bat').textContent = `${avgBat}%`;
    document.getElementById('modal-debrief').classList.remove('hidden');
  }

  renderOrientations() {
    const list = document.getElementById('orient-list');
    if (!list) return;
    list.innerHTML = '';

    let rescued = 0;
    this.victims.forEach((v) => {
      if (v.status === 'rescued') rescued++;
      const statusMap = {
        missing: 'ПОИСК',
        confirmed: 'ПОДТВЕРЖДЕН',
        assessed: v.conscious ? 'РАЦИЯ ПЕРЕДАНА' : 'БЕЗ СОЗНАНИЯ',
        route_laid: 'ПУТЬ ПРОЛОЖЕН',
        en_route: 'ТЕХНИКА В ПУТИ',
        evacuating: 'ВЕЗЕТ НА БАЗУ',
        rescued: 'СПАСЕН'
      };
      const card = document.createElement('div');
      card.className = `orient-card ${v.status === 'rescued' ? 'rescued' : v.status !== 'missing' ? 'locked' : ''}`;
      card.innerHTML = `
        <div class="orient-top"><span>#${v.id} ${v.name}</span><span>${statusMap[v.status] || v.status}</span></div>
        <div class="orient-desc">${v.brief}</div>
      `;
      list.appendChild(card);
    });

    document.getElementById('orient-counter').textContent = `НАЙДЕНО: ${rescued} / ${this.victims.length}`;
    document.getElementById('stat-missing').textContent = this.victims.length - rescued;
    document.getElementById('stat-dispatched').textContent = this.dispatches.length;
    document.getElementById('stat-rescued').textContent = rescued;
  }

  renderDispatches() {
    const box = document.getElementById('dispatch-list');
    if (!box) return;
    if (this.dispatches.length === 0) {
      box.innerHTML = '<div class="dispatch-empty">Заявок нет. Подтвердите цель [G].</div>';
      return;
    }
    box.innerHTML = '';
    this.dispatches.forEach((d) => {
      const div = document.createElement('div');
      div.className = `dispatch-item ${d.status.includes('СПАСЕН') ? 'done' : ''}`;
      div.innerHTML = `
        <div><strong>ЗАЯВКА #${d.id}:</strong> ${d.name}</div>
        <div>GPS: ${d.gps} | ${d.dist} м</div>
        <div>СТАТУС: ${d.status}</div>
      `;
      box.appendChild(div);
    });
  }

  applyConfig(cfg) {
    Object.assign(this.config, cfg);
    const hullBonus = cfg.frame === 'heavy' ? 135 : cfg.frame === 'light' ? 80 : 100;
    this.uavs.forEach((u) => {
      u.maxHull = hullBonus;
      u.hull = hullBonus;
    });
    this.buildDrones();
  }

  resetMission() {
    this.uavs.forEach((u) => {
      u.pos.copy(u.startPos);
      u.vel.set(0, 0, 0);
      u.yaw = 0;
      u.pitch = 0;
      u.roll = 0;
      u.hull = u.maxHull;
      u.battery = 100;
      u.isFlying = false;
      u.rthActive = false;
      u.autoRthTriggered = false;
      u.inspectTargetId = null;
      u.hoverHoldTargetId = null;
      u.stayOverVictimId = null;
      u.routeTargetId = null;
      u.escortUnitId = null;
      u.escortAfterChargeVictimId = null;
      u.patrolWaypoints = [];
      u.thermalBoost = false;
      if (u.spotlight) u.spotlight.intensity = 0;
    });

    this.groundUnits.forEach((g) => {
      g.pos.copy(g.startPos);
      g.mesh.position.copy(g.startPos);
      g.footActive = false;
      g.footReturning = false;
      g.footMesh.visible = false;
      g.targetVictimId = null;
      g.carryingVictimId = null;
      g.reservedForVictimId = null;
      g.returningToBase = false;
      g.status = 'БАЗА';
    });

    if (this.helicopter.mesh) {
      this.helicopter.active = false;
      this.helicopter.landed = false;
      this.helicopter.mesh.visible = false;
      this.helicopter.pos.set(-280, 55, -280);
    }
    document.getElementById('vehicle-status-tag').textContent = 'БАЗА: ГОТОВА';

    this.cargoDrops.forEach((c) => this.scene.remove(c));
    this.cargoDrops = [];
    this.dispatches = [];

    this.victims.forEach((v) => {
      v.status = 'missing';
      v.mesh.visible = true;
      v.radioGiven = false;
      v.medkitDropped = false;
      v.routeLaid = false;
      v.beaconGroup.visible = false;
      v.beaconGroup.children[0].material.color.setHex(0xd99b26);
      v.beaconGroup.children[1].material.color.setHex(0xd99b26);
    });

    this.gridCells.forEach((cell) => {
      cell.state = 'unscanned';
    });

    this.mission = {
      step: 1,
      startTime: null,
      elapsedSec: 0,
      smokeConf: 0,
      thermalConf: 0,
      animalConf: 0,
      detectedVictimId: null,
      pendingVerdict: null, // { uavIdx, victimId }
      dismissedUntil: {}
    };

    document.getElementById('ai-laser-dist').textContent = '-- м';
    document.getElementById('ai-target-gps').textContent = 'НЕ ЗАФИКСИРОВАНЫ';
    document.getElementById('ai-rescue-status').textContent = 'ОЖИДАНИЕ';
    const vb = document.getElementById('ai-verdict-banner');
    if (vb) vb.classList.add('hidden');
    this.renderOrientations();
    this.renderDispatches();
    this.switchUav(0);
    this.log('Миссия перезапущена. Нажмите 1. ЗАПУСТИТЬ СМОТРИТЕЛЕЙ ПО СЕКТОРАМ.');
  }

  log(msg, type = '') {
    const box = document.getElementById('ai-log');
    if (!box) return;
    const div = document.createElement('div');
    div.className = `log-entry ${type}`;
    div.textContent = `[${new Date().toLocaleTimeString('ru-RU', { hour12: false })}] ${msg}`;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  resize() {
    if (!this.isInitialized || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.quadCameras.forEach((qc) => {
      qc.aspect = w / h;
      qc.updateProjectionMatrix();
    });
    this.renderer.setSize(w, h);
    if (this.hudCanvas) {
      this.hudCanvas.width = w;
      this.hudCanvas.height = h;
    }
  }

  updatePhysics(dt) {
    const activeUav = this.uavs[this.activeUavIndex];
    if (this.laserTimer > 0) {
      this.laserTimer -= dt;
      if (this.laserTimer <= 0 && this.laserLine) this.laserLine.visible = false;
    }

    // Анимация ряби воды и движения облаков
    if (this.waterNormalTex) {
      this.waterNormalTex.offset.x += dt * 0.04;
      this.waterNormalTex.offset.y += dt * 0.025;
    }
    if (this.clouds) {
      this.clouds.forEach((c) => {
        c.position.x += dt * (this.config.windSpeed * 0.35);
        if (c.position.x > 460) c.position.x = -460;
      });
    }

    // Мигание проблесковых маячков техники в движении
    const strobeOn = Math.floor(performance.now() / 220) % 2 === 0;
    this.groundUnits.forEach((g) => {
      const moving = Boolean(g.targetVictimId || g.carryingVictimId);
      if (g.beaconR) g.beaconR.visible = !moving || strobeOn;
      if (g.beaconB) g.beaconB.visible = !moving || !strobeOn;
    });

    // Анимация пострадавших (машут руками дрону или дышат)
    const animT = performance.now() * 0.004;
    this.victims.forEach((v, idx) => {
      if (!v.mesh.visible) return;
      if (v.conscious && v.armL && v.armR) {
        v.armL.rotation.z = 2.4 + Math.sin(animT * 1.4 + idx) * 0.45;
        v.armR.rotation.z = -2.4 - Math.sin(animT * 1.4 + idx) * 0.45;
        v.mesh.rotation.y = Math.sin(animT * 0.35 + idx) * 0.4;
      } else if (v.bodyPivot) {
        v.bodyPivot.scale.y = 1.0 + Math.sin(animT * 0.7) * 0.03;
      }
    });

    // Животные (олени, кабаны, лисы с анимацией шага)
    this.animals.forEach((a) => {
      a.dirAngle += (Math.random() - 0.5) * 0.6 * dt;
      a.pos.x += Math.cos(a.dirAngle) * a.speed * dt;
      a.pos.z += Math.sin(a.dirAngle) * a.speed * dt;
      if (Math.hypot(a.pos.x, a.pos.z) > 380) a.dirAngle += Math.PI;
      a.pos.y = this.getTerrainHeight(a.pos.x, a.pos.z);
      a.mesh.rotation.y = -a.dirAngle + Math.PI / 2;
      a.walkPhase += dt * a.speed * 4.2;
      if (a.legs && a.legs.length === 4) {
        a.legs[0].rotation.x = Math.sin(a.walkPhase) * 0.45;
        a.legs[1].rotation.x = -Math.sin(a.walkPhase) * 0.45;
        a.legs[2].rotation.x = -Math.sin(a.walkPhase) * 0.45;
        a.legs[3].rotation.x = Math.sin(a.walkPhase) * 0.45;
      }
    });

    // Наземная техника и пешая группа (доезд -> забор пострадавшего -> возврат на базу)
    this.groundUnits.forEach((g) => {
      if (!g.targetVictimId && !g.carryingVictimId) return;

      if (g.returningToBase && g.carryingVictimId) {
        const tv = this.victims.find((v) => v.id === g.carryingVictimId);
        const distToBase = Math.hypot(g.startPos.x - g.pos.x, g.startPos.z - g.pos.z);
        if (distToBase <= 7.0) {
          if (tv) this.deliverVictimToBase(tv, g);
          return;
        }
        const wp = g.returnPath && g.returnIdx < g.returnPath.length ? g.returnPath[g.returnIdx] : g.startPos;
        const dx = wp.x - g.pos.x;
        const dz = wp.z - g.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 5.5) {
          g.pos.x += (dx / d) * g.speed * dt;
          g.pos.z += (dz / d) * g.speed * dt;
          g.pos.y = this.getTerrainHeight(g.pos.x, g.pos.z);
          g.mesh.position.copy(g.pos);
          g.mesh.rotation.y = Math.atan2(dx, dz);
        } else if (g.returnPath && g.returnIdx < g.returnPath.length) {
          g.returnIdx++;
        }
        return;
      }

      const tv = this.victims.find((v) => v.id === g.targetVictimId);
      if (!tv || tv.status === 'rescued') return;

      if (!g.footActive) {
        const distToVictim = Math.hypot(tv.pos.x - g.pos.x, tv.pos.z - g.pos.z);
        const stopDist = tv.terrainType === 'car_plus_foot' ? 42 : 6;

        if (distToVictim > stopDist) {
          const wp = g.pathWaypoints && g.pathIdx < g.pathWaypoints.length ? g.pathWaypoints[g.pathIdx] : tv.pos;
          const dx = wp.x - g.pos.x;
          const dz = wp.z - g.pos.z;
          const d = Math.hypot(dx, dz);
          if (d > 4.5) {
            g.pos.x += (dx / d) * g.speed * dt;
            g.pos.z += (dz / d) * g.speed * dt;
            g.pos.y = this.getTerrainHeight(g.pos.x, g.pos.z);
            g.mesh.position.copy(g.pos);
            g.mesh.rotation.y = Math.atan2(dx, dz);
          } else if (g.pathWaypoints && g.pathIdx < g.pathWaypoints.length) {
            g.pathIdx++;
          }
        } else if (tv.terrainType === 'car_plus_foot') {
          g.footActive = true;
          g.footReturning = false;
          g.status = 'ПЕШАЯ ГРУППА';
          g.footPos.copy(g.pos);
          g.footMesh.position.copy(g.footPos);
          g.footMesh.visible = true;
          document.getElementById('vehicle-status-tag').textContent = 'ПЕШАЯ ГРУППА В ПУТИ';
          this.log(`${g.name} остановился у бурелома. Пешая группа пошла к ${tv.name}!`, 'warn');
        } else {
          this.pickupVictim(tv, g);
        }
      } else if (!g.footReturning) {
        const dx = tv.pos.x - g.footPos.x;
        const dz = tv.pos.z - g.footPos.z;
        const d = Math.hypot(dx, dz);
        if (d > 4.0) {
          g.footPos.x += (dx / d) * 5.0 * dt;
          g.footPos.z += (dz / d) * 5.0 * dt;
          g.footPos.y = this.getTerrainHeight(g.footPos.x, g.footPos.z);
          g.footMesh.position.copy(g.footPos);
        } else {
          g.footReturning = true;
          tv.mesh.visible = false;
          this.log(`Пешая группа забрала ${tv.name} и возвращается к машине ${g.name}.`, 'ok');
        }
      } else {
        const dx = g.pos.x - g.footPos.x;
        const dz = g.pos.z - g.footPos.z;
        const d = Math.hypot(dx, dz);
        if (d > 4.0) {
          g.footPos.x += (dx / d) * 5.0 * dt;
          g.footPos.z += (dz / d) * 5.0 * dt;
          g.footPos.y = this.getTerrainHeight(g.footPos.x, g.footPos.z);
          g.footMesh.position.copy(g.footPos);
        } else {
          g.footMesh.visible = false;
          g.footActive = false;
          g.footReturning = false;
          this.pickupVictim(tv, g);
        }
      }
    });

    if (this.rainSystem && this.rainSystem.visible) {
      this.rainSystem.position.x = activeUav.pos.x;
      this.rainSystem.position.z = activeUav.pos.z;
      const arr = this.rainSystem.geometry.attributes.position.array;
      for (let i = 1; i < arr.length; i += 3) {
        arr[i] -= 38 * dt;
        if (arr[i] < 0) arr[i] = 45;
      }
      this.rainSystem.geometry.attributes.position.needsUpdate = true;
    }

    // Физика всех 5 БПЛА
    this.uavs.forEach((uav, idx) => {
      const isCurrent = idx === this.activeUavIndex && !this.multiView;
      const groundY = this.getTerrainHeight(uav.pos.x, uav.pos.z) + 0.56;

      if (uav.isFlying && uav.hull > 0 && uav.battery > 0) {
        let thrustForward = 0;
        let thrustRight = 0;
        let thrustUp = 0;
        let yawRate = 0;

        const manualOverride = isCurrent && (
          this.isPressed('KeyW') || this.isPressed('KeyS') ||
          this.isPressed('KeyA') || this.isPressed('KeyD') ||
          this.isPressed('ArrowUp') || this.isPressed('ArrowDown')
        );
        if (manualOverride) uav.patrolWaypoints = [];

        if (uav.hoverHoldTargetId || uav.stayOverVictimId) {
          const tv = this.victims.find((v) => v.id === (uav.hoverHoldTargetId || uav.stayOverVictimId));
          if (tv) {
            const dx = tv.pos.x - uav.pos.x;
            const dz = tv.pos.z - uav.pos.z;
            const hd = Math.hypot(dx, dz);
            uav.yaw = Math.atan2(-dx, -dz);
            const hoverY = uav.stayOverVictimId ? tv.pos.y + 8 : groundY + 28;
            thrustUp = Math.max(-0.5, Math.min(0.8, (hoverY - uav.pos.y) * 0.25));
            if (uav.stayOverVictimId && hd > 6) thrustForward = 0.4;
          }
        } else if (uav.inspectTargetId) {
          const tv = this.victims.find((v) => v.id === uav.inspectTargetId);
          if (tv) {
            const dx = tv.pos.x - uav.pos.x;
            const dz = tv.pos.z - uav.pos.z;
            const hd = Math.hypot(dx, dz);
            const targetY = hd > 7.5 ? groundY + 26 : tv.pos.y + 3.5;
            thrustUp = Math.max(-0.8, Math.min(0.95, (targetY - uav.pos.y) * 0.35));
            if (hd > 5.0) {
              uav.yaw = Math.atan2(-dx, -dz);
              thrustForward = uav.pos.y < groundY + 22 && hd > 8.0 ? 0.05 : 0.95;
            } else if (uav.pos.y <= tv.pos.y + 5.0) {
              this.completeScoutInspection(tv, uav);
            }
          }
        } else if (uav.routeTargetId) {
          const tv = this.victims.find((v) => v.id === uav.routeTargetId);
          if (tv) {
            const dx = tv.pos.x - uav.pos.x;
            const dz = tv.pos.z - uav.pos.z;
            const hd = Math.hypot(dx, dz);
            const cruiseY = groundY + 28;
            thrustUp = Math.max(-0.7, Math.min(0.95, (cruiseY - uav.pos.y) * 0.35));
            if (hd > 6.0) {
              uav.yaw = Math.atan2(-dx, -dz);
              thrustForward = uav.pos.y < groundY + 22 ? 0.05 : 1.0;
            } else {
              this.completeRouteLaying(tv, uav);
            }
          }
        } else if (uav.escortUnitId) {
          const unit = this.groundUnits.find((g) => g.id === uav.escortUnitId);
          if (unit && (unit.targetVictimId || unit.carryingVictimId)) {
            const followPos = unit.footActive ? unit.footPos : unit.pos;
            const dx = followPos.x - uav.pos.x;
            const dz = followPos.z - uav.pos.z;
            const hd = Math.hypot(dx, dz);
            const escY = Math.max(groundY + 26, followPos.y + 28);
            thrustUp = Math.max(-0.6, Math.min(0.95, (escY - uav.pos.y) * 0.32));
            if (hd > 5.0) {
              uav.yaw = Math.atan2(-dx, -dz);
              thrustForward = uav.pos.y < groundY + 22 ? 0.05 : 0.85;
            }
          } else {
            uav.escortUnitId = null;
            uav.rthActive = true;
          }
        } else if (uav.patrolWaypoints.length > 0 && !manualOverride) {
          const wp = uav.patrolWaypoints[uav.patrolIdx];
          const dx = wp.x - uav.pos.x;
          const dz = wp.z - uav.pos.z;
          const hd = Math.hypot(dx, dz);
          const safeY = Math.max(wp.y, groundY + 26);
          thrustUp = Math.max(-0.6, Math.min(0.95, (safeY - uav.pos.y) * 0.32));
          if (hd > 6.0) {
            uav.yaw = Math.atan2(-dx, -dz);
            thrustForward = uav.pos.y < groundY + 22 ? 0.05 : 0.9;
          } else {
            const nextIdx = uav.patrolIdx + 1;
            if (nextIdx >= uav.patrolWaypoints.length && !uav.thermalBoost) {
              uav.thermalBoost = true;
              this.log(`${uav.name}: 1-й проход сектора завершен без находок - включен тепловизор FLIR (дистанция 140 м).`, 'warn');
            }
            uav.patrolIdx = nextIdx % uav.patrolWaypoints.length;
          }
        } else if (uav.rthActive) {
          const dx = uav.startPos.x - uav.pos.x;
          const dz = uav.startPos.z - uav.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 12.0) {
            uav.yaw = Math.atan2(-dx, -dz);
            thrustForward = uav.pos.y < groundY + 22 ? 0.05 : 1.0;
            const desiredY = groundY + 28;
            thrustUp = Math.max(-0.6, Math.min(0.9, (desiredY - uav.pos.y) * 0.3));
          } else {
            // Над базой: центрируемся и уверенно снижаемся в док-станцию
            uav.yaw = Math.atan2(-dx, -dz);
            thrustForward = dist > 2.0 ? 0.25 : 0;
            thrustUp = -0.95;
          }
        } else if (isCurrent) {
          if (this.isPressed('KeyW') || this.isPressed('ArrowUp')) thrustForward += 1;
          if (this.isPressed('KeyS') || this.isPressed('ArrowDown')) thrustForward -= 1;
          if (this.isPressed('KeyD')) thrustRight += 1;
          if (this.isPressed('KeyA')) thrustRight -= 1;
          if (this.isPressed('KeyQ') || this.isPressed('ArrowLeft')) yawRate += 1.9;
          if (this.isPressed('KeyE') || this.isPressed('ArrowRight')) yawRate -= 1.9;
          if (this.isPressed('Space') || this.isPressed('KeyR')) thrustUp += 1;
          if (this.isPressed('ShiftLeft') || this.isPressed('ShiftRight') || this.isPressed('KeyF')) thrustUp -= 1;
        }

        uav.yaw += yawRate * dt;

        // Увеличенная скорость для огромного леса (до ~32 м/с)
        const maxAccel = uav.role === 'scout' ? 38 : 30;
        const forwardVec = new THREE.Vector3(-Math.sin(uav.yaw), 0, -Math.cos(uav.yaw));
        const rightVec = new THREE.Vector3(Math.cos(uav.yaw), 0, -Math.sin(uav.yaw));

        uav.vel.addScaledVector(forwardVec, thrustForward * maxAccel * dt);
        uav.vel.addScaledVector(rightVec, thrustRight * maxAccel * dt);
        uav.vel.y += thrustUp * 18 * dt;

        const windFactor = this.config.windSpeed * 0.04;
        uav.vel.x += windFactor * dt;
        uav.vel.z += windFactor * 0.4 * dt;

        uav.vel.x *= Math.pow(0.24, dt);
        uav.vel.z *= Math.pow(0.24, dt);
        uav.vel.y *= Math.pow(0.2, dt);

        uav.pos.addScaledVector(uav.vel, dt);
        uav.pos.x = Math.max(-460, Math.min(460, uav.pos.x));
        uav.pos.z = Math.max(-460, Math.min(460, uav.pos.z));
        uav.pos.y = Math.min(130, uav.pos.y);

        uav.pitch += (thrustForward * -0.22 - uav.pitch) * 0.14;
        uav.roll += (thrustRight * -0.22 - uav.roll) * 0.14;

        if (uav.pos.y <= groundY) {
          uav.pos.y = groundY;
          uav.vel.set(0, 0, 0);
          if (thrustUp <= 0 && !uav.inspectTargetId) {
            uav.isFlying = false;
            uav.rthActive = false;
          }
        }

        for (let t = 0; t < this.trees.length; t++) {
          const tree = this.trees[t];
          if (uav.pos.y < tree.y + tree.height) {
            const dx = uav.pos.x - tree.x;
            const dz = uav.pos.z - tree.z;
            const d = Math.hypot(dx, dz);
            if (d < tree.radius + 0.7) {
              const push = (tree.radius + 0.85 - d) / (d || 1);
              uav.pos.x += dx * push;
              uav.pos.z += dz * push;
              const speed = uav.vel.length();
              uav.vel.multiplyScalar(-0.35);
              if (speed > 2.5) {
                const dmg = Math.min(30, Math.round(speed * 2.5));
                uav.hull = Math.max(0, uav.hull - dmg);
                this.log(`${uav.name}: удар о дерево! Прочность -${dmg}%.`, 'crit');
                window.droneAudio.playAlert();
              }
              break;
            }
          }
        }

        const capFactor = 8000 / this.config.batteryCap;
        const drain = (0.18 + uav.vel.length() * 0.015) * capFactor * dt;
        uav.battery = Math.max(0, uav.battery - drain);

        if (uav.battery <= this.config.rthReserve && !uav.rthActive && !uav.autoRthTriggered) {
          uav.autoRthTriggered = true;
          uav.patrolWaypoints = [];
          uav.inspectTargetId = null;
          uav.routeTargetId = null;
          uav.rthActive = true;
          this.log(`${uav.name}: заряд ${Math.round(uav.battery)}% - сработал АВТО-RTH.`, 'warn');
          window.droneAudio.playAlert();
        }
        if (uav.battery <= 0) uav.isFlying = false;

        // Обновляем статус маленького квадрата под дроном
        const cellW = 840 / this.gridSize;
        const c = Math.floor((uav.pos.x + 420) / cellW);
        const r = Math.floor((uav.pos.z + 420) / cellW);
        if (c >= 0 && c < this.gridSize && r >= 0 && r < this.gridSize) {
          const cell = this.gridCells[r * this.gridSize + c];
          if (cell && cell.state === 'unscanned') {
            const xMin = -420 + c * cellW;
            const zMin = -420 + r * cellW;
            const hasVictim = this.victims.some(
              (v) => v.pos.x >= xMin && v.pos.x < xMin + cellW && v.pos.z >= zMin && v.pos.z < zMin + cellW
            );
            cell.state = hasVictim ? 'found' : 'clear';
          }
        }
      } else if (!uav.isFlying && uav.hull > 0 && Math.hypot(uav.pos.x, uav.pos.z) < 16) {
        // Автоподзарядка в док-станции на базе (DJI Dock)
        if (uav.battery < 100) {
          uav.isCharging = true;
          uav.battery = Math.min(100, uav.battery + 30 * dt);
          if (uav.battery >= 100) {
            uav.isCharging = false;
            uav.autoRthTriggered = false;
            this.log(`${uav.name}: автоподзарядка в док-станции завершена (100%).`, 'ok');
          }
        }
        if (uav.battery >= 100) {
          if (uav.escortAfterChargeVictimId) {
            let unit = this.groundUnits.find((g) => g.targetVictimId === uav.escortAfterChargeVictimId || g.carryingVictimId === uav.escortAfterChargeVictimId);
            if (unit) {
              uav.isFlying = true;
              uav.pos.y = Math.max(uav.pos.y, 1.8);
              uav.escortUnitId = unit.id;
              uav.escortAfterChargeVictimId = null;
              this.log(`${uav.name} вылетел после подзарядки для сопровождения ${unit.name}.`, 'ok');
            } else {
              this.processDispatchQueue();
            }
          } else if (this.victims.some((v) => v.status === 'route_laid' && !this.groundUnits.some((g) => g.targetVictimId === v.id || g.carryingVictimId === v.id))) {
            this.processDispatchQueue();
          }
        }
      }

      if (uav.mesh) {
        uav.mesh.position.copy(uav.pos);
        uav.mesh.rotation.order = 'YXZ';
        uav.mesh.rotation.y = uav.yaw;
        uav.mesh.rotation.x = uav.pitch;
        uav.mesh.rotation.z = uav.roll;

        const spinSpeed = uav.isFlying ? 0.55 : 0.02;
        uav.mesh.userData.propellers.forEach((p) => {
          p.rotation.y += spinSpeed * p.userData.dir;
        });
      }
    });

    const spdNorm = Math.min(1, activeUav.vel.length() / 25);
    window.droneAudio.updateFlight(activeUav.isFlying, activeUav.isFlying ? 0.4 + spdNorm * 0.6 : 0, spdNorm, this.config.windSpeed);
    this.checkScoutDetections();

    // Гарантированная авто-проверка очереди: если есть пострадавший с маршрутом и свободная машина — выезжаем!
    if (
      this.victims.some((v) => v.status === 'route_laid') &&
      this.groundUnits.some((g) => g.status === 'БАЗА')
    ) {
      this.processDispatchQueue();
    }

    this.smokeParticles.forEach((p) => {
      p.userData.age += dt * 0.14;
      if (p.userData.age > 1) p.userData.age = 0;
      const a = p.userData.age;
      const org = p.userData.origin;
      p.position.x = org.x + p.userData.offsetX + a * this.config.windSpeed * 1.6;
      p.position.y = org.y + 1.0 + a * 42;
      p.position.z = org.z + p.userData.offsetZ + a * 2.5;
      const sc = 0.7 + a * 3.0;
      p.scale.set(sc, sc, sc);
      p.material.opacity = (1 - a) * 0.45;
    });

    if (this.fireLight) this.fireLight.intensity = 2.8 + Math.sin(performance.now() * 0.015) * 0.8;

    this.cargoDrops.forEach((drop) => {
      const targetGround = this.getTerrainHeight(drop.position.x, drop.position.z) + 0.2;
      if (drop.position.y > targetGround) drop.position.y -= dt * 4.5;
    });

    // Прилет вертолета медэвакуации после спасения всех пострадавших
    if (this.helicopter.active && this.helicopter.mesh && !this.helicopter.landed) {
      this.helicopter.rotor.rotation.y += 14 * dt;
      this.helicopter.tailRotor.rotation.x += 18 * dt;
      const target = new THREE.Vector3(0, 0.35, 0);
      const dx = target.x - this.helicopter.pos.x;
      const dz = target.z - this.helicopter.pos.z;
      const hd = Math.hypot(dx, dz);
      if (hd > 2.5) {
        this.helicopter.pos.x += (dx / hd) * 32 * dt;
        this.helicopter.pos.z += (dz / hd) * 32 * dt;
        this.helicopter.pos.y += (32 - this.helicopter.pos.y) * 1.2 * dt;
        this.helicopter.mesh.rotation.y = Math.atan2(-dx, -dz);
      } else if (this.helicopter.pos.y > 0.4) {
        this.helicopter.pos.y -= 6.5 * dt;
      } else {
        this.helicopter.pos.y = 0.35;
        this.helicopter.landed = true;
        this.log('ВЕРТОЛЕТ МЕДЭВАКУАЦИИ ПРИЗЕМЛИЛСЯ НА БАЗЕ! МИССИЯ ПОЛНОСТЬЮ ЗАВЕРШЕНА!', 'ok');
        window.droneAudio.playPing();
        setTimeout(() => this.openDebrief(), 1200);
      }
      this.helicopter.mesh.position.copy(this.helicopter.pos);
    }
  }

  pickupVictim(victim, unit) {
    victim.mesh.visible = false;
    victim.beaconGroup.visible = false;
    victim.status = 'evacuating';
    unit.targetVictimId = null;
    unit.carryingVictimId = victim.id;
    unit.returnPath = (victim.groundPath || []).slice().reverse().map((p) => p.clone());
    unit.returnIdx = 0;
    unit.returningToBase = true;
    unit.status = 'ВОЗВРАТ С ПОСТРАДАВШИМ';
    const pTicket = this.dispatches.find((d) => d.victimId === victim.id);
    if (pTicket) pTicket.status = `${unit.name}: ВЕЗЕТ НА БАЗУ`;
    document.getElementById('vehicle-status-tag').textContent = `${unit.name}: ВЕЗЕТ НА БАЗУ`;
    this.renderOrientations();
    this.renderDispatches();
    this.log(`${unit.name} забрал ${victim.name} и везет на базу под сопровождением БПЛА.`, 'ok');
    window.droneAudio.playPing();
  }

  deliverVictimToBase(victim, unit) {
    victim.status = 'rescued';
    unit.carryingVictimId = null;
    unit.reservedForVictimId = null;
    unit.returningToBase = false;
    unit.status = 'БАЗА';
    document.getElementById('vehicle-status-tag').textContent = `ДОСТАВЛЕН: ${victim.name}`;

    const ticket = this.dispatches.find((d) => d.victimId === victim.id);
    if (ticket) ticket.status = 'ДОСТАВЛЕН НА БАЗУ (СПАСЕН)';

    this.renderOrientations();
    this.renderDispatches();
    this.log(`ЭВАКУАЦИЯ ЗАВЕРШЕНА! ${unit.name} доставил ${victim.name} на базу.`, 'ok');
    window.droneAudio.playPing();

    // Проверяем очередь приоритета: если освободилась машина и ждет пострадавший — выезжаем!
    this.processDispatchQueue();

    // Если все пострадавшие доставлены на базу — прилетает вертолет!
    if (this.victims.every((v) => v.status === 'rescued')) {
      this.helicopter.active = true;
      this.helicopter.landed = false;
      this.helicopter.pos.set(-280, 55, -280);
      this.helicopter.mesh.visible = true;
      this.log('Все пострадавшие доставлены на базу! Вызван вертолет медэвакуации — ожидайте посадку на площадку H.', 'ok');
    }
  }

  updateCamera() {
    const uav = this.uavs[this.activeUavIndex];
    const mode = this.viewModeIdx;

    // Показываем все дроны, но скрываем свой корпус в режиме FPV / Подвеса чтобы не перекрывал камеру
    this.uavs.forEach((u, i) => {
      if (u.mesh) u.mesh.visible = !(i === this.activeUavIndex && mode !== 0);
    });

    if (mode === 0) {
      const offset = new THREE.Vector3(0, 3.8 - this.camPitch * 3.5, 8.8);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), uav.yaw);
      this.camera.position.lerp(uav.pos.clone().add(offset), 0.14);
      this.camera.lookAt(uav.pos.x, uav.pos.y + 0.3 + this.camPitch * 2.5, uav.pos.z);
    } else if (mode === 1) {
      const fwd = new THREE.Vector3(0, -0.3, -1.0).applyAxisAngle(new THREE.Vector3(0, 1, 0), uav.yaw);
      const eye = uav.pos.clone().add(fwd);
      const look = new THREE.Vector3(0, this.camPitch * 12 - 2.0, -18).applyAxisAngle(new THREE.Vector3(0, 1, 0), uav.yaw);
      this.camera.position.copy(eye);
      this.camera.lookAt(eye.clone().add(look));
    } else {
      this.camera.position.set(uav.pos.x, uav.pos.y - 0.6, uav.pos.z);
      this.camera.lookAt(uav.pos.x, uav.pos.y - 25, uav.pos.z - 4);
    }
  }

  renderScene() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;

    if (!this.multiView) {
      this.renderer.autoClear = true;
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.updateCamera();
      this.renderer.render(this.scene, this.camera);
    } else {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.clear();
      this.renderer.autoClear = false;
      this.renderer.setScissorTest(true);

      const hw = Math.floor(w / 2);
      const hh = Math.floor(h / 2);
      for (let i = 0; i < 4; i++) {
        const uav = this.uavs[i];
        const qc = this.quadCameras[i];
        qc.aspect = hw / hh;
        qc.updateProjectionMatrix();

        // Скрываем только корпус текущего дрона, чтобы его рама не давала черный квадрат перед камерой
        if (uav.mesh) uav.mesh.visible = false;

        const fwd = new THREE.Vector3(0, -0.3, -1.0).applyAxisAngle(new THREE.Vector3(0, 1, 0), uav.yaw);
        const eye = uav.pos.clone().add(fwd);
        const look = new THREE.Vector3(0, -4.5, -18).applyAxisAngle(new THREE.Vector3(0, 1, 0), uav.yaw);
        qc.position.copy(eye);
        qc.lookAt(eye.clone().add(look));

        const col = i % 2;
        const row = i < 2 ? 1 : 0;
        this.renderer.setViewport(col * hw, row * hh, hw, hh);
        this.renderer.setScissor(col * hw, row * hh, hw, hh);
        this.renderer.clear(true, true, true);
        this.renderer.render(this.scene, qc);

        if (uav.mesh) uav.mesh.visible = true;
      }
      this.renderer.setScissorTest(false);
      this.renderer.autoClear = true;
    }
  }

  updateAiAndHud() {
    const uav = this.uavs[this.activeUavIndex];
    const hullPct = Math.round((uav.hull / uav.maxHull) * 100);
    const batPct = Math.round(uav.battery);
    const volts = (21.0 + (batPct / 100) * 4.2).toFixed(1);
    const agl = Math.max(0, uav.pos.y - this.getTerrainHeight(uav.pos.x, uav.pos.z) - 0.56).toFixed(1);
    const spd = uav.vel.length().toFixed(1);
    const distHome = Math.round(Math.hypot(uav.pos.x, uav.pos.z));

    document.getElementById('telem-hull').textContent = `${hullPct}%`;
    document.getElementById('telem-bat').textContent = `${batPct}% / ${volts}V`;
    document.getElementById('telem-alt').textContent = `${agl} м`;
    document.getElementById('telem-spd').textContent = `${spd} м/с`;
    document.getElementById('telem-wind').textContent = `${this.config.windSpeed} м/с СЗ`;
    document.getElementById('telem-dist').textContent = `${distHome} м`;

    this.uavs.forEach((u, i) => {
      const bEl = document.getElementById(`uav${i + 1}-bat-mini`);
      const hEl = document.getElementById(`uav${i + 1}-hull-mini`);
      if (bEl) bEl.textContent = `${Math.round(u.battery)}%`;
      if (hEl) hEl.textContent = `${Math.round((u.hull / u.maxHull) * 100)}%`;
    });

    const deg = (((-uav.yaw * 180) / Math.PI) % 360 + 360) % 360;
    document.getElementById('hud-heading').textContent = `${String(Math.round(deg)).padStart(3, '0')}°`;

    const stateTag = document.getElementById('flight-state-tag');
    stateTag.textContent = uav.isCharging ? 'ЗАРЯДКА В ДОКЕ' : uav.inspectTargetId ? 'ОЦЕНКА И РАЦИЯ' : uav.routeTargetId ? 'ПРОКЛАДКА ПУТИ' : uav.escortUnitId ? 'СОПРОВОЖДЕНИЕ' : uav.patrolWaypoints.length > 0 ? 'СЕКТОРНЫЙ ПОИСК' : uav.rthActive ? 'ВОЗВРАТ RTH' : uav.isFlying ? 'В ПОЛЕТЕ' : 'НА ПЛОЩАДКЕ';

    if (this.mission.startTime) {
      this.mission.elapsedSec = Math.floor((performance.now() - this.mission.startTime) / 1000);
      const mm = String(Math.floor(this.mission.elapsedSec / 60)).padStart(2, '0');
      const ss = String(this.mission.elapsedSec % 60).padStart(2, '0');
      document.getElementById('mission-timer').textContent = `${mm}:${ss}`;
    }

    this.drawAiOverlay(uav);
    this.drawTacticalMap();
  }

  drawTacticalMap() {
    if (!this.mapCtx || !this.mapCanvas) return;
    const ctx = this.mapCtx;
    const w = this.mapCanvas.width;
    const h = this.mapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Отрисовка маленьких квадратов (6x6) и их статуса проверки
    const cw = w / this.gridSize;
    const ch = h / this.gridSize;
    this.gridCells.forEach((cell) => {
      const x0 = cell.c * cw;
      const y0 = cell.r * ch;
      if (cell.state === 'clear') {
        ctx.fillStyle = 'rgba(78, 154, 101, 0.16)';
        ctx.fillRect(x0, y0, cw, ch);
        ctx.strokeStyle = 'rgba(78, 154, 101, 0.35)';
        ctx.beginPath();
        ctx.moveTo(x0 + 4, y0 + 4);
        ctx.lineTo(x0 + cw - 4, y0 + ch - 4);
        ctx.stroke();
      } else if (cell.state === 'found') {
        ctx.fillStyle = 'rgba(217, 155, 38, 0.25)';
        ctx.fillRect(x0, y0, cw, ch);
      }
      ctx.strokeStyle = '#1b2229';
      ctx.lineWidth = 1;
      ctx.strokeRect(x0, y0, cw, ch);
    });

    // Главные оси секторов (А, Б, В, Г)
    ctx.strokeStyle = '#3e4c59';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const toMapX = (x) => ((x + 420) / 840) * w;
    const toMapY = (z) => ((z + 420) / 840) * h;

    // Озера и поляны на карте
    this.lakes.forEach((lk) => {
      ctx.fillStyle = 'rgba(30, 77, 107, 0.55)';
      ctx.beginPath();
      ctx.arc(toMapX(lk.x), toMapY(lk.z), (lk.r / 840) * w, 0, Math.PI * 2);
      ctx.fill();
    });
    this.meadows.forEach((m) => {
      ctx.fillStyle = 'rgba(90, 130, 60, 0.22)';
      ctx.beginPath();
      ctx.arc(toMapX(m.x), toMapY(m.z), (m.r / 840) * w, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.fillStyle = '#4e9a65';
    ctx.fillRect(toMapX(0) - 3, toMapY(0) - 3, 6, 6);

    // Отрисовка плановых маршрутов (параллельный галс) каждого смотрителя
    this.uavs.forEach((u, i) => {
      if (u.patrolWaypoints && u.patrolWaypoints.length > 1) {
        ctx.strokeStyle = i === this.activeUavIndex ? 'rgba(217, 155, 38, 0.55)' : 'rgba(77, 158, 158, 0.4)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(toMapX(u.patrolWaypoints[0].x), toMapY(u.patrolWaypoints[0].z));
        for (let k = 1; k < u.patrolWaypoints.length; k++) {
          ctx.lineTo(toMapX(u.patrolWaypoints[k].x), toMapY(u.patrolWaypoints[k].z));
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });

    // Проложенные маршруты и точки пострадавших
    this.victims.forEach((v) => {
      if (v.status === 'missing') return;
      const vx = toMapX(v.pos.x);
      const vy = toMapY(v.pos.z);

      if (v.routeLaid) {
        ctx.strokeStyle = '#4e9a65';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(toMapX(0), toMapY(0));
        if (v.groundPath && v.groundPath.length > 0) {
          v.groundPath.forEach((pt) => ctx.lineTo(toMapX(pt.x), toMapY(pt.z)));
        }
        ctx.lineTo(vx, vy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.strokeStyle = v.status === 'rescued' ? '#4e9a65' : '#d99b26';
      ctx.beginPath();
      ctx.arc(vx, vy, 5, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Наземная техника и пешие группы
    this.groundUnits.forEach((g) => {
      const gx = toMapX(g.footActive ? g.footPos.x : g.pos.x);
      const gy = toMapY(g.footActive ? g.footPos.z : g.pos.z);
      ctx.fillStyle = g.footActive ? '#ff5a36' : '#e5a93c';
      ctx.fillRect(gx - 3, gy - 3, 6, 6);
    });

    // 5 БПЛА
    this.uavs.forEach((u, i) => {
      const ux = toMapX(u.pos.x);
      const uy = toMapY(u.pos.z);
      ctx.fillStyle = i === this.activeUavIndex ? '#d99b26' : '#4d9e9e';
      ctx.beginPath();
      ctx.arc(ux, uy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dce4ec';
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.fillText(`${i + 1}`, ux + 4, uy - 2);
    });
  }

  drawAiOverlay(uav) {
    if (!this.hudCtx || !this.hudCanvas) return;
    const w = this.hudCanvas.width;
    const h = this.hudCanvas.height;
    const ctx = this.hudCtx;
    ctx.clearRect(0, 0, w, h);

    if (!this.multiView) {
      // Авиагоризонт и индикатор записи оптики
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-uav.roll);
      const pitchOff = uav.pitch * 90;
      ctx.strokeStyle = 'rgba(220, 234, 247, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-75, pitchOff);
      ctx.lineTo(-28, pitchOff);
      ctx.moveTo(28, pitchOff);
      ctx.lineTo(75, pitchOff);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#c94a4a';
      ctx.beginPath();
      ctx.arc(w - 58, 56, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dce4ec';
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.fillText('REC', w - 48, 60);
    }

    if (this.multiView) {
      ctx.strokeStyle = '#d99b26';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      ctx.fillStyle = '#d99b26';
      ctx.font = '700 11px "IBM Plex Mono", monospace';
      ctx.fillText('КАМЕРА 1: СТРИЖ-1 [КЛ. 1]', 12, 60);
      ctx.fillText('КАМЕРА 2: СТРИЖ-2 [КЛ. 2]', w / 2 + 12, 60);
      ctx.fillText('КАМЕРА 3: СТРИЖ-3 [КЛ. 3]', 12, h / 2 + 22);
      ctx.fillText('КАМЕРА 4: СТРИЖ-4 [КЛ. 4]', w / 2 + 12, h / 2 + 22);
      return;
    }

    let maxSmoke = 0;
    let maxThermal = 0;
    let maxAnimal = 0;
    let bestVictimId = null;
    let bestScore = 0;

    const flirMaxDist = 65;
    const smokeMaxDist = this.config.weather === 'fog' ? 140 : 260;

    this.victims.forEach((v) => {
      const dist = uav.pos.distanceTo(v.pos);

      if (v.hasFire) {
        const smokeTop = new THREE.Vector3(v.pos.x, v.pos.y + 20, v.pos.z);
        const projSmoke = smokeTop.project(this.camera);
        if (projSmoke.z < 1 && Math.abs(projSmoke.x) < 0.94 && Math.abs(projSmoke.y) < 0.94 && dist < smokeMaxDist) {
          const conf = Math.min(97, Math.max(30, Math.round(115 - dist * 0.3)));
          maxSmoke = Math.max(maxSmoke, conf);
          const sx = (projSmoke.x * 0.5 + 0.5) * w;
          const sy = (-projSmoke.y * 0.5 + 0.5) * h;

          ctx.strokeStyle = '#d99b26';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(sx - 44, sy - 50, 88, 100);
          ctx.fillStyle = '#d99b26';
          ctx.font = '600 11px "IBM Plex Mono", monospace';
          ctx.fillText(`ИИ: ДЫМ КОСТРА ${conf}%`, sx - 44, sy - 56);

          if (conf > bestScore) {
            bestScore = conf;
            bestVictimId = v.id;
          }
        }
      }

      const projVictim = v.pos.clone().add(new THREE.Vector3(0, 1.2, 0)).project(this.camera);
      const maxHumanDist = this.camModeIdx === 1 ? flirMaxDist : 48;
      if (projVictim.z < 1 && Math.abs(projVictim.x) < 0.94 && Math.abs(projVictim.y) < 0.94 && dist <= maxHumanDist) {
        const conf = Math.min(99, Math.max(45, Math.round(118 - dist * 0.95)));
        maxThermal = Math.max(maxThermal, conf);
        const vx = (projVictim.x * 0.5 + 0.5) * w;
        const vy = (-projVictim.y * 0.5 + 0.5) * h;

        ctx.strokeStyle = v.status === 'rescued' ? '#4e9a65' : '#ff5a36';
        ctx.lineWidth = 2;
        ctx.strokeRect(vx - 26, vy - 32, 52, 64);
        ctx.fillStyle = v.status === 'rescued' ? '#4e9a65' : '#ff5a36';
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        ctx.fillText(`ПОХОЖЕ НА ЧЕЛОВЕКА #${v.id} [${conf}%]`, vx - 40, vy - 38);

        if (conf > bestScore) {
          bestScore = conf;
          bestVictimId = v.id;
        }
      }
    });

    this.animals.forEach((a) => {
      const dist = uav.pos.distanceTo(a.pos);
      if (dist > flirMaxDist) return;
      if (this.camModeIdx !== 1 && dist > 40) return;

      const proj = a.pos.clone().add(new THREE.Vector3(0, 1.0, 0)).project(this.camera);
      if (proj.z < 1 && Math.abs(proj.x) < 0.94 && Math.abs(proj.y) < 0.94) {
        const conf = Math.min(94, Math.max(45, Math.round(115 - dist * 0.95)));
        maxAnimal = Math.max(maxAnimal, conf);
        const ax = (proj.x * 0.5 + 0.5) * w;
        const ay = (-proj.y * 0.5 + 0.5) * h;

        ctx.strokeStyle = '#4d9e9e';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(ax - 22, ay - 20, 44, 40);
        ctx.fillStyle = '#4d9e9e';
        ctx.font = '600 10px "IBM Plex Mono", monospace';
        ctx.fillText(`ЖИВОТНОЕ 38.5°C [ФИЛЬТР ${conf}%]`, ax - 22, ay - 26);
      }
    });

    this.mission.smokeConf = maxSmoke;
    this.mission.thermalConf = maxThermal;
    this.mission.animalConf = maxAnimal;
    this.mission.detectedVictimId = bestVictimId;

    document.getElementById('ai-smoke-conf').textContent = `${maxSmoke}%`;
    document.getElementById('ai-thermal-conf').textContent = `${maxThermal}%`;
    document.getElementById('ai-animal-conf').textContent = `${maxAnimal}%`;

    const aiTag = document.getElementById('ai-status-tag');
    if (bestVictimId) {
      aiTag.textContent = `ПОДТВЕРДИТЬ ЦЕЛЬ #${bestVictimId} [G]`;
      aiTag.style.color = '#d99b26';
    } else if (maxAnimal > 0) {
      aiTag.textContent = 'ОТСЕВ ЖИВОТНЫХ';
      aiTag.style.color = '#4d9e9e';
    } else {
      aiTag.textContent = 'СКАНИРОВАНИЕ';
      aiTag.style.color = '#4d9e9e';
    }
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    if (!this.isInitialized) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.updatePhysics(dt);
    this.renderScene();
    this.updateAiAndHud();
  }
}

window.SarSimulator = SarSimulator;

// 3D-стенд сборки и изучения узлов БПЛА
class HangarView {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.drone = null;
    this.exploded = false;
    this.explodeFactor = 0;
    this.spinning = true;
    this.selectedPart = 'frame';
    this.isInitialized = false;

    this.partDescriptions = {
      frame: 'Рама и лучи (Carbon T700): несущая конструкция из многослойного углепластика. Гасит высокочастотные вибрации и защищает электронику от ударов о ветки при работе в лесном массиве.',
      motors: 'Бесколлекторные моторы 4006 и карбоновые пропеллеры 15": обеспечивают высокую тяговооруженность для полетов при порывистом ветре до 14 м/с и подъема спасательного груза.',
      battery: 'Силовая батарея LiPo 6S: интеллектуальный аккумулятор с контролем напряжения каждой ячейки (25.2V макс). При просадке ниже 21.6V инициируется автоматический возврат (RTH).',
      gimbal: 'Трехосевой подвес (RGB + Тепловизор FLIR 640x512): стабилизированный оптический блок с ИИ-детектором дыма от костра и радиометрическим поиском тепловых сигнатур 36.6°C.',
      fc: 'Полетный контроллер и RTK GPS: дублированный автопилот с барометром, магнитометром и модулем RTK, удерживающий позицию с точностью до сантиметров и фиксирующий координаты цели.',
      payload: 'Механизм сброса груза и спасения: электромагнитный замок с телеметрическим контролем расцепки. Несет аптечку с парашютом, термоодеяло/рацию или модуль ретрансляции.'
    };
  }

  init() {
    if (this.isInitialized || !this.container) return;

    const w = this.container.clientWidth || 800;
    const h = this.container.clientHeight || 600;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0f13);

    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    this.camera.position.set(3.2, 2.0, 3.6);
    this.camera.lookAt(0, 0.1, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);

    // Освещение стенда
    const ambient = new THREE.AmbientLight(0xdceaf7, 0.65);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
    keyLight.position.set(4, 6, 4);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x4d9e9e, 0.6);
    rimLight.position.set(-4, 2, -4);
    this.scene.add(rimLight);

    // Сетка стенда
    const grid = new THREE.GridHelper(8, 16, 0x3e4c59, 0x1b2229);
    grid.position.y = -1.0;
    this.scene.add(grid);

    const standRing = new THREE.Mesh(
      new THREE.RingGeometry(1.3, 1.38, 48),
      new THREE.MeshBasicMaterial({ color: 0xd99b26, side: THREE.DoubleSide })
    );
    standRing.rotation.x = -Math.PI / 2;
    standRing.position.y = -0.99;
    this.scene.add(standRing);

    this.rebuildDrone('standard');
    this.bindEvents();
    this.isInitialized = true;
    this.animate();
  }

  rebuildDrone(frameType = 'standard') {
    if (this.drone) this.scene.remove(this.drone);
    this.drone = window.createDetailedDrone({
      role: 'rescue',
      frameType,
      hasPayload: true
    });
    this.scene.add(this.drone);
  }

  bindEvents() {
    window.addEventListener('resize', () => this.resize());

    // Вращение мышью по перетаскиванию
    let dragging = false;
    let prevX = 0;
    this.container.addEventListener('pointerdown', (e) => {
      dragging = true;
      prevX = e.clientX;
    });
    window.addEventListener('pointerup', () => {
      dragging = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging || !this.drone) return;
      const dx = e.clientX - prevX;
      prevX = e.clientX;
      this.drone.rotation.y += dx * 0.01;
    });
  }

  resize() {
    if (!this.isInitialized || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  setExploded(val) {
    this.exploded = val;
  }

  setSpinning(val) {
    this.spinning = val;
  }

  selectPart(partId) {
    this.selectedPart = partId;
    const descEl = document.getElementById('part-desc');
    const calloutEl = document.getElementById('hangar-callout');
    if (descEl && this.partDescriptions[partId]) {
      descEl.textContent = this.partDescriptions[partId];
    }
    if (calloutEl && this.partDescriptions[partId]) {
      calloutEl.textContent = this.partDescriptions[partId];
    }
  }

  animate() {
    requestAnimationFrame(() => this.animate());
    if (!this.isInitialized) return;

    const targetExplode = this.exploded ? 1 : 0;
    this.explodeFactor += (targetExplode - this.explodeFactor) * 0.08;

    if (this.drone) {
      if (this.spinning) {
        this.drone.rotation.y += 0.004;
      }
      const parts = this.drone.userData.parts;
      Object.keys(parts).forEach((key) => {
        const grp = parts[key];
        const off = grp.userData.explodeOffset;
        grp.position.set(
          off.x * this.explodeFactor,
          off.y * this.explodeFactor,
          off.z * this.explodeFactor
        );
      });

      this.drone.userData.propellers.forEach((p) => {
        p.rotation.y += 0.08 * p.userData.dir;
      });
    }

    this.renderer.render(this.scene, this.camera);
  }
}

window.HangarView = HangarView;

// Главный контроллер приложения СОКОЛ-САР
document.addEventListener('DOMContentLoaded', () => {
  const sim = new window.SarSimulator();
  const hangar = new window.HangarView('hangar-canvas-container');

  // Инициализация симулятора сразу при старте (живое 3D демо)
  sim.init();

  // Переключение вкладок
  const tabs = document.querySelectorAll('.nav-tab');
  const panels = document.querySelectorAll('.tab-panel');

  function openTab(tabName) {
    tabs.forEach((t) => t.classList.toggle('active', t.dataset.tab === tabName));
    panels.forEach((p) => p.classList.toggle('active', p.id === `tab-${tabName}`));

    if (tabName === 'hangar') {
      hangar.init();
      setTimeout(() => hangar.resize(), 40);
    } else if (tabName === 'sim') {
      setTimeout(() => sim.resize(), 40);
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => openTab(tab.dataset.tab));
  });

  // Снимаем фокус с select после выбора, чтобы WASD/Space не блокировались
  document.querySelectorAll('select').forEach((sel) => {
    sel.addEventListener('change', () => sel.blur());
  });

  // КНОПКА ОТКЛЮЧЕНИЯ И РЕГУЛИРОВКИ ЗВУКА
  const btnMute = document.getElementById('btn-mute');
  const iconOn = document.getElementById('icon-sound-on');
  const iconOff = document.getElementById('icon-sound-off');
  const muteLabel = document.getElementById('mute-label');
  const volSlider = document.getElementById('volume-slider');
  const volVal = document.getElementById('volume-val');

  btnMute.addEventListener('click', () => {
    window.droneAudio.resume();
    const nextMuted = !window.droneAudio.isMuted;
    window.droneAudio.setMuted(nextMuted);
    btnMute.classList.toggle('muted', nextMuted);
    iconOn.classList.toggle('hidden', nextMuted);
    iconOff.classList.toggle('hidden', !nextMuted);
    muteLabel.textContent = nextMuted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ';
    btnMute.blur();
  });

  volSlider.addEventListener('input', (e) => {
    window.droneAudio.resume();
    const v = Number(e.target.value);
    window.droneAudio.setVolume(v / 100);
    volVal.textContent = `${v}%`;
  });

  // КНОПКИ ВЬЮПОРТА СИМУЛЯТОРА И РОЯ ИЗ 6 БПЛА (4 СТРИЖА + 2 АТЛАНТА)
  [1, 2, 3, 4, 5, 6].forEach((num) => {
    const el = document.getElementById(`select-uav-${num}`);
    if (el) {
      el.addEventListener('click', (e) => {
        sim.switchUav(num - 1);
        sim.toggleMultiView(false);
        e.currentTarget.blur();
      });
    }
  });
  document.getElementById('btn-launch-swarm').addEventListener('click', (e) => {
    window.droneAudio.resume();
    sim.launchSwarmBySectors();
    e.currentTarget.blur();
  });
  document.getElementById('btn-route-scout').addEventListener('click', (e) => {
    window.droneAudio.resume();
    sim.dispatchRescuerDrone();
    e.currentTarget.blur();
  });
  document.getElementById('btn-dispatch-car').addEventListener('click', (e) => {
    window.droneAudio.resume();
    sim.dispatchGroundUnit();
    e.currentTarget.blur();
  });
  document.getElementById('btn-siren').addEventListener('click', (e) => {
    window.droneAudio.resume();
    sim.triggerWakeupSiren();
    e.currentTarget.blur();
  });
  document.getElementById('btn-multi-view').addEventListener('click', (e) => {
    sim.toggleMultiView();
    e.currentTarget.blur();
  });
  document.getElementById('btn-takeoff').addEventListener('click', (e) => {
    window.droneAudio.resume();
    sim.toggleTakeoffLand();
    e.currentTarget.blur();
  });
  document.getElementById('btn-cam-mode').addEventListener('click', (e) => {
    sim.cycleCamMode();
    e.currentTarget.blur();
  });
  document.getElementById('btn-view-mode').addEventListener('click', (e) => {
    sim.cycleViewMode();
    e.currentTarget.blur();
  });
  document.getElementById('btn-lock-target').addEventListener('click', (e) => {
    sim.confirmVerdict();
    e.currentTarget.blur();
  });
  document.getElementById('btn-verdict-cam').addEventListener('click', (e) => {
    sim.viewVerdictCamera();
    e.currentTarget.blur();
  });
  document.getElementById('btn-verdict-confirm').addEventListener('click', (e) => {
    sim.confirmVerdict();
    e.currentTarget.blur();
  });
  document.getElementById('btn-verdict-reject').addEventListener('click', (e) => {
    sim.rejectVerdict();
    e.currentTarget.blur();
  });
  document.getElementById('btn-drop-rescue').addEventListener('click', (e) => {
    sim.dispatchRescuerDrone();
    e.currentTarget.blur();
  });
  document.getElementById('btn-rth').addEventListener('click', (e) => {
    sim.toggleRTH();
    e.currentTarget.blur();
  });
  document.getElementById('btn-reset-sim').addEventListener('click', (e) => {
    sim.resetMission();
    e.currentTarget.blur();
  });

  // МОДАЛЬНЫЕ ОКНА: ОБУЧЕНИЕ И ОЦЕНКА
  document.getElementById('btn-open-tutorial').addEventListener('click', () => {
    document.getElementById('modal-tutorial').classList.remove('hidden');
  });
  document.getElementById('btn-close-tutorial').addEventListener('click', () => {
    document.getElementById('modal-tutorial').classList.add('hidden');
  });
  document.getElementById('btn-open-debrief').addEventListener('click', () => {
    sim.openDebrief();
  });
  document.getElementById('btn-close-debrief').addEventListener('click', () => {
    document.getElementById('modal-debrief').classList.add('hidden');
  });
  document.getElementById('btn-debrief-restart').addEventListener('click', () => {
    document.getElementById('modal-debrief').classList.add('hidden');
    sim.resetMission();
  });

  document.getElementById('env-weather').addEventListener('change', (e) => {
    sim.applyWeather(e.target.value);
  });
  document.getElementById('env-time').addEventListener('change', (e) => {
    sim.applyTimeOfDay(e.target.value);
  });
  document.getElementById('env-wind').addEventListener('change', (e) => {
    sim.config.windSpeed = Number(e.target.value);
  });

  // АНГАР: УЗЛЫ И СБОРКА БПЛА
  const btnExplode = document.getElementById('btn-explode-view');
  btnExplode.addEventListener('click', () => {
    const next = !hangar.exploded;
    hangar.setExploded(next);
    btnExplode.textContent = next ? 'РАЗНЕСЕННЫЙ ВИД: ВКЛ' : 'РАЗНЕСЕННЫЙ ВИД: ВЫКЛ';
  });

  const btnSpin = document.getElementById('btn-spin-stand');
  btnSpin.addEventListener('click', () => {
    const next = !hangar.spinning;
    hangar.setSpinning(next);
    btnSpin.textContent = next ? 'ВРАЩЕНИЕ СТЕНДА: ВКЛ' : 'ВРАЩЕНИЕ СТЕНДА: ВЫКЛ';
  });

  document.querySelectorAll('.part-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.part-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      hangar.selectPart(btn.dataset.part);
    });
  });

  function updateHangarSpecs() {
    const frame = document.getElementById('cfg-frame').value;
    const bat = Number(document.getElementById('cfg-battery').value);
    const sensor = document.getElementById('cfg-sensor').value;

    const hullMap = { light: '80%', standard: '100%', heavy: '135%' };
    const frameW = { light: 1.1, standard: 1.6, heavy: 2.3 }[frame];
    const batW = { 5000: 0.75, 8000: 1.15, 12000: 1.65 }[bat];
    const batMin = { 5000: 18, 8000: 28, 12000: 40 }[bat];
    const sensorW = sensor === 'flir_ai' ? 0.55 : 0.2;
    const totalW = (frameW + batW + sensorW + 0.4).toFixed(2);
    const thrustRatio = (8.4 / Number(totalW)).toFixed(1);

    document.getElementById('spec-hull').textContent = hullMap[frame];
    document.getElementById('spec-bat').textContent = `${bat} мАч (~${batMin} мин)`;
    document.getElementById('spec-weight').textContent = `${totalW} кг`;
    document.getElementById('spec-thrust').textContent = `${thrustRatio} : 1`;

    hangar.rebuildDrone(frame);
  }

  ['cfg-frame', 'cfg-battery', 'cfg-sensor', 'cfg-rescue'].forEach((id) => {
    document.getElementById(id).addEventListener('change', updateHangarSpecs);
  });

  document.getElementById('btn-apply-config').addEventListener('click', () => {
    const cfg = {
      frame: document.getElementById('cfg-frame').value,
      batteryCap: Number(document.getElementById('cfg-battery').value),
      hasThermal: document.getElementById('cfg-sensor').value === 'flir_ai',
      rescueMethod: document.getElementById('cfg-rescue').value
    };
    sim.applyConfig(cfg);
    sim.resetMission();
    openTab('sim');
    sim.log('Новая сборка БПЛА применена к рою.', 'ok');
  });

  // ДИАГНОСТИКА НЕИСПРАВНОСТЕЙ
  const faultCatalog = [
    {
      id: 'prop',
      title: 'СИЛОВАЯ УСТАНОВКА (ПРОПЕЛЛЕРЫ)',
      faultDesc: 'Обнаружена вибрация на двигателе M2 (микротрещина лопасти). Риск разрушения в воздухе.',
      okDesc: 'Балансировка пропеллеров в норме. Токи моторов стабильны.',
      fixLabel: 'ЗАМЕНИТЬ ЛОПАСТЬ И ПРОВЕРИТЬ ЗАТЯЖКУ'
    },
    {
      id: 'lipo',
      title: 'АККУМУЛЯТОР LiPo 6S',
      faultDesc: 'Разбалансировка ячейки #4 (3.71V против 4.18V). Потеря емкости до 40%.',
      okDesc: 'Напряжение по всем 6 банкам выровнено (4.20V). Батарея готова.',
      fixLabel: 'УСТАНОВИТЬ РЕЗЕРВНУЮ БАТАРЕЮ'
    },
    {
      id: 'compass',
      title: 'МАГНИТОМЕТР И КОМПАС',
      faultDesc: 'Магнитная аномалия: отклонение курса на 28 градусов. Возможен сбой RTH.',
      okDesc: 'Калибровка компаса выполнена. Ошибка курса < 0.5 град.',
      fixLabel: 'ВЫПОЛНИТЬ КАЛИБРОВКУ ПО ОСЯМ'
    },
    {
      id: 'flir',
      title: 'ОПТИКА ТЕПЛОВИЗОРА И ИИ-МОДУЛЬ',
      faultDesc: 'Требуется калибровка шторки NUC тепловизора и сброс буфера нейросети.',
      okDesc: 'Матрица 640x512 откалибрована. ИИ-детектор дыма активен.',
      fixLabel: 'ВЫПОЛНИТЬ КАЛИБРОВКУ NUC'
    }
  ];

  let activeFaults = {};

  function generateFaults() {
    activeFaults = {};
    faultCatalog.forEach((f, idx) => {
      activeFaults[f.id] = idx < 2 ? true : Math.random() > 0.45;
    });
    renderDiagnostics();
  }

  function renderDiagnostics() {
    const grid = document.getElementById('diag-grid');
    grid.innerHTML = '';
    faultCatalog.forEach((item) => {
      const isFault = Boolean(activeFaults[item.id]);
      const card = document.createElement('div');
      card.className = `diag-card ${isFault ? 'fault' : 'ok'}`;
      card.innerHTML = `
        <div class="diag-card-head">
          <span>${item.title}</span>
          <span class="diag-badge ${isFault ? 'fault' : 'ok'}">${isFault ? 'НЕИСПРАВНОСТЬ' : 'ИСПРАВЕН'}</span>
        </div>
        <p class="muted-text">${isFault ? item.faultDesc : item.okDesc}</p>
        <div>
          ${
            isFault
              ? `<button class="hud-btn btn-accent" data-fix="${item.id}">${item.fixLabel}</button>`
              : `<span class="mono-val" style="color: var(--accent-green)">ДОПУСК К ПОЛЕТУ ПОЛУЧЕН</span>`
          }
        </div>
      `;
      grid.appendChild(card);
    });

    grid.querySelectorAll('[data-fix]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFaults[btn.dataset.fix] = false;
        window.droneAudio.playPing();
        renderDiagnostics();
      });
    });
  }

  document.getElementById('btn-gen-faults').addEventListener('click', generateFaults);
  document.getElementById('btn-diag-go-sim').addEventListener('click', () => {
    const hasOpen = Object.values(activeFaults).some(Boolean);
    openTab('sim');
    if (hasOpen) {
      sim.log('Внимание: взлет с неустраненными неисправностями! Повышенный риск отказа.', 'warn');
    } else {
      sim.log('Предполетная проверка пройдена полностью. Все узлы исправны.', 'ok');
    }
  });

  generateFaults();

  // АЛГОРИТМ СПАСЕНИЯ: ЗАПУСК В 3D
  document.getElementById('btn-launch-algo').addEventListener('click', () => {
    const rescueWay = document.getElementById('algo-rescue-way').value;
    const rthReserve = Number(document.getElementById('algo-rth').value);
    const aiMode = document.getElementById('algo-ai-mode').value;

    sim.applyConfig({
      rescueMethod: rescueWay,
      rthReserve
    });
    sim.resetMission();

    if (aiMode === 'thermal_only') {
      sim.camModeIdx = 1;
      document.getElementById('hud-cam-mode').textContent = sim.camModes[1];
    } else if (aiMode === 'smoke_only') {
      sim.camModeIdx = 2;
      document.getElementById('hud-cam-mode').textContent = sim.camModes[2];
    } else {
      sim.camModeIdx = 0;
      document.getElementById('hud-cam-mode').textContent = sim.camModes[0];
    }

    openTab('sim');
    sim.log(`Загружен алгоритм: резерв RTH ${rthReserve}%, способ спасения обновлен.`, 'ok');
  });
});

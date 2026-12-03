//! Основные типы данных симулятора — прямой порт структур из js/simulator.js.
//! Все текстовые константы вынесены в модуль `texts` дословно.

use crate::math::Vec3;

/// Конфигурация сборки/окружения (this.config в JS).
#[derive(Debug, Clone)]
pub struct Config {
    pub frame: FrameType,          // 'standard'
    pub battery_cap: f64,          // 8000
    pub has_thermal: bool,         // true
    pub rescue_method: RescueMethod, // 'medkit'
    pub wind_speed: f64,           // 3.2
    pub time_of_day: TimeOfDay,    // 'dusk'
    pub weather: WeatherType,      // 'clear'
    pub rth_reserve: f64,          // 20
}

impl Default for Config {
    fn default() -> Self {
        Self {
            frame: FrameType::Standard,
            battery_cap: 8000.0,
            has_thermal: true,
            rescue_method: RescueMethod::Medkit,
            wind_speed: 3.2,
            time_of_day: TimeOfDay::Dusk,
            weather: WeatherType::Clear,
            rth_reserve: 20.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FrameType {
    Light,
    Standard,
    Heavy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RescueMethod {
    Medkit,
    Thermo,
    Beacon,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TimeOfDay {
    Day,
    Dusk,
    Night,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WeatherType {
    Clear,
    Fog,
    Rain,
}

/// Роль дрона в рое.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UavRole {
    Scout,
    Rescue,
}

/// Полное состояние одного БПЛА (createUavState в JS).
#[derive(Debug, Clone)]
pub struct UavState {
    pub id: usize,
    pub name: String,
    pub role: UavRole,
    pub start_pos: Vec3,
    pub pos: Vec3,
    pub vel: Vec3,
    pub yaw: f64,
    pub pitch: f64,
    pub roll: f64,
    pub hull: f64,
    pub max_hull: f64,
    pub battery: f64,
    pub is_flying: bool,
    pub is_charging: bool,
    pub rth_active: bool,
    pub auto_rth_triggered: bool,
    pub inspect_target_id: Option<usize>,
    pub hover_hold_target_id: Option<usize>,
    pub stay_over_victim_id: Option<usize>,
    pub route_target_id: Option<usize>,
    pub escort_unit_id: Option<String>,
    pub escort_after_charge_victim_id: Option<usize>,
    pub escort_pending_victim_id: Option<usize>,
    pub patrol_waypoints: Vec<Vec3>,
    pub patrol_idx: usize,
    pub thermal_boost: bool,
    pub has_cargo: bool,
    // визуальные производные (аналог userData/mesh в JS)
    pub prop_spin: f64,
    pub spotlight_on: bool,
}

impl UavState {
    pub fn new(id: usize, name: &str, role: UavRole, start_pos: Vec3) -> Self {
        Self {
            id,
            name: name.to_string(),
            role,
            start_pos,
            pos: start_pos,
            vel: Vec3::ZERO,
            yaw: 0.0,
            pitch: 0.0,
            roll: 0.0,
            hull: 100.0,
            max_hull: 100.0,
            battery: 100.0,
            is_flying: false,
            is_charging: false,
            rth_active: false,
            auto_rth_triggered: false,
            inspect_target_id: None,
            hover_hold_target_id: None,
            stay_over_victim_id: None,
            route_target_id: None,
            escort_unit_id: None,
            escort_after_charge_victim_id: None,
            escort_pending_victim_id: None,
            patrol_waypoints: Vec::new(),
            patrol_idx: 0,
            thermal_boost: false,
            has_cargo: role == UavRole::Rescue,
            prop_spin: 0.0,
            spotlight_on: false,
        }
    }
}

/// Состояние клетки сетки сканирования 6x6.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GridCellState {
    Unscanned,
    Clear,
    Found,
}

#[derive(Debug, Clone)]
pub struct GridCell {
    pub r: usize,
    pub c: usize,
    pub state: GridCellState,
}

/// Сектор леса (А/Б/В/Г).
#[derive(Debug, Clone)]
pub struct Sector {
    pub id: &'static str,
    pub label: &'static str,
    pub cx: f64,
    pub cz: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct Lake {
    pub x: f64,
    pub z: f64,
    pub r: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct Meadow {
    pub x: f64,
    pub z: f64,
    pub r: f64,
}

/// Режимы камеры (camModes в JS).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CamMode {
    RgbAiDetector,
    ThermalFlir,
    AiSmokeScan,
}

impl CamMode {
    pub const ALL: [CamMode; 3] = [CamMode::RgbAiDetector, CamMode::ThermalFlir, CamMode::AiSmokeScan];
    pub fn label(self) -> &'static str {
        match self {
            CamMode::RgbAiDetector => "RGB + ИИ-ДЕТЕКТОР",
            CamMode::ThermalFlir => "ТЕПЛОВИЗОР FLIR",
            CamMode::AiSmokeScan => "ИИ-СКАН ДЫМА",
        }
    }
}

/// Режимы вида (viewModes в JS).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ViewMode {
    ThirdPerson,
    FpvPilot,
    GimbalDown,
}

impl ViewMode {
    pub const ALL: [ViewMode; 3] = [ViewMode::ThirdPerson, ViewMode::FpvPilot, ViewMode::GimbalDown];
    pub fn label(self) -> &'static str {
        match self {
            ViewMode::ThirdPerson => "ОТ 3-ГО ЛИЦА",
            ViewMode::FpvPilot => "FPV ПИЛОТА",
            ViewMode::GimbalDown => "ПОДВЕС ВНИЗ",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum VictimStatus {
    Missing,
    Confirmed,
    Assessed,
    RouteLaid,
    EnRoute,
    Evacuating,
    Rescued,
}

impl VictimStatus {
    pub fn from_str(s: &str) -> Self {
        match s {
            "confirmed" => VictimStatus::Confirmed,
            "assessed" => VictimStatus::Assessed,
            "route_laid" => VictimStatus::RouteLaid,
            "en_route" => VictimStatus::EnRoute,
            "evacuating" => VictimStatus::Evacuating,
            "rescued" => VictimStatus::Rescued,
            _ => VictimStatus::Missing,
        }
    }
}

/// Тип рельефа доступа к пострадавшему.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TerrainType {
    CarPlusFoot,
    QuadMoto,
    Car,
}

/// Пострадавший (victims[] в JS).
#[derive(Debug, Clone)]
pub struct Victim {
    pub id: usize,
    pub name: String,
    pub brief: String,
    pub coat_color: u32, // 0xRRGGBB
    pub has_fire: bool,
    pub conscious: bool,
    pub needs_medkit: bool,
    pub radio_msg: String,
    pub terrain_type: TerrainType,
    pub recommended_unit: String,
    pub pos: Vec3,
    pub gps_text: String,
    pub status: VictimStatus,
    pub radio_given: bool,
    pub medkit_dropped: bool,
    pub route_laid: bool,
    pub ground_path: Vec<Vec3>,
    // визуальные производные
    pub visible: bool,
    pub beacon_visible: bool,
    pub lying_down: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AnimalSpecies {
    Deer,
    Boar,
    Fox,
}

impl AnimalSpecies {
    pub fn speed(self) -> f64 {
        match self {
            AnimalSpecies::Fox => 2.4,
            AnimalSpecies::Deer => 2.0,
            AnimalSpecies::Boar => 1.5,
        }
    }
}

#[derive(Debug, Clone)]
pub struct Animal {
    pub species: AnimalSpecies,
    pub pos: Vec3,
    pub dir_angle: f64,
    pub speed: f64,
    pub walk_phase: f64,
}

/// Дерево для коллизий (trees[] в JS).
#[derive(Debug, Clone, Copy)]
pub struct Tree {
    pub x: f64,
    pub z: f64,
    pub y: f64,
    pub radius: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GroundUnitType {
    Car,
    Quad,
}

/// Наземная группа (groundUnits[] в JS).
#[derive(Debug, Clone)]
pub struct GroundUnit {
    pub id: String,
    pub name: String,
    pub unit_type: GroundUnitType,
    pub speed: f64,
    pub start_pos: Vec3,
    pub pos: Vec3,
    pub foot_pos: Vec3,
    pub foot_active: bool,
    pub foot_returning: bool,
    pub foot_visible: bool,
    pub target_victim_id: Option<usize>,
    pub carrying_victim_id: Option<usize>,
    pub reserved_for_victim_id: Option<usize>,
    pub returning_to_base: bool,
    pub status: String,
    pub path_waypoints: Vec<Vec3>,
    pub path_idx: usize,
    pub return_path: Vec<Vec3>,
    pub return_idx: usize,
}

/// Вертолёт медэвакуации.
#[derive(Debug, Clone)]
pub struct Helicopter {
    pub active: bool,
    pub landed: bool,
    pub pos: Vec3,
    pub rotor_angle: f64,
    pub tail_angle: f64,
    pub visible: bool,
}

/// Сброшенный груз с парашютом.
#[derive(Debug, Clone)]
pub struct CargoDrop {
    pub pos: Vec3,
}

/// Заявка в штаб (dispatches[] в JS).
#[derive(Debug, Clone)]
pub struct Dispatch {
    pub id: usize,
    pub victim_id: usize,
    pub name: String,
    pub gps: String,
    pub dist: String,
    pub status: String,
}

/// Состояние миссии (mission в JS).
#[derive(Debug, Clone)]
pub struct Mission {
    pub step: usize,
    pub start_time_ms: Option<u64>,
    pub elapsed_sec: u64,
    pub smoke_conf: u32,
    pub thermal_conf: u32,
    pub animal_conf: u32,
    pub detected_victim_id: Option<usize>,
    pub pending_verdict: Option<PendingVerdict>,
    pub dismissed_until: std::collections::HashMap<usize, u64>,
}

impl Default for Mission {
    fn default() -> Self {
        Self {
            step: 1,
            start_time_ms: None,
            elapsed_sec: 0,
            smoke_conf: 0,
            thermal_conf: 0,
            animal_conf: 0,
            detected_victim_id: None,
            pending_verdict: None,
            dismissed_until: Default::default(),
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct PendingVerdict {
    pub uav_idx: usize,
    pub victim_id: usize,
}

/// Частица дыма костра.
#[derive(Debug, Clone)]
pub struct SmokeParticle {
    pub origin: Vec3,
    pub age: f64,
    pub offset_x: f64,
    pub offset_z: f64,
    pub pos: Vec3,
    pub scale: f64,
    pub opacity: f64,
}

/// Лазерный луч дальномера.
#[derive(Debug, Clone, Default)]
pub struct LaserBeam {
    pub visible: bool,
    pub timer: f64,
    pub from: Vec3,
    pub to: Vec3,
}

/// Уровень записи в журнале.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogLevel {
    Info,
    Ok,
    Warn,
    Crit,
}

#[derive(Debug, Clone)]
pub struct LogEntry {
    pub timestamp: String,
    pub message: String,
    pub level: LogLevel,
}

/// Состояние ввода (keys/virtualKeys в JS).
#[derive(Debug, Clone, Default)]
pub struct InputState {
    pub keys: std::collections::HashMap<String, bool>,
    pub virtual_keys: std::collections::HashMap<String, bool>,
    pub is_dragging_mouse: bool,
    pub last_mouse_x: i32,
    pub last_mouse_y: i32,
    pub cam_pitch: f64,
}

impl InputState {
    pub fn is_pressed(&self, code: &str) -> bool {
        self.keys.get(code).copied().unwrap_or(false) || self.virtual_keys.get(code).copied().unwrap_or(false)
    }
}

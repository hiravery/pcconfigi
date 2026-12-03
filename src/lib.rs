//! СОКОЛ-САР v2.4 — Rust-порт тренажера БПЛА и симулятора поисково-спасательных операций.
//!
//! Чистый std, zero dependencies: проект собирается офлайн.
//! Вся логика и все русские тексты портированы 1-в-1 из JS-версии (js/simulator.js, js/main.js, index.html).

pub mod frame;
pub mod math;
pub mod pathfinding;
pub mod render;
pub mod rng;
pub mod sim;
pub mod texts;
pub mod tui;
pub mod types;
pub mod world;

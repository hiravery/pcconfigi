//! Математические утилиты: 3D-вектор, углы, интерполяция.
//! Порт соответствующих конструкций из JS-версии (THREE.Vector3 и Math.*).

use std::f64::consts::PI;

pub const TAU: f64 = 2.0 * PI;

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Vec3 {
    pub x: f64,
    pub y: f64,
    pub z: f64,
}

impl Vec3 {
    pub const ZERO: Vec3 = Vec3 { x: 0.0, y: 0.0, z: 0.0 };

    #[inline]
    pub const fn new(x: f64, y: f64, z: f64) -> Self {
        Self { x, y, z }
    }

    #[inline]
    pub fn length(self) -> f64 {
        (self.x * self.x + self.y * self.y + self.z * self.z).sqrt()
    }

    #[inline]
    pub fn length_xz(self) -> f64 {
        (self.x * self.x + self.z * self.z).sqrt()
    }

    #[inline]
    pub fn distance_to(self, o: Vec3) -> f64 {
        (self - o).length()
    }

    #[inline]
    pub fn distance_xz_to(self, o: Vec3) -> f64 {
        (self - o).length_xz()
    }

    #[inline]
    pub fn dot(self, o: Vec3) -> f64 {
        self.x * o.x + self.y * o.y + self.z * o.z
    }

    #[inline]
    pub fn add_scaled(&mut self, v: Vec3, s: f64) {
        self.x += v.x * s;
        self.y += v.y * s;
        self.z += v.z * s;
    }

    #[inline]
    pub fn lerp(self, o: Vec3, t: f64) -> Vec3 {
        self + (o - self) * t
    }
}

impl std::ops::Add for Vec3 {
    type Output = Vec3;
    #[inline]
    fn add(self, o: Vec3) -> Vec3 {
        Vec3::new(self.x + o.x, self.y + o.y, self.z + o.z)
    }
}

impl std::ops::Sub for Vec3 {
    type Output = Vec3;
    #[inline]
    fn sub(self, o: Vec3) -> Vec3 {
        Vec3::new(self.x - o.x, self.y - o.y, self.z - o.z)
    }
}

impl std::ops::Mul<f64> for Vec3 {
    type Output = Vec3;
    #[inline]
    fn mul(self, s: f64) -> Vec3 {
        Vec3::new(self.x * s, self.y * s, self.z * s)
    }
}

impl std::ops::Mul<Vec3> for f64 {
    type Output = Vec3;
    #[inline]
    fn mul(self, v: Vec3) -> Vec3 {
        v * self
    }
}

impl std::ops::MulAssign<f64> for Vec3 {
    #[inline]
    fn mul_assign(&mut self, s: f64) {
        self.x *= s;
        self.y *= s;
        self.z *= s;
    }
}

/// Нормализует угол в диапазон [-PI, PI] (как в JS-версии normalize_angle неявно через atan2/цикл).
#[inline]
pub fn normalize_angle(a: f64) -> f64 {
    let mut a = a % TAU;
    if a <= -PI {
        a += TAU;
    } else if a > PI {
        a -= TAU;
    }
    a
}

#[inline]
pub fn clamp(v: f64, min: f64, max: f64) -> f64 {
    v.max(min).min(max)
}

#[inline]
pub fn lerp(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t.clamp(0.0, 1.0)
}

#[inline]
pub fn hypot(x: f64, y: f64) -> f64 {
    (x * x + y * y).sqrt()
}

/// Поворот 2D-вектора (x, z) на угол around Y (как applyAxisAngle(Y, yaw) в three.js для плоскости XZ).
#[inline]
pub fn rotate_y(x: f64, z: f64, yaw: f64) -> (f64, f64) {
    let c = yaw.cos();
    let s = yaw.sin();
    (x * c + z * s, -x * s + z * c)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn angle_norm() {
        assert!((normalize_angle(3.0 * PI) - PI).abs() < 1e-9);
        assert!((normalize_angle(-3.0 * PI) + PI).abs() < 1e-9);
    }

    #[test]
    fn vec_ops() {
        let a = Vec3::new(1.0, 2.0, 3.0);
        let b = Vec3::new(4.0, 5.0, 6.0);
        let c = a + b;
        assert_eq!(c, Vec3::new(5.0, 7.0, 9.0));
        assert!((a.distance_to(b) - (27f64).sqrt()).abs() < 1e-9);
    }
}

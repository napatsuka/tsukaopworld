import type * as THREE from 'three';
/** Ray against an upright cylinder; returns distance or -1. */
export function rayMan(o: THREE.Vector3, d: THREE.Vector3, p: THREE.Vector3, h = 1.8, r = .34) { const ox = o.x - p.x, oz = o.z - p.z, a = d.x * d.x + d.z * d.z; if (a < 1e-6) return -1; const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, q = b * b - a * c; if (q < 0) return -1; const t = (-b - Math.sqrt(q)) / a; if (t < 0) return -1; const y = o.y + d.y * t; return y >= p.y && y <= p.y + h ? t : -1; }

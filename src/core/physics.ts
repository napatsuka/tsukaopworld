import RAPIER from '@dimforge/rapier3d-compat';
export { RAPIER };
export const GRP = { STATIC: 1, CAR: 2, PLAYER: 4, PROP: 8, POST: 16 } as const;
export const groups = (member: number, filter: number) => (member << 16) | filter;
export const G_STATIC = groups(GRP.STATIC, 0xffff);
export const SEA = -1.6;

export class Physics {
  world!: RAPIER.World;
  private ray!: RAPIER.Ray;
  async init() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -20, z: 0 });
    // after every step the library looks through all 45,000 parts of the city for cloth or jelly that broke apart. There is none, and it took half of every frame
    (this.world as unknown as { mapNewSoftBodies: () => void }).mapNewSoftBodies = () => {};
    this.ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  }
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotY = 0) {
    const d = RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2).setTranslation(cx, cy, cz).setCollisionGroups(G_STATIC).setFriction(.6);
    if (rotY) d.setRotation({ x: 0, y: Math.sin(rotY / 2), z: 0, w: Math.cos(rotY / 2) });
    return this.world.createCollider(d);
  }
  /** Lamps and trunks: solid, but ignored by the camera and line-of-sight rays. */
  post(x: number, z: number, r: number, h: number) {
    return this.world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, h / 2, z).setCollisionGroups(groups(GRP.POST, 0xffff)));
  }
  hull(points: number[], group = G_STATIC) {
    const d = RAPIER.ColliderDesc.convexHull(new Float32Array(points));
    if (d) this.world.createCollider(d.setCollisionGroups(group).setFriction(.6));
  }
  /** Distance to the first hit or -1. */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, mask: number = GRP.STATIC, exclude?: RAPIER.RigidBody) {
    const r = this.ray; r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    const h = this.world.castRay(r, max, true, undefined, groups(0xffff, mask), undefined, exclude);
    return h ? h.timeOfImpact : -1;
  }
  castFull(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, mask: number, exclude?: RAPIER.RigidBody) {
    const r = this.ray; r.origin.x = ox; r.origin.y = oy; r.origin.z = oz; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz;
    return this.world.castRayAndGetNormal(r, max, true, undefined, groups(0xffff, mask), undefined, exclude);
  }
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1;
    return this.cast(ax, ay, az, dx / l, dy / l, dz / l, l) < 0;
  }
}

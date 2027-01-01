import type * as THREE from 'three';
import type { Physics } from './core/physics';
import type { City } from './world/city';
import type { Sky } from './world/sky';
import type { Vehicles } from './entities/vehicle';
import type { Humans } from './entities/humans';
import type { Player } from './entities/player';
import type { Npcs } from './entities/npcs';
import type { Traffic } from './systems/traffic';
import type { Police } from './systems/police';
import type { Fx } from './systems/fx';
import type { GameAudio } from './systems/audio';
import type { Input } from './core/input';
import type { Hud } from './ui/hud';
import type { Missions } from './systems/missions';
import type { Rooms } from './systems/rooms';
import type { Airfield } from './systems/airfield';
import type { World } from './systems/pickups';
import type { Skydive } from './systems/skydive';
import type { ChaseCam } from './systems/camera';
import type { Settings } from './core/save';
import type { Sights } from './systems/sights';
import type { Crimes } from './systems/crimes';

export interface Game {
  sights: Sights; crimes: Crimes; intro: Skydive; scene: THREE.Scene; camera: THREE.PerspectiveCamera; ph: Physics; city: City; sky: Sky; veh: Vehicles; hum: Humans; player: Player; npcs: Npcs; traffic: Traffic; police: Police;
  fx: Fx; audio: GameAudio; input: Input; hud: Hud; missions: Missions; world: World; rooms: Rooms; air: Airfield; cam: ChaseCam; settings: Settings; time: number; dt: number; mode: 'title' | 'play' | 'pause' | 'menu'; busy: boolean;
}
/** Shared handle to every system. Filled in by main.ts at boot. */
export const G = { time: 0, dt: 0, mode: 'title', busy: false } as Game;

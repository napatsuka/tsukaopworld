import { Pace, Sharpness, pixelRatio } from './core/sharp';
import { TOUCH, ease, updateLean } from './systems/lean';
import { autoFill, pinPage } from './ui/screen';
import { loadFonts } from './ui/fonts';
import { SIGNS } from './world/signs';
import { Sights } from './systems/sights';
import { Crimes } from './systems/crimes';
import './ui/style.css';
import './ui/touch.css';
import * as THREE from 'three';
import { Post } from './systems/post';
import { G } from './game';
import { Physics } from './core/physics';
import { Input } from './core/input';
import { loadGame, loadSettings } from './core/save';
import { City } from './world/city';
import { Grass } from './world/grass';
import { Sky } from './world/sky';
import { U, initSurfaces } from './world/materials';
import { Vehicles } from './entities/vehicle';
import { loadCrowd, loadPeople } from './entities/people';
import { Humans } from './entities/humans';
import * as HUM from './entities/humans';
import { Player } from './entities/player';
import { Npcs } from './entities/npcs';
import { Traffic } from './systems/traffic';
import { Heli, Police } from './systems/police';
import { Fx } from './systems/fx';
import { GameAudio } from './systems/audio';
import { ChaseCam } from './systems/camera';
import { Missions } from './systems/missions';
import { World } from './systems/pickups';
import { Rooms } from './systems/rooms';
import { Airfield } from './systems/airfield';
import { START, updateCars, updateShots } from './systems/combat';
import { Hud } from './ui/hud';
import { photographCity } from './systems/mapbake';
import { installWarp } from './world/warp';
import { C } from './core/cheatState';
import { Skydive } from './systems/skydive';
import { prewarm } from './systems/gadgets';
import { updateRags } from './systems/ragdoll';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false });
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = (G.scene = new THREE.Scene()), camera = (G.camera = new THREE.PerspectiveCamera(60, 1, .15, 2600));
installWarp(scene, camera); G.settings = loadSettings(); G.input = new Input(canvas); G.audio = new GameAudio(); G.hud = new Hud(document.getElementById('ui')!); G.cam = new ChaseCam();

const post = new Post(renderer); let ready = false, sharp = new Sharpness(), dirty = false, grass: Grass;
// after a lost graphics context (a phone that slept, a driver update) the city has to be sent again: start over from the save
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G.mode !== 'title' && G.missions && !G.player?.dead) G.missions.save(); if (G.input.touch) sessionStorage.setItem('palmera.lite', '1'); const n = document.createElement('p'); n.className = 'again'; n.textContent = '画面を読み込み直しています…'; document.body.append(n); setTimeout(() => location.reload(), 600); });
/** This phone has already run out of graphics memory once: ask for less. */
const lite = (() => { try { return sessionStorage.getItem('palmera.lite') === '1'; } catch { return false; } })();
function resize() { const q = G.settings.quality, w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight, pr = pixelRatio(w, h, devicePixelRatio, q, G.input.touch) * sharp.scale * (lite ? .75 : 1); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); post.setup(Math.max(2, canvas.width), Math.max(2, canvas.height), q === 'low' ? (G.input.touch && !lite ? 2 : 0) : 4); dirty = true; camera.aspect = w / h; camera.updateProjectionMatrix(); }
function applyQuality() { const q = G.settings.quality; sharp = G.input.touch ? new Sharpness(q === 'low' ? .64 : .72, 1 / 28) : new Sharpness(); ready = true; post.useAo = post.useBloom = post.useRays = q !== 'low'; G.sky.dome.material.uniforms.vol.value = q === 'low' ? 0 : 1; G.sky.setShadow(q === 'high' ? 3072 : q === 'mid' ? 2048 : 1024, q === 'low' ? 60 : 95); grass.step = q === 'high' ? .3 : .42; crowd(); resize(); }
/** How many people and cars are about. */
function crowd() { const q = G.settings.quality, k = [1, .7, .45][ease.level], n = (a: number) => Math.round(a * k); G.npcs.max = n(q === 'high' ? 104 : q === 'mid' ? 60 : 24); G.traffic.max = n(q === 'high' ? 32 : q === 'mid' ? 21 : 12); G.traffic.maxParked = n(q === 'low' ? 8 : q === 'mid' ? 16 : 22); }
const pace = new Pace(); let drawn = 0;
// what counts is the size the picture is shown at: while a phone is being turned, innerWidth may still be the old one
let shown = '', settle = 0, /** The picture gets a new size right before it is next drawn: changing it wipes the screen, which would show as a black flash. */ refit = false; const fit = () => { if (!ready) return; const k = canvas.clientWidth + 'x' + canvas.clientHeight + '@' + devicePixelRatio; if (k === shown) return; shown = k; camera.aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight); camera.updateProjectionMatrix(); dirty = true;
  // going full screen or turning a phone passes through many sizes: wait for the last one, for every new size costs tens of megabytes of graphics memory
  clearTimeout(settle); settle = window.setTimeout(() => { refit = true; }, G.input.touch ? 260 : 60); };
new ResizeObserver(fit).observe(canvas); addEventListener('resize', fit); addEventListener('orientationchange', () => { for (const t of [60, 300, 900]) setTimeout(fit, t); }); pinPage(); autoFill();

const next = () => new Promise<void>(r => setTimeout(r));
async function boot() {
  const people = loadPeople(G.settings.quality === 'low', () => {}); people.catch(() => {});
  await loadFonts(SIGNS.map(s => s[0]).join('') + '潮風夜更港町祭ソーダはじける、夏。星祭ビーチ野外ライブ月日夕方時パルメラ特設ステージ警察');
  G.ph = new Physics(); await G.ph.init(); G.hud.progress(.04); await next(); initSurfaces(); G.hud.progress(.08); await next();
  G.sky = new Sky(scene, renderer); G.sky.onThunder = () => G.audio.thunder(); G.city = new City(G.ph, scene); await G.city.build(async p => { G.hud.progress(.08 + p * .8); await next(); });
  grass = new Grass(scene, G.city); G.ph.world.step(); G.veh = new Vehicles(G.ph, scene); G.hum = new Humans(scene, await people); loadCrowd().then(r => G.hum.join(r)).catch(() => {}); G.fx = new Fx(scene); G.player = new Player(); G.npcs = new Npcs(); G.traffic = new Traffic(); G.police = new Police(); G.missions = new Missions(); G.world = new World(scene); G.rooms = new Rooms(scene); G.air = new Airfield(scene); G.intro = new Skydive(); G.sights = new Sights(scene); G.crimes = new Crimes(); if (matchMedia('(pointer: coarse)').matches) G.hud.enableTouch(); applyQuality(); G.hud.map.bake(await photographCity(renderer, G.settings.quality === 'low' ? .8 : 1.6, async p => { G.hud.progress(.9 + p * .08); await next(); })); resize(); G.hud.onQuality = () => { applyQuality(); render(); dirty = false; };
  camera.position.set(620, 40, 0); G.sky.update(0, new THREE.Vector3(500, 0, 0)); { // everything that shows up later in the game is prepared now, for the same picture buffer the game draws into: a shader built in the middle of a fight would stop the game
    const later = [new Heli(true), new Heli(false)], extra = prewarm(); scene.add(...extra); renderer.setRenderTarget(post.scene); await renderer.compileAsync(scene, camera); render(); renderer.setRenderTarget(null); scene.remove(...extra); later.forEach(h => h.dispose()); } G.hud.progress(1); G.hud.ready(!!loadGame()); G.hud.onStart = start;
  G.input.onLockLost = () => { if (G.mode === 'play' && !G.busy) G.hud.openPause(); }; document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play') G.hud.openPause(); });
  if (import.meta.env.DEV) Object.assign(window, { G, THREE, HM: HUM, tick: (n: number, dt = 1 / 60) => { for (let i = 0; i < n; i++) { sim(dt); G.hud.update(dt); } render(); }, stats: renderer.info });
  requestAnimationFrame(loop);
}
const first = () => { if (!G.missions.done.has('m1')) setTimeout(() => { if (G.player.dead) { first(); return; } if (!G.missions.active && !G.missions.done.has('m1')) G.missions.start(G.missions.all[0]); }, 900); };
function start(cont: boolean) {
  G.audio.start(); const s = cont ? loadGame() : null, p = G.player; G.mode = 'play'; G.hud.show(true); G.input.lock();
  if (s) { p.money = s.money; p.armor = s.armor; p.ammo = START.ammo.map((n, i) => (s.ammo.length >= 9 ? s.ammo[i] ?? n + START.clip[i] : Math.max(n, s.ammo[i] ?? 0))); p.clip = START.clip.map((c, i) => Math.min(c, p.ammo[i])); p.ammo = p.ammo.map((n, i) => n - p.clip[i]); G.missions.done = new Set(s.done); G.world.found = new Set(s.gulls); G.missions.bestRace = s.bestRace; G.sky.hour = s.hour; if (s.look) p.state.look = { ...p.state.look, ...s.look }; if (!s.look || !('tone' in s.look) || (p.state.look.cast === 0 && p.state.look.style !== 4)) p.state.look = { ...HUM.HERO }; p.teleport(s.x, s.z); } else { G.sky.hour = 16.6; p.teleport(488, 40, -Math.PI / 2 + Math.PI); G.intro.begin(first); }
  setTimeout(() => G.hud.weaponFlash(6000), 1200); G.traffic.update(0); if (cont && s) first();
}

function sim(dt: number) {
  G.dt = dt; G.time += dt; G.input.poll(G.settings.sens, dt, G.time);
  if (G.input.hit('pause')) { G.hud.openPause(); G.input.endFrame(); return; } if (G.input.hit('map')) { G.hud.openPause(); G.input.endFrame(); return; }
  G.rooms.update(dt); G.world.update(dt); G.air.update(dt); G.missions.update(dt); G.intro.update(dt); G.player.update(dt); G.traffic.update(dt); G.police.update(dt); G.npcs.update(dt); updateRags(dt); G.sights.update(dt); G.crimes.update(dt); if (G.input.hit('wheel')) G.hud.pick(); G.input.endFrame();
  const sub = Math.max(1, Math.ceil(dt / (TOUCH ? .026 : .018))), h = dt / sub; for (let i = 0; i < sub; i++) { G.veh.step(h, U.uWet.value); G.ph.world.timestep = h; G.ph.world.step(); G.veh.sync(); updateCars(h); }
  if (G.player.car) G.player.pos.copy(G.player.car.pos); updateShots(dt); G.cam.update(dt); G.fx.vehicles(dt); G.fx.update(dt, innerHeight * .8); G.city.update(dt, G.time); G.sky.update(dt, G.player.focus); G.rooms.light(dt); adaptation(dt); grass.update(camera.position, G.settings.quality !== 'low');
}
/** The eye opens up a little when the street around the player lies in shade. */
let shadeT = 0, adapt = 1; function adaptation(dt: number) { shadeT -= dt; if (shadeT < 0) { shadeT = .25; const c = camera.position, d = U.uSunDir.value; let s = 0; for (const [x, z] of [[0, 0], [5, 3], [-5, -3], [3, -5], [-3, 5]]) if (G.ph.cast(c.x + x, c.y + 1, c.z + z, d.x, d.y, d.z, 160) >= 0) s++; shade = s / 5; } adapt += ((U.uIndoor.value > .5 ? 1 : 1 + .52 * shade * (1 - G.sky.night)) - adapt) * Math.min(1, dt * 1.4); }
let shade = 0;
function render() { if (TOUCH) { updateLean(G.dt || .016, camera.position); renderer.shadowMap.autoUpdate = false; if (drawn++ % (2 + ease.level) === 0 || G.mode !== 'play') renderer.shadowMap.needsUpdate = true; } if (G.mode !== 'title') { G.veh.render(); G.npcs.render(); } const n = G.sky.night; post.sun.copy(U.uSunDir.value); post.shaft = (1 - n) * (1 - G.sky.rain) * (1 - U.uIndoor.value * .8) * .42; post.bloom.strength = .1 + n * .2; post.render(scene, camera, G.sky.exposure * adapt, G.time); }
let last = performance.now(), slow = 0, fast = 0, titleT = 0, failed = 0;
function loop(now: number) {
  requestAnimationFrame(loop); if (TOUCH && pace.early(now - last)) return; const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, .05);
  if (G.mode === 'play') { try { sim(dt * (C.slow ? .4 : 1)); failed = 0; } catch (e) { console.error(e); if (++failed === 40) { G.missions.save(); G.hud.toast('問題が起きました。ページを読み込み直すと続きから遊べます'); } } G.hud.update(dt); } else if (G.mode === 'title') { titleT += dt; G.sky.hour = 18.35; G.time += dt; G.cam.title(titleT); G.city.update(dt, G.time); G.sky.update(dt, new THREE.Vector3(500, 0, 0), false); G.fx.update(dt, innerHeight); } else { G.input.poll(1, dt, G.time); if (G.input.hit('pause') || G.input.hit('map') || G.input.hit('wheel')) G.hud.closeAny(); G.input.endFrame(); }
  G.audio.update(dt); if (refit && ready) { refit = false; resize(); } if (G.mode === 'play' || G.mode === 'title' || (dirty && ready && G.player)) { render(); dirty = false; }
  // Drop internal resolution when the machine can't keep up, and recover slowly.
  if (G.mode === 'play' && !document.hidden && sharp.step(raw)) refit = true;
  if (TOUCH && G.mode === 'play' && !document.hidden && pace.step(raw, sharp.stuck)) { ease.level = pace.level; crowd(); }
}
boot().catch(e => { console.error(e); const b = document.querySelector('.title .lead'); if (b) b.textContent = 'ゲームを起動できませんでした。WebGL2に対応したブラウザ(最新のChrome、Edge、Firefox、Safari)で開いてください。'; });

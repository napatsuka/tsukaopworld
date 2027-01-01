import * as THREE from 'three';
/** Shop signs, all original names, drawn once into a canvas atlas. */
export const SIGNS: [string, string, string][] = [
  ['PELICANO', '#0f4c4a', '#ffe9b8'], ['CAFE MAREA', '#7a2418', '#ffe3c2'], ['LUNA DINER', '#f2c14e', '#3a1c12'], ['CORAL HOTEL', '#e4572e', '#fff3dd'],
  ['HOTEL ZENIT', '#0d3b66', '#ffd27a'], ['VINYL 88', '#1d1d1f', '#5fe0c8'], ['TACO SOL', '#d7263d', '#ffe66d'], ['AGAVE BAR', '#1f5f3b', '#d8f3a7'],
  ['OPTICA', '#f4f1e6', '#1b3a4b'], ['PALMERA BANK', '#173f35', '#e8d9a8'], ['ARMERIA', '#26282b', '#ff9b42'], ['PINTA RAPIDO', '#ff7a30', '#12343b'],
  ['KAMOME MART', '#ffffff', '#12766f'], ['らーめん 潮', '#8c1c13', '#fff1d0'], ['HOSPITAL', '#f6f6f2', '#c8202f'], ['POLICIA', '#14284b', '#ffffff'],
  ['MOTEL ROSADO', '#b83b5e', '#ffe9d6'], ['SURF & CO', '#1b9aaa', '#fff7e0'], ['BODEGA 24', '#ffcf33', '#24303a'], ['CINE ASTRO', '#2b1d3a', '#ffb347'],
  ['GARAJE MAYA', '#0b7a75', '#ffe8c9'], ['FARMACIA', '#e9f5ec', '#177245'], ['LAVANDERIA', '#cfe8ef', '#1c4e66'], ['CLUB ORILLA', '#161a2b', '#ff7f6b'],
  ['居酒屋 灯', '#2a1a14', '#ffb45c'], ['ゲーム ピコ', '#2a1f5a', '#5fe8ff'], ['カラオケ 星', '#b8246a', '#fff2a8'], ['理容ハマ', '#f4f4f0', '#1f4a9a'],
  ['なぎさ書店', '#23453a', '#f2e6c4'], ['JIM KAIZO', '#e8b820', '#15171a'], ['港商事', '#e8ebea', '#24404f'], ['アオバ塾', '#ffffff', '#1f7a4a'],
  ['花 すみれ', '#5b3f7a', '#fbe6f2'], ['パン工房 ムギ', '#f0dcb4', '#6a3a18'], ['PALMERA AIRPORT', '#12304a', '#ffffff'], ['倉庫 7', '#3a4246', '#ffd25a'],
  ['しおかぜ商店街', '#b8342a', '#fff3dc'],
  ['灯り横丁', '#c4281c', '#ffe08a'],
  ['海光寺', '#2a1a12', '#e8c05a'],
  ['龍門街', '#7a1a14', '#ffd25a'],
  ['赤レンガ埠頭', '#3a1c14', '#f0dcb4'],
  ['みなとタワー', '#d8482a', '#ffffff'],
  ['灯横丁駅', '#ffffff', '#1f7a5a'],
  ['中央駅', '#ffffff', '#1f7a5a'],
  ['浜辺駅', '#ffffff', '#1f7a5a'],
  ['酒場 よいち', '#1d2a4a', '#ffe9b8'],
  ['焼鳥 とり丸', '#a8281c', '#fff1d0'],
  ['寿司 なみ', '#f4efe0', '#1b3a6b'],
  ['麻雀 東風', '#0f5a3a', '#fff2a8'],
  ['麺屋 かもめ', '#ffcf33', '#8c1c13'],
  ['うどん 白波', '#24407a', '#ffffff'],
  ['喫茶 ランプ', '#5a3018', '#ffe3b0'],
  ['質 大黒', '#ffffff', '#c8202f'],
  ['ネオン湯', '#b8246a', '#fff0fa'],
  ['和菓子 松風', '#e8dcc0', '#3a2a1a'],
  ['お茶 みどり', '#2f4a2c', '#f2ead0'],
  ['団子 ひより', '#efe4cc', '#8c2a1a'],
  ['呉服 あさぎ', '#2f5a6a', '#f4efe0'],
  ['そば 一灯', '#3a2a20', '#f0dcb4'],
  ['点心 福来', '#b3241a', '#ffd86a'],
  ['茶館 明月', '#1f5a44', '#ffe6a0'],
  ['龍海飯店', '#c8281c', '#ffe45a'],
  ['金魚酒家', '#e8b02a', '#8c1a12'],
  ['BISTRO LUNE', '#28443c', '#f0e2b8'],
  ['CAFE DU QUAI', '#5e2a22', '#fbeed0'],
  ['FLEURS', '#4a3a5a', '#f8e4ee'],
  ['LIBRAIRIE', '#1f3a4a', '#efe2c0'],
  ['PETIT MIEL', '#d8a83a', '#3a2414'],
  ['1号棟', '#cdc8ba', '#3a4a5a'],
  ['2号棟', '#cdc8ba', '#3a4a5a'],
  ['3号棟', '#cdc8ba', '#3a4a5a'],
  ['V:カラオケ', '#d4246a', '#fff2a8'],
  ['V:居酒屋', '#c4281c', '#ffffff'],
  ['V:焼鳥', '#ffcf33', '#8c1c13'],
  ['V:ラーメン', '#e83a1c', '#ffe45a'],
  ['V:酒場', '#14284b', '#ffe08a'],
  ['V:麻雀', '#0f6a3a', '#ffffff'],
  ['V:サウナ', '#f0641c', '#ffffff'],
  ['V:寿司', '#ffffff', '#1b3a8b'],
  ['V:純喫茶', '#5a3018', '#ffe3b0'],
  ['V:ゲーム', '#3a1f9a', '#5fe8ff'],
  ['V:占い', '#5a2a8a', '#ffd2f4'],
  ['V:質屋', '#ffffff', '#c8202f'],
  ['V:福来楼', '#b3241a', '#ffd86a'],
  ['V:明月茶館', '#1f5a44', '#ffe6a0'],
  ['V:龍海飯店', '#c8281c', '#ffe45a'],
  ['V:大吉', '#ffd23f', '#b3241a'],
  ['V:海光', '#d4301c', '#1c1614'],
];
const COLS = 4, ROWS = Math.ceil(SIGNS.length / COLS);
/** Every shop has its own lettering: gothic, heavy display, brush-like serif or a condensed italic. */
const face = (i: number, s: number) => { const k = (i * 7 + (i >> 2)) % 5; return k === 1 ? `${s}px "Dela Gothic One", sans-serif` : k === 3 ? `900 ${s}px "Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif` : k === 4 ? `italic 800 ${s * 1.12}px "Barlow Condensed", "Dela Gothic One", sans-serif` : `${k ? 900 : 700} ${s}px "Barlow Condensed", "Zen Kaku Gothic New", sans-serif`; };
export function signAtlas() {
  const c = document.createElement('canvas'); c.width = 512 * COLS; c.height = ROWS * 96; const x = c.getContext('2d')!;
  SIGNS.forEach(([t, bg, fg], i) => {
    const px = (i % COLS) * 512, py = Math.floor(i / COLS) * 96; x.fillStyle = bg; x.fillRect(px, py, 512, 96);
    x.strokeStyle = fg; x.lineWidth = 4; x.strokeRect(px + 8, py + 8, 496, 80);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; if (t.startsWith('V:')) { const l = [...t.slice(2)], st = 470 / l.length; x.font = face(i, Math.min(72, st * .95)); l.forEach((ch, k) => { x.save(); x.translate(px + 21 + st * (k + .5), py + 48); x.rotate(-Math.PI / 2); if (ch === 'ー') x.rotate(Math.PI / 2); x.fillText(ch, 0, 0); x.restore(); }); return; } let s = 54; do { x.font = face(i, s); s -= 2; } while (x.measureText(t).width > 450);
    x.fillText(t, px + 256, py + 51);
  });
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}
export const signUV = (i: number) => { const u = (i % COLS) / COLS, v = 1 - (Math.floor(i / COLS) + 1) / ROWS; return [u, v, u + 1 / COLS, v + 1 / ROWS]; };
export const signIndex = (name: string) => SIGNS.findIndex(s => s[0] === name);

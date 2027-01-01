"""Packs the CC0 MakeHuman textures into the layers used by the game.  python tools/people/textures.py <source dir>  (after bake.mjs)"""
import sys, os, json, glob
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/people')
os.makedirs(OUT, exist_ok=True)
lin = lambda a: (a / 255.) ** 2.2
enc = lambda a: np.clip(a, 0, 1) ** (1 / 2.2) * 255
im = lambda a: Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
def one(p): return glob.glob(os.path.join(SRC, 'zip', p))[0]
def blur(a, r): return np.asarray(im(a).filter(ImageFilter.GaussianBlur(r)), float)
def save(i, img, q=86): img.save(os.path.join(OUT, f't{i:02d}.webp'), quality=q, method=6, alpha_quality=90)
def skins():
    names = ['young_lightskinned_male_diffuse3', 'young_lightskinned_female_diffuse3', 'middleage_lightskinned_male_diffuse2', 'middleage_lightskinned_female_diffuse2', 'old_lightskinned_male_diffuse2', 'old_lightskinned_female_diffuse2']
    body = [Image.new('RGB', (1024, 1024)), Image.new('RGB', (1024, 1024))]
    for i, n in enumerate(names):
        a = Image.open(one(f'skins/*/{n}.png')).convert('RGB'); s = a.size[0]
        if i > 3: a = im(np.minimum(255, np.asarray(a, float) * np.array([(1.13, 1.28, 1.42), (1.04, 1.1, 1.2)][i - 4])))  # the older skins are much redder than the rest
        head = a.crop((int(.605 * s), int(.2 * s), int(1.085 * s), int(.68 * s))).resize((1024, 1024), Image.LANCZOS); h = np.asarray(head, float)
        w = int((1 - .605) / .48 * 1024); h[:, w:] = h[:, w - 1:w]
        if i == 0:  # paler lips for the men: pull back what is much redder than the skin around it
            r = h[..., 0] / np.maximum(h[..., 1], 1); k = np.clip((r - np.median(r) * 1.08) / .25, 0, 1)[..., None] * .55; g = h.mean(-1, keepdims=True); med = np.median(h.reshape(-1, 3), 0); h = h * (1 - k) + (med / med.mean() * g * .97) * k
        save(i, im(h), 90)
        b = np.asarray(a, float).copy(); c = b[int(.10 * s), int(.3 * s)]  # plain skin where clothes always cover the body
        m = Image.new('L', a.size, 0); ImageDraw.Draw(m).rectangle([int(.17 * s), int(.16 * s), int(.55 * s), int(.80 * s)], fill=255); m = np.asarray(m.filter(ImageFilter.GaussianBlur(24)), float)[..., None] / 255
        b = b * (1 - m) + c * m; body[i >> 2].paste(im(b).resize((512, 512), Image.LANCZOS), ((i & 1) * 512, ((i >> 1) & 1) * 512))
    for k in (0, 1): save(6 + k, body[k])
def more_skins():
    """Layers 32-36: darker and lighter heads and their bodies."""
    body = Image.new('RGB', (1024, 1024))
    for i, n in enumerate(['young_darkskinned_male_diffuse', 'young_darkskinned_female_diffuse', 'young_lightskinned_male_diffuse', 'young_lightskinned_female_diffuse']):
        a = Image.open(one(f'skins/*/{n}.png')).convert('RGB'); s = a.size[0]; h = np.asarray(a.crop((int(.605 * s), int(.2 * s), int(1.085 * s), int(.68 * s))).resize((1024, 1024), Image.LANCZOS), float).copy(); w = int((1 - .605) / .48 * 1024); h[:, w:] = h[:, w - 1:w]; save(32 + i, im(h), 90)
        b = np.asarray(a, float).copy(); c = b[int(.10 * s), int(.3 * s)]; m = Image.new('L', a.size, 0); ImageDraw.Draw(m).rectangle([int(.17 * s), int(.16 * s), int(.55 * s), int(.80 * s)], fill=255); m = np.asarray(m.filter(ImageFilter.GaussianBlur(24)), float)[..., None] / 255; body.paste(im(b * (1 - m) + c * m).resize((512, 512), Image.LANCZOS), ((i & 1) * 512, (i >> 1) * 512))
    save(36, body)
def cloth(name, info):
    L = info['layer']; a = np.asarray(Image.open(one(f'clothes/{name}/*diffuse.png')).convert('RGB').resize((1024, 1024), Image.LANCZOS), float); res = np.full((1024, 1024, 3), .4)
    ao = glob.glob(os.path.join(SRC, f'zip/clothes/{name}/*_ao.png')); ao = np.asarray(Image.open(ao[0]).convert('L').resize((1024, 1024), Image.LANCZOS), float) / 255 if ao else np.ones((1024, 1024))
    if 'suit' in name:  # no printed logos: replace orange marks and pale prints by the surrounding cloth
        orange = (a[..., 0] > a[..., 2] + 18) & (a[..., 0] > a[..., 1] + 8) if name not in ('male_casualsuit03', 'female_elegantsuit01', 'male_elegantsuit01', 'male_worksuit01', 'male_casualsuit05', 'male_casualsuit01') else np.zeros(a.shape[:2], bool)
        if name in ('female_casualsuit01', 'female_casualsuit02', 'female_sportsuit01', 'male_casualsuit02', 'male_casualsuit04'): orange |= (a[..., 0] > 95) & (a[..., 2] > 80) & (np.arange(1024)[:, None] < 420)
        if name == 'male_casualsuit06': orange |= (a.min(-1) < 196) & (np.arange(1024)[:, None] < 330)
        if orange.any():
            m = np.asarray(Image.fromarray((orange * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)), float) / 255
            for r in (8, 20, 45):
                k = blur(np.repeat((1 - m)[..., None], 3, 2) * 255, r) / 255; f = blur(a * (1 - m)[..., None], r) / np.maximum(k, .02); use = (m > .5) & (k[..., 0] > .06); a[use] = f[use]; m = np.where(use, 0, m)
    for part, tris in info['part'].items():
        part = int(part); m = Image.new('L', (1024, 1024), 0); d = ImageDraw.Draw(m)
        for t in tris: d.polygon([(t[i] * 1024, (1 - t[i + 1]) * 1024) for i in range(0, len(t), 2)], fill=255, outline=255)
        core = np.asarray(m) > 0; wide = np.asarray(m.filter(ImageFilter.MaxFilter(9))) > 0; l = lin(a)
        if part in (1, 2):
            mean = np.maximum(l[core].mean(0), .004); g = l @ [.3, .6, .1]; gm = g[core].mean(); jeans = part == 2 and name in ('male_casualsuit01', 'male_casualsuit02', 'male_casualsuit03', 'male_casualsuit04', 'male_casualsuit05', 'male_casualsuit06', 'female_casualsuit01', 'female_casualsuit02')
            x = np.repeat((g / gm)[..., None], 3, 2); x = x * .55 + (l / mean) * .45 if jeans else x; x = 1 + (x - 1) * (.8 if jeans else 1); v = x * .4
        else: v = l
        v = v * (.45 + .55 * ao[..., None]); sel = wide & ((res == .4).all(-1) | core); res[sel] = v[sel]
    save(8 + L, im(enc(res)))
    n = [f for f in glob.glob(os.path.join(SRC, f'zip/clothes/{name}/*normal.png'))]; n = Image.open(n[0]).convert('RGB').resize((512, 512), Image.LANCZOS) if n else Image.new('RGB', (512, 512), (128, 128, 255)); n.save(os.path.join(OUT, f'n{L:02d}.webp'), quality=88, method=6)
def shoes():
    o = Image.new('RGB', (1024, 1024))
    for n, (x, y) in {'shoes01': (0, 0), 'shoes02': (1, 0), 'shoes03': (0, 1)}.items():
        a = lin(np.asarray(Image.open(one(f'clothes/{n}/*diffuse.png')).convert('RGB').resize((512, 512), Image.LANCZOS), float)); g = a @ [.3, .6, .1]; sock = np.zeros((512, 512), bool)
        if n == 'shoes01': sock[:145, 420:] = True
        if n == 'shoes02': sock[400:, 370:] = True
        mean = g[(~sock) & (g > .004)].mean(); v = np.clip(np.repeat((g / mean)[..., None], 3, 2), .1, 3) ** .8 * .35
        if n == 'shoes02': f = blur(v * 400, 9) / 400; v = .35 * (1 + (np.clip(f / .35, .5, 1.3) - 1) * .5 + np.clip((v - f) / .35, -.6, .3) * .85)  # plain leather instead of the camouflage print
        if n != 'shoes03': v[sock] = np.repeat((g / max(g[sock].mean(), .01) * .55)[..., None], 3, 2)[sock]
        o.paste(im(enc(v)), (x * 512, y * 512))
    save(20, o)
def face():
    o = np.zeros((1024, 1024, 4)); e = np.asarray(Image.open(one('eyes/materials/brown_eye.png')).convert('RGB').resize((512, 512), Image.LANCZOS), float); o[:512, :512, :3] = e; o[:512, :512, 3] = 255
    for i, k in enumerate([1, 2, 3, 4, 5, 8, 10, 12]):
        b = np.asarray(Image.open(one(f'eyebrows/eyebrow0{k:02d}/*.png')).convert('RGBA').resize((256, 256), Image.LANCZOS), float); o[(i >> 1) * 256:(i >> 1) * 256 + 256, 512 + (i & 1) * 256:768 + (i & 1) * 256] = b
    for i, k in enumerate((1, 2)):
        b = np.asarray(Image.open(one(f'eyelashes/eyelashes0{k}/*.png')).convert('RGBA').resize((256, 256), Image.LANCZOS), float); o[512:768, i * 256:i * 256 + 256] = b
    save(21, im(o), 92)
def hair():
    for i, n in enumerate(['bob01', 'bob02', 'long01', 'ponytail01', 'short01', 'short02', 'short03', 'short04', 'braid01']):
        a = np.asarray(Image.open(one(f'hair/{n}/*diffuse.png')).convert('RGBA').resize((1024, 1024), Image.LANCZOS), float); al = a[..., 3] / 255; g = lin(a[..., :3]) @ [.3, .6, .1]; on = al > .6
        big = blur(np.repeat((g * al)[..., None], 3, 2) * 255, 40)[..., 0] / 255 / np.maximum(blur(np.repeat(al[..., None], 3, 2) * 255, 40)[..., 0] / 255, .03); base = np.maximum(big * .75 + g[on].mean() * .25, .002); v = np.clip(g / base, .15, 3.2) * .3
        fill = blur(np.repeat((v * al)[..., None], 3, 2) * 255, 6)[..., 0] / np.maximum(blur(np.repeat(al[..., None], 3, 2) * 255, 6)[..., 0], 1); v = np.where(al > .15, v, np.where(al > 0, fill, .3))
        save(22 + i, Image.merge('RGBA', [im(enc(v))] * 3 + [im(al * 255)]), 84)
def strands():
    """Layer 31: four cards of single hairs that thin out towards the tips, and one opaque strip for the scalp."""
    rng = np.random.default_rng(5); S = 2; W, H = 1020 * S, 1024 * S; col = Image.new('L', (W, H), 78); al = Image.new('L', (W, H), 0); dc, da = ImageDraw.Draw(col), ImageDraw.Draw(al); cw = W // 5
    for c in range(5):
        for k in range(1000 if c < 4 else 1500):
            x0 = c * cw + cw * (.5 + (rng.random() - .5) * (.86 if c < 4 else 1.0)); end = H * (1 if c == 4 else min(1, .55 + .45 * rng.random() ** .55)); br = int(np.clip(rng.normal(148, 24), 80, 225)); a, p, q = rng.random() * 9, rng.random() * 6.28, (rng.random() - .5) * (cw * .10 if c < 4 else 8); clump = np.floor(rng.random() * 9); tx = c * cw + cw * (.12 + .76 * (clump + .5) / 9)
            n = 26; pts = []
            for i in range(n + 1):
                t = i / n; y = t * end; x = x0 + np.sin(p + t * 4) * a * t + q * t * t; g = max(0, (y / H - .45) / .55) ** 1.4 * .62 if c < 4 else 0; pts.append((np.clip(x + (tx - x) * g, c * cw + 5, (c + 1) * cw - 5) if c < 4 else x, y))
            w = 2 if rng.random() < .7 else 3; dc.line(pts, fill=br, width=w); da.line(pts, fill=255, width=w)
    da.rectangle([4 * cw, 0, W, H], fill=255); o = Image.merge('RGBA', [col] * 3 + [al]).resize((1024, 1024), Image.LANCZOS); save(31, o, 88)
parts = json.load(open(os.path.join(SRC, 'parts.json')))
if __name__ == '__main__':
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(6) as ex:
        j = [ex.submit(skins), ex.submit(more_skins), ex.submit(shoes), ex.submit(face), ex.submit(hair), ex.submit(strands)] + [ex.submit(cloth, n, i) for n, i in parts.items()]
        for x in j: x.result()
    print('MB', sum(os.path.getsize(f) for f in glob.glob(OUT + '/*.webp')) / 1e6)

# Generates high-craft transparent PNG sprites matching our nebula/planet/asteroid art:
# - Fractured shards sliced directly from asteroid.png (so broken rocks look 100% authentic!)
# - Detailed metallic orbital station core, solar wing panels, and defense laser turret
# - Moon & glowing Iridium/Mass crystal
import math
from PIL import Image, ImageDraw, ImageFilter

AST_PATH = '/home/luca/roche-limit/public/assets/asteroid.png'
OUT_DIR = '/home/luca/roche-limit/public/assets'

def make_asteroid_shards():
    im = Image.open(AST_PATH).convert('RGBA')
    w, h = im.size
    cx, cy = w / 2, h / 2
    n = 6
    for i in range(n):
        a0 = (i / n) * math.tau
        a1 = ((i + 1) / n) * math.tau
        mask = Image.new('L', (w, h), 0)
        d = ImageDraw.Draw(mask)
        pts = [(cx, cy)]
        steps = 8
        for s in range(steps + 1):
            a = a0 + (a1 - a0) * (s / steps)
            r = w * (0.48 if s in (0, steps) else 0.49)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
        d.polygon(pts, fill=255)
        shard = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        shard.paste(im, (0, 0), mask)
        bbox = shard.getbbox()
        if bbox:
            shard = shard.crop(bbox)
        # Center in 192x192
        sw, sh = shard.size
        m = max(sw, sh)
        out = Image.new('RGBA', (m, m), (0, 0, 0, 0))
        out.paste(shard, ((m - sw) // 2, (m - sh) // 2))
        out = out.resize((160, 160), Image.Resampling.LANCZOS)
        out.save(f'{OUT_DIR}/shard_{i}.png', 'PNG')

def make_station_core():
    S = 512
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S // 2
    # Outer armored octagonal ring with titanium bevels
    pts = [(c + math.cos(i * math.pi / 4 + math.pi / 8) * 195, c + math.sin(i * math.pi / 4 + math.pi / 8) * 195) for i in range(8)]
    d.polygon(pts, fill=(44, 54, 72, 255), outline=(140, 175, 215, 255), width=6)
    pts2 = [(c + math.cos(i * math.pi / 4 + math.pi / 8) * 155, c + math.sin(i * math.pi / 4 + math.pi / 8) * 155) for i in range(8)]
    d.polygon(pts2, fill=(28, 36, 48, 255), outline=(85, 115, 150, 255), width=4)
    # 4 radial structural struts
    for i in range(4):
        a = i * math.pi / 2
        x2, y2 = c + math.cos(a) * 185, c + math.sin(a) * 185
        d.line([(c, c), (x2, y2)], fill=(75, 92, 118, 255), width=26)
        d.line([(c, c), (x2, y2)], fill=(140, 220, 255, 200), width=4)
    # Glowing cyan plasma reactor core
    glow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((c - 105, c - 105, c + 105, c + 105), fill=(0, 210, 255, 155))
    glow = glow.filter(ImageFilter.GaussianBlur(24))
    im = Image.alpha_composite(im, glow)
    d = ImageDraw.Draw(im)
    d.ellipse((c - 72, c - 72, c + 72, c + 72), fill=(18, 30, 44, 255), outline=(0, 235, 255, 255), width=6)
    d.ellipse((c - 48, c - 48, c + 48, c + 48), fill=(35, 230, 255, 255))
    d.ellipse((c - 24, c - 24, c + 24, c + 24), fill=(225, 255, 255, 255))
    im.save(f'{OUT_DIR}/station_core.png', 'PNG')

def make_station_wing():
    W, H = 512, 256
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    # Titanium frame truss
    d.rounded_rectangle((14, 26, W - 14, H - 26), radius=14, fill=(45, 56, 74, 255), outline=(145, 180, 220, 255), width=5)
    # Deep blue silicon solar array cells
    for gx in range(28, W - 54, 56):
        for gy in (40, H // 2 + 6):
            d.rectangle((gx, gy, gx + 48, gy + 74), fill=(20, 64, 130, 255), outline=(65, 165, 255, 220), width=2)
            d.line([(gx + 24, gy), (gx + 24, gy + 74)], fill=(45, 120, 210, 140), width=1)
    # Central glowing energy conduit
    d.rectangle((18, H // 2 - 6, W - 18, H // 2 + 6), fill=(68, 225, 255, 255))
    im.save(f'{OUT_DIR}/station_wing.png', 'PNG')

def make_turret():
    S = 256
    im = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S // 2
    d.ellipse((28, 28, S - 28, S - 28), fill=(46, 32, 42, 255), outline=(255, 90, 110, 255), width=5)
    d.rectangle((c - 14, 10, c + 14, c + 10), fill=(72, 78, 92, 255), outline=(220, 230, 245, 255), width=3)
    d.ellipse((c - 34, c - 34, c + 34, c + 34), fill=(255, 55, 85, 255), outline=(255, 210, 220, 255), width=4)
    im.save(f'{OUT_DIR}/turret.png', 'PNG')

if __name__ == '__main__':
    make_asteroid_shards()
    make_station_core()
    make_station_wing()
    make_turret()
    print("All PNG sprites generated!")

import math
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance, ImageChops

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "public", "assets")
OUT = os.path.join(ROOT, "crazygames-store-assets")
os.makedirs(OUT, exist_ok=True)

FONT_PATH = "/usr/share/fonts/opentype/urw-base35/NimbusSans-Bold.otf"
if not os.path.exists(FONT_PATH):
    FONT_PATH = "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf"


def make_glow(size, color, radius):
    g = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    cx = cy = size // 2
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(*color, 210))
    return g.filter(ImageFilter.GaussianBlur(max(6, radius // 2)))


def tint_image(img, rgb):
    r, g, b, a = img.split()
    tinted = Image.merge(
        "RGBA",
        (
            r.point(lambda p: int(p * rgb[0] / 255)),
            g.point(lambda p: int(p * rgb[1] / 255)),
            b.point(lambda p: int(p * rgb[2] / 255)),
            a,
        ),
    )
    return tinted


def draw_title(canvas, w, h, pos_mode):
    font_size = int(min(w, h) * (0.145 if pos_mode == "land" else 0.14))
    font = ImageFont.truetype(FONT_PATH, font_size)

    txt = "ROCHE LIMIT"
    tmp = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    bbox = td.textbbox((0, 0), txt, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]

    if pos_mode == "land":
        tx = int(w * 0.065)
        ty = int(h * 0.11)
    elif pos_mode == "port":
        tx = (w - tw) // 2
        ty = int(h * 0.085)
    else:
        tx = (w - tw) // 2
        ty = int(h * 0.075)

    # Outer cyan glow behind title
    glow_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)
    gd.text((tx, ty), txt, font=font, fill=(56, 189, 248, 220))
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(max(10, font_size // 6)))
    canvas.alpha_composite(glow_layer)

    # Drop shadow
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.text((tx + 4, ty + 6), txt, font=font, fill=(3, 7, 18, 230))
    sh = sh.filter(ImageFilter.GaussianBlur(6))
    canvas.alpha_composite(sh)

    # Gradient mask fill (icy white -> electric cyan -> amber gold)
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    md.text((tx, ty), txt, font=font, fill=255)

    grad = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gx = ImageDraw.Draw(grad)
    for x in range(max(0, tx - 5), min(w, tx + tw + 15)):
        t = max(0.0, min(1.0, (x - tx) / max(1, tw)))
        if t < 0.5:
            u = t * 2
            r = int(248 * (1 - u) + 56 * u)
            g = int(250 * (1 - u) + 189 * u)
            b = int(252 * (1 - u) + 248 * u)
        else:
            u = (t - 0.5) * 2
            r = int(56 * (1 - u) + 250 * u)
            g = int(189 * (1 - u) + 204 * u)
            b = int(248 * (1 - u) + 21 * u)
        gx.line([(x, ty - 10), (x, ty + th + 20)], fill=(r, g, b, 255))

    grad.putalpha(mask)
    canvas.alpha_composite(grad)


def compose_cover(w, h, filename, mode):
    nebula = Image.open(os.path.join(ASSETS, "nebula.jpg")).convert("RGBA")
    planet = Image.open(os.path.join(ASSETS, "planet.png")).convert("RGBA")
    asteroid = Image.open(os.path.join(ASSETS, "asteroid.png")).convert("RGBA")
    shards = [Image.open(os.path.join(ASSETS, f"shard_{i}.png")).convert("RGBA") for i in range(6)]

    # Crop/fit nebula to target cover size
    nw, nh = nebula.size
    scale = max(w / nw, h / nh) * 1.08
    neb_resized = nebula.resize((int(nw * scale), int(nh * scale)), Image.Resampling.LANCZOS)
    cx_n, cy_n = neb_resized.size[0] // 2, neb_resized.size[1] // 2
    bg = neb_resized.crop((cx_n - w // 2, cy_n - h // 2, cx_n - w // 2 + w, cy_n - h // 2 + h))
    bg = ImageEnhance.Brightness(bg).enhance(0.85)

    canvas = bg.copy()

    # Dark vignette overlay to make foreground pop
    vig = Image.new("RGBA", (w, h), (5, 8, 22, 65))
    canvas.alpha_composite(vig)

    # Subtle cosmic star specks + stardust arc
    draw = ImageDraw.Draw(canvas)
    for i in range(55):
        sx = int(((math.sin(i * 12.9898) * 43758.5453) % 1) * w)
        sy = int(((math.sin(i * 78.233) * 43758.5453) % 1) * h)
        r = 1 if i % 3 else 2
        col = (186, 230, 253, 190) if i % 2 else (253, 224, 71, 180)
        draw.ellipse((sx - r, sy - r, sx + r, sy + r), fill=col)

    # Planet placement per format
    if mode == "land":
        p_size = int(h * 0.82)
        px, py = int(w * 0.72), int(h * 0.56)
        ax, ay, a_size = int(w * 0.34), int(h * 0.62), int(h * 0.25)
        small_locs = [(0.16, 0.72, 0.11, True), (0.50, 0.34, 0.10, True), (0.88, 0.22, 0.14, False)]
    elif mode == "port":
        p_size = int(w * 0.78)
        px, py = int(w * 0.54), int(h * 0.48)
        ax, ay, a_size = int(w * 0.30), int(h * 0.77), int(w * 0.27)
        small_locs = [(0.74, 0.78, 0.13, True), (0.18, 0.34, 0.11, True), (0.82, 0.27, 0.12, False)]
    else:
        p_size = int(w * 0.56)
        px, py = int(w * 0.68), int(h * 0.55)
        ax, ay, a_size = int(w * 0.29), int(h * 0.66), int(w * 0.24)
        small_locs = [(0.18, 0.35, 0.10, True), (0.54, 0.29, 0.11, True), (0.76, 0.85, 0.12, False)]

    # Warm orange gravity well behind planet
    pglow = make_glow(int(p_size * 1.9), (249, 115, 22), int(p_size * 0.58))
    canvas.alpha_composite(pglow, (px - pglow.width // 2, py - pglow.height // 2))

    # Draw glowing orbital rings around planet
    ring_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring_layer)
    rr1 = int(p_size * 0.58)
    rr2 = int(p_size * 0.66)
    rd.ellipse((px - rr1, py - rr1, px + rr1, py + rr1), outline=(34, 211, 238, 175), width=max(3, w // 320))
    rd.ellipse((px - rr2, py - rr2, px + rr2, py + rr2), outline=(250, 204, 21, 130), width=max(2, w // 420))
    canvas.alpha_composite(ring_layer)

    p_spr = planet.resize((p_size, p_size), Image.Resampling.LANCZOS)
    canvas.alpha_composite(p_spr, (px - p_size // 2, py - p_size // 2))

    # Plasma trail shooting from bottom-left into player asteroid toward planet
    trail_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    td = ImageDraw.Draw(trail_layer)
    start_tx = ax - int(w * 0.24)
    start_ty = ay + int(h * 0.16)
    steps = 36
    for i in range(steps):
        t = i / (steps - 1)
        x = int(start_tx * (1 - t) + ax * t)
        y = int(start_ty * (1 - t) + ay * t - math.sin(t * math.pi) * (h * 0.04))
        rad = max(3, int(a_size * 0.38 * (0.2 + 0.8 * t)))
        alpha = int(20 + 185 * t)
        td.ellipse((x - rad, y - rad, x + rad, y + rad), fill=(34, 211, 238, alpha))
    trail_layer = trail_layer.filter(ImageFilter.GaussianBlur(max(4, w // 180)))
    canvas.alpha_composite(trail_layer)

    # Small edible / rival asteroids with green/red rings
    for idx, (lx, ly, lscale, edible) in enumerate(small_locs):
        sx, sy = int(w * lx), int(h * ly)
        ss = int(min(w, h) * lscale)
        ast_t = tint_image(asteroid.resize((ss, ss), Image.Resampling.LANCZOS), (253, 186, 116) if edible else (251, 113, 133))
        ring_c = (34, 197, 94, 235) if edible else (244, 63, 94, 240)
        glow_c = (34, 197, 94) if edible else (244, 63, 94)
        sg = make_glow(ss * 2, glow_c, int(ss * 0.52))
        canvas.alpha_composite(sg, (sx - sg.width // 2, sy - sg.height // 2))
        canvas.alpha_composite(ast_t, (sx - ss // 2, sy - ss // 2))
        d2 = ImageDraw.Draw(canvas)
        r_ring = int(ss * 0.56)
        d2.ellipse((sx - r_ring, sy - r_ring, sx + r_ring, sy + r_ring), outline=ring_c, width=max(3, w // 320))

    # Floating bright shards around impact zone
    for k in range(6):
        sh = shards[k]
        ang = k * 1.05
        fx = int((px + ax) * 0.5 + math.cos(ang) * min(w, h) * 0.16)
        fy = int((py + ay) * 0.5 + math.sin(ang) * min(w, h) * 0.14)
        fs = int(min(w, h) * 0.055)
        sh_r = tint_image(sh.resize((fs, fs), Image.Resampling.LANCZOS), (250, 204, 21) if k % 2 else (56, 189, 248))
        canvas.alpha_composite(sh_r, (fx - fs // 2, fy - fs // 2))

    # Hero player asteroid with bright cyan aura
    aglow = make_glow(int(a_size * 2.1), (56, 189, 248), int(a_size * 0.56))
    canvas.alpha_composite(aglow, (ax - aglow.width // 2, ay - aglow.height // 2))
    hero = tint_image(asteroid.resize((a_size, a_size), Image.Resampling.LANCZOS), (147, 217, 255))
    canvas.alpha_composite(hero, (ax - a_size // 2, ay - a_size // 2))
    d3 = ImageDraw.Draw(canvas)
    ar = int(a_size * 0.55)
    d3.ellipse((ax - ar, ay - ar, ax + ar, ay + ar), outline=(56, 189, 248, 255), width=max(4, w // 250))

    # Clean Title ("ROCHE LIMIT" only - matches CrazyGames cover policy!)
    draw_title(canvas, w, h, mode)

    out_path = os.path.join(OUT, filename)
    canvas.convert("RGB").save(out_path, quality=94)
    print(f"Saved {out_path} ({w}x{h})")


if __name__ == "__main__":
    compose_cover(1920, 1080, "cover_landscape_1920x1080.jpg", "land")
    compose_cover(800, 1200, "cover_portrait_800x1200.jpg", "port")
    compose_cover(800, 800, "cover_square_800x800.jpg", "sq")

# Cleanly keys out solid black outer background via border flood-fill + feathered alpha
# so dark shading INSIDE a planet/asteroid/station remains 100% opaque!
import sys
from collections import deque
from PIL import Image

def key_outer_black(src_path: str, dst_path: str, size: int = 512, threshold: int = 24, circular_trim: bool = False):
    im = Image.open(src_path).convert('RGBA')
    w, h = im.size
    px = im.load()

    # Flood fill from all 4 borders where luminance is near black
    visited = bytearray(w * h)
    q = deque()

    def lum(x, y):
        r, g, b, _ = px[x, y]
        return max(r, g, b)

    for x in range(w):
        for y in (0, h - 1):
            if lum(x, y) <= threshold:
                visited[y * w + x] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y * w + x] and lum(x, y) <= threshold:
                visited[y * w + x] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx] and lum(nx, ny) <= threshold:
                    visited[idx] = 1
                    q.append((nx, ny))

    # Feather 2px transition halo for smooth edges
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            adj_zero = (
                px[x + 1, y][3] == 0 or px[x - 1, y][3] == 0 or
                px[x, y + 1][3] == 0 or px[x, y - 1][3] == 0
            )
            if adj_zero:
                l = max(r, g, b)
                if l < threshold * 2.2:
                    na = int(255 * max(0.0, (l - threshold * 0.5) / (threshold * 1.7)))
                    px[x, y] = (r, g, b, min(a, na))

    # Crop tight bounding box and pad evenly into square
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    cw, ch = im.size
    m = max(cw, ch)
    sq = Image.new('RGBA', (m, m), (0, 0, 0, 0))
    sq.paste(im, ((m - cw) // 2, (m - ch) // 2))
    if circular_trim:
        # Extra clean circular trim for planetary spheres
        spx = sq.load()
        half = m / 2.0
        for y in range(m):
            for x in range(m):
                d = ((x - half) ** 2 + (y - half) ** 2) ** 0.5 / half
                if d > 0.99:
                    spx[x, y] = (0, 0, 0, 0)
    sq = sq.resize((size, size), Image.Resampling.LANCZOS)
    sq.save(dst_path, 'PNG')
    print(f"Saved {dst_path} ({size}x{size})")

if __name__ == '__main__':
    circ = len(sys.argv) > 3 and sys.argv[3] == '--circle'
    key_outer_black(sys.argv[1], sys.argv[2], 512, 26, circ)

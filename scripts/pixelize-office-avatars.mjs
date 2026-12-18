import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const agentsDir = path.join(repoRoot, 'frontend', 'public', 'office', 'agents');
const pythonExe = process.platform === 'win32'
  ? path.join(repoRoot, 'ai-agent', '.venv', 'Scripts', 'python.exe')
  : path.join(repoRoot, 'ai-agent', '.venv', 'bin', 'python');

if (!fs.existsSync(pythonExe)) {
  throw new Error(`Python .venv nao encontrado em ${pythonExe}`);
}

const pyScript = `
import json
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

agents_dir = Path(r"""${agentsDir}""")
agent_specs = {
    "coordinator": {"accent": (0, 240, 255, 255), "role": "headset"},
    "security": {"accent": (0, 240, 255, 255), "role": "visor"},
    "supervisor": {"accent": (255, 255, 255, 255), "role": "crest"},
    "customer": {"accent": (0, 240, 255, 255), "role": "glasses"},
    "professor": {"accent": (0, 210, 245, 255), "role": "tie"},
    "personas": {"accent": (0, 240, 255, 255), "role": "cap"},
    "bugger": {"accent": (255, 255, 255, 255), "role": "goggles"},
    "ingest": {"accent": (0, 240, 255, 255), "role": "scanner"},
}

def color_dist(a, b):
    return abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])

def remove_studio_bg(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    corners = [px[0, 0][:3], px[w - 1, 0][:3], px[0, h - 1][:3], px[w - 1, h - 1][:3]]
    bg = tuple(sum(c[i] for c in corners) // 4 for i in range(3))
    visited = [[False] * w for _ in range(h)]
    q = deque()
    for sx, sy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        visited[sy][sx] = True
        q.append((sx, sy))
    while q:
        x, y = q.popleft()
        r, g, b, _ = px[x, y]
        if color_dist((r, g, b), bg) <= 58 and max(r, g, b) < 95:
            px[x, y] = (0, 0, 0, 0)
            for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                    visited[ny][nx] = True
                    q.append((nx, ny))
    return rgba

def avg_region(img: Image.Image, box, fallback):
    crop = img.crop(box).convert("RGBA")
    pixels = [p[:3] for p in crop.getdata() if p[3] > 180 and max(p[:3]) > 28]
    if not pixels:
        return fallback
    n = len(pixels)
    return (
        sum(p[0] for p in pixels) // n,
        sum(p[1] for p in pixels) // n,
        sum(p[2] for p in pixels) // n,
        255,
    )

def shade(rgba, factor):
    r, g, b, a = rgba
    return (
        max(0, min(255, int(r * factor))),
        max(0, min(255, int(g * factor))),
        max(0, min(255, int(b * factor))),
        a,
    )

def add_outline(rgba: Image.Image, outline=(7, 19, 36, 255)) -> Image.Image:
    w, h = rgba.size
    src = rgba.load()
    out = rgba.copy()
    dst = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] == 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] > 128:
                        dst[x, y] = outline
                        break
    return out

def make_pixel_portrait(clean: Image.Image) -> Image.Image:
    bbox = clean.getbbox() or (0, 0, clean.width, clean.height)
    bw = bbox[2] - bbox[0]
    bh = bbox[3] - bbox[1]
    crop = clean.crop((
        max(0, bbox[0] - int(bw * 0.04)),
        max(0, bbox[1] - int(bh * 0.04)),
        min(clean.width, bbox[2] + int(bw * 0.04)),
        min(clean.height, bbox[1] + int(bh * 0.88)),
    ))
    small = crop.resize((30, 30), Image.Resampling.BILINEAR)
    rgb_quant = small.convert("RGB").quantize(colors=20, method=Image.Quantize.MEDIANCUT).convert("RGB")
    qpx = rgb_quant.load()
    spx = small.load()
    canvas = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    cpx = canvas.load()
    for y in range(30):
        for x in range(30):
            if spx[x, y][3] > 110:
                r, g, b = qpx[x, y]
                cpx[x + 1, y + 1] = (r, g, b, 255)
    outlined = add_outline(canvas)
    return outlined.resize((64, 64), Image.Resampling.NEAREST)

def make_head_patch(clean: Image.Image) -> Image.Image:
    w, h = clean.size
    head_crop = clean.crop((int(w * 0.24), int(h * 0.04), int(w * 0.76), int(h * 0.56)))
    small = head_crop.resize((14, 14), Image.Resampling.BILINEAR)
    quant = small.convert("RGB").quantize(colors=14, method=Image.Quantize.MEDIANCUT).convert("RGB")
    qpx = quant.load()
    spx = small.load()
    out = Image.new("RGBA", (14, 14), (0, 0, 0, 0))
    opx = out.load()
    for y in range(14):
        for x in range(14):
            if spx[x, y][3] > 100:
                r, g, b = qpx[x, y]
                opx[x, y] = (r, g, b, 255)
    return out

def draw_sprite_frame(
    head_patch: Image.Image,
    skin,
    outfit,
    outfit_dark,
    accent,
    role: str,
    pose: str,
) -> Image.Image:
    frame = Image.new("RGBA", (32, 40), (0, 0, 0, 0))
    d = ImageDraw.Draw(frame)

    bob = 1 if pose == "WORKING" else 0
    hy = 4 + bob
    # Paste real pixelized Google Flow head (14x14 centered at x=9..23)
    frame.paste(head_patch, (9, hy), head_patch)

    # Role signature accessories
    if role == "headset":
        d.rectangle([7, hy + 5, 8, hy + 9], fill=(255, 255, 255, 255))
        d.rectangle([8, hy + 9, 13, hy + 10], fill=(0, 240, 255, 255))
    elif role == "visor":
        d.rectangle([10, hy + 5, 21, hy + 7], fill=(0, 240, 255, 235))
        d.rectangle([12, hy + 6, 19, hy + 6], fill=(255, 255, 255, 255))
    elif role == "crest":
        d.rectangle([14, hy - 2, 17, hy - 1], fill=(255, 255, 255, 255))
    elif role == "glasses":
        d.rectangle([10, hy + 5, 14, hy + 7], outline=(0, 240, 255, 255))
        d.rectangle([17, hy + 5, 21, hy + 7], outline=(0, 240, 255, 255))
    elif role == "tie":
        d.rectangle([10, hy + 5, 14, hy + 7], outline=(255, 255, 255, 255))
        d.rectangle([17, hy + 5, 21, hy + 7], outline=(255, 255, 255, 255))
    elif role == "cap":
        d.rectangle([9, hy, 23, hy + 2], fill=(0, 240, 255, 255))
    elif role == "goggles":
        d.rectangle([9, hy + 1, 14, hy + 3], fill=(0, 240, 255, 255))
        d.rectangle([17, hy + 1, 22, hy + 3], fill=(0, 240, 255, 255))
    elif role == "scanner":
        d.rectangle([17, hy + 5, 21, hy + 7], outline=(0, 240, 255, 255))
        d.rectangle([18, hy + 6, 20, hy + 6], fill=(255, 255, 255, 255))

    # Torso
    ty = 18 + bob
    d.rectangle([9, ty, 22, ty + 10], fill=outfit)
    d.rectangle([12, ty + 1, 19, ty + 8], fill=outfit_dark)
    d.rectangle([15, ty + 2, 16, ty + 7], fill=accent if role == "tie" else (0, 240, 255, 255))
    if role == "scanner":
        d.rectangle([12, ty + 2, 14, ty + 4], fill=(0, 240, 255, 255))

    # Arms by pose
    if pose == "WALK_A":
        d.rectangle([6, ty, 8, ty + 8], fill=outfit)
        d.rectangle([6, ty + 8, 8, ty + 9], fill=skin)
        d.rectangle([23, ty + 2, 25, ty + 9], fill=outfit)
        d.rectangle([23, ty + 9, 25, ty + 10], fill=skin)
    elif pose == "WALK_B":
        d.rectangle([6, ty + 2, 8, ty + 9], fill=outfit)
        d.rectangle([6, ty + 9, 8, ty + 10], fill=skin)
        d.rectangle([23, ty, 25, ty + 8], fill=outfit)
        d.rectangle([23, ty + 8, 25, ty + 9], fill=skin)
    elif pose == "WORKING":
        d.rectangle([6, ty + 2, 8, ty + 8], fill=outfit)
        d.rectangle([7, ty + 7, 11, ty + 9], fill=skin)
        d.rectangle([23, ty + 2, 25, ty + 8], fill=outfit)
        d.rectangle([20, ty + 7, 24, ty + 9], fill=skin)
    elif pose == "ALERT":
        d.rectangle([6, ty + 1, 8, ty + 8], fill=outfit)
        d.rectangle([6, ty + 8, 8, ty + 9], fill=skin)
        d.rectangle([23, ty - 7, 25, ty + 2], fill=outfit)
        d.rectangle([23, ty - 9, 25, ty - 7], fill=skin)
    else:
        d.rectangle([6, ty + 1, 8, ty + 8], fill=outfit)
        d.rectangle([6, ty + 8, 8, ty + 9], fill=skin)
        d.rectangle([23, ty + 1, 25, ty + 8], fill=outfit)
        d.rectangle([23, ty + 8, 25, ty + 9], fill=skin)

    # Legs & shoes
    ly = 29 + bob
    pants = shade(outfit_dark, 0.72)
    shoes = (232, 244, 255, 255)
    if pose == "WALK_A":
        d.rectangle([10, ly, 13, ly + 6], fill=pants)
        d.rectangle([9, ly + 6, 13, ly + 8], fill=shoes)
        d.rectangle([18, ly + 1, 21, ly + 5], fill=pants)
        d.rectangle([18, ly + 5, 22, ly + 7], fill=shoes)
    elif pose == "WALK_B":
        d.rectangle([10, ly + 1, 13, ly + 5], fill=pants)
        d.rectangle([9, ly + 5, 13, ly + 7], fill=shoes)
        d.rectangle([18, ly, 21, ly + 6], fill=pants)
        d.rectangle([18, ly + 6, 22, ly + 8], fill=shoes)
    else:
        d.rectangle([10, ly, 13, ly + 6], fill=pants)
        d.rectangle([10, ly + 6, 14, ly + 8], fill=shoes)
        d.rectangle([18, ly, 21, ly + 6], fill=pants)
        d.rectangle([17, ly + 6, 21, ly + 8], fill=shoes)

    return add_outline(frame)

generated = []
for agent_id, spec in agent_specs.items():
    src = agents_dir / f"{agent_id}-idle.webp"
    if not src.exists():
        raise FileNotFoundError(f"Asset ausente: {src}")
    with Image.open(src) as raw:
        clean = remove_studio_bg(raw)
        pixel_portrait = make_pixel_portrait(clean)
        pixel_out = agents_dir / f"{agent_id}-pixel.png"
        pixel_portrait.save(pixel_out, format="PNG")

        head_patch = make_head_patch(clean)
        w, h = clean.size
        skin = avg_region(clean, (int(w * 0.42), int(h * 0.25), int(w * 0.58), int(h * 0.40)), (225, 185, 155, 255))
        outfit = avg_region(clean, (int(w * 0.25), int(h * 0.65), int(w * 0.75), int(h * 0.92)), (22, 46, 78, 255))
        # Ensure outfit remains distinct from pure background navy
        outfit = (
            max(24, min(95, outfit[0] + 10)),
            max(48, min(145, outfit[1] + 18)),
            max(82, min(195, outfit[2] + 28)),
            255,
        )
        outfit_dark = shade(outfit, 0.78)
        sheet = Image.new("RGBA", (32 * 5, 40), (0, 0, 0, 0))
        for idx, pose in enumerate(("IDLE", "WALK_A", "WALK_B", "WORKING", "ALERT")):
            frame = draw_sprite_frame(head_patch, skin, outfit, outfit_dark, spec["accent"], spec["role"], pose)
            sheet.paste(frame, (idx * 32, 0), frame)
        sprite_out = agents_dir / f"{agent_id}-sprite.png"
        sheet.save(sprite_out, format="PNG")
        generated.append({"agent": agent_id, "pixel": pixel_out.name, "sprite": sprite_out.name})

print(json.dumps(generated, ensure_ascii=False))
`;

const result = execFileSync(pythonExe, ['-c', pyScript], { encoding: 'utf-8' });
console.log(result.trim());

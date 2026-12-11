# Plain bold "M" mark on solid blue-800 (#1e40af). Run: python3 scripts/make-icons.py
from PIL import Image, ImageDraw, ImageFont
import os
BLUE = (30, 64, 175)
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
os.makedirs('public/icons', exist_ok=True)

def icon(size, scale, path):
    ss = 4  # supersample for smooth edges
    img = Image.new('RGB', (size * ss, size * ss), BLUE)
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, int(size * ss * scale))
    l, t, r, b = d.textbbox((0, 0), 'M', font=font)
    x = (size * ss - (r - l)) / 2 - l
    y = (size * ss - (b - t)) / 2 - t
    d.text((x, y), 'M', font=font, fill='white')
    img.resize((size, size), Image.LANCZOS).save(path, optimize=True)

icon(192, 0.62, 'public/icons/icon-192.png')
icon(512, 0.62, 'public/icons/icon-512.png')
icon(512, 0.46, 'public/icons/icon-512-maskable.png')  # letter inside the 80% safe zone
icon(180, 0.62, 'public/icons/apple-touch-icon.png')
print('ok')

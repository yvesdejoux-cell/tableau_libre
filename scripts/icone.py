"""Dessine l'icône de Tableau Libre (tableau blanc et trait de stylo) : python scripts/icone.py sortie.png
Les icônes de l'application en découlent : npx tauri icon sortie.png"""
import sys
from PIL import Image, ImageDraw

S = 4  # suréchantillonnage, pour des bords lisses
N = 1024 * S


def p(v):
    return int(round(v * S))


def bezier(p0, p1, p2, p3, n=400):
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        yield (
            u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
            u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1],
        )


def stroke(draw, points, width, color):
    r = width / 2
    for x, y in points:
        draw.ellipse([p(x - r), p(y - r), p(x + r), p(y + r)], fill=color)


# Fond : carré arrondi, dégradé bleu
grad = Image.new("RGBA", (N, N))
gd = ImageDraw.Draw(grad)
top, bottom = (59, 130, 246), (29, 78, 216)
for y in range(N):
    k = y / (N - 1)
    gd.line([(0, y), (N, y)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3)) + (255,))
mask = Image.new("L", (N, N), 0)
ImageDraw.Draw(mask).rounded_rectangle([p(48), p(48), p(976), p(976)], radius=p(208), fill=255)
img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
img.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(img)

# Tableau blanc et sa tablette
d.rounded_rectangle([p(168), p(232), p(856), p(700)], radius=p(56), fill=(255, 255, 255, 255))
d.rounded_rectangle([p(296), p(748), p(728), p(792)], radius=p(22), fill=(191, 219, 254, 255))

# Trait de stylo, puis son point final
curve = list(bezier((262, 560), (400, 250), (520, 760), (700, 400)))
stroke(d, curve, 56, (245, 158, 11, 255))
stroke(d, [(760, 330)], 64, (239, 68, 68, 255))

img.resize((1024, 1024), Image.LANCZOS).save(sys.argv[1])

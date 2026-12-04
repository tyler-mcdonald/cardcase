"""Build the README's looping animation from the screenshots in docs/images/readme/."""

from pathlib import Path

from PIL import Image, ImageOps

IMAGES = Path(__file__).resolve().parent.parent / "docs" / "images"
SOURCES = IMAGES / "readme"
OUTPUT = IMAGES / "readme.gif"
FRAMES = [
    "desktop-accounts.png",
    "desktop-transactions.png",
    "mobile-accounts.png",
    "mobile-transactions.png",
]
SIZE = (1024, 680)
BACKDROP = "#eaeef2"
BORDER = "#d0d7de"
PADDING = 24
FRAME_MS = 3000


def fit(path: Path) -> Image.Image:
    """Fill the frame if the ratio matches, else center on the backdrop."""
    shot = Image.open(path).convert("RGB")
    if shot.width * SIZE[1] == shot.height * SIZE[0]:
        return shot.resize(SIZE, Image.Resampling.LANCZOS)
    shot.thumbnail((SIZE[0], SIZE[1] - 2 * PADDING), Image.Resampling.LANCZOS)
    shot = ImageOps.expand(shot, border=1, fill=BORDER)
    frame = Image.new("RGB", SIZE, BACKDROP)
    frame.paste(shot, ((SIZE[0] - shot.width) // 2, (SIZE[1] - shot.height) // 2))
    return frame


def main() -> None:
    """Write the animation, one frame per screenshot."""
    frames = [
        fit(SOURCES / name).quantize(method=Image.Quantize.FASTOCTREE)
        for name in FRAMES
    ]
    frames[0].save(
        OUTPUT,
        save_all=True,
        append_images=frames[1:],
        duration=FRAME_MS,
        loop=0,
        optimize=True,
    )


if __name__ == "__main__":
    main()

"""Pack selected Quaternius Stylized Nature glTF files into compact Web GLBs.

Input is the FREE (Standard) edition of the Stylized Nature MegaKit (CC0 1.0):
https://quaternius.com/packs/stylizednaturemegakit.html

The downloaded pack stores geometry, buffer and textures as separate files and
ships several 2K/4K PNG maps. This script keeps the original meshes and UVs,
copies the binary buffer, resizes textures (512 px by default) and embeds them
as WebP so the project needs only one ordinary glTF 2.0 file per tree.

Only the TwistedTree leaf mask is recoloured: its source RGB is flat autumn red
and is replaced with the forest's cool jade tint while retaining the alpha edge.
All other foliage and bark textures keep their original colours.

Example (run with a Python that has Pillow installed):
  python scripts/pack_quaternius_nature.py --input <extracted>/glTF --output public/models/nature
"""

from __future__ import annotations

import argparse
import io
import json
import struct
from pathlib import Path

from PIL import Image


DEFAULT_NAMES = (
    "TwistedTree_1",
    "TwistedTree_3",
    "TwistedTree_4",
    "CommonTree_3",
    "CommonTree_4",
    "Fern_1",
    "Bush_Common_Flowers",
)

# Leaves_TwistedTree_C.png is a flat RGB colour with the leaf silhouette in alpha.
# Keeping the alpha and replacing only the colour turns the autumn red into a
# moonlit jade that sits with the Hidden Forest palette.
LEAF_TINTS = {
    "Leaves_TwistedTree_C.png": (82, 168, 148),
}


def encode_texture(path: Path, max_size: int, quality: int) -> tuple[bytes, tuple[int, int]]:
    """Resize and encode one texture, preserving the alpha silhouette."""
    with Image.open(path) as source:
        image = source.copy()

    if path.name in LEAF_TINTS:
        rgba = image.convert("RGBA")
        alpha = rgba.getchannel("A")
        tinted = Image.new("RGB", rgba.size, LEAF_TINTS[path.name])
        image = tinted.copy()
        image.putalpha(alpha)

    has_alpha = "A" in image.getbands()
    image = image.convert("RGBA" if has_alpha else "RGB")
    image.thumbnail((max_size, max_size), Image.Resampling.LANCZOS)

    stream = io.BytesIO()
    # Flat colour + alpha masks are tiny and stay razor-clean as lossless WebP.
    lossless = path.name.endswith("_C.png")
    image.save(
        stream,
        format="WEBP",
        quality=quality,
        method=6,
        lossless=lossless,
        alpha_quality=95,
    )
    return stream.getvalue(), image.size


def pack_model(source_dir: Path, output_dir: Path, name: str, max_size: int, quality: int) -> None:
    gltf_path = source_dir / f"{name}.gltf"
    document = json.loads(gltf_path.read_text(encoding="utf-8"))
    if len(document.get("buffers", [])) != 1:
        raise ValueError(f"{name}: expected one binary buffer")

    buffer = document["buffers"][0]
    buffer_path = source_dir / buffer["uri"]
    binary = bytearray(buffer_path.read_bytes())
    if len(binary) != buffer["byteLength"]:
        raise ValueError(f"{name}: buffer length mismatch")
    while len(binary) % 4:
        binary.append(0)

    for image in document.get("images", []):
        src = source_dir / image["uri"]
        encoded, dimensions = encode_texture(src, max_size, quality)
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(encoded)
        view_index = len(document["bufferViews"])
        document["bufferViews"].append(
            {"buffer": 0, "byteOffset": offset, "byteLength": len(encoded)}
        )
        image.pop("uri", None)
        image["mimeType"] = "image/webp"
        image["bufferView"] = view_index
        image["name"] = f"{image.get('name', src.stem)}-{dimensions[0]}"

    while len(binary) % 4:
        binary.append(0)
    document["buffers"] = [{"byteLength": len(binary)}]

    for key in ("extensionsUsed", "extensionsRequired"):
        values = list(document.get(key, []))
        if "EXT_texture_webp" not in values:
            values.append("EXT_texture_webp")
        document[key] = values

    json_bytes = json.dumps(document, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    glb = b"".join(
        (
            struct.pack("<4sII", b"glTF", 2, total),
            struct.pack("<II", len(json_bytes), 0x4E4F534A),
            json_bytes,
            struct.pack("<II", len(binary), 0x004E4942),
            bytes(binary),
        )
    )
    output_path = output_dir / f"{name}.glb"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_bytes(glb)

    tris = 0
    for mesh in document.get("meshes", []):
        for primitive in mesh.get("primitives", []):
            index_accessor = primitive.get("indices")
            if index_accessor is not None:
                tris += document["accessors"][index_accessor]["count"] // 3
            else:
                pos = primitive["attributes"]["POSITION"]
                tris += document["accessors"][pos]["count"] // 3
    print(
        f"{name:<26} tris={tris:>6,}  images={len(document.get('images', [])):>2}  "
        f"glb={len(glb) / 1024:>7.1f} KiB"
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path, help="extracted Standard pack glTF folder")
    parser.add_argument("--output", required=True, type=Path, help="destination for compact GLBs")
    parser.add_argument("--names", default=",".join(DEFAULT_NAMES), help="comma-separated source model names")
    parser.add_argument("--max-texture", type=int, default=512)
    parser.add_argument("--quality", type=int, default=82)
    args = parser.parse_args()

    names = [name.strip() for name in args.names.split(",") if name.strip()]
    for name in names:
        pack_model(args.input, args.output, name, args.max_texture, args.quality)


if __name__ == "__main__":
    main()

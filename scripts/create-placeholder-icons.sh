#!/bin/bash
# Create simple placeholder icons using ImageMagick or base64 fallback

ICONS_DIR="assets/icons"
mkdir -p "$ICONS_DIR"

# Check if ImageMagick is available
if command -v convert &> /dev/null; then
    for size in 16 32 48 128; do
        convert -size ${size}x${size} xc:'#1a1a2e' \
            -fill '#c9a87c' -draw "circle $((size/2)),$((size/2)) $((size/2)),$((size*15/100))" \
            "$ICONS_DIR/icon${size}.png"
        echo "Created icon${size}.png"
    done
else
    echo "ImageMagick not found. Creating minimal placeholder PNGs..."
    # Create minimal valid PNG files using Python
    python3 << 'PYTHON'
import struct
import zlib
import os

def create_png(width, height, color_rgb, filename):
    def png_chunk(chunk_type, data):
        chunk_len = struct.pack('>I', len(data))
        chunk_crc = struct.pack('>I', zlib.crc32(chunk_type + data) & 0xffffffff)
        return chunk_len + chunk_type + data + chunk_crc

    # PNG signature
    signature = b'\x89PNG\r\n\x1a\n'

    # IHDR chunk
    ihdr_data = struct.pack('>IIBBBBB', width, height, 8, 2, 0, 0, 0)
    ihdr = png_chunk(b'IHDR', ihdr_data)

    # IDAT chunk (image data)
    raw_data = b''
    for y in range(height):
        raw_data += b'\x00'  # filter byte
        for x in range(width):
            raw_data += bytes(color_rgb)

    compressed = zlib.compress(raw_data)
    idat = png_chunk(b'IDAT', compressed)

    # IEND chunk
    iend = png_chunk(b'IEND', b'')

    # Write PNG
    with open(filename, 'wb') as f:
        f.write(signature + ihdr + idat + iend)

# Dark blue with golden tint
color = (26, 26, 46)  # #1a1a2e base
accent = (201, 168, 124)  # #c9a87c accent

icons_dir = 'assets/icons'
os.makedirs(icons_dir, exist_ok=True)

for size in [16, 32, 48, 128]:
    filename = f'{icons_dir}/icon{size}.png'
    # Create a simple solid color icon (accent color for visibility)
    create_png(size, size, accent, filename)
    print(f'Created {filename}')

print('Done!')
PYTHON
fi

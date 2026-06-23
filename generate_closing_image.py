#!/usr/bin/env python3
"""
Generate a closing image for 装明白 Xiaohongshu post
Design: Warm Construction - gratitude and community
"""

from PIL import Image, ImageDraw, ImageFont
import os

# Canvas size
WIDTH = 1080
HEIGHT = 1080

# Color palette
CREAM = (250, 249, 246)  # Background
TERRACOTTA = (224, 122, 95)  # Primary accent
CHARCOAL = (45, 49, 66)  # Text
ORANGE = (244, 162, 97)  # Secondary accent
LIGHT_GREY = (180, 180, 175)  # Subtle elements

def create_closing_image():
    # Create canvas
    img = Image.new('RGB', (WIDTH, HEIGHT), CREAM)
    draw = ImageDraw.Draw(img)

    # Load fonts - use system fonts as fallback
    try:
        font_large = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 72)
        font_medium = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 36)
        font_small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 28)
    except:
        font_large = ImageFont.load_default()
        font_medium = ImageFont.load_default()
        font_small = ImageFont.load_default()

    # Draw subtle geometric background elements
    # Large circle - top right (very light)
    draw.ellipse([700, -100, 1000, 200], fill=(244, 162, 97, 40))

    # Small circle - bottom left
    draw.ellipse([50, 850, 200, 1000], fill=(224, 122, 95, 30))

    # Horizontal line - subtle
    draw.line([150, 500, 930, 500], fill=LIGHT_GREY, width=1)

    # Draw house icon (simplified, architectural)
    center_x = WIDTH // 2
    icon_y = 280

    # House base - rectangle
    house_color = TERRACOTTA
    # Main body
    draw.rectangle([center_x - 80, icon_y + 40, center_x + 80, icon_y + 140], fill=house_color)

    # Roof - triangle using polygon
    roof_points = [
        (center_x - 110, icon_y + 50),
        (center_x, icon_y - 30),
        (center_x + 110, icon_y + 50)
    ]
    draw.polygon(roof_points, fill=CHARCOAL)

    # Door
    draw.rectangle([center_x - 20, icon_y + 70, center_x + 20, icon_y + 140], fill=CREAM)

    # Window - small square
    draw.rectangle([center_x + 40, icon_y + 60, center_x + 60, icon_y + 80], fill=CREAM)

    # Checkmark overlay - representing "done/checked"
    check_x = center_x + 90
    check_y = icon_y + 30
    check_size = 40
    # Circle background
    draw.ellipse([check_x - check_size, check_y - check_size,
                  check_x + check_size, check_y + check_size], fill=CHARCOAL)
    # Checkmark
    draw.line([check_x - 15, check_y, check_x - 5, check_y + 15], fill=CREAM, width=5)
    draw.line([check_x - 5, check_y + 15, check_x + 20, check_y - 15], fill=CREAM, width=5)

    # Main text - "谢谢你们"
    main_text = "谢谢你们"
    # Get text bounding box for centering
    bbox = draw.textbbox((0, 0), main_text, font=font_large)
    text_width = bbox[2] - bbox[0]
    text_x = (WIDTH - text_width) // 2
    draw.text((text_x, 500), main_text, fill=CHARCOAL, font=font_large)

    # Subtitle - "你们是我的精神股东"
    subtitle = "你们是我的精神股东"
    bbox2 = draw.textbbox((0, 0), subtitle, font=font_medium)
    sub_width = bbox2[2] - bbox2[0]
    sub_x = (WIDTH - sub_width) // 2
    draw.text((sub_x, 620), subtitle, fill=TERRACOTTA, font=font_medium)

    # Decorative dots - representing community/connection
    dot_y = 750
    dot_spacing = 30
    dot_start_x = center_x - dot_spacing * 2
    for i in range(5):
        x = dot_start_x + i * dot_spacing
        size = 6 if i != 2 else 8
        color = TERRACOTTA if i == 2 else LIGHT_GREY
        draw.ellipse([x - size, dot_y - size, x + size, dot_y + size], fill=color)

    # Bottom text - mini app name
    app_text = "装明白"
    bbox3 = draw.textbbox((0, 0), app_text, font=font_small)
    app_width = bbox3[2] - bbox3[0]
    app_x = (WIDTH - app_width) // 2
    draw.text((app_x, 850), app_text, fill=CHARCOAL, font=font_small)

    # Tagline
    tagline = "让装修不再糊涂"
    bbox4 = draw.textbbox((0, 0), tagline, font=font_small)
    tag_width = bbox4[2] - bbox4[0]
    tag_x = (WIDTH - tag_width) // 2
    draw.text((tag_x, 900), tagline, fill=LIGHT_GREY, font=font_small)

    # Save
    output_path = "/workspace/小红书文案-图4-收尾图.png"
    img.save(output_path, "PNG", quality=95)
    print(f"Image saved to: {output_path}")
    return output_path

if __name__ == "__main__":
    create_closing_image()

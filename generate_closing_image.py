#!/usr/bin/env python3
"""
Generate a closing image for 装明白 Xiaohongshu post
Using app icon + text "你们就是我的精神股东"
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

    # Load fonts
    try:
        font_large = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 56)
        font_medium = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 36)
    except:
        font_large = ImageFont.load_default()
        font_medium = ImageFont.load_default()

    # Load and paste app icon
    app_icon_path = "/workspace/装明白-小程序头像.png"
    if os.path.exists(app_icon_path):
        icon = Image.open(app_icon_path).convert('RGBA')
        # Resize icon to appropriate size (200x200)
        icon = icon.resize((200, 200), Image.Resampling.LANCZOS)
        
        # Paste icon at center top
        icon_x = (WIDTH - 200) // 2
        icon_y = 280
        img.paste(icon, (icon_x, icon_y), icon)
    else:
        print(f"App icon not found at {app_icon_path}")
        # Draw a placeholder circle
        draw.ellipse([(WIDTH-200)//2, 280, (WIDTH+200)//2, 480], fill=TERRACOTTA)

    # Draw subtle geometric background elements
    # Large circle - top right (very light)
    draw.ellipse([750, -50, 1050, 250], fill=(244, 162, 97, 25))
    # Small circle - bottom left
    draw.ellipse([30, 830, 180, 980], fill=(224, 122, 95, 20))

    # Subtle horizontal lines
    draw.line([120, 560, 960, 560], fill=LIGHT_GREY, width=1)

    # Main text - "你们就是我的精神股东"
    main_text = "你们就是我的精神股东"
    bbox = draw.textbbox((0, 0), main_text, font=font_large)
    text_width = bbox[2] - bbox[0]
    text_x = (WIDTH - text_width) // 2
    draw.text((text_x, 560), main_text, fill=CHARCOAL, font=font_large)

    # Decorative dots - representing community/connection
    dot_y = 700
    dot_spacing = 25
    dot_start_x = (WIDTH - dot_spacing * 4) // 2
    for i in range(5):
        x = dot_start_x + i * dot_spacing
        size = 5 if i != 2 else 7
        color = TERRACOTTA if i == 2 else LIGHT_GREY
        draw.ellipse([x - size, dot_y - size, x + size, dot_y + size], fill=color)

    # Bottom text - mini app name
    app_text = "装明白"
    bbox3 = draw.textbbox((0, 0), app_text, font=font_medium)
    app_width = bbox3[2] - bbox3[0]
    app_x = (WIDTH - app_width) // 2
    draw.text((app_x, 820), app_text, fill=CHARCOAL, font=font_medium)

    # Tagline
    tagline = "让装修不再糊涂"
    bbox4 = draw.textbbox((0, 0), tagline, font=font_medium)
    tag_width = bbox4[2] - bbox4[0]
    tag_x = (WIDTH - tag_width) // 2
    draw.text((tag_x, 880), tagline, fill=LIGHT_GREY, font=font_medium)

    # Save
    output_path = "/workspace/小红书文案-图4-收尾图.png"
    img.save(output_path, "PNG", quality=95)
    print(f"Image saved to: {output_path}")
    return output_path

if __name__ == "__main__":
    create_closing_image()

# 🎀 Pink Closet

A minimal, private digital wardrobe with a soft look.
No accounts, no profiles, no social feed. Just your clothes and your outfits.

**[✨ Try the live demo](https://enotikra.github.io/Lookbook/)**

|                               Closet                               |                                Outfit maker                                |                               Outfits                               |
| :----------------------------------------------------------------: | :------------------------------------------------------------------------: | :-----------------------------------------------------------------: |
| <img src="screenshots/closet.png" width="250" alt="Closet screen"> | <img src="screenshots/create.png" width="250" alt="Outfit collage editor"> | <img src="screenshots/outfits.png" width="250" alt="Saved outfits"> |

## Why I made it

I tried several wardrobe apps, but none matched what I needed or how I wanted it to look.
Many focused on profiles and sharing. I wanted a calm, personal space instead.

## Features

- **Closet:** add clothes with a photo and a shop link, and browse them by category
- **Background removal:** a simple cut-out for photos with a plain, light background
- **Outfit maker:** Pinterest-style collages where you move, resize, rotate and layer items
- **Outfit folders:** group outfits by season, occasion or mood
- **Wishlist:** save things you want with a price, then move them to your closet
- **Backup and restore:** export everything to a single `.json` file

## How to use

1. Open the live demo.
2. Tap **Try with example items**, or add your own with **+ Add item**.
3. Go to **Create**, tap items to place them, and save your outfit.

Tip: use your browser's **Add to Home screen** to open it like an app.

## Privacy and your data

Everything is stored **only in your browser** (IndexedDB). Your photos are never uploaded.

This also means that:

- data does not sync between devices or browsers;
- clearing site data deletes your closet, so download a backup from the **☰** menu regularly.

## Tech

- HTML, CSS and vanilla JavaScript, with no frameworks or build step
- IndexedDB for local storage
- Canvas API for photo resizing and background removal
- Pointer Events for mouse and touch gestures
- Hosted on GitHub Pages

## Run locally

```bash
git clone https://github.com/enotikra/Lookbook.git
```

Then open `index.html` in your browser.

## Project structure

```
pink-closet/
├── index.html    # page layout
├── style.css     # theme and styles
├── app.js        # storage, screens and outfit editor
├── stars.js      # floating button decorations
└── screenshots/  # images for this README
```

## Ideas for later

- Backup reminder
- Better background removal
- Save an outfit as an image
- Offline support

---

Built with the help of AI tools. (Claude AI)

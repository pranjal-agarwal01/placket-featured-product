# Placket: featured product section

A responsive "Featured Product" section for a made-up shirtmaker, built with plain HTML, CSS and vanilla JavaScript. No frameworks, no libraries, no build step.

**Live demo:** https://placket-featured-product.onrender.com

## Run it

There is nothing to install.

- **Quickest:** open `index.html` in a browser.
- **Closer to production:** serve the folder and open the address it prints.

  ```bash
  python -m http.server 5173
  ```

  Then visit `http://localhost:5173`.

## What it does

| Requirement | Where to look |
| --- | --- |
| Product image, title, price, short description | `index.html`, the `<section data-product>` block |
| Colour selector swaps the product image | Pick Sky, White or Rose. Both gallery photos change. |
| Size selector shows in stock / out of stock | The size tape. Sold-out sizes are hatched and struck through, and they change with the colour. Picking a size updates the stock message, the button, and which colours are available in that size. |
| Add to cart updates a counter in the header | The header is sticky, so the counter is always in view. The count comes from real cart state. |
| "You may also like" row, scrollable on mobile | Four cards. Swipe on touch, or use the arrow buttons. |

A few things beyond the brief:

- **Stock is real state.** Each variant has a quantity. Adding to the cart uses it up, so "Only 2 left" becomes "Sold out" after two adds, and removing from the cart gives it back.
- **A cart drawer.** Click the cart to change quantities or remove items.
- **The cart survives a reload** (`localStorage`), and the chosen colour and size live in the URL (`?colour=rose&size=16`), like Shopify's `?variant=`.
- **Keyboard and screen reader support.** The pickers are real radio buttons, so arrow keys work. Stock changes and cart updates are announced.

## Files

```
index.html          Markup, plus the product data as a JSON block
css/styles.css      All styles, mobile first, in 12 numbered sections
js/cart.js          Cart state, header counter, cart drawer
js/product.js       Colour and size picker, gallery, add to cart
js/carousel.js      "You may also like" arrows and progress line
js/menu.js          Mobile menu toggle
assets/images/      WebP photos at two sizes each
tools/build_images.py   The script that prepared the photos (not needed to run the site)
```

## How the code is organised

**One source of truth, then redraw.** `product.js` keeps the selection in a single `state` object (`colour`, `size`, `image`). Every change, whether a click or a cart update, sets state and calls `render()`, which redraws the gallery, the options, the stock message and the button from that state. Nothing reads its state back out of the DOM, so the pieces cannot drift apart.

**The cart is a small store.** `cart.js` owns the cart lines and exposes `add`, `setQuantity`, `quantityOf` and `subscribe`. The header counter, the drawer and the product section all subscribe to it. That is why adding a shirt updates the counter, the drawer and the remaining stock in one go.

**Product data is printed into the page as JSON**, the way a Shopify section does with `{{ product | json }}`. The HTML carries the content, so the page reads correctly before any script runs, and the script reads the JSON for stock and image file names. Moving this to Liquid would mean replacing the hard-coded markup and JSON with Liquid output, and leaving the JavaScript alone.

## Decisions

- **Semantic HTML first.** The colour and size pickers are `<fieldset>`s of radio inputs inside a `<form>`, and "Add to cart" is its submit button. Keyboard support, grouping and form behaviour come from the browser rather than from extra script. The cart drawer is a native `<dialog>`, which handles the focus trap, the Esc key and returning focus. The details panels are native `<details>`.
- **Sold-out sizes stay selectable.** Greying them out would hide information. Selecting one tells you it is sold out in that colour and shows which colours do have it.
- **The size picker is a tailor's tape.** Dress shirts are sold by collar size in half inches, so each cell is half an inch with a long mark at the measurement and short marks at the eighths. It is the one decorative idea on the page. Everything else is kept quiet.
- **Photos swap with a cross-fade.** The new photo is loaded and decoded first, then a copy of the old one fades out over it, so the frame never flashes empty. The other colourways are preloaded after page load.
- **Responsive images.** Every photo has `width`, `height`, `srcset` and `sizes`, so the browser reserves the space (no layout shift) and downloads the smaller file on phones. Below-the-fold images are lazy loaded.
- **The carousel is a native scroller.** CSS scroll-snap handles swiping. JavaScript adds the arrows, disables them at each end, draws the progress line, and hides all of it when the cards already fit (on desktop).
- **CSS without a framework.** Custom properties for colour, type and spacing tokens, class names in a BEM style, mobile-first media queries at 600, 768 and 1024px, and fluid type with `clamp()`. The only inline styles are two custom properties that the carousel script sets for the progress line.
- **Motion is optional.** Everything respects `prefers-reduced-motion`.
- **No ES modules.** Scripts are plain deferred files that share one `window.Placket` object, so the page also works when opened straight from disk.

## Browser support

Uses features that are available in current Chrome, Edge, Firefox and Safari: CSS grid, custom properties, `clamp()`, `aspect-ratio`, scroll-snap, `<dialog>`, `ResizeObserver`, and WebP. Two newer features degrade safely where missing: `:has()` (used only to lock page scroll behind the drawer) and `scrollbar-gutter`.

Checked in Chrome at 320, 390, 768, 1280 and 1440px wide, by mouse and by keyboard.

## Photos

All photos are by [Nimble Made on Unsplash](https://unsplash.com/@nimblemade), used under the Unsplash licence.

Stock libraries rarely have one shirt photographed the same way in every colour, so the White and Rose colourways were made from the Sky photo: `tools/build_images.py` recolours only the shirt, leaving the wall, rail and hanger untouched. Each colour is its own image file, and the swap in the browser is a real change of `src`, not a CSS filter. The fabric close-ups are separate, unedited photos. The maker's name on the neck label was retouched out because the store in this demo is fictional.

## What I would improve with more time

- **Test on real devices** and in Safari with VoiceOver, not only in desktop browsers.
- **Port it to a Shopify section**: Liquid for the markup, section settings in the schema for the product and the related collection, and the Ajax Cart API (`/cart/add.js`) in place of `localStorage`.
- **Swipe between gallery photos** on touch screens, and add zoom.
- **Self-host the font** to remove the request to Google Fonts and avoid any flash of fallback text.
- **Automated tests**: unit tests for the cart store and stock rules, and a Playwright run across Chrome, Firefox and WebKit.
- **AVIF with a WebP fallback** through `<picture>` to cut image weight further.
- **A size guide** that converts collar inches to centimetres and suggests a size.

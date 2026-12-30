/*
 * Featured product
 * ----------------
 * Reads the product JSON printed in the page, keeps the current selection in
 * one `state` object and redraws the section from it:
 *
 *   colour  -> swaps the gallery photos, updates which collar sizes are in stock
 *   size    -> updates the stock message and which colours are available
 *   submit  -> adds the chosen variant to the cart (see cart.js)
 *
 * The selection is mirrored in the URL (?colour=rose&size=16), the same idea
 * as Shopify's ?variant= parameter, so it survives a reload and can be shared.
 */
(function () {
  'use strict';

  const root = document.querySelector('[data-product]');
  if (!root) return;

  const { cart, announce, formatMoney } = window.Placket;
  const product = JSON.parse(root.querySelector('[data-product-json]').textContent);
  const LOW_STOCK = 3;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const form = root.querySelector('[data-product-form]');
  const stage = root.querySelector('[data-gallery-stage]');
  const mainImage = root.querySelector('[data-gallery-image]');
  const thumbs = [...root.querySelectorAll('[data-gallery-thumb]')];
  const colourInputs = [...form.elements.colour];
  const sizeInputs = [...form.elements.size];
  const colourValue = root.querySelector('[data-colour-value]');
  const sizeValue = root.querySelector('[data-size-value]');
  const stockStatus = root.querySelector('[data-stock-status]');
  const addButton = root.querySelector('[data-add-to-cart]');
  const addLabel = root.querySelector('[data-add-label]');

  const state = {
    colour: form.elements.colour.value, // the radio that is checked in the HTML
    size: form.elements.size.value || null,
    image: 0,
    needsSize: false, // true after "Add to cart" was pressed without a size
  };

  /* Data helpers
     ---------------------------------------------------------------------- */

  const colourById = (id) => product.colours.find((colour) => colour.id === id);
  const sizeById = (id) => product.sizes.find((size) => size.id === id);
  const variantId = (colour, size) => `${product.id}:${colour}:${size}`;

  /** Units still available to buy: stock minus what is already in the cart. */
  function stockLeft(colour, size) {
    return product.stock[colour][size] - cart.quantityOf(variantId(colour, size));
  }

  function imageSources(file) {
    const base = product.imagePath + file;
    return {
      src: `${base}-800.webp`,
      srcset: `${base}-800.webp 800w, ${base}-1600.webp 1600w`,
    };
  }

  /* URL
     ---------------------------------------------------------------------- */

  function readSelectionFromUrl() {
    const params = new URLSearchParams(window.location.search);
    if (colourById(params.get('colour'))) state.colour = params.get('colour');
    if (sizeById(params.get('size'))) state.size = params.get('size');

    // Setting .value on a radio group checks the matching radio
    form.elements.colour.value = state.colour;
    if (state.size) form.elements.size.value = state.size;
  }

  function writeSelectionToUrl() {
    const params = new URLSearchParams(window.location.search);
    params.set('colour', state.colour);
    if (state.size) params.set('size', state.size);
    try {
      window.history.replaceState(null, '', `?${params}${window.location.hash}`);
    } catch (error) {
      /* some browsers refuse this on file:// pages; the picker works without it */
    }
  }

  /* Gallery
     ---------------------------------------------------------------------- */

  let shownImage = `${state.colour}/${state.image}`;
  let swapRequest = 0;

  function renderGallery() {
    const colour = colourById(state.colour);

    thumbs.forEach((thumb, index) => {
      thumb.querySelector('img').src = imageSources(colour.images[index].file).src;
      if (index === state.image) thumb.setAttribute('aria-current', 'true');
      else thumb.removeAttribute('aria-current');
    });

    const wanted = `${state.colour}/${state.image}`;
    if (wanted === shownImage) return;
    shownImage = wanted;
    swapMainImage(colour.images[state.image]);
  }

  /** Loads the new photo first, then cross-fades to it so the stage never flashes empty. */
  function swapMainImage(image) {
    const request = ++swapRequest;
    const sources = imageSources(image.file);

    const loader = new Image();
    loader.sizes = mainImage.sizes;
    loader.srcset = sources.srcset;
    loader.src = sources.src;

    const show = () => {
      if (request !== swapRequest) return; // a newer selection has replaced this one

      if (!reducedMotion.matches) {
        const ghost = mainImage.cloneNode();
        ghost.classList.add('gallery__ghost');
        ghost.removeAttribute('data-gallery-image');
        ghost.alt = '';
        stage.append(ghost);
        // wait one frame so the browser paints the ghost before it starts fading
        requestAnimationFrame(() => requestAnimationFrame(() => ghost.classList.add('is-leaving')));
        ghost.addEventListener('transitionend', () => ghost.remove(), { once: true });
        window.setTimeout(() => ghost.remove(), 700); // safety net if the transition never runs
      }

      mainImage.srcset = sources.srcset;
      mainImage.src = sources.src;
      mainImage.alt = image.alt;
    };

    if (loader.decode) loader.decode().then(show, show);
    else loader.onload = loader.onerror = show;
  }

  /** Warm the cache for the other colourways so the first swap is instant. */
  function preloadColourways() {
    product.colours.forEach((colour) => {
      const loader = new Image();
      loader.sizes = mainImage.sizes;
      loader.srcset = imageSources(colour.images[0].file).srcset;
    });
  }

  /* Options
     ---------------------------------------------------------------------- */

  function renderOptions() {
    const colour = colourById(state.colour);
    const size = state.size && sizeById(state.size);

    colourValue.textContent = colour.name;
    sizeValue.textContent = size ? `${size.label} in (${size.cm} cm)` : 'in inches';

    // Sizes: mark what is sold out or running low in the selected colour
    sizeInputs.forEach((input) => {
      const left = stockLeft(state.colour, input.value);
      const cell = input.closest('.tape__cell');
      cell.dataset.stock = left <= 0 ? 'out' : left <= LOW_STOCK ? 'low' : 'in';
      cell.querySelector('[data-size-note]').textContent =
        left <= 0 ? ' inches, sold out' : left <= LOW_STOCK ? ` inches, only ${left} left` : ' inches';
    });

    // Colours: once a size is chosen, mark the colours that are sold out in it
    colourInputs.forEach((input) => {
      const soldOut = Boolean(size) && stockLeft(input.value, state.size) <= 0;
      const swatch = input.closest('.swatch');
      swatch.toggleAttribute('data-unavailable', soldOut);
      swatch.querySelector('[data-colour-note]').textContent = soldOut ? `, sold out in collar ${size.label}` : '';
    });
  }

  function renderStock() {
    const colour = colourById(state.colour);
    let message;
    let status;

    if (!state.size) {
      const available = product.sizes.filter((size) => stockLeft(state.colour, size.id) > 0).length;
      status = state.needsSize ? 'error' : 'idle';
      message = state.needsSize
        ? 'Pick a collar size first.'
        : `${available} of ${product.sizes.length} collar sizes in stock in ${colour.name}.`;
    } else {
      const size = sizeById(state.size);
      const left = stockLeft(state.colour, state.size);
      const inCart = cart.quantityOf(variantId(state.colour, state.size));

      if (left <= 0 && inCart > 0) {
        status = 'out';
        message =
          inCart === 1
            ? `The last ${colour.name} in ${size.label} is in your cart.`
            : `The last ${inCart} of ${colour.name} in ${size.label} are in your cart.`;
      } else if (left <= 0) {
        status = 'out';
        message = `Sold out in ${colour.name}, collar ${size.label}. Try another size or colour.`;
      } else if (left <= LOW_STOCK) {
        status = 'low';
        message = `Only ${left} left in ${colour.name}, collar ${size.label}.`;
      } else {
        status = 'in';
        message = 'In stock. Dispatched within 24 hours.';
      }
    }

    stockStatus.dataset.state = status;
    if (stockStatus.textContent !== message) stockStatus.textContent = message;
  }

  let addedTimer;

  function renderButton() {
    const soldOut = Boolean(state.size) && stockLeft(state.colour, state.size) <= 0;
    const justAdded = addButton.classList.contains('is-added');

    addButton.disabled = soldOut && !justAdded;
    addLabel.textContent = justAdded ? 'Added to cart' : soldOut ? 'Sold out' : 'Add to cart';
  }

  function render() {
    renderGallery();
    renderOptions();
    renderStock();
    renderButton();
  }

  /* Events
     ---------------------------------------------------------------------- */

  form.addEventListener('change', (event) => {
    if (event.target.name === 'colour') state.colour = event.target.value;
    if (event.target.name === 'size') {
      state.size = event.target.value;
      state.needsSize = false;
    }
    writeSelectionToUrl();
    render();
  });

  thumbs.forEach((thumb, index) => {
    thumb.addEventListener('click', () => {
      state.image = index;
      renderGallery();
    });
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();

    if (!state.size) {
      state.needsSize = true;
      renderStock();
      sizeInputs[0].focus();
      return;
    }

    const colour = colourById(state.colour);
    const size = sizeById(state.size);
    const added = cart.add({
      id: variantId(state.colour, state.size),
      title: product.title,
      variant: `${colour.name}, collar ${size.label}`,
      price: product.price,
      image: imageSources(colour.images[0].file).src,
      max: product.stock[state.colour][state.size],
    });
    if (!added) return;

    announce(`Added ${product.title}, ${colour.name}, collar ${size.label}. ${cart.count()} in your cart.`);

    // Confirm on the button itself for a moment, then return to normal
    addButton.classList.add('is-added');
    renderButton();
    window.clearTimeout(addedTimer);
    addedTimer = window.setTimeout(() => {
      addButton.classList.remove('is-added');
      renderButton();
    }, 1600);
  });

  root.querySelector('[data-price]').textContent = formatMoney(product.price);
  readSelectionFromUrl();

  // Stock depends on what is in the cart, so redraw when the cart changes
  cart.subscribe(render);

  if (document.readyState === 'complete') preloadColourways();
  else window.addEventListener('load', preloadColourways, { once: true });
})();

/*
 * Cart
 * ----
 * 1. A small store that owns the cart state (the single source of truth).
 * 2. The header counter, which re-renders whenever the store changes.
 * 3. The cart drawer (a native <dialog>), which does the same.
 *
 * Other scripts talk to it through window.Placket.cart and never touch the
 * cart markup directly.
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'placket-cart-v1';

  const money = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  });

  /* 1. Store
     ---------------------------------------------------------------------- */

  // Each line: { id, title, variant, price, image, max, quantity }
  let lines = load();
  const listeners = new Set();

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      return Array.isArray(saved) ? saved.filter((line) => line && line.id && line.quantity > 0) : [];
    } catch (error) {
      return []; // storage blocked or corrupted: start with an empty cart
    }
  }

  function commit() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch (error) {
      /* private mode: the cart still works for this page view */
    }
    listeners.forEach((listener) => listener(cart));
  }

  const cart = {
    lines() {
      return lines;
    },

    count() {
      return lines.reduce((total, line) => total + line.quantity, 0);
    },

    subtotal() {
      return lines.reduce((total, line) => total + line.price * line.quantity, 0);
    },

    quantityOf(id) {
      const line = lines.find((item) => item.id === id);
      return line ? line.quantity : 0;
    },

    /** Adds one unit. Returns false when every unit in stock is already in the cart. */
    add(item) {
      const line = lines.find((existing) => existing.id === item.id);
      if (line && line.quantity >= line.max) return false;

      if (line) {
        line.quantity += 1;
      } else {
        lines.push({ ...item, quantity: 1 });
      }
      commit();
      return true;
    },

    setQuantity(id, quantity) {
      const line = lines.find((item) => item.id === id);
      if (!line) return;

      if (quantity <= 0) {
        lines = lines.filter((item) => item.id !== id);
      } else {
        line.quantity = Math.min(quantity, line.max);
      }
      commit();
    },

    /** Calls the listener now and again after every change. */
    subscribe(listener) {
      listeners.add(listener);
      listener(cart);
    },
  };

  /* Screen reader announcements go through one polite live region */
  const announcer = document.querySelector('[data-announcer]');

  function announce(message) {
    if (!announcer) return;
    announcer.textContent = '';
    window.setTimeout(() => {
      announcer.textContent = message;
    }, 50);
  }

  function itemsText(count) {
    return count === 1 ? '1 item' : `${count} items`;
  }

  window.Placket = { cart, announce, formatMoney: (amount) => money.format(amount) };

  /* 2. Header counter
     ---------------------------------------------------------------------- */

  const openButton = document.querySelector('[data-cart-open]');
  const countBadge = document.querySelector('[data-cart-count]');
  const countText = document.querySelector('[data-cart-count-text]');
  let lastCount = cart.count();

  function renderCount() {
    const count = cart.count();
    countBadge.textContent = count;
    countText.textContent = itemsText(count);
    openButton.toggleAttribute('data-has-items', count > 0);

    if (count > lastCount) {
      // restart the "bump" animation so every add is visible
      countBadge.classList.remove('is-bumped');
      void countBadge.offsetWidth;
      countBadge.classList.add('is-bumped');
    }
    lastCount = count;
  }

  /* 3. Drawer
     ---------------------------------------------------------------------- */

  const dialog = document.querySelector('[data-cart-dialog]');
  const lineList = dialog.querySelector('[data-cart-lines]');
  const emptyMessage = dialog.querySelector('[data-cart-empty]');
  const footer = dialog.querySelector('[data-cart-footer]');
  const subtotal = dialog.querySelector('[data-cart-subtotal]');
  const lineTemplate = document.getElementById('cart-line-template');

  function buildLine(line) {
    const node = lineTemplate.content.firstElementChild.cloneNode(true);
    const name = `${line.title}, ${line.variant}`;

    node.dataset.lineId = line.id;
    node.querySelector('.cart-line__image').src = line.image;
    node.querySelector('.cart-line__title').textContent = line.title;
    node.querySelector('.cart-line__variant').textContent = line.variant;
    node.querySelector('.cart-line__price').textContent = money.format(line.price * line.quantity);
    node.querySelector('[data-line-quantity]').textContent = line.quantity;

    const decrease = node.querySelector('[data-line-decrease]');
    const increase = node.querySelector('[data-line-increase]');
    decrease.querySelector('.visually-hidden').textContent = `Remove one ${name}`;
    increase.querySelector('.visually-hidden').textContent = `Add one more ${name}`;
    increase.disabled = line.quantity >= line.max; // no more stock to add
    node.querySelector('[data-line-remove]').setAttribute('aria-label', `Remove ${name} from cart`);

    return node;
  }

  function renderDrawer() {
    const isEmpty = lines.length === 0;
    lineList.replaceChildren(...lines.map(buildLine));
    emptyMessage.hidden = !isEmpty;
    footer.hidden = isEmpty;
    subtotal.textContent = money.format(cart.subtotal());
  }

  // One listener for every button in the list (event delegation)
  lineList.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;

    const id = button.closest('[data-line-id]').dataset.lineId;
    const line = lines.find((item) => item.id === id);
    const action = ['decrease', 'increase', 'remove'].find((name) => button.hasAttribute(`data-line-${name}`));

    if (action === 'increase') cart.setQuantity(id, line.quantity + 1);
    if (action === 'decrease') cart.setQuantity(id, line.quantity - 1);
    if (action === 'remove') cart.setQuantity(id, 0);

    // The list was rebuilt, so put keyboard focus back where the user was
    const sameLine = [...lineList.children].find((node) => node.dataset.lineId === id);
    const sameButton = sameLine && sameLine.querySelector(`[data-line-${action}]:not(:disabled)`);
    const fallback = sameLine ? sameLine.querySelector('[data-line-remove]') : dialog.querySelector('[data-cart-close]');
    (sameButton || fallback).focus();

    announce(sameLine ? `${line.title}, ${line.variant}: quantity ${cart.quantityOf(id)}.` : `Removed ${line.title}, ${line.variant}.`);
  });

  openButton.addEventListener('click', () => {
    if (typeof dialog.showModal === 'function') {
      dialog.showModal(); // traps focus, closes on Esc and returns focus for us
    } else {
      dialog.setAttribute('open', '');
    }
  });

  dialog.addEventListener('click', (event) => {
    const clickedBackdrop = event.target === dialog;
    if (clickedBackdrop || event.target.closest('[data-cart-close]')) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  });

  cart.subscribe(renderCount);
  cart.subscribe(renderDrawer);

  // Keep two open tabs in step with each other
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    lines = load();
    listeners.forEach((listener) => listener(cart));
  });
})();

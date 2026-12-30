/*
 * Mobile menu
 * -----------
 * On small screens the navigation sits behind a toggle button. The button's
 * aria-expanded attribute is the state; CSS shows the panel from it.
 */
(function () {
  'use strict';

  const header = document.querySelector('[data-header]');
  const toggle = header && header.querySelector('[data-menu-toggle]');
  const menu = header && header.querySelector('[data-menu]');
  if (!toggle || !menu) return;

  function setOpen(open) {
    toggle.setAttribute('aria-expanded', String(open));
    header.toggleAttribute('data-menu-open', open);
  }

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  // Following a link closes the menu
  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  // Clicking anywhere outside the header closes it too
  document.addEventListener('click', (event) => {
    if (!header.contains(event.target)) setOpen(false);
  });
})();

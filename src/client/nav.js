export function initNav() {
  const menuBtn = document.querySelector('.menu-btn');
  const panel = document.querySelector('.mobile-panel');
  if (menuBtn && panel) {
    menuBtn.addEventListener('click', () => {
      const open = panel.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }

  document.querySelectorAll('.drop > button').forEach((button) => {
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const drop = button.parentElement;
      const wasOpen = drop.classList.contains('open');
      document.querySelectorAll('.drop').forEach((item) => item.classList.remove('open'));
      if (!wasOpen) drop.classList.add('open');
      button.setAttribute('aria-expanded', wasOpen ? 'false' : 'true');
    });
  });

  document.addEventListener('click', () => {
    document.querySelectorAll('.drop').forEach((item) => item.classList.remove('open'));
  });
}

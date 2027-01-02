export function initSearch() {
  bindSearch(document.getElementById('tool-search'), document.getElementById('tool-search-results'));
}

function bindSearch(input, results) {
  if (!(input instanceof HTMLInputElement) || !(results instanceof HTMLElement)) return;

  const links = [...document.querySelectorAll('#tool-search-index a')].map((link) => ({
    href: link.getAttribute('href') || '/',
    name: link.textContent || '',
  }));

  const render = () => {
    const query = input.value.trim().toLowerCase();
    results.replaceChildren();
    if (!query) {
      results.hidden = true;
      return;
    }
    const matches = links.filter((item) => item.name.toLowerCase().includes(query)).slice(0, 8);
    results.hidden = matches.length === 0;
    for (const match of matches) {
      const link = document.createElement('a');
      link.href = match.href;
      link.textContent = match.name;
      results.appendChild(link);
    }
  };

  input.addEventListener('input', render);
}

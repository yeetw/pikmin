const colors = [
  { label: '紅', theme: 'red' },
  { label: '黃', theme: 'yellow' },
  { label: '藍', theme: 'blue' },
  { label: '紫', theme: 'purple' },
  { label: '白', theme: 'white' },
  { label: '粉', theme: 'pink' },
  { label: '灰', theme: 'gray' },
  { label: '冰', theme: 'ice' },
];
const storageKey = 'yee-pikmin-collection-v1';
const search = document.querySelector('#search');
const clearSearch = document.querySelector('#search-clear');
const filters = document.querySelector('#filters');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
const results = document.querySelector('#results');
const storageWarning = document.querySelector('#storage-warning');
const cardTemplate = document.querySelector('#card-template');
const colorTotals = document.querySelector('#color-totals');
const markedCount = document.querySelector('#marked-count');
const number = new Intl.NumberFormat('zh-TW');

function loadOverrides() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return new Map(saved);
  } catch {
    return new Map();
  }
}

function saveOverrides(overrides) {
  try {
    localStorage.setItem(storageKey, JSON.stringify([...overrides]));
  } catch {
    storageWarning.hidden = false;
  }
}

function downloadCatalog(entries) {
  const yaml = entries.map(({ name, location, rare, cells }) => {
    const marked = colors.filter(({ label }) => cells.get(label).checked).map(({ label }) => label).join('');
    const lines = [`- name: ${JSON.stringify(name)}`];
    if (location) lines.push(`  location: ${JSON.stringify(location)}`);
    if (rare) lines.push('  rare: true');
    lines.push(`  marked: ${JSON.stringify(marked)}`);
    return lines.join('\n');
  }).join('\n');
  const url = URL.createObjectURL(new Blob([`${yaml}\n`], { type: 'application/yaml' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'catalog.yml';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function normalize(value) {
  return value.normalize('NFKC').toLocaleLowerCase('zh-TW').replace(/\s+/g, '');
}

function matches(entry, query, scope, color, status) {
  if (!entry.searchText.includes(query)) return false;
  if (scope === 'rare' && !entry.rare) return false;
  if (scope === 'place' && !entry.location) return false;
  if (scope === 'event' && entry.location) return false;
  if (status === 'all') return true;
  const cells = color ? [entry.cells.get(color)] : [...entry.cells.values()];
  return cells.some((cell) => cell.checked === (status === 'marked'));
}

async function start() {
  const response = await fetch('./assets/catalog.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  const data = await response.json();
  const overrides = loadOverrides();
  const initialOverrideCount = overrides.size;
  const totals = new Map();
  const fragment = document.createDocumentFragment();
  const dialog = document.querySelector('#collection-dialog');
  const dialogTitle = document.querySelector('#collection-dialog-title');
  const dialogItem = document.querySelector('#collection-dialog-item');
  let applyCollectionChange;

  for (const color of colors) {
    document.querySelector('#color').add(new Option(`${color.label}色`, color.label));
    const total = document.createElement('li');
    total.className = `color-total ${color.theme}`;
    const count = document.createElement('strong');
    const label = document.createElement('span');
    label.textContent = color.label;
    total.append(count, label);
    colorTotals.append(total);
    totals.set(color.label, count);
  }

  const entries = data.map((item) => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const category = item.location || '活動';
    const title = `${item.name}${item.rare ? '（稀有）' : ''}`;
    const cells = new Map();
    card.querySelector('.location').textContent = category;
    card.querySelector('.rare').hidden = !item.rare;
    card.querySelector('h3').textContent = item.name;
    const swatches = card.querySelector('.swatches');
    swatches.setAttribute('aria-label', `${title}各色收藏狀態`);

    for (const color of colors) {
      const label = document.createElement('label');
      label.className = `swatch ${color.theme}`;
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      const key = JSON.stringify([item.location ?? '', item.name, Boolean(item.rare), color.label]);
      checkbox.defaultChecked = item.marked.includes(color.label);
      const saved = overrides.get(key);
      if (saved === checkbox.defaultChecked) overrides.delete(key);
      checkbox.checked = typeof saved === 'boolean' ? saved : checkbox.defaultChecked;
      checkbox.setAttribute('aria-label', `${title}・${color.label}色`);
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.setAttribute('aria-hidden', 'true');
      const caption = document.createElement('span');
      caption.className = 'color-name';
      caption.setAttribute('aria-hidden', 'true');
      caption.textContent = color.label;
      label.append(checkbox, mark, caption);
      swatches.append(label);
      cells.set(color.label, checkbox);

      checkbox.addEventListener('click', (event) => {
        // A checkbox exposes the proposed value during click and reverts it when canceled.
        event.preventDefault();
        if (applyCollectionChange) return;
        const checked = checkbox.checked;
        dialogTitle.textContent = checked ? '標記為已收集？' : '取消收藏標記？';
        dialogItem.textContent = `${title}・${color.label}色`;
        applyCollectionChange = () => {
          checkbox.checked = checked;
          if (checked === checkbox.defaultChecked) overrides.delete(key);
          else overrides.set(key, checked);
          saveOverrides(overrides);
          updateTotals();
          updateResults();
          if (card.hidden) results.focus();
        };
        checkbox.focus({ preventScroll: true });
        dialog.returnValue = '';
        dialog.showModal();
      });
    }
    fragment.append(card);
    return { ...item, card, cells, searchText: normalize(`${title} ${category}`) };
  });

  function updateTotals() {
    let allMarked = 0;
    for (const [label, count] of totals) {
      const marked = entries.filter((entry) => entry.cells.get(label).checked).length;
      count.textContent = number.format(marked);
      allMarked += marked;
    }
    markedCount.textContent = number.format(allMarked);
  }

  function updateResults() {
    const { scope, color, status } = Object.fromEntries(new FormData(filters));
    const query = normalize(search.value);
    clearSearch.hidden = search.value === '';
    let visible = 0;
    for (const entry of entries) {
      entry.card.hidden = !matches(entry, query, scope, color, status);
      for (const [label, cell] of entry.cells) cell.parentElement.classList.toggle('selected-color', color === label);
      if (!entry.card.hidden) visible++;
    }
    const count = visible === entries.length ? `共 ${visible} 筆飾品` : `顯示 ${visible} / ${entries.length} 筆飾品`;
    if (results.textContent !== count) results.textContent = count;
    empty.hidden = visible !== 0;
  }

  results.tabIndex = -1;
  dialog.addEventListener('close', () => {
    const apply = applyCollectionChange;
    applyCollectionChange = undefined;
    if (dialog.returnValue === 'confirm') apply?.();
  });
  search.addEventListener('input', updateResults);
  clearSearch.addEventListener('click', () => {
    search.value = '';
    search.focus();
    updateResults();
  });
  filters.addEventListener('change', updateResults);
  filters.addEventListener('submit', (event) => event.preventDefault());
  document.querySelector('#reset').addEventListener('click', () => {
    filters.reset();
    search.value = '';
    updateResults();
    search.focus();
  });
  cards.append(fragment);
  if (overrides.size !== initialOverrideCount) saveOverrides(overrides);
  document.querySelector('#download-catalog').addEventListener('click', () => downloadCatalog(entries));
  document.querySelector('#collection-tools').hidden = false;
  filters.hidden = false;
  updateTotals();
  updateResults();
}

start().catch((error) => {
  console.error(error);
  results.textContent = '圖鑑載入失敗，請重新整理頁面。';
});

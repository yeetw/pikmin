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
const search = document.querySelector('#search');
const clearSearch = document.querySelector('#search-clear');
const filters = document.querySelector('#filters');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
const results = document.querySelector('#results');
const cardTemplate = document.querySelector('#card-template');
const colorTotals = document.querySelector('#color-totals');
const markedCount = document.querySelector('#marked-count');
const number = new Intl.NumberFormat('zh-TW');

function normalize(value) {
  return value.normalize('NFKC').toLocaleLowerCase('zh-TW').replace(/\s+/g, '');
}

function collectionByColor(item) {
  const collection = new Map();
  for (const { label } of colors) {
    if (item.available?.includes(label) === false) continue;
    const variants = item.variants ? item.variants[label] : [item.marked.includes(label)];
    if (!variants?.length) continue;
    collection.set(label, { marked: variants.filter(Boolean).length, total: variants.length });
  }
  return collection;
}

function matches(entry, query, scope, color, status) {
  if (!entry.searchText.includes(query)) return false;
  if (scope === 'rare' && !entry.rare) return false;
  if (scope === 'place' && !entry.location) return false;
  if (scope === 'event' && entry.location) return false;
  if (color && !entry.collection.has(color)) return false;
  if (status === 'all') return true;
  for (const [label, { marked, total }] of entry.collection) {
    if (color && color !== label) continue;
    if (status === 'marked' ? marked > 0 : marked < total) return true;
  }
  return false;
}

async function start() {
  const response = await fetch('./assets/catalog.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  const data = (await response.json()).map((item) => ({ ...item, collection: collectionByColor(item) }));
  const fragment = document.createDocumentFragment();
  let allMarked = 0;

  for (const color of colors) {
    document.querySelector('#color').add(new Option(`${color.label}皮`, color.label));
    const total = document.createElement('li');
    total.className = `color-total ${color.theme}`;
    const count = document.createElement('strong');
    const marked = data.reduce((sum, item) => sum + (item.collection.get(color.label)?.marked ?? 0), 0);
    count.textContent = number.format(marked);
    allMarked += marked;
    const label = document.createElement('span');
    label.textContent = color.label;
    total.append(count, label);
    colorTotals.append(total);
  }
  markedCount.textContent = number.format(allMarked);

  const entries = data.map((item) => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const category = item.location || '活動';
    const title = `${item.name}${item.rare ? '（稀有）' : ''}`;
    const tiles = new Map();
    card.querySelector('.location').textContent = category;
    card.querySelector('.rare').hidden = !item.rare;
    card.querySelector('h3').textContent = item.name;
    const swatches = card.querySelector('.swatches');
    swatches.setAttribute('aria-label', `${title}各色收藏狀態`);

    for (const color of colors) {
      const collection = item.collection.get(color.label);
      if (!collection) continue;
      const { marked, total } = collection;
      const tile = document.createElement('span');
      tile.className = `swatch ${color.theme}`;
      tile.classList.toggle('is-marked', marked > 0);
      tile.setAttribute('role', 'img');
      const mark = document.createElement('span');
      mark.className = 'mark';
      mark.setAttribute('aria-hidden', 'true');
      let status = marked ? '已標記' : '未標記';
      if (total > 1) {
        tile.classList.add('has-variants');
        mark.textContent = `${marked}/${total}`;
        status = `${total} 種中已收藏 ${marked} 種`;
      }
      tile.setAttribute('aria-label', `${color.label}色，${status}`);
      const caption = document.createElement('span');
      caption.className = 'color-name';
      caption.setAttribute('aria-hidden', 'true');
      caption.textContent = color.label;
      tile.append(mark, caption);
      swatches.append(tile);
      tiles.set(color.label, tile);
    }
    fragment.append(card);
    return { ...item, card, tiles, searchText: normalize(`${title} ${category}`) };
  });

  function updateResults() {
    const { scope, color, status } = Object.fromEntries(new FormData(filters));
    const query = normalize(search.value);
    clearSearch.hidden = search.value === '';
    let visible = 0;
    for (const entry of entries) {
      entry.card.hidden = !matches(entry, query, scope, color, status);
      for (const [label, tile] of entry.tiles) tile.classList.toggle('selected-color', color === label);
      if (!entry.card.hidden) visible++;
    }
    const count = visible === entries.length ? `共 ${visible} 筆飾品` : `顯示 ${visible} / ${entries.length} 筆飾品`;
    if (results.textContent !== count) results.textContent = count;
    empty.hidden = visible !== 0;
  }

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
  filters.hidden = false;
  updateResults();
}

start().catch((error) => {
  console.error(error);
  results.textContent = '圖鑑載入失敗，請重新整理頁面。';
});

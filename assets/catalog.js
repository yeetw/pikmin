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
const filterSlot = document.querySelector('#filter-slot');
const filterDialog = document.querySelector('#filter-dialog');
const cards = document.querySelector('#cards');
const empty = document.querySelector('#empty');
const results = document.querySelector('#results');
const cardTemplate = document.querySelector('#card-template');
const colorTotals = document.querySelector('#color-totals');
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

function enableFilterShortcut(updateResults) {
  if (typeof filterDialog.showModal !== 'function') return;
  const shortcut = document.querySelector('#filter-shortcut');
  const dialogTitle = document.querySelector('#filter-dialog-title');
  const mobile = window.matchMedia('(max-width: 690px)');
  const getFilterValues = () => new URLSearchParams(new FormData(filters)).toString();
  let openingValues;

  function updateShortcut() {
    shortcut.hidden = !mobile.matches || !filterSlot.getClientRects().length || filterSlot.getBoundingClientRect().bottom > 0;
  }

  shortcut.addEventListener('click', () => {
    openingValues = getFilterValues();
    filterSlot.style.minHeight = `${filterSlot.offsetHeight}px`;
    dialogTitle.after(filters);
    filterDialog.showModal();
  });
  filterDialog.addEventListener('close', () => {
    filterSlot.append(filters);
    filterSlot.style.removeProperty('min-height');
    if (openingValues !== getFilterValues()) {
      updateResults();
      results.focus({ preventScroll: true });
      results.scrollIntoView({ block: 'start' });
    }
    updateShortcut();
  });
  window.addEventListener('scroll', updateShortcut, { passive: true });
  window.addEventListener('resize', () => {
    if (!mobile.matches && filterDialog.open) filterDialog.close();
    updateShortcut();
  });
  new ResizeObserver(updateShortcut).observe(filterSlot);
  updateShortcut();
}

function enableCatalogTabs() {
  const tabList = document.querySelector('#catalog-tabs');
  const tabs = [...tabList.querySelectorAll('[role="tab"]')];

  function selectTab(selectedTab) {
    for (const tab of tabs) {
      const isSelected = tab === selectedTab;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !isSelected;
    }
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (event) => {
      let nextIndex;
      switch (event.key) {
        case 'ArrowLeft': nextIndex = (index + tabs.length - 1) % tabs.length; break;
        case 'ArrowRight': nextIndex = (index + 1) % tabs.length; break;
        case 'Home': nextIndex = 0; break;
        case 'End': nextIndex = tabs.length - 1; break;
        default: return;
      }
      event.preventDefault();
      selectTab(tabs[nextIndex]);
      tabs[nextIndex].focus();
    });
  });
  tabList.hidden = false;
}

function renderTreasureSlot(slotNumber, treasure) {
  const slot = document.createElement('li');
  slot.className = 'treasure-slot';
  const position = document.createElement('span');
  position.className = 'sr-only';
  position.textContent = treasure ? `第 ${slotNumber} 格` : `第 ${slotNumber} 格，未取得`;
  slot.append(position);
  if (!treasure) {
    const placeholder = document.createElement('span');
    placeholder.className = 'treasure-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    slot.append(placeholder);
    return slot;
  }

  slot.classList.add('is-collected');
  const name = document.createElement('strong');
  name.textContent = treasure.name;
  slot.append(name);
  const details = [
    treasure.count ? `獲得 ${number.format(treasure.count)} 次` : '已取得',
    treasure.energy != null && `閃亮亮能量 ${number.format(treasure.energy)}`,
    [treasure.firstDate, treasure.firstLocation].filter(Boolean).join(' · '),
    treasure.postcard && `明信片 ${treasure.postcard}`,
  ];
  for (const text of details.filter(Boolean)) {
    const detail = document.createElement('span');
    detail.className = 'treasure-count';
    detail.textContent = text;
    slot.append(detail);
  }
  return slot;
}

async function startTreasureCatalog() {
  const response = await fetch('./assets/cave-treasures.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Cave treasure request failed (${response.status})`);
  const data = await response.json();
  const fragment = document.createDocumentFragment();
  let collectedTotal = 0;
  let treasureTotal = 0;

  for (const { location, total, collected = [] } of data) {
    const bySlot = new Map(collected.map((treasure) => [treasure.slot, treasure]));
    const card = document.createElement('article');
    card.className = 'card treasure-card';
    const header = document.createElement('header');
    header.className = 'card-meta';
    const heading = document.createElement('h3');
    heading.textContent = location;
    const count = document.createElement('span');
    count.className = 'treasure-count';
    count.textContent = `${number.format(bySlot.size)} / ${number.format(total)}`;
    header.append(heading, count);
    const slots = document.createElement('ol');
    slots.className = 'treasure-slots';
    slots.setAttribute('role', 'list');
    for (let slot = 1; slot <= total; slot++) {
      slots.append(renderTreasureSlot(slot, bySlot.get(slot)));
    }
    card.append(header, slots);
    fragment.append(card);
    collectedTotal += bySlot.size;
    treasureTotal += total;
  }

  document.querySelector('#treasure-cards').append(fragment);
  document.querySelector('#treasure-results').textContent = `已取得 ${number.format(collectedTotal)} / ${number.format(treasureTotal)} 種寶物`;
}

async function start() {
  const response = await fetch('./assets/catalog.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  const data = (await response.json()).map((item) => ({ ...item, collection: collectionByColor(item) }));
  const fragment = document.createDocumentFragment();

  for (const color of colors) {
    document.querySelector('#color').add(new Option(`${color.label}皮`, color.label));
    const total = document.createElement('li');
    total.className = `color-total ${color.theme}`;
    const count = document.createElement('strong');
    const marked = data.reduce((sum, item) => sum + (item.collection.get(color.label)?.marked ?? 0), 0);
    count.textContent = number.format(marked);
    const label = document.createElement('span');
    label.textContent = color.label;
    total.append(count, label);
    colorTotals.append(total);
  }

  const entries = data.map((item) => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const category = item.location || '活動';
    const title = `${item.name}${item.rare ? '（稀有）' : ''}`;
    const tiles = new Map();
    const missingColors = [];
    const missingSummary = card.querySelector('.missing-colors');
    card.querySelector('.location').textContent = category;
    card.querySelector('.rare').hidden = !item.rare;
    card.querySelector('h3').textContent = item.name;
    const swatches = card.querySelector('.swatches');
    swatches.setAttribute('aria-label', `${title}各色收藏狀態`);

    for (const color of colors) {
      const collection = item.collection.get(color.label);
      if (!collection) continue;
      const { marked, total } = collection;
      if (marked < total) missingColors.push(color.label);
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
    if (missingColors.length) missingSummary.textContent = `缺${missingColors.join('、')}`;
    fragment.append(card);
    return { ...item, card, tiles, missingSummary, searchText: normalize(`${title} ${category}`) };
  });

  function updateResults() {
    const { scope, color, status } = Object.fromEntries(new FormData(filters));
    const query = normalize(search.value);
    clearSearch.hidden = search.value === '';
    let visible = 0;
    for (const entry of entries) {
      entry.card.hidden = !matches(entry, query, scope, color, status);
      entry.missingSummary.hidden = status !== 'unmarked' || !entry.missingSummary.textContent;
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
  filters.addEventListener('change', () => {
    if (!filterDialog.open) updateResults();
  });
  filters.addEventListener('submit', (event) => event.preventDefault());
  document.querySelector('#reset').addEventListener('click', () => {
    filters.reset();
    search.value = '';
    updateResults();
    search.focus();
  });
  cards.append(fragment);
  filterSlot.hidden = false;
  updateResults();
  enableFilterShortcut(updateResults);
}

enableCatalogTabs();
startTreasureCatalog().catch((error) => {
  console.error(error);
  document.querySelector('#treasure-results').textContent = '洞窟寶物載入失敗，請重新整理頁面。';
});
start().catch((error) => {
  console.error(error);
  results.textContent = '圖鑑載入失敗，請重新整理頁面。';
});

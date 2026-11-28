'use strict';

const filters = Array.from(document.querySelectorAll('[data-filter]'));
const catalog = document.querySelector('#catalog');
const results = document.querySelector('#catalog-results');
const resultNote = document.querySelector('#result-note');
const search = document.querySelector('#query');
const showMore = document.querySelector('#show-more');
const paletteFilter = document.querySelector('#palette-filter');
const cartTrigger = document.querySelector('#cart-trigger');
const cartCount = document.querySelector('#cart-count');
const quickCart = document.querySelector('#quick-cart');
const sheet = document.querySelector('#sheet');
const sheetBody = document.querySelector('#sheet-body');
const sheetScroll = document.querySelector('#sheet-scroll');
const sheetContext = document.querySelector('#sheet-context');

const plants = new Map(PRICE_CATALOG.map(plant => [plant.id, plant]));
const featuredIds = [26, 78, 223, 218, 33, 215, 134, 216];
const featuredSet = new Set(featuredIds);
const orderedPlants = featuredIds.map(id => plants.get(id))
  .concat(PRICE_CATALOG.filter(plant => !featuredSet.has(plant.id)));

const palettes = {
  edge: { name: 'Светлая опушка', ids: [33, 78, 26] },
  pines: { name: 'Под кронами сосен', ids: [214, 215] },
};

const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', maximumFractionDigits: 0,
});
const integers = new Intl.NumberFormat('ru-RU');
const maxQuantity = 9999;
const pageSize = 8;

let group = 'all';
let palette = null;
let limit = pageSize;
let cart = new Map();
let receipt = [];
let opener = null;

function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function normalize(value) {
  return value.toLocaleLowerCase('ru-RU')
    .replaceAll('ё', 'е')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function plantKind(plant) {
  return plant.group === 'azaleas' ? 'Азалия' : plant.kind;
}

function photoLink(url, label) {
  const link = makeElement('a', label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

function renderPhotoCredits() {
  const list = document.querySelector('#photo-credits-list');
  for (const photo of Object.values(PLANT_PHOTOS)) {
    const item = makeElement('li');
    item.append(photoLink(photo.source, photo.label), ' · ' + photo.artist + ' · ',
      photoLink(photo.licenseUrl, photo.license));
    list.append(item);
  }
}

function productRow(plant) {
  const button = makeElement('button', '', 'product-row');
  button.type = 'button';
  button.dataset.product = plant.id;
  button.setAttribute('aria-haspopup', 'dialog');

  const photo = PLANT_PHOTOS[plant.id];
  if (photo) {
    const thumbnail = makeElement('img', '', 'product-thumbnail');
    thumbnail.src = './assets/plants/' + photo.file + '-thumb.webp';
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';
    thumbnail.width = 180;
    thumbnail.height = 180;
    button.classList.add('has-photo');
    button.append(thumbnail);
  }

  const identity = makeElement('span', '', 'product-identity');
  identity.append(makeElement('span', plantKind(plant), 'product-kind'),
    makeElement('span', plant.name, 'product-name'));
  const stocks = makeElement('span', plant.sizes.map(([size]) => size).join(' · '), 'product-sizes');
  identity.append(stocks);

  const meta = makeElement('span', '', 'product-meta');
  const lowest = Math.min(...plant.sizes.map(([, price]) => price));
  const from = plant.sizes.length > 1 ? 'от ' : '';
  meta.append(makeElement('span', from + rubles.format(lowest), 'product-price'),
    makeElement('span', 'Выбрать', 'product-open'));
  button.append(identity, meta);
  return button;
}

function renderCatalog() {
  const query = normalize(search.value);
  const scope = palette ? palettes[palette].ids.map(id => plants.get(id)) : orderedPlants;
  const matching = scope.filter(plant => {
    const matchesGroup = group === 'all' || plant.group === group;
    const label = normalize([plant.kind, plantKind(plant), plant.name, plant.note].join(' '));
    return matchesGroup && label.includes(query);
  });

  results.replaceChildren(...matching.slice(0, limit).map(productRow));
  const count = matching.length;
  resultNote.textContent = count
    ? 'Показано ' + Math.min(limit, count) + ' из ' + count
    : 'Сортов с таким названием в этой подборке нет. Попробуйте другой запрос или группу.';
  showMore.hidden = limit >= count;
  showMore.textContent = 'Показать ещё ' + Math.min(pageSize, Math.max(0, count - limit));

  for (const filter of filters) {
    filter.setAttribute('aria-pressed', String(!palette && filter.dataset.filter === group));
  }
  paletteFilter.hidden = !palette;
  if (palette) document.querySelector('#palette-name').textContent = palettes[palette].name;
}

function chooseGroup(key) {
  group = key;
  palette = null;
  limit = pageSize;
  search.value = '';
  renderCatalog();
}

document.querySelectorAll('[data-count]').forEach(item => {
  const count = PRICE_CATALOG.filter(plant => plant.group === item.dataset.count).length;
  item.textContent = count + ' наименований';
});

document.querySelectorAll('[data-group]').forEach(item => {
  item.addEventListener('click', () => chooseGroup(item.dataset.group));
});

document.querySelectorAll('[data-garden]').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('[data-garden]').forEach(candidate => {
      const selected = candidate === tab;
      candidate.setAttribute('aria-pressed', String(selected));
      document.getElementById(candidate.getAttribute('aria-controls')).hidden = !selected;
    });
  });
});

document.querySelectorAll('[data-palette]').forEach(link => {
  link.addEventListener('click', () => {
    group = 'all';
    palette = link.dataset.palette;
    search.value = '';
    limit = pageSize;
    renderCatalog();
  });
});

for (const filter of filters) {
  filter.addEventListener('click', () => {
    group = filter.dataset.filter;
    palette = null;
    limit = pageSize;
    renderCatalog();
  });
}

document.querySelector('#clear-palette').addEventListener('click', () => {
  chooseGroup('all');
  filters[0].focus();
});

search.addEventListener('input', () => {
  limit = pageSize;
  renderCatalog();
});

showMore.addEventListener('click', () => {
  const previous = limit;
  limit += pageSize;
  renderCatalog();
  if (showMore.hidden) results.children[previous]?.focus();
});

function setSheet(templateId, context) {
  if (!sheet.open) opener = document.activeElement;
  const template = document.getElementById(templateId);
  sheetBody.replaceChildren(template.content.cloneNode(true));
  sheetContext.textContent = context;
  sheetScroll.scrollTop = 0;
}

function presentSheet() {
  if (!sheet.open) sheet.showModal();
  document.querySelector('#sheet-title').focus({ preventScroll: true });
}

function returnToCatalog() {
  sheet.close();
  catalog.scrollIntoView();
}

function updateCartButtons() {
  const count = Array.from(cart.values()).reduce((total, line) => total + line.count, 0);
  cartCount.hidden = count === 0;
  cartCount.textContent = integers.format(count);
  cartTrigger.setAttribute('aria-label', count
    ? 'Оптовая заявка, ' + integers.format(count) + ' шт.'
    : 'Оптовая заявка');

  quickCart.hidden = count === 0 && receipt.length === 0;
  quickCart.textContent = count ? 'Заявка · ' + integers.format(count) + ' шт.' : 'Тестовая заявка';
}

function inputQuantity(input) {
  if (!/^[0-9]+$/.test(input.value)) return null;
  const count = Number(input.value);
  return count >= 1 && count <= maxQuantity ? count : null;
}

function openPlant(plant) {
  setSheet('product-template', 'Оптовый каталог «Рыжиков»');
  const photo = PLANT_PHOTOS[plant.id];
  if (photo) {
    const image = document.querySelector('#sheet-image');
    image.src = './assets/plants/' + photo.file + '-preview.webp';
    image.alt = photo.label;

    const [width, height] = photo.size;
    const is4K = Math.max(width, height) >= 3840;
    const link = document.querySelector('#sheet-photo-link');
    link.href = './assets/plants/' + photo.file + (is4K ? '-full.webp' : '-preview.webp');
    link.setAttribute('aria-label', 'Открыть фото ' + photo.label + ', ' + width + ' × ' + height);
    document.querySelector('#sheet-image-caption').textContent = is4K ? 'Фото 4K' : 'Открыть фото';
    document.querySelector('#sheet-photo-credit').append(
      photoLink(photo.source, photo.artist), ' · ', photoLink(photo.licenseUrl, photo.license));
    document.querySelector('#sheet-photo').hidden = false;
  }
  document.querySelector('#sheet-title').textContent = plant.name;
  document.querySelector('#sheet-kind').textContent = plantKind(plant);

  const options = document.querySelector('#size-options');
  plant.sizes.forEach(([size], index) => {
    const label = makeElement('label');
    const radio = makeElement('input');
    radio.type = 'radio';
    radio.name = 'container';
    radio.value = size;
    radio.checked = index === 0;
    label.append(radio, makeElement('span', size));
    options.append(label);
  });

  const form = document.querySelector('#plant-form');
  const quantity = document.querySelector('#quantity');
  const quantityError = document.querySelector('#quantity-error');
  const decrease = document.querySelector('#decrease');
  const increase = document.querySelector('#increase');
  const unit = document.querySelector('#unit-price');
  const total = document.querySelector('#plant-total');
  const prices = new Map(plant.sizes);

  function render() {
    const size = form.elements.container.value;
    const price = prices.get(size);
    const count = inputQuantity(quantity);
    unit.textContent = rubles.format(price);
    total.value = count === null ? '—' : rubles.format(count * price);
    decrease.disabled = count === null || count === 1;
    increase.disabled = count === maxQuantity;
    return { size, price, count };
  }

  function validate() {
    const valid = inputQuantity(quantity) !== null;
    quantityError.hidden = valid;
    if (valid) quantity.removeAttribute('aria-invalid');
    else quantity.setAttribute('aria-invalid', 'true');
    return valid;
  }

  form.addEventListener('input', () => {
    render();
    if (!quantityError.hidden) validate();
  });
  quantity.addEventListener('blur', validate);

  decrease.addEventListener('click', () => {
    quantity.value = inputQuantity(quantity) - 1;
    if (quantity.value === '1') quantity.focus({ preventScroll: true });
    render();
    validate();
  });

  increase.addEventListener('click', () => {
    const next = (inputQuantity(quantity) ?? 0) + 1;
    quantity.value = next;
    if (next === maxQuantity) quantity.focus({ preventScroll: true });
    render();
    validate();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const { size, price, count } = render();
    if (!validate()) {
      quantity.focus();
      return;
    }
    const key = plant.id + ':' + size;
    const previousCount = cart.get(key)?.count ?? 0;
    cart.set(key, { key, name: plant.name, kind: plant.kind, size, price, count: previousCount + count });
    updateCartButtons();
    openCart();
  });

  render();
  presentSheet();
}

function orderTotal(lines) {
  return lines.reduce((total, line) => total + line.price * line.count, 0);
}

function cartRow(line) {
  const row = makeElement('li', '', 'cart-line');
  const info = makeElement('div');
  info.append(makeElement('p', line.name, 'cart-plant'),
    makeElement('p', line.size + ' · ' + integers.format(line.count) + ' шт.', 'cart-details'));

  const value = makeElement('div', '', 'cart-line-right');
  const remove = makeElement('button', 'Убрать', 'text-link');
  remove.type = 'button';
  remove.setAttribute('aria-label', 'Убрать ' + line.name + ', ' + line.size);
  remove.addEventListener('click', () => {
    cart.delete(line.key);
    updateCartButtons();
    openCart();
  });
  value.append(makeElement('p', rubles.format(line.count * line.price), 'cart-amount'), remove);
  row.append(info, value);
  return row;
}

function openCart() {
  setSheet('cart-template', 'Рыжики · Тестовый заказ');
  const lines = Array.from(cart.values());
  if (lines.length) {
    document.querySelector('#cart-lines').replaceChildren(...lines.map(cartRow));
    document.querySelector('#cart-total').textContent = rubles.format(orderTotal(lines));
    document.querySelector('#cart-total-wrap').hidden = false;

    document.querySelector('#submit-order').addEventListener('click', () => {
      receipt = Array.from(cart.values());
      cart = new Map();
      updateCartButtons();
      openReceipt();
    });
  } else {
    document.querySelector('#cart-description').textContent = 'Выберите растения и добавьте их из каталога.';
  }

  document.querySelector('.continue').addEventListener('click', returnToCatalog);
  presentSheet();
}

function receiptEntry(line) {
  const item = makeElement('li');
  const details = makeElement('dl');

  const rows = [
    ['Сорт', line.name],
    ['Контейнер', line.size],
    ['Количество', integers.format(line.count) + ' шт.'],
    ['Сумма без НДС', rubles.format(line.count * line.price)],
  ];

  for (const [label, value] of rows) {
    const row = makeElement('div');
    row.append(makeElement('dt', label), makeElement('dd', value));
    details.append(row);
  }
  item.append(details);
  return item;
}

function openReceipt() {
  setSheet('receipt-template', 'Рыжики · Вид для менеджера');
  document.querySelector('#receipt-lines').replaceChildren(...receipt.map(receiptEntry));
  document.querySelector('#receipt-total').textContent = rubles.format(orderTotal(receipt));
  document.querySelector('.continue').addEventListener('click', returnToCatalog);
  presentSheet();
}

function openRequest() {
  if (cart.size === 0 && receipt.length) openReceipt();
  else openCart();
}

document.querySelectorAll('[data-garden-plant]').forEach(button => {
  button.addEventListener('click', () => openPlant(plants.get(Number(button.dataset.gardenPlant))));
});

results.addEventListener('click', event => {
  const button = event.target.closest('[data-product]');
  if (button) openPlant(plants.get(Number(button.dataset.product)));
});

document.querySelector('#close-sheet').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', event => {
  if (event.target === sheet) sheet.close();
});
sheet.addEventListener('close', () => {
  const target = opener?.isConnected && !opener.hidden ? opener : cartTrigger;
  target.focus({ preventScroll: true });
  opener = null;
});

cartTrigger.disabled = false;
cartTrigger.addEventListener('click', openRequest);
quickCart.addEventListener('click', openRequest);
renderPhotoCredits();
renderCatalog();

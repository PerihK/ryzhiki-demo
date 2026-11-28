'use strict';

const filters = Array.from(document.querySelectorAll('[data-filter]'));
const catalog = document.querySelector('#catalog');
const results = document.querySelector('#catalog-results');
const resultNote = document.querySelector('#result-note');
const search = document.querySelector('#query');
const showMore = document.querySelector('#show-more');
const paletteFilter = document.querySelector('#palette-filter');
const tryOrder = document.querySelector('#try-order');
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
const orderMinimum = 50000;
const orderNotes = [
  'В демо минимум ' + rubles.format(orderMinimum) + ' считается по сумме позиций без НДС до скидки.',
  'Цены из прайса от 20.04.2026. Наличие, скидку и условия подтверждает питомник.',
  'После подтверждения заказа потребуется предоплата 20% для бронирования растений.',
  'Тестовая заявка остаётся в браузере.',
];
const availabilityStatus = 'Нужно подтвердить наличие';
const demoBuyer = {
  company: 'Ландшафтное бюро «Демо-сад»',
  name: 'Анна Садова',
  phone: '+7 000 000-00-00',
  email: 'demo@example.com',
};
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'Europe/Moscow' });

let group = 'all';
let palette = null;
let limit = pageSize;
const cart = new Map();
let receipt = null;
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
  opener = document.querySelector('#catalog-title');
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

  quickCart.hidden = count === 0 && !receipt;
  quickCart.textContent = count ? 'Заявка · ' + integers.format(count) + ' шт.' : 'Тестовая заявка';
}

function inputQuantity(input) {
  if (!/^[0-9]+$/.test(input.value)) return null;
  const count = Number(input.value);
  return count >= 1 && count <= maxQuantity ? count : null;
}

function bindQuantity(control, onChange) {
  const input = control.querySelector('input');
  const decrease = control.querySelector('[data-decrease]');
  const increase = control.querySelector('[data-increase]');

  function update() {
    const count = inputQuantity(input);
    decrease.disabled = count === null || count === 1;
    increase.disabled = count === maxQuantity;
    onChange(count);
  }

  function step(delta, event) {
    const next = (inputQuantity(input) ?? 0) + delta;
    input.value = String(next);
    if (event.detail === 0 && (next === 1 || next === maxQuantity)) {
      input.focus({ preventScroll: true });
    }
    update();
  }

  input.addEventListener('input', update);
  decrease.addEventListener('click', event => step(-1, event));
  increase.addEventListener('click', event => step(1, event));
  return update;
}

function openPlant(plant, initial = {}) {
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
  const selectedSize = initial.size ?? plant.sizes[0][0];
  plant.sizes.forEach(([size]) => {
    const label = makeElement('label');
    const radio = makeElement('input');
    radio.type = 'radio';
    radio.name = 'container';
    radio.value = size;
    radio.checked = size === selectedSize;
    label.append(radio, makeElement('span', size));
    options.append(label);
  });

  const form = document.querySelector('#plant-form');
  const quantity = document.querySelector('#quantity');
  const quantityError = document.querySelector('#quantity-error');
  const invalidQuantityMessage = quantityError.textContent;
  const unit = document.querySelector('#unit-price');
  const total = document.querySelector('#plant-total');
  const prices = new Map(plant.sizes);
  quantity.value = String(initial.count ?? 1);

  function render(count = inputQuantity(quantity)) {
    const size = form.elements.container.value;
    const price = prices.get(size);
    unit.textContent = rubles.format(price);
    total.value = count === null ? '—' : rubles.format(count * price);
    return { size, price, count };
  }

  function showQuantityError(message) {
    quantityError.textContent = message;
    quantityError.hidden = !message;
    if (message) quantity.setAttribute('aria-invalid', 'true');
    else quantity.removeAttribute('aria-invalid');
  }

  const updateQuantity = bindQuantity(quantity.closest('.quantity-control'), count => {
    render(count);
    if (count !== null) showQuantityError('');
  });
  options.addEventListener('change', updateQuantity);
  quantity.addEventListener('blur', () => {
    if (inputQuantity(quantity) === null) showQuantityError(invalidQuantityMessage);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const { size, price, count } = render();
    const key = plant.id + ':' + size;
    const combined = (cart.get(key)?.count ?? 0) + (count ?? 0);
    if (count === null || combined > maxQuantity) {
      showQuantityError(count === null
        ? invalidQuantityMessage
        : 'Для одного сорта и контейнера в заявке может быть до ' + integers.format(maxQuantity) + ' шт.');
      quantity.focus();
      return;
    }

    cart.set(key, { key, name: plant.name, size, price, count: combined });
    updateCartButtons();
    openCart();
  });

  updateQuantity();
  presentSheet();
}

function orderTotal(lines) {
  return Array.from(lines).reduce((total, line) => total + line.price * line.count, 0);
}

function renderOrderNotes(id) {
  const block = document.getElementById(id);
  block.append(...orderNotes.map(note => makeElement('p', note)));
}

function cartRow(line, updateLine, removeLine) {
  const row = document.querySelector('#cart-line-template').content.firstElementChild.cloneNode(true);
  row.querySelector('.cart-plant').textContent = line.name;
  row.querySelector('.cart-details').textContent = line.size + ' · ' + rubles.format(line.price) + ' за шт. без НДС';

  const description = line.name + ', ' + line.size;
  const input = row.querySelector('input');
  input.value = String(line.count);
  input.setAttribute('aria-label', 'Количество, шт. — ' + description);
  row.querySelector('[data-decrease]').setAttribute('aria-label', 'Уменьшить количество — ' + description);
  row.querySelector('[data-increase]').setAttribute('aria-label', 'Увеличить количество — ' + description);

  const amount = row.querySelector('.cart-amount');
  amount.textContent = rubles.format(line.price * line.count);
  const updateQuantity = bindQuantity(input.closest('.quantity-control'), count => {
    if (count === null) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    amount.textContent = count === null ? '—' : rubles.format(line.price * count);
    updateLine(line, count);
  });
  updateQuantity();

  const remove = row.querySelector('.cart-remove');
  remove.setAttribute('aria-label', 'Убрать ' + description);
  remove.addEventListener('click', () => {
    const neighbor = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    removeLine(line);
    (neighbor?.querySelector('.cart-remove') ?? document.querySelector('.continue')).focus({ preventScroll: true });
  });
  return row;
}

function openCart() {
  setSheet('cart-template', 'Демо KIRIW · Оптовый заказ');
  const invalidLines = new Set();
  const lines = document.querySelector('#cart-lines');
  const total = document.querySelector('#cart-total');
  const minimum = document.querySelector('#cart-minimum');
  const submit = document.querySelector('#submit-order');
  const description = document.querySelector('#cart-description');

  function refresh() {
    const amount = orderTotal(cart.values());
    const valid = invalidLines.size === 0;
    const remaining = Math.max(0, orderMinimum - amount);
    total.value = valid ? rubles.format(amount) : '—';
    minimum.textContent = valid
      ? remaining ? 'До минимума ' + rubles.format(remaining) : ''
      : 'Укажите количество от 1 до ' + integers.format(maxQuantity) + ' для каждой позиции.';
    description.textContent = cart.size ? 'Количество можно изменить прямо здесь.' : 'Выберите растения и добавьте их из каталога.';
    submit.disabled = !valid || remaining > 0;
    updateCartButtons();
  }

  function updateLine(line, count) {
    if (count === null) invalidLines.add(line.key);
    else {
      invalidLines.delete(line.key);
      line.count = count;
    }
    refresh();
  }

  function removeLine(line) {
    invalidLines.delete(line.key);
    cart.delete(line.key);
    refresh();
  }

  lines.replaceChildren(...Array.from(cart.values(), line => cartRow(line, updateLine, removeLine)));
  renderOrderNotes('cart-terms');
  refresh();

  submit.addEventListener('click', () => {
    refresh();
    if (submit.disabled) return;
    receipt = {
      lines: Array.from(cart.values(), line => ({ ...line })),
      desiredDate: dateFormat.format(Date.now() + 14 * 86400000),
    };
    cart.clear();
    updateCartButtons();
    openReceipt();
  });

  document.querySelector('.continue').addEventListener('click', returnToCatalog);
  presentSheet();
}

function lineFields(line) {
  return [
    ['Сорт', line.name],
    ['Контейнер', line.size],
    ['Количество', integers.format(line.count) + ' шт.'],
    ['Цена за шт. без НДС', rubles.format(line.price)],
    ['Сумма без НДС', rubles.format(line.count * line.price)],
  ];
}

function buyerFields(data) {
  return [
    ['Покупатель (демо)', demoBuyer.company],
    ['Контакт', demoBuyer.name],
    ['Телефон', demoBuyer.phone],
    ['Email', demoBuyer.email],
    ['Желаемая дата получения', data.desiredDate],
  ];
}

function appendDetails(list, fields) {
  for (const [label, value] of fields) {
    const row = makeElement('div');
    row.append(makeElement('dt', label), makeElement('dd', value));
    list.append(row);
  }
}

function receiptEntry(line) {
  const item = makeElement('li');
  const details = makeElement('dl');
  appendDetails(details, lineFields(line));
  item.append(details);
  return item;
}

function receiptText(data) {
  const formatFields = fields => fields.map(([label, value]) => label + ' — ' + value).join('\n');
  const positions = data.lines.map(line => formatFields(lineFields(line))).join('\n\n');
  return [
    'Демо KIRIW · Тестовая оптовая заявка для питомника «Рыжики»',
    'Статус — ' + availabilityStatus,
    formatFields(buyerFields(data)),
    'Позиции заявки\n\n' + positions,
    'Итого без НДС — ' + rubles.format(orderTotal(data.lines)),
    orderNotes.join('\n'),
  ].join('\n\n');
}

async function copyReceipt(data) {
  const feedback = document.querySelector('#copy-feedback');
  const backup = document.querySelector('#copy-text');
  const copyButton = document.querySelector('#copy-order');
  const text = receiptText(data);

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      backup.hidden = true;
      feedback.textContent = 'Заявка скопирована.';
      return;
    } catch {
      // Some browsers require selecting page text before copying.
    }
  }

  backup.value = text;
  backup.hidden = false;
  backup.focus();
  backup.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    // Leave the selected text available for manual copying.
  }
  if (copied) {
    backup.hidden = true;
    copyButton.focus({ preventScroll: true });
  }
  feedback.textContent = copied ? 'Заявка скопирована.' : 'Текст выделен. Его можно скопировать вручную.';
}

function openReceipt() {
  setSheet('receipt-template', 'Демо KIRIW · Вид для менеджера');
  document.querySelector('#receipt-status').textContent = availabilityStatus;
  appendDetails(document.querySelector('#receipt-buyer'), buyerFields(receipt));
  document.querySelector('#receipt-lines').replaceChildren(...receipt.lines.map(receiptEntry));
  document.querySelector('#receipt-total').textContent = rubles.format(orderTotal(receipt.lines));
  renderOrderNotes('receipt-terms');
  document.querySelector('#copy-order').addEventListener('click', () => copyReceipt(receipt));
  document.querySelector('.continue').addEventListener('click', returnToCatalog);
  presentSheet();
}

function openRequest() {
  if (cart.size === 0 && receipt) openReceipt();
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

tryOrder.disabled = false;
tryOrder.addEventListener('click', () => openPlant(plants.get(26), { size: 'C25', count: 8 }));
cartTrigger.disabled = false;
cartTrigger.addEventListener('click', openRequest);
quickCart.addEventListener('click', openRequest);
renderPhotoCredits();
renderCatalog();

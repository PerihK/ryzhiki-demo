'use strict';

const filters = Array.from(document.querySelectorAll('[data-filter]'));
const catalog = document.querySelector('#catalog');
const results = document.querySelector('#catalog-results');
const resultNote = document.querySelector('#result-note');
const search = document.querySelector('#query');
const containerFilter = document.querySelector('#container-filter');
const stockFilter = document.querySelector('#stock-filter');
const openList = document.querySelector('#open-list');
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
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const integers = new Intl.NumberFormat('ru-RU');
const maxQuantity = DemoStore.maxQuantity;
const pageSize = 8;
const orderMinimum = DemoStore.minimum;
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long', timeZone: 'Europe/Moscow' });

let group = 'all';
let palette = null;
let limit = pageSize;
let draft = {};
try { draft = JSON.parse(sessionStorage.getItem('ryzhiki-customer-draft') || '{}'); } catch { /* Optional storage. */ }
const cart = new Map((draft.lines ?? []).filter(line => line.origin === 'price' || DemoStore.variants.has(line.key)).map(line => [line.key, line]));
const delivery = { project: '', method: 'Самовывоз', date: DemoStore.dateIn(14), ...draft.delivery };
let receipt = DemoStore.read().orders.find(order => order.id === draft.receipt) ?? null;
let opener = null;
let syncSheet = null;

function saveDraft() {
  try {
    sessionStorage.setItem('ryzhiki-customer-draft', JSON.stringify({
      lines: [...cart.values()], delivery, receipt: receipt?.id,
    }));
  } catch { /* The current tab can keep the draft in memory. */ }
}

function managerUrl(id) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('view', 'manager');
  url.searchParams.set('request', id);
  return url.href;
}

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

function productRow(plant, state) {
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
  const stocks = makeElement('span', '', 'product-stock');
  const sizes = plant.sizes.filter(([size]) => !containerFilter.value || size === containerFilter.value);
  const inStock = [];
  for (const [size, price] of sizes) {
    const amount = DemoStore.stock(state, plant.id + ':' + size).available;
    if (amount) inStock.push(price);
    if (!stockFilter.checked || amount) {
      const label = size + ' · ' + (amount ? integers.format(amount) + ' шт.' : 'нет');
      stocks.append(makeElement('span', label, amount ? 'stock-tag' : 'stock-tag stock-empty'));
    }
  }
  identity.append(stocks);

  const meta = makeElement('span', '', 'product-meta');
  const lowest = Math.min(...(inStock.length ? inStock : sizes.map(([,price])=>price)));
  const from = sizes.length > 1 ? 'от ' : '';
  meta.append(makeElement('span', from + rubles.format(lowest), 'product-price'),
    makeElement('span', 'Выбрать', 'product-open'));
  button.append(identity, meta);
  return button;
}

function renderCatalog() {
  if (location.hash === '#price') return;
  const query = normalize(search.value);
  const state = DemoStore.read();
  const scope = palette ? palettes[palette].ids.map(id => plants.get(id)) : orderedPlants;
  const matching = scope.filter(plant => {
    const matchesGroup = group === 'all' || plant.group === group;
    const label = normalize([plant.kind, plantKind(plant), plant.name, plant.note].join(' '));
    const matchingSizes = plant.sizes.filter(([size]) => !containerFilter.value || size === containerFilter.value);
    const hasEligibleSize = matchingSizes.some(([size]) => !stockFilter.checked || DemoStore.stock(state, plant.id + ':' + size).available > 0);
    return matchesGroup && hasEligibleSize && label.includes(query);
  });

  results.replaceChildren(...matching.slice(0, limit).map(plant => productRow(plant, state)));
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
  containerFilter.value = '';
  stockFilter.checked = false;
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
  syncSheet = null;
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
  if (location.hash === '#price') {
    sheet.close();
    return;
  }
  opener = document.querySelector('#catalog-title');
  sheet.close();
  catalog.scrollIntoView();
}

function updateCartButtons() {
  saveDraft();
  const count = Array.from(cart.values()).reduce((total, line) => total + line.count, 0);
  cartCount.hidden = count === 0;
  cartCount.textContent = integers.format(count);
  cartTrigger.setAttribute('aria-label', count
    ? 'Оптовая заявка, ' + integers.format(count) + ' шт.'
    : 'Оптовая заявка');

  quickCart.hidden = count === 0 && !receipt;
  quickCart.textContent = count ? 'Заявка · ' + integers.format(count) + ' шт.' : 'Тестовая заявка';
  window.dispatchEvent(new Event('ryzhiki-cart-change'));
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
  const firstInStock = plant.sizes.find(([size]) => DemoStore.stock(DemoStore.read(), plant.id + ':' + size).available > 0)?.[0];
  const selectedSize = initial.size ?? firstInStock ?? plant.sizes[0][0];
  const stockLabels = new Map();
  plant.sizes.forEach(([size], index) => {
    const label = makeElement('label');
    const radio = makeElement('input');
    radio.type = 'radio';
    radio.name = 'container';
    radio.value = size;
    radio.checked = size === selectedSize;
    const badge = makeElement('small', '', 'size-stock');
    badge.id = 'stock-option-' + index;
    badge.setAttribute('aria-hidden', 'true');
    radio.setAttribute('aria-describedby', badge.id);
    const choice = makeElement('span', size);
    choice.append(badge);
    stockLabels.set(size, badge);
    label.append(radio, choice);
    options.append(label);
  });

  const form = document.querySelector('#plant-form');
  const quantity = document.querySelector('#quantity');
  const quantityError = document.querySelector('#quantity-error');
  const invalidQuantityMessage = quantityError.textContent;
  const unit = document.querySelector('#unit-price');
  const total = document.querySelector('#plant-total');
  const prices = new Map(plant.sizes);
  const stockHint = document.querySelector('#variant-stock');
  const fill = document.querySelector('#fill-minimum');
  const add = form.querySelector('[type=submit]');
  let recommended = 0;
  quantity.value = String(initial.count ?? 1);

  function render(count = inputQuantity(quantity)) {
    const size = form.elements.container.value;
    const price = prices.get(size);
    const key = plant.id + ':' + size;
    const state = DemoStore.read();
    const stock = DemoStore.stock(state, key).available;
    const already = cart.get(key)?.count ?? 0;
    const room = Math.max(0, Math.min(maxQuantity - already, stock - already));
    const missing = Math.max(0, orderMinimum - orderTotal(cart.values()));
    recommended = Math.ceil(missing / price);
    for (const [optionSize, badge] of stockLabels) {
      const count = DemoStore.stock(state, plant.id + ':' + optionSize).available;
      badge.textContent = count ? integers.format(count) + ' шт.' : 'нет';
    }
    stockHint.textContent = stock
      ? 'Доступно ' + integers.format(stock) + ' шт.' + (already ? ' · В заявке ' + integers.format(already) + ' шт.' : '')
      : 'Этот контейнер сейчас недоступен.';
    stockHint.classList.toggle('stock-warning', !stock || count > room);
    fill.hidden = recommended <= (count ?? 0) || recommended > room;
    if (!fill.hidden) fill.textContent = 'Подставить ' + integers.format(recommended) + ' шт. до минимума';
    unit.textContent = rubles.format(price);
    total.value = count === null ? '—' : rubles.format(count * price);
    add.disabled = count !== null && count > room;
    if (count !== null && count > room) showQuantityError('Можно добавить до ' + integers.format(room) + ' шт.');
    else if (count !== null) showQuantityError('');
    return { size, price, count, room };
  }

  function showQuantityError(message) {
    quantityError.textContent = message;
    quantityError.hidden = !message;
    if (message) quantity.setAttribute('aria-invalid', 'true');
    else quantity.removeAttribute('aria-invalid');
  }

  const updateQuantity = bindQuantity(quantity.closest('.quantity-control'), count => {
    render(count);
  });
  options.addEventListener('change', updateQuantity);
  fill.addEventListener('click', () => {
    quantity.value = String(recommended);
    updateQuantity();
    add.focus({ preventScroll: true });
  });
  quantity.addEventListener('blur', () => {
    if (inputQuantity(quantity) === null) showQuantityError(invalidQuantityMessage);
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const { size, price, count, room } = render();
    const key = plant.id + ':' + size;
    const combined = (cart.get(key)?.count ?? 0) + (count ?? 0);
    if (count === null || count > room) {
      showQuantityError(count === null
        ? invalidQuantityMessage
        : 'Можно добавить до ' + integers.format(room) + ' шт.');
      quantity.focus();
      return;
    }

    const previous = cart.get(key);
    cart.set(key, { ...(previous?.origin === 'price' ? previous : { key, name: plant.name, size, price }), count: combined });
    updateCartButtons();
    openCart();
  });

  updateQuantity();
  syncSheet = updateQuantity;
  presentSheet();
}

function orderTotal(lines) {
  return DemoStore.sum(Array.from(lines));
}

function lineSize(line) {
  return [line.size, line.dimension].filter(Boolean).join(' · ');
}

function priceSource(lines) {
  const editions = [...new Set(Array.from(lines, line =>
    line.origin === 'price' ? line.edition : ORIGINAL_WHOLESALE_PRICE.edition))].filter(Boolean);
  return editions.length ? 'Цены из прайса от ' + editions.join(', ') + '.'
    : 'Цены из оптового прайса.';
}

function orderNotes(lines) {
  return [
    'В демо минимум ' + rubles.format(orderMinimum) + ' считается по сумме позиций без НДС до скидки.',
    priceSource(lines) + ' Наличие, скидку и условия подтверждает питомник.',
    'После подтверждения заказа потребуется предоплата 20% для бронирования растений.',
    'Тестовая заявка доступна в кабинете этого браузера. Реальной оплаты и отправки нет.',
  ];
}

function renderOrderNotes(id, lines) {
  const block = document.getElementById(id);
  block.replaceChildren(...orderNotes(lines).map(note => makeElement('p', note)));
}

function cartRow(line, updateLine, removeLine) {
  const row = document.querySelector('#cart-line-template').content.firstElementChild.cloneNode(true);
  row.querySelector('.cart-plant').textContent = line.name;
  const description = line.name + ', ' + lineSize(line);
  const input = row.querySelector('input');
  row.dataset.key = line.key;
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
  const fill = document.querySelector('#cart-fill');
  const project = document.querySelector('#customer-project');
  const method = document.querySelector('#customer-method');
  const date = document.querySelector('#customer-date');
  let suggestion;
  let sending = false;

  project.value = delivery.project;
  method.value = delivery.method;
  date.value = delivery.date;
  date.min = DemoStore.dateIn(0);
  for (const field of [project, method, date]) field.addEventListener('input', () => {
    Object.assign(delivery, { project: project.value, method: method.value, date: date.value });
    refresh();
  });

  function refresh() {
    const amount = orderTotal(cart.values());
    const state = DemoStore.read();
    const valid = invalidLines.size === 0;
    const remaining = Math.max(0, orderMinimum - amount);
    const shortages = [];
    const missing = [];
    const candidates = [];

    for (const row of lines.children) {
      const line = cart.get(row.dataset.key);
      const fromPrice = line.origin === 'price';
      const current = fromPrice && WholesalePrice.current().byKey.get(line.key);
      const unavailable = fromPrice && !current;
      const available = fromPrice ? maxQuantity : DemoStore.stock(state, line.key).available;
      const shortage = unavailable || line.count > available;
      const extra = Math.ceil(remaining / line.price);
      row.classList.toggle('cart-shortage', shortage);
      row.querySelector('.cart-details').textContent = lineSize(line) + ' · ' + rubles.format(line.price)
        + ' за шт. без НДС' + (fromPrice ? '' : ' · Демо-остаток ' + integers.format(available));
      row.querySelector('.cart-amount').textContent = invalidLines.has(line.key) ? '—' : rubles.format(line.price * line.count);
      if (unavailable) missing.push(line.name + ' ' + lineSize(line));
      else if (shortage) shortages.push(line.name + ' ' + lineSize(line));
      if (!unavailable && remaining && extra <= Math.min(available, maxQuantity) - line.count) {
        candidates.push({ row, line, extra, value: extra * line.price });
      }
    }

    suggestion = candidates.sort((a,b)=>a.value-b.value || a.extra-b.extra)[0];
    fill.hidden = !valid || shortages.length > 0 || missing.length > 0 || !suggestion;
    if (!fill.hidden) fill.textContent = 'Добавить ' + integers.format(suggestion.extra) + ' шт. ' + suggestion.line.name + ' ' + suggestion.line.size;
    total.value = valid ? rubles.format(amount) : '—';
    if (!valid) minimum.textContent = 'Укажите количество от 1 до ' + integers.format(maxQuantity) + ' для каждой позиции.';
    else if (missing.length) minimum.textContent = 'Позиции сняты с прайса. Уберите из заявки: ' + missing.join(', ') + '.';
    else if (shortages.length) minimum.textContent = 'Проверьте остаток: ' + shortages.join(', ') + '.';
    else if (remaining) minimum.textContent = 'До минимума ' + rubles.format(remaining);
    else if (!date.value || !date.validity.valid) minimum.textContent = 'Укажите актуальную дату получения.';
    else minimum.textContent = '';
    description.textContent = cart.size ? 'Количество можно изменить прямо здесь.' : 'Выберите растения в оптовом прайсе или каталоге.';
    submit.disabled = sending || !valid || remaining > 0 || shortages.length > 0 || missing.length > 0 || !date.value || !date.validity.valid;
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
  renderOrderNotes('cart-terms', cart.values());
  refresh();

  fill.addEventListener('click', () => {
    if (!suggestion) return;
    const input = suggestion.row.querySelector('input');
    input.value = String(suggestion.line.count + suggestion.extra);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    submit.focus({ preventScroll: true });
  });

  submit.addEventListener('click', async () => {
    refresh();
    if (submit.disabled) return;
    sending = true;
    refresh();
    try {
      receipt = await DemoStore.createOrder([...cart.values()], { ...delivery, project: project.value.trim() });
      cart.clear();
      updateCartButtons();
      if (sheet.open && submit.isConnected) openReceipt();
    } catch (error) {
      sending = false;
      refresh();
      minimum.textContent = error.message;
    }
  });
  syncSheet = refresh;

  bindContinue();
  presentSheet();
}

function lineFields(line) {
  return [
    ['Сорт', line.name],
    ['Контейнер', line.size],
    ...(line.dimension ? [['Размер', line.dimension]] : []),
    ['Количество', integers.format(line.count) + ' шт.'],
    ['Цена за шт. без НДС', rubles.format(line.price)],
    ['Сумма без НДС', rubles.format(line.count * line.price)],
    ...(line.confirmed !== line.count ? [['К согласованию', integers.format(line.confirmed) + ' шт.']] : []),
  ];
}

function buyerFields(data) {
  return [
    ['Покупатель (демо)', data.buyer.company],
    ['Контакт', data.buyer.name],
    ['Телефон', data.buyer.phone],
    ['Email', data.buyer.email],
    ['Проект', data.project || '—'],
    ['Получение', data.method],
    ['Желаемая дата получения', dateFormat.format(new Date(data.date + 'T12:00:00Z'))],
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
    'Демо KIRIW · Тестовая оптовая заявка ' + data.id + ' для питомника «Рыжики»',
    'Статус — ' + DemoStore.statuses[data.status],
    formatFields(buyerFields(data)),
    'Позиции заявки\n\n' + positions,
    'Итого запрошено без НДС — ' + rubles.format(orderTotal(data.lines)),
    ...(data.note ? ['Комментарий менеджера — ' + data.note] : []),
    orderNotes(data.lines).join('\n'),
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
  receipt = DemoStore.read().orders.find(order => order.id === receipt.id) ?? receipt;
  setSheet('receipt-template', 'Демо KIRIW · ' + receipt.id);
  const status = document.querySelector('#receipt-status');
  const agreement = document.querySelector('#receipt-agreement');
  const manager = document.querySelector('#receipt-manager');
  const lines = document.querySelector('#receipt-lines');
  const amount = document.querySelector('#receipt-total');
  manager.href = managerUrl(receipt.id);
  if (!DemoStore.persistent()) manager.hidden = true;
  appendDetails(document.querySelector('#receipt-buyer'), buyerFields(receipt));

  function renderReceipt() {
    receipt = DemoStore.read().orders.find(order => order.id === receipt.id) ?? receipt;
    status.textContent = DemoStore.statuses[receipt.status];
    agreement.hidden = !receipt.note;
    agreement.textContent = receipt.note ? 'Комментарий менеджера: ' + receipt.note : '';
    lines.replaceChildren(...receipt.lines.map(receiptEntry));
    amount.textContent = rubles.format(orderTotal(receipt.lines));
  }

  syncSheet = renderReceipt;
  renderReceipt();
  renderOrderNotes('receipt-terms', receipt.lines);
  document.querySelector('#copy-order').addEventListener('click', () => copyReceipt(receipt));
  bindContinue();
  presentSheet();
}

function openRequest() {
  if (cart.size === 0 && receipt) openReceipt();
  else openCart();
}

function bindContinue() {
  const button = document.querySelector('.continue');
  if (location.hash === '#price') button.textContent = 'К прайсу';
  button.addEventListener('click', returnToCatalog);
}

document.querySelectorAll('[data-garden-plant]').forEach(button => {
  button.addEventListener('click', () => openPlant(plants.get(Number(button.dataset.gardenPlant))));
});

results.addEventListener('click', event => {
  const button = event.target.closest('[data-product]');
  if (button) openPlant(plants.get(Number(button.dataset.product)), { size: containerFilter.value || undefined });
});

document.querySelector('#close-sheet').addEventListener('click', () => sheet.close());
sheet.addEventListener('click', event => {
  if (event.target === sheet) sheet.close();
});
sheet.addEventListener('close', () => {
  const target = opener?.isConnected && !opener.hidden ? opener : cartTrigger;
  target.focus({ preventScroll: true });
  opener = null;
  syncSheet = null;
});

function parsePlantList(text) {
  const entries = new Map();
  const errors = [];
  const state = DemoStore.read();
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    const parts = line.split(line.includes('\t') ? '\t' : ';').map(value => value.trim());
    if (index === 0 && parts.length === 3 && /^(сорт|наименование)$/i.test(parts[0])) return;
    const [name, rawSize, amount] = parts;
    const size = rawSize?.toUpperCase().replaceAll('С','C');
    const plant = PRICE_CATALOG.find(item => [item.name, item.note, item.kind + ' ' + item.name].some(value => normalize(value) === normalize(name)));
    const key = plant?.id + ':' + size;
    const variant = DemoStore.variants.get(key);
    const count = inputQuantity({ value: amount ?? '' });
    if (parts.length !== 3 || !variant || count === null) {
      errors.push('Строка ' + (index + 1) + ' · Проверьте сорт, контейнер и количество.');
      return;
    }
    const combined = (entries.get(key)?.count ?? 0) + count;
    const available = DemoStore.stock(state, key).available - (cart.get(key)?.count ?? 0);
    if (combined > available) {
      errors.push('Строка ' + (index + 1) + ' · ' + variant.name + ' ' + size + ': можно добавить ' + Math.max(0, available) + ' шт.');
      return;
    }
    entries.set(key, { key, name: variant.name, size, price: variant.price, count: combined });
  });
  return { entries, errors };
}

function addCartEntries(entries) {
  for (const [key, line] of entries) {
    const previous = cart.get(key);
    cart.set(key, { ...(previous?.origin === 'price' ? previous : line), count: line.count + (previous?.count ?? 0) });
  }
  updateCartButtons();
  openCart();
}

function openPlantList() {
  setSheet('list-template', 'Демо KIRIW · Ведомость');
  const area = document.querySelector('#list-input');
  const text = document.querySelector('#list-feedback');
  const rows = document.querySelector('#list-preview');
  const add = document.querySelector('#add-list');

  function reset() {
    text.hidden = true;
    rows.replaceChildren();
    add.disabled = true;
  }

  function check() {
    const { entries, errors } = parsePlantList(area.value);
    text.hidden = false;
    text.classList.toggle('field-error', errors.length > 0 || entries.size === 0);
    text.textContent = errors.length ? errors.join('\n')
      : entries.size ? 'Сумма списка ' + rubles.format(orderTotal(entries.values())) + ' без НДС.'
        : 'Вставьте хотя бы одну строку.';
    rows.replaceChildren(...[...entries.values()].map(line =>
      makeElement('li', line.name + ' · ' + line.size + ' · ' + integers.format(line.count) + ' шт. · ' + rubles.format(line.price * line.count))));
    add.disabled = errors.length > 0 || entries.size === 0;
    return { entries, errors };
  }

  area.addEventListener('input', reset);
  document.querySelector('#list-example').addEventListener('click', () => {
    area.value = 'Angels Blush; C3; 24\nBobo; C3; 20';
    check();
  });
  document.querySelector('#check-list').addEventListener('click', check);
  add.addEventListener('click', () => {
    const { entries, errors } = check();
    if (errors.length || !entries.size) return;
    addCartEntries(entries);
  });
  presentSheet();
}

for (const size of [...new Set([...DemoStore.variants.values()].map(variant => variant.size))].sort((a,b)=>parseInt(a.slice(1))-parseInt(b.slice(1)))) {
  containerFilter.append(new Option(size, size));
}
for (const filter of [containerFilter, stockFilter]) filter.addEventListener('change', () => {
  limit = pageSize;
  renderCatalog();
});
openList.addEventListener('click', openPlantList);
window.addEventListener('hashchange', event => {
  if (new URL(event.oldURL).hash === '#price') renderCatalog();
});
const heroStockButton = document.querySelector('#hero-stock-open');

function renderHeroStock() {
  const state = DemoStore.read();
  document.querySelectorAll('[data-hero-stock]').forEach(cell => {
    const available = DemoStore.stock(state, '26:' + cell.dataset.heroStock).available;
    cell.textContent = integers.format(available) + ' шт.';
  });
}

heroStockButton.disabled = false;
heroStockButton.addEventListener('click', () => openPlant(plants.get(26)));
cartTrigger.disabled = false;
cartTrigger.addEventListener('click', openRequest);
quickCart.addEventListener('click', openRequest);
DemoStore.subscribe(() => {
  renderHeroStock();
  renderCatalog();
  if (sheet.open) syncSheet?.();
});
renderPhotoCredits();
renderHeroStock();
renderCatalog();

function refreshCartPrices() {
  const price = WholesalePrice.current();
  for (const [key, line] of cart) {
    const current = price.byKey.get(key);
    if (line.origin === 'price' && current) Object.assign(line, current);
  }
  if (sheet.open && document.querySelector('#cart-terms')) {
    renderOrderNotes('cart-terms', cart.values());
    syncSheet?.();
  } else updateCartButtons();
}

window.addEventListener(WholesalePrice.changeEvent, refreshCartPrices);
refreshCartPrices();

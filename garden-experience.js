'use strict';

(() => {
  if (!document.documentElement.classList.contains('garden-route')) return;

  const edition = document.querySelector('#garden-experience');
  const photo = document.querySelector('#scene-image');
  const markers = document.querySelector('#scene-points');
  const caption = document.querySelector('#scene-caption');
  const inspector = document.querySelector('.scene-inspector');
  const plantName = document.querySelector('#scene-plant-name');
  const plantPhoto = document.querySelector('#scene-plant-photo');
  const sizeOptions = document.querySelector('#scene-size-options');
  const quantity = document.querySelector('#scene-quantity');
  const lineTotal = document.querySelector('#scene-single-total');
  const addPlant = document.querySelector('#scene-add-plant');
  const plantFeedback = document.querySelector('#scene-single-feedback');
  const planLines = document.querySelector('#scene-plan-lines');
  const planTotal = document.querySelector('#scene-plan-total');
  const planFeedback = document.querySelector('#scene-plan-feedback');
  const addPlan = document.querySelector('#scene-add-plan');
  const sceneTabs = [...document.querySelectorAll('[data-scene]')];
  const originalCount = document.querySelector('#cart-count');
  const editionCount = document.querySelector('#edition-count');

  const scenes = {
    pines: {
      image: 'haaga-park-1660.webp',
      srcset: './assets/haaga-park-840.webp 840w, ./assets/haaga-park-1660.webp 1660w',
      width: 1660, height: 1245,
      alt: 'Деревянная тропа в сосновом лесу рядом с цветущими рододендронами',
      photoTitle: 'Хаага, Хельсинки',
      reference: 'Фото-референс · парк рододендронов Хаага',
      source: 'https://commons.wikimedia.org/wiki/File:Haaga_Rhododendron_Park_2018-2.jpg',
      author: 'Rutlandbaconsouthamptonshakespeare',
      license: 'https://creativecommons.org/licenses/by-sa/4.0/',
      intro: 'Два розовых рододендрона вдоль лесной тропы. Ведомость — пример закупки по мотивам фотографии.',
      items: [
        { id: 215, size: 'C10', count: 4, x: 53, y: 59, note: 'В этой схеме — группа вдоль тропы, на виду с прохода.' },
        { id: 214, size: 'C10', count: 4, x: 78, y: 44, note: 'В этой схеме — второй ряд посадки, ближе к стволам.' },
      ],
    },
    edge: {
      image: 'garden-1774.webp',
      srcset: './assets/garden-960.webp 960w, ./assets/garden-1774.webp 1774w',
      width: 1774, height: 887,
      alt: 'Гравийная тропа среди сосен и кремовых соцветий гортензий',
      photoTitle: 'Эскиз посадки',
      reference: 'Визуализация посадки · Демо KIRIW',
      intro: 'Светлые метёлки по краю дорожки. В исходной ведомости 44 растения трёх сортов в C3.',
      items: [
        { id: 26, size: 'C3', count: 24, x: 71, y: 58, note: 'В этой схеме — самая большая группа у изгиба дорожки.' },
        { id: 78, size: 'C3', count: 12, x: 61, y: 36, note: 'В этой схеме — светлая группа в средней части посадки.' },
        { id: 33, size: 'C3', count: 8, x: 41, y: 75, note: 'В этой схеме — компактная группа на переднем плане.' },
      ],
    },
  };

  let sceneKey = 'pines';
  let selectedItem = scenes[sceneKey].items[0];
  let selectedSize = selectedItem.size;
  const planDrafts = new Map();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function availableToAdd(state, key) {
    return Math.max(0, DemoStore.stock(state, key).available - (cart.get(key)?.count ?? 0));
  }

  function renderPlantOrder() {
    const state = DemoStore.read();
    const key = selectedItem.id + ':' + selectedSize;
    const item = DemoStore.variants.get(key);
    const count = inputQuantity(quantity);
    const available = availableToAdd(state, key);
    const valid = count !== null && count <= available;

    sizeOptions.querySelectorAll('[data-variant]').forEach(label => {
      const room = DemoStore.stock(state, label.dataset.variant).available;
      label.querySelector('[data-room]').textContent = room ? integers.format(room) + ' шт.' : 'Нет';
      label.classList.toggle('size-unavailable', room === 0);
    });

    lineTotal.value = count === null ? '—' : rubles.format(item.price * count);
    addPlant.disabled = !valid;
    if (valid) quantity.removeAttribute('aria-invalid');
    else quantity.setAttribute('aria-invalid', 'true');

    const unit = rubles.format(item.price) + ' за шт.';
    const inCart = cart.get(key)?.count ?? 0;
    let hint;
    if (!available) hint = inCart ? 'Весь доступный остаток уже в заявке.' : 'Этот контейнер сейчас недоступен.';
    else if (count === null) hint = 'Укажите количество от 1 до ' + integers.format(available) + ' шт.';
    else if (count > available) hint = 'Можно добавить до ' + integers.format(available) + ' шт.';
    else hint = unit + ' · ' + (inCart ? 'К добавлению до ' : 'Доступно ') + integers.format(available) + ' шт.';
    plantFeedback.textContent = hint;
    plantFeedback.classList.toggle('scene-warning', !valid);
  }

  function selectPlant(item, userAction = false) {
    selectedItem = item;
    selectedSize = item.size;
    const plant = plants.get(item.id);
    const image = PLANT_PHOTOS[item.id];
    plantName.textContent = plant.name;
    document.querySelector('#scene-plant-kind').textContent = plantKind(plant);
    document.querySelector('#scene-plant-note').textContent = item.note;
    plantPhoto.hidden = !image;
    if (image) plantPhoto.src = './assets/plants/' + image.file + '-thumb.webp';
    else plantPhoto.removeAttribute('src');
    quantity.value = String(item.count);
    sizeOptions.replaceChildren(...plant.sizes.map(([size]) => {
      const label = makeElement('label', '', 'scene-size');
      const input = makeElement('input');
      input.type = 'radio';
      input.name = 'scene-container';
      input.value = size;
      input.checked = size === selectedSize;
      label.dataset.variant = plant.id + ':' + size;
      const copy = makeElement('span');
      const name = makeElement('strong', size);
      const stock = makeElement('small');
      stock.dataset.room = '';
      stock.setAttribute('aria-hidden', 'true');
      copy.append(name, stock);
      label.append(input, copy);
      return label;
    }));

    markers.querySelectorAll('[data-point]').forEach(point => {
      point.setAttribute('aria-pressed', String(Number(point.dataset.point) === item.id));
    });
    renderPlantOrder();
    if (userAction && matchMedia('(max-width: 840px)').matches) {
      inspector.scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth', block: 'nearest' });
    }
  }

  function positionRow(item) {
    const plant = plants.get(item.id);
    const key = item.id + ':' + item.size;
    const row = makeElement('li', '', 'scene-plan-row');
    row.dataset.variant = key;
    const identity = makeElement('div', '', 'scene-plan-id');
    const thumb = PLANT_PHOTOS[item.id];
    if (thumb) {
      const image = makeElement('img');
      image.src = './assets/plants/' + thumb.file + '-thumb.webp';
      image.alt = '';
      image.width = 180;
      image.height = 180;
      image.loading = 'lazy';
      identity.append(image);
    }
    const name = makeElement('div');
    name.append(makeElement('strong', plant.name), makeElement('p', item.size, 'plan-kind'));
    const stock = makeElement('small');
    stock.dataset.planRoom = '';
    name.append(stock);
    identity.append(name);

    const label = makeElement('label', 'Шт.');
    const input = makeElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.maxLength = 4;
    input.value = planDrafts.get(sceneKey)?.[key] ?? String(item.count);
    input.setAttribute('aria-label', 'Количество ' + plant.name + ' ' + item.size);
    label.append(input);
    const subtotal = makeElement('p', '', 'scene-row-subtotal');
    row.append(identity, label, subtotal);
    return row;
  }

  function renderPlan() {
    const state = DemoStore.read();
    const draft = {};
    const requested = [];
    let amount = 0;
    let error = '';
    for (const row of planLines.children) {
      const key = row.dataset.variant;
      const item = DemoStore.variants.get(key);
      const input = row.querySelector('input');
      const count = /^[0-9]+$/.test(input.value) ? Number(input.value) : null;
      const available = availableToAdd(state, key);
      const inCart = cart.get(key)?.count ?? 0;
      const valid = count !== null && count <= available && count <= maxQuantity;
      draft[key] = input.value;
      if (valid) input.removeAttribute('aria-invalid');
      else {
        input.setAttribute('aria-invalid', 'true');
        error ||= item.name + ' ' + item.size + ' · ' + (count === null
          ? 'укажите целое количество.'
          : 'можно добавить до ' + integers.format(available) + ' шт.');
      }

      row.querySelector('[data-plan-room]').textContent = (inCart ? 'Можно добавить ' : 'Доступно ') + integers.format(available) + ' шт.';
      row.querySelector('.scene-row-subtotal').textContent = count === null ? '—' : rubles.format(item.price * count);
      if (count > 0) requested.push([item.name, item.size, count]);
      amount += item.price * (count ?? 0);
    }

    planDrafts.set(sceneKey, draft);
    planTotal.value = rubles.format(amount);
    addPlan.disabled = !!error || !requested.length;
    planFeedback.classList.toggle('scene-warning', !!error);
    const toMinimum = Math.max(0, orderMinimum - amount - orderTotal(cart.values()));
    planFeedback.textContent = error || (!requested.length ? 'Укажите количество хотя бы для одного сорта.'
      : toMinimum ? 'До оптового минимума после добавления ' + rubles.format(toMinimum) + '.'
        : '');
    return { requested, error };
  }

  function selectScene(key) {
    const scene = scenes[key];
    sceneKey = key;
    sceneTabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.scene === key)));
    photo.width = scene.width;
    photo.height = scene.height;
    photo.alt = scene.alt;
    photo.srcset = scene.srcset;
    photo.src = './assets/' + scene.image;
    document.querySelector('#scene-photo-title').textContent = scene.photoTitle;
    caption.replaceChildren(makeElement('span', scene.reference));

    if (scene.source) {
      const attribution = makeElement('span', '', 'scene-credit');
      attribution.append(
        photoLink(scene.source, scene.author), ' · ', photoLink(scene.license, 'CC BY-SA 4.0'),
        ' · ', photoLink('./assets/haaga-park-3840.webp', 'Фото 4K'),
      );
      caption.append(attribution);
    }

    markers.replaceChildren(...scene.items.map(item => {
      const marker = makeElement('button', '', 'scene-point');
      marker.type = 'button';
      marker.dataset.point = item.id;
      marker.style.setProperty('--point-x', item.x + '%');
      marker.style.setProperty('--point-y', item.y + '%');
      marker.append(makeElement('span', plants.get(item.id).name));
      marker.addEventListener('click', () => selectPlant(item, true));
      return marker;
    }));

    document.querySelector('#scene-plan-intro').textContent = scene.intro;
    planLines.replaceChildren(...scene.items.map(positionRow));
    selectPlant(scene.items[0]);
    renderPlan();
  }

  function addToOrder(lines, feedback) {
    const { entries, errors } = parsePlantList(lines.map(line => line.join('\t')).join('\n'));
    if (errors.length) {
      feedback.textContent = errors.join(' ');
      feedback.classList.add('scene-warning');
      return;
    }
    if (!entries.size) return;
    addCartEntries(entries);
    renderPlantOrder();
    renderPlan();
  }

  function syncBadge() {
    editionCount.hidden = originalCount.hidden;
    editionCount.textContent = originalCount.textContent;
  }

  edition.hidden = false;
  if (location.hash !== '#price') document.title = 'Сад, который можно собрать · Рыжики';
  sceneTabs.forEach(tab => tab.addEventListener('click', () => selectScene(tab.dataset.scene)));
  quantity.addEventListener('input', renderPlantOrder);
  sizeOptions.addEventListener('change', event => {
    selectedSize = event.target.value;
    renderPlantOrder();
  });
  document.querySelector('#scene-plant-form').addEventListener('submit', event => {
    event.preventDefault();
    renderPlantOrder();
    if (!addPlant.disabled) addToOrder([[plants.get(selectedItem.id).name, selectedSize, inputQuantity(quantity)]], plantFeedback);
  });
  planLines.addEventListener('input', renderPlan);
  document.querySelector('#scene-plan-form').addEventListener('submit', event => {
    event.preventDefault();
    const { requested, error } = renderPlan();
    if (!error) addToOrder(requested, planFeedback);
  });

  document.querySelector('#edition-cart').addEventListener('click', openRequest);
  new MutationObserver(syncBadge).observe(originalCount, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  DemoStore.subscribe(() => {
    renderPlantOrder();
    renderPlan();
  });
  syncBadge();
  selectScene(sceneKey);
})();

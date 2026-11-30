'use strict';

(() => {
  if (new URLSearchParams(location.search).get('view') === 'manager') return;

  const screen = document.querySelector('#price');
  const groups = screen.querySelector('#price-group');
  const query = screen.querySelector('#price-query');
  const rows = screen.querySelector('#price-rows');
  const edition = screen.querySelector('#price-edition');
  const selected = screen.querySelector('#price-selected');
  const count = screen.querySelector('#price-cart-count');
  const total = screen.querySelector('#price-total');
  const minimum = screen.querySelector('#price-minimum');
  const review = screen.querySelector('#price-review');
  const resultsNote = screen.querySelector('#price-results');
  const homeTitle = document.title;
  let chosenOnly = false;
  let active;
  const fields = new Map();

  function updateRoute() {
    const before = document.documentElement.classList.contains('price-route');
    const show = location.hash === '#price';
    document.documentElement.classList.toggle('price-route', show);
    if (show) {
      if (!active) renderPrice();
      document.title = 'Оптовый прайс · Рыжики · Демо KIRIW';
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (!before) screen.querySelector('h1').focus({ preventScroll: true });
    } else if (before) {
      document.title = new URLSearchParams(location.search).get('view') === 'garden'
        ? 'Сад, который можно собрать · Рыжики' : homeTitle;
      const destination = document.getElementById(location.hash.slice(1));
      destination?.scrollIntoView({ behavior: 'instant' });
    }
  }

  function syncSummary() {
    const order = [...cart.values()];
    const pieces = order.reduce((sum, line) => sum + line.count, 0);
    const amount = orderTotal(order);
    const remaining = orderMinimum - amount;
    count.textContent = order.length
      ? 'Позиций ' + integers.format(order.length) + ' · ' + integers.format(pieces) + ' шт.'
      : 'Позиции не выбраны';
    total.replaceChildren(rubles.format(amount) + ' ', makeElement('small', 'без НДС'));
    minimum.textContent = remaining > 0
      ? (amount ? 'До минимума ' + rubles.format(remaining) : 'Минимум ' + rubles.format(orderMinimum))
      : '';
    minimum.hidden = remaining <= 0;
    review.disabled = order.length === 0;

    const chosen = order.filter(line => active.byKey.has(line.key)).length;
    selected.hidden = !chosen && !chosenOnly;
    selected.textContent = 'Выбранные' + (chosen ? ' (' + integers.format(chosen) + ')' : '');
    for (const [key, field] of fields) {
      const quantity = cart.get(key)?.count ?? 0;
      field.closest('tr').classList.toggle('has-quantity', quantity > 0);
      if (field !== document.activeElement) field.value = quantity || '';
    }
  }

  function renderRow(item) {
    const row = makeElement('tr');
    row.dataset.priceKey = item.key;
    const name = makeElement('th', item.title, 'price-name');
    name.scope = 'row';
    const spec = makeElement('td', '', 'price-spec');
    spec.append(makeElement('span', 'Контейнер', 'price-mobile-label'), makeElement('span', item.size));
    if (item.dimension) spec.append(makeElement('span', 'Размер ' + item.dimension, 'price-dimension'));
    const unit = makeElement('td', '', 'price-unit');
    unit.append(makeElement('span', 'За шт.', 'price-mobile-label'), makeElement('span', rubles.format(item.price)));
    const quantity = makeElement('td', '', 'price-quantity');
    const label = makeElement('label');
    const field = makeElement('input');
    field.type = 'text';
    field.inputMode = 'numeric';
    field.autocomplete = 'off';
    field.maxLength = 4;
    field.placeholder = '0';
    field.setAttribute('aria-label', 'Количество, шт. — ' + item.title + ', ' + lineSize(item));
    label.append(makeElement('span', 'Количество', 'price-mobile-label'), field);
    quantity.append(label);
    row.append(name, spec, unit, quantity);
    fields.set(item.key, field);

    field.addEventListener('input', () => {
      field.value = field.value.replace(/\D/g, '').slice(0, 4);
      const value = Number(field.value);
      if (value) cart.set(item.key, { ...item, count: value });
      else cart.delete(item.key);
      updateCartButtons();
    });
    field.addEventListener('change', () => {
      if (field.value) field.value = Number(field.value) || '';
    });
    return row;
  }

  function renderRows() {
    fields.clear();
    const currentGroup = groups.value;
    const terms = WholesalePrice.normal(query.value).split(' ').filter(Boolean);
    let renderedCount = 0;
    const visible = [];
    for (const [index, group] of active.groups.entries()) {
      if (currentGroup !== '' && Number(currentGroup) !== index) continue;
      const matching = group.rows.filter(item => {
        if (chosenOnly && !cart.has(item.key)) return false;
        const label = WholesalePrice.normal(item.title + ' ' + item.size + ' ' + item.dimension);
        return terms.every(term => label.includes(term.replace(/^с(?=\d)/, 'c')));
      });
      if (!matching.length) continue;
      renderedCount += matching.length;
      const section = makeElement('section', '', 'price-group');
      const heading = makeElement('h2', group.name);
      heading.id = 'price-section-' + index;
      section.setAttribute('aria-labelledby', heading.id);
      const table = makeElement('table', '', 'price-table');
      table.setAttribute('aria-labelledby', heading.id);
      const header = table.createTHead().insertRow();
      for (const text of ['Наименование', 'Контейнер / размер', 'Цена за шт.', 'Количество, шт.']) {
        const cell = makeElement('th', text);
        cell.scope = 'col';
        header.append(cell);
      }
      table.createTBody().append(...matching.map(renderRow));
      section.append(heading, table);
      visible.push(section);
    }
    const message = renderedCount ? 'Позиций показано ' + integers.format(renderedCount)
      : chosenOnly ? 'В этом списке нет выбранных позиций. Измените группу или поиск.'
        : 'По этому запросу ничего не найдено.';
    rows.replaceChildren(...(renderedCount ? visible : [makeElement('p', message, 'price-empty')]));
    resultsNote.textContent = message;
    syncSummary();
  }

  function renderPrice() {
    const previous = active?.groups[groups.value]?.name;
    active = WholesalePrice.current();
    const date = active.edition ? 'Редакция от ' + active.edition : active.year ? 'Сезон ' + active.year : 'Оптовые цены';
    edition.textContent = date + ' · Без НДС';
    groups.replaceChildren(new Option('Все группы', ''), ...active.groups.map(({ name }, index) => new Option(name, index)));
    const previousIndex = active.groups.findIndex(group => group.name === previous);
    groups.value = previousIndex < 0 ? '' : String(previousIndex);
    renderRows();
  }

  query.addEventListener('input', renderRows);
  groups.addEventListener('change', renderRows);
  selected.addEventListener('click', () => {
    chosenOnly = !chosenOnly;
    selected.setAttribute('aria-pressed', String(chosenOnly));
    renderRows();
  });
  review.addEventListener('click', openCart);
  screen.querySelector('#price-paste').addEventListener('click', openPlantList);
  window.addEventListener('hashchange', updateRoute);
  window.addEventListener('ryzhiki-cart-change', () => {
    if (!active) return;
    if (chosenOnly && !rows.contains(document.activeElement)) renderRows();
    else syncSummary();
  });
  window.addEventListener(WholesalePrice.changeEvent, () => {
    if (active) renderPrice();
  });
  updateRoute();
})();

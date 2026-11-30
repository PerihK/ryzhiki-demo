'use strict';

(() => {
  const url = new URL(location.href);
  if (url.searchParams.get('view') !== 'manager') return;

  document.querySelector('#shop-view').hidden = true;
  document.querySelector('#manager-view').hidden = false;
  document.title = 'Кабинет менеджера · Рыжики · Демо KIRIW';

  const ordersPanel = document.querySelector('#work-orders');
  const stockPanel = document.querySelector('#work-stock');
  const pricePanel = document.querySelector('#work-price');
  const queue = document.querySelector('#work-queue');
  const card = document.querySelector('#work-card');
  const queueFilter = document.querySelector('#queue-filter');
  const stockQuery = document.querySelector('#stock-query');
  const stockRows = document.querySelector('#stock-rows');
  const moreStock = document.querySelector('#more-stock');
  const tabs = [...document.querySelectorAll('[data-work-tab]')];
  const drafts = new Map();
  const statuses = DemoStore.statuses;
  const stamp = new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Moscow',
  });
  const day = new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'long', timeZone: 'Europe/Moscow',
  });
  const stockDrafts = new Map();
  const stockNotices = new Map();
  let state = DemoStore.read();
  let active = url.searchParams.get('request');
  const initialTab = url.searchParams.get('tab');
  let mode = ['stock', 'price'].includes(initialTab) ? initialTab : 'orders';
  let stockLimit = 8;
  let busy = false;

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== '') node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, className, action) {
    const node = el('button', text, className);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function facts(entries, className = 'work-facts') {
    const list = el('dl', '', className);
    for (const [key, value] of entries) {
      const row = el('div');
      row.append(el('dt', key), el('dd', value));
      list.append(row);
    }
    return list;
  }

  function amountOf(lines, selector = 'count') {
    return rubles.format(DemoStore.sum(lines, selector));
  }

  function recordAddress() {
    if (active) url.searchParams.set('request', active);
    else url.searchParams.delete('request');
    if (mode !== 'orders') url.searchParams.set('tab', mode);
    else url.searchParams.delete('tab');
    history.replaceState(null, '', url);
  }

  function statusBadge(status) {
    const badge = el('span', statuses[status], 'work-status');
    badge.dataset.status = status;
    return badge;
  }

  function getDraft(order) {
    if (!drafts.has(order.id)) {
      drafts.set(order.id, {
        note: order.note,
        quantities: Object.fromEntries(order.lines.map(line => [line.key, String(line.confirmed)])),
      });
    }
    return drafts.get(order.id);
  }

  function render() {
    state = DemoStore.read();
    document.querySelector('#manager-storage').hidden = DemoStore.persistent();
    ordersPanel.hidden = mode !== 'orders';
    stockPanel.hidden = mode !== 'stock';
    pricePanel.hidden = mode !== 'price';
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.workTab === mode)));
    if (mode === 'stock') renderStock();
    if (mode === 'orders') renderOrders();
  }

  function renderOrders() {
    const visible = state.orders.filter(order => !queueFilter.value || order.status === queueFilter.value);
    const selected = visible.find(order => order.id === active) ?? visible[0];
    active = selected?.id ?? null;
    recordAddress();

    const rows = visible.map(order => {
      const item = el('li');
      const select = button('', 'queue-item', () => {
        active = order.id;
        renderOrders();
        if (matchMedia('(max-width: 760px)').matches) card.scrollIntoView({ block: 'start' });
        card.querySelector('h2')?.focus({ preventScroll: true });
      });
      if (order.id === active) select.setAttribute('aria-current', 'true');
      const line = el('span', '', 'queue-item-top');
      line.append(el('strong', order.id), el('span', amountOf(order.lines)));
      select.append(line, el('span', order.project || order.buyer.company, 'queue-item-name'), statusBadge(order.status));
      item.append(select);
      return item;
    });
    queue.replaceChildren(...rows);

    if (selected) renderOrder(selected);
    else card.replaceChildren(el('p', 'В этом статусе пока нет заявок.', 'work-muted'));
  }

  function getQuantities(form) {
    return Object.fromEntries([...form.querySelectorAll('[data-line]')].map(input => [
      input.dataset.line, /^[0-9]+$/.test(input.value) ? Number(input.value) : null,
    ]));
  }

  function downloadOrder(order) {
    const rows = [
      ['Демо KIRIW', order.id, statuses[order.status]],
      ['Покупатель', order.buyer.company],
      ['Контакт', order.buyer.name, order.buyer.phone, order.buyer.email],
      ['Проект', order.project], ['Получение', order.method, order.date], ['Примечание', order.note],
      ['Сорт', 'Контейнер', 'Размер', 'Запрошено, шт.', 'К сверке / Подтверждено, шт.', 'Цена за шт. без НДС', 'Запрошено, ₽ без НДС', 'По указанному количеству, ₽ без НДС'],
      ...order.lines.map(line => [line.name, line.size, line.dimension ?? '', line.count, line.confirmed, line.price, line.price * line.count, line.price * line.confirmed]),
      ['Сумма', '', '', '', '', '', DemoStore.sum(order.lines), DemoStore.sum(order.lines, 'confirmed')],
    ];

    function cell(value) {
      const text = String(value ?? '');
      const safe = /^[\s\x00-\x1F]*[=+@-]/.test(text) ? "'" + text : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    }
    const csv = '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n');
    const objectUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const save = el('a');
    save.href = objectUrl;
    save.download = order.id + '.csv';
    document.body.append(save);
    save.click();
    save.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }

  function renderOrder(order) {
    const editable = order.status === 'new' || order.status === 'changed';
    const current = getDraft(order);
    const orderTitle = el('h2', 'Заявка ' + order.id);
    orderTitle.tabIndex = -1;
    const top = el('header', '', 'order-card-heading');
    const heading = el('div');
    heading.append(orderTitle, el('p', 'Тестовая заявка · ' + stamp.format(new Date(order.created)), 'work-muted'));
    top.append(heading, statusBadge(order.status));

    const buyer = facts([
      ['Покупатель', order.buyer.company],
      ['Контакт', order.buyer.name + ' · ' + order.buyer.phone],
      ['Email', order.buyer.email],
      ['Проект', order.project || '—'],
      ['Получение', order.method + ' · ' + day.format(new Date(order.date + 'T12:00:00Z'))],
    ]);

    const form = el('form', '', 'order-review');
    form.noValidate = true;
    form.addEventListener('submit', event => event.preventDefault());
    form.append(el('h3', 'Сверка по позициям'));
    const table = el('ul', '', 'work-line-list');
    const quantitiesInputs = new Map();
    const lineTotals = new Map();
    for (const line of order.lines) {
      const item = el('li', '', 'work-line');
      const heading = el('div', '', 'work-line-heading');
      const identity = el('div');
      identity.append(el('p', line.name, 'work-plant-name'), el('p', lineSize(line) + ' · ' + rubles.format(line.price) + ' за шт.', 'work-muted'));
      const available = DemoStore.orderStock(state, line)?.available;
      const required = order.status === 'confirmed' ? line.confirmed : line.count;
      const label = available === undefined ? 'Наличие уточняется'
        : available >= required ? 'Демо-остаток ' + available + ' шт.'
          : 'В демо не хватает ' + (required - available) + ' шт.';
      if (order.status === 'reserved' || order.status === 'cancelled') heading.append(identity);
      else {
        const appearance = available === undefined ? 'work-muted'
          : available >= required ? 'work-available' : 'work-shortage';
        heading.append(identity, el('span', label, appearance));
      }
      const lineFacts = el('div', '', 'work-line-facts');
      lineFacts.append(facts([
        ['Запрошено', integers.format(line.count) + ' шт.'],
        ...(available === undefined ? [] : [['Свободно в демо', integers.format(available) + ' шт.']]),
      ], 'work-facts'));
      if (editable) {
        const field = el('label', 'К согласованию', 'work-quantity');
        const input = el('input');
        input.type = 'text';
        input.inputMode = 'numeric';
        input.maxLength = 4;
        input.value = current.quantities[line.key];
        input.dataset.line = line.key;
        input.setAttribute('aria-label', 'К согласованию ' + line.name + ' ' + line.size);
        field.append(input);
        lineFacts.append(field);
        quantitiesInputs.set(line.key, input);
      } else {
        const fixed = el('div', 'Согласовано', 'work-quantity');
        fixed.append(el('strong', integers.format(line.confirmed) + ' шт.'));
        lineFacts.append(fixed);
      }
      const sum = el('p', '', 'work-line-sum');
      lineTotals.set(line.key, sum);
      item.append(heading, lineFacts, sum);
      table.append(item);
    }
    form.append(table);

    const note = el('textarea');
    note.rows = 2;
    note.maxLength = 400;
    note.value = current.note;
    if (editable) {
      const label = el('label', 'Для согласования с покупателем', 'work-field');
      note.placeholder = 'Например, 6 шт. Limelight в C3 пока недоступны.';
      label.append(note);
      form.append(label);
    } else if (order.note) {
      form.append(el('p', order.note, 'work-note'));
    }

    const values = el('div', '', 'work-amounts');
    form.append(values);
    const feedback = el('p', '', 'work-feedback');
    feedback.id = 'work-feedback';
    feedback.setAttribute('role', 'status');

    const actions = el('div', '', 'work-actions');
    const primary = 'button button-dark';
    const secondary = 'button button-paper';

    async function act(action, trigger) {
      if (busy) return;
      busy = true;
      trigger.disabled = true;
      feedback.textContent = '';
      try {
        await DemoStore.updateOrder(order.id, action, getQuantities(form), note.value);
        drafts.delete(order.id);
        render();
        const live = document.querySelector('#work-feedback');
        if (live) live.textContent = 'Заявка обновлена.';
        card.querySelector('h2')?.focus({ preventScroll: true });
      } catch (error) {
        feedback.textContent = error.message;
        trigger.disabled = false;
      } finally {
        busy = false;
      }
    }

    const makeAction = (text, action, className = secondary) =>
      button(text, className, event => act(action, event.currentTarget));

    let confirm;
    let propose;
    if (editable) {
      const useAvailable = button('Подставить доступное', secondary, () => {
        for (const line of order.lines) {
          quantitiesInputs.get(line.key).value = String(Math.min(line.count, DemoStore.stock(DemoStore.read(), line.key).available));
        }
        refresh();
      });
      propose = makeAction('Сохранить на согласование', 'propose');
      confirm = makeAction(order.status === 'new' ? 'Подтвердить наличие' : 'Подтвердить согласованный состав', 'confirm', primary);
      actions.append(confirm, useAvailable, propose);
    } else if (order.status === 'confirmed') {
      actions.append(makeAction('Отметить тестовую предоплату и поставить в резерв', 'reserve', primary),
        makeAction('Вернуть на сверку', 'recheck'));
    }
    if (order.status !== 'cancelled') actions.append(makeAction(order.status === 'reserved' ? 'Отменить и снять резерв' : 'Отменить заявку', 'cancel'));
    actions.append(button('Скачать ведомость CSV', secondary, () => downloadOrder(order)));

    function refresh() {
      const quantities = getQuantities(form);
      let valid = true;
      let changed = false;
      const revised = order.lines.map(line => {
        const input = quantitiesInputs.get(line.key);
        const count = input ? quantities[line.key] : line.confirmed;
        const rowTotal = lineTotals.get(line.key);
        rowTotal.textContent = 'По позиции без НДС · ' + (count === null ? '—' : rubles.format(line.price * count));
        if (!input) return line;
        const available = DemoStore.orderStock(state, line)?.available ?? Infinity;
        const ok = count !== null && count <= available && count <= line.count;
        if (ok) input.removeAttribute('aria-invalid');
        else input.setAttribute('aria-invalid', 'true');
        valid &&= ok;
        changed ||= count !== line.confirmed;
        current.quantities[line.key] = input.value;
        return { ...line, confirmed: count ?? 0 };
      });
      current.note = note.value;
      const subtotal = DemoStore.sum(revised, 'confirmed');
      const confirmedLabel = editable ? 'К согласованию' : 'Согласовано';
      values.replaceChildren(facts([
        ['Запрошено без НДС', amountOf(order.lines)],
        [confirmedLabel + ' без НДС', amountOf(revised, 'confirmed')],
        ...(['confirmed','reserved'].includes(order.status) ? [['Предоплата 20%', rubles.format(subtotal * .2)]] : []),
      ]));

      if (editable) {
        const needsConsent = order.status === 'changed' ? changed : revised.some(line => line.confirmed !== line.count);
        confirm.disabled = !valid || subtotal < DemoStore.minimum || needsConsent;
        propose.disabled = !valid || !subtotal;
        if (!valid) feedback.textContent = 'Количество к согласованию должно помещаться в свободный остаток и не превышать запрошенное.';
        else if (subtotal < DemoStore.minimum) feedback.textContent = 'До минимума ' + rubles.format(DemoStore.minimum - subtotal) + '. Вариант можно сохранить для согласования.';
        else if (needsConsent) feedback.textContent = 'Сохраните изменения для согласования перед подтверждением.';
        else feedback.textContent = '';
      }
    }

    form.addEventListener('input', refresh);
    form.append(actions, feedback);
    const history = el('details', '', 'work-history');
    history.append(el('summary', 'История заявки'));
    const timeline = el('ol');
    for (const entry of [...order.history].reverse()) {
      const item = el('li');
      item.append(el('time', stamp.format(new Date(entry.at))), el('span', entry.text));
      timeline.append(item);
    }
    history.append(timeline);

    const guidance = order.status === 'confirmed'
      ? 'Бронь появится после отметки тестовой предоплаты. Доступность будет проверена повторно.'
      : order.status === 'reserved' ? 'Деморезерв уже вычтен из доступного количества в каталоге.'
      : priceSource(order.lines) + ' Цены без НДС. Наличие и условия подтверждает питомник.';
    card.replaceChildren(top, buyer, form, el('p', guidance, 'work-muted work-guidance'), history);
    refresh();
  }

  function stockCard(plant) {
    const card = el('form', '', 'stock-card');
    card.dataset.plant = plant.id;
    card.noValidate = true;
    const title = el('h3', plant.name);
    title.tabIndex = -1;
    title.id = 'stock-title-' + plant.id;
    card.setAttribute('aria-labelledby', title.id);

    const header = el('div', '', 'stock-card-header');
    const photo = PLANT_PHOTOS[plant.id];
    if (photo) {
      const image = el('img', '', 'stock-portrait');
      image.src = './assets/plants/' + photo.file + '-thumb.webp';
      image.alt = '';
      image.width = 180;
      image.height = 180;
      image.loading = 'lazy';
      header.append(image);
    }
    const name = el('div');
    name.append(el('p', plantKind(plant), 'work-muted'), title);
    header.append(name);

    const table = el('table', '', 'stock-matrix');
    const head = table.createTHead().insertRow();
    for (const label of ['Контейнер', 'На площадке', 'Резерв', 'Доступно']) {
      const cell = el('th', label);
      cell.scope = 'col';
      head.append(cell);
    }
    const body = table.createTBody();
    const fields = plant.sizes.map(([size]) => {
      const key = plant.id + ':' + size;
      const counts = DemoStore.stock(state, key);
      const row = body.insertRow();
      const label = el('th', size);
      label.scope = 'row';
      row.append(label);
      const input = el('input');
      input.type = 'text';
      input.inputMode = 'numeric';
      input.maxLength = 4;
      input.value = stockDrafts.get(key)?.value ?? String(counts.onSite);
      input.dataset.stockKey = key;
      input.setAttribute('aria-label', 'На площадке ' + plant.name + ' ' + size);
      row.insertCell().append(input);
      row.insertCell().textContent = integers.format(counts.reserved);
      const availability = row.insertCell();
      availability.className = counts.available ? 'stock-available' : 'stock-zero';
      availability.textContent = integers.format(counts.available);
      return { key, size, counts, input, row };
    });

    const actions = el('div', '', 'stock-card-actions');
    const save = el('button', 'Сохранить остатки', 'button button-dark');
    save.type = 'submit';
    const reset = button('Сбросить', 'text-link', () => {
      for (const field of fields) {
        stockDrafts.delete(field.key);
        field.input.value = String(field.counts.onSite);
      }
      stockNotices.delete(plant.id);
      refresh();
      title.focus({ preventScroll: true });
    });
    const notice = el('p', '', 'work-feedback');
    notice.setAttribute('role', 'status');
    actions.append(save, reset, notice);
    card.append(header, table, actions);

    function refresh() {
      const changes = [];
      let issue = '';
      for (const { key, size, counts, input, row } of fields) {
        const count = /^[0-9]+$/.test(input.value) ? Number(input.value) : null;
        const previous = stockDrafts.get(key)?.previous ?? counts.onSite;
        const changed = count !== counts.onSite;
        const stale = changed && previous !== counts.onSite;
        const invalid = count === null || count > DemoStore.maxQuantity || count < counts.reserved;
        row.classList.toggle('stock-dirty', changed);
        if (invalid || stale) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');

        if (changed) {
          stockDrafts.set(key, { value: input.value, previous });
          changes.push({ key, count, previous });
        } else {
          stockDrafts.delete(key);
        }

        if (stale) issue ||= size + ': остаток изменился в другой вкладке. Сбросьте правку и проверьте количество.';
        else if (invalid) issue ||= count === null || count > DemoStore.maxQuantity
          ? size + ': укажите целое количество от 0 до 9999.'
          : size + ': в резерве уже ' + counts.reserved + ' шт.';
      }

      save.disabled = !!issue || !changes.length;
      reset.hidden = !changes.length;
      notice.textContent = issue || (changes.length ? '' : stockNotices.get(plant.id) || '');
      return changes;
    }

    table.addEventListener('input', () => {
      stockNotices.delete(plant.id);
      refresh();
    });

    card.addEventListener('submit', async event => {
      event.preventDefault();
      if (busy) return;
      const changes = refresh();
      if (save.disabled) return;
      busy = true;
      save.disabled = true;
      try {
        await DemoStore.setStock(changes);
        for (const { key } of changes) stockDrafts.delete(key);
        stockNotices.set(plant.id, changes.length === 1 ? 'Остаток сохранён.' : 'Остатки сохранены.');
        render();
        document.getElementById(title.id)?.focus({ preventScroll: true });
      } catch (error) {
        render();
        const updated = stockRows.querySelector('[data-plant="' + plant.id + '"] .work-feedback');
        if (updated) updated.textContent = error.message;
      } finally {
        busy = false;
      }
    });

    refresh();
    return card;
  }

  function renderStock() {
    const focused = document.activeElement;
    const focusKey = focused?.dataset.stockKey;
    const selection = focusKey ? [focused.selectionStart, focused.selectionEnd] : null;
    const terms = normalize(stockQuery.value).split(/[\s,]+/).filter(Boolean);
    const matching = orderedPlants.filter(plant => {
      const label = normalize([plant.name, plant.note, plant.kind].join(' '));
      return terms.every(term => /^[cс][0-9]/.test(term)
        ? plant.sizes.some(([size]) => size.toLowerCase() === term.replace('с', 'c'))
        : label.includes(term));
    });
    document.querySelector('#stock-result').textContent = matching.length
      ? 'Сортов и видов показано ' + Math.min(stockLimit, matching.length) + ' из ' + matching.length
      : 'Растения по этому запросу не найдены.';
    stockRows.replaceChildren(...matching.slice(0, stockLimit).map(stockCard));
    moreStock.hidden = stockLimit >= matching.length;

    if (focusKey) {
      const input = [...stockRows.querySelectorAll('input')].find(field => field.dataset.stockKey === focusKey);
      if (input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(...selection);
      }
    }
  }

  Object.entries(statuses).forEach(([key,label]) => queueFilter.append(new Option(label, key)));
  queueFilter.addEventListener('change', renderOrders);
  tabs.forEach(tab => tab.addEventListener('click', () => {
    mode = tab.dataset.workTab;
    recordAddress();
    render();
  }));
  stockQuery.addEventListener('input', () => {
    stockLimit = 8;
    renderStock();
  });
  moreStock.addEventListener('click', () => {
    stockLimit += 8;
    renderStock();
  });
  DemoStore.subscribe(() => { if (!busy) render(); });
  render();
})();

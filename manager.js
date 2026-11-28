'use strict';

(() => {
  const url = new URL(location.href);
  if (url.searchParams.get('view') !== 'manager') return;

  document.querySelector('#shop-view').hidden = true;
  document.querySelector('#manager-view').hidden = false;
  document.title = 'Кабинет менеджера · Рыжики · Демо KIRIW';

  const ordersPanel = document.querySelector('#work-orders');
  const stockPanel = document.querySelector('#work-stock');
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
  const variants = [...DemoStore.variants.values()];
  let state = DemoStore.read();
  let active = url.searchParams.get('request');
  let mode = url.searchParams.get('tab') === 'stock' ? 'stock' : 'orders';
  let stockLimit = 12;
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
    if (mode === 'stock') url.searchParams.set('tab', 'stock');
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
    tabs.forEach(tab => tab.setAttribute('aria-pressed', String(tab.dataset.workTab === mode)));
    if (mode === 'stock') renderStock();
    else renderOrders();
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
      ['Сорт', 'Контейнер', 'Запрошено, шт.', 'К сверке / Подтверждено, шт.', 'Цена за шт. без НДС', 'Запрошено, ₽ без НДС', 'По указанному количеству, ₽ без НДС'],
      ...order.lines.map(line => [line.name, line.size, line.count, line.confirmed, line.price, line.price * line.count, line.price * line.confirmed]),
      ['Сумма', '', '', '', '', DemoStore.sum(order.lines), DemoStore.sum(order.lines, 'confirmed')],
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
    heading.append(orderTitle, el('p', stamp.format(new Date(order.created)), 'work-muted'));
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
      identity.append(el('p', line.name, 'work-plant-name'), el('p', line.size + ' · ' + rubles.format(line.price) + ' за шт.', 'work-muted'));
      const available = DemoStore.stock(state, line.key).available;
      const required = order.status === 'confirmed' ? line.confirmed : line.count;
      const label = available >= required ? 'Доступно ' + available + ' шт.'
        : 'Не хватает ' + (required - available) + ' шт.';
      if (order.status === 'reserved' || order.status === 'cancelled') heading.append(identity);
      else heading.append(identity, el('span', label, available >= required ? 'work-available' : 'work-shortage'));
      const lineFacts = el('div', '', 'work-line-facts');
      lineFacts.append(facts([
        ['Запрошено', integers.format(line.count) + ' шт.'],
        ['Свободно сейчас', integers.format(available) + ' шт.'],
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
        const available = DemoStore.stock(state, line.key).available;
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
      : 'Цены из прайса от 20.04.2026, без НДС. Наличие и условия подтверждает питомник.';
    card.replaceChildren(top, buyer, form, el('p', guidance, 'work-muted work-guidance'), history);
    refresh();
  }

  function renderStock() {
    const terms = normalize(stockQuery.value).split(/[\s,]+/).filter(Boolean);
    const matching = variants.filter(item => {
      const label = normalize([item.name, item.note, item.kind].join(' '));
      return terms.every(term => /^[cс][0-9]/.test(term)
        ? item.size.toLowerCase() === term.replace('с', 'c')
        : label.includes(term));
    });
    document.querySelector('#stock-result').textContent = matching.length
      ? 'Показано ' + Math.min(stockLimit, matching.length) + ' из ' + matching.length
      : 'По этому запросу позиции не найдены.';
    stockRows.replaceChildren(...matching.slice(0, stockLimit).map(item => {
      const counts = DemoStore.stock(state, item.key);
      const row = el('form', '', 'stock-work-row');
      const identity = el('div');
      identity.append(el('h3', item.name), el('p', item.size + ' · ' + rubles.format(item.price) + ' за шт.', 'work-muted'));
      const countsView = facts([
        ['В резерве', integers.format(counts.reserved) + ' шт.'],
        ['Доступно', integers.format(counts.available) + ' шт.'],
      ], 'stock-work-counts');
      const edit = el('div', '', 'stock-edit');
      const input = el('input');
      input.type = 'number';
      input.min = String(counts.reserved);
      input.max = String(DemoStore.maxQuantity);
      input.required = true;
      input.value = String(counts.onSite);
      input.setAttribute('aria-label', 'На площадке ' + item.name + ' ' + item.size);
      const label = el('label', 'На площадке');
      label.append(input);
      const save = el('button', 'Сохранить', 'button button-paper');
      save.type = 'submit';
      const message = el('p', '', 'work-feedback');
      message.setAttribute('role', 'status');
      edit.append(label, save, message);
      row.append(identity, countsView, edit);
      row.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        busy = true;
        save.disabled = true;
        try {
          await DemoStore.setStock(item.key, input.valueAsNumber);
          render();
          const newField = [...stockRows.querySelectorAll('input')].find(field => field.getAttribute('aria-label') === input.getAttribute('aria-label'));
          newField?.closest('form')?.querySelector('.work-feedback').replaceChildren('Остаток обновлён.');
        } catch (error) {
          message.textContent = error.message;
          save.disabled = false;
        } finally {
          busy = false;
        }
      });
      return row;
    }));
    moreStock.hidden = stockLimit >= matching.length;
  }

  Object.entries(statuses).forEach(([key,label]) => queueFilter.append(new Option(label, key)));
  queueFilter.addEventListener('change', renderOrders);
  tabs.forEach(tab => tab.addEventListener('click', () => {
    mode = tab.dataset.workTab;
    recordAddress();
    render();
  }));
  stockQuery.addEventListener('input', () => {
    stockLimit = 12;
    renderStock();
  });
  moreStock.addEventListener('click', () => {
    stockLimit += 12;
    renderStock();
  });
  DemoStore.subscribe(() => { if (!busy) render(); });
  render();
})();

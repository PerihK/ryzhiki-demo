'use strict';

/*
 * The catalogue prices are real input data. All quantities, customers, and
 * order operations in this module belong to the browser-only demonstration.
 */
const DemoStore = (() => {
  const storageKey = 'ryzhiki-operational-demo-v1';
  const minimum = 50000;
  const maxQuantity = 9999;
  const statuses = {
    new: 'Нужно подтвердить наличие',
    changed: 'На согласовании',
    confirmed: 'Ожидает предоплату',
    reserved: 'В резерве (демо)',
    cancelled: 'Отменена',
  };
  const demoBuyer = {
    company: 'Ландшафтное бюро «Демо-сад»',
    name: 'Анна Садова',
    phone: '+7 000 000-00-00',
    email: 'demo@example.com',
  };
  const exactStock = {
    '26:C3': 96, '26:C5': 38, '26:C25': 18, '26:C70/90': 3, '26:C300': 0,
    '33:C3': 72, '33:C5': 17, '33:C10': 11, '33:C25': 4,
    '78:C3': 36, '78:C10': 24, '78:C35': 5, '78:C70/90': 0,
    '207:C3': 34, '223:C10': 22, '215:C10': 19,
  };
  const defaultBySize = { C3: 70, C5: 43, C10: 32, C25: 18, C35: 12, 'C70/90': 7, C300: 3 };
  const variants = new Map(PRICE_CATALOG.flatMap(plant => plant.sizes.map(([size, price], index) => {
    const key = plant.id + ':' + size;
    const spread = (plant.id * 31 + index * 17) % 23;
    const cap = defaultBySize[size] ?? 12;
    const initial = exactStock[key] ?? (spread === 0 || spread === 7 ? 0 : Math.ceil(spread * cap / 23));
    return [key, { key, id: plant.id, name: plant.name, kind: plant.kind, note: plant.note, group: plant.group, size, price, initial }];
  })));
  let memory;
  let persistent = true;
  const subscribers = new Set();

  function sum(lines, field = 'count') {
    const cents = lines.reduce((amount, row) => amount + Math.round(row.price * 100) * (row[field] ?? 0), 0);
    return cents / 100;
  }

  function dateIn(days) {
    const format = new Intl.DateTimeFormat('en-GB', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Europe/Moscow',
    });
    const parts = Object.fromEntries(format.formatToParts(Date.now() + days * 86400000).map(p => [p.type, p.value]));
    return [parts.year, parts.month, parts.day].join('-');
  }

  function makeLine(key, count) {
    const item = variants.get(key);
    return { key, name: item.name, size: item.size, price: item.price, count, confirmed: count };
  }

  function initialState() {
    const created = new Date(Date.now() - 86400000).toISOString();
    return {
      nextId: 2,
      stock: {},
      orders: [{
        id: 'РЖ-001',
        status: 'new',
        created,
        buyer: { ...demoBuyer, company: 'Студия «Северный сад»' },
        project: 'Посадки у загородного дома',
        method: 'Доставка',
        date: dateIn(16),
        lines: [makeLine('78:C3', 42), makeLine('26:C25', 8)],
        history: [{ at: created, text: 'Демонстрационная заявка добавлена в очередь.' }],
        note: '',
      }],
    };
  }

  function read() {
    if (!memory) memory = initialState();
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) return JSON.parse(stored);
      if (persistent) localStorage.setItem(storageKey, JSON.stringify(memory));
    } catch {
      persistent = false;
    }
    return structuredClone(memory);
  }

  function notify() {
    subscribers.forEach(listener => queueMicrotask(listener));
  }

  function update(action) {
    function commit() {
      const state = read();
      const result = action(state);
      memory = state;
      try {
        localStorage.setItem(storageKey, JSON.stringify(state));
      } catch {
        persistent = false;
      }
      notify();
      return result;
    }

    return navigator.locks?.request
      ? navigator.locks.request(storageKey, commit)
      : Promise.resolve().then(commit);
  }

  function stock(state, key) {
    const item = variants.get(key);
    if (!item) return { onSite: 0, reserved: 0, available: 0 };
    const onSite = state.stock[key]?.count ?? item.initial;
    let reserved = 0;
    for (const order of state.orders) {
      if (order.status !== 'reserved') continue;
      reserved += order.lines.find(line => line.key === key)?.confirmed ?? 0;
    }
    return { onSite, reserved, available: Math.max(0, onSite - reserved), updated: state.stock[key]?.at };
  }

  function orderStock(state, line) {
    return variants.has(line.key) ? stock(state, line.key) : null;
  }

  function createOrder(items, details) {
    return update(state => {
      const invalid = items.some(item => !Number.isInteger(item.count) || item.count < 1 || item.count > maxQuantity);
      if (invalid || new Set(items.map(item => item.key)).size !== items.length) {
        throw new Error('Проверьте позиции и количество в заявке.');
      }
      const price = WholesalePrice.current();
      const lines = items.map(line => {
        if (line.origin !== 'price' && variants.has(line.key)) return makeLine(line.key, line.count);
        const item = line.origin === 'price' && price.byKey.get(line.key);
        if (!item || item.price !== line.price || item.edition !== line.edition) {
          throw new Error('Прайс изменился. Проверьте позиции и сумму заявки.');
        }
        return { ...item, count: line.count, confirmed: line.count };
      });
      const requiresStock = lines.find(item => item.origin !== 'price' && item.count > stock(state, item.key).available);
      if (requiresStock) throw new Error('Остаток изменился. Проверьте ' + requiresStock.name + ' ' + requiresStock.size + ' в заявке.');
      if (sum(lines) < minimum) throw new Error('Сумма заказа ниже минимальной.');
      const now = new Date().toISOString();
      const order = {
        ...details,
        buyer: { ...demoBuyer },
        id: 'РЖ-' + String(state.nextId++).padStart(3, '0'),
        status: 'new',
        created: now,
        lines,
        history: [{ at: now, text: 'Покупатель оформил тестовую заявку.' }],
        note: '',
      };
      state.orders.unshift(order);
      return order;
    });
  }

  function setStock(changes) {
    return update(state => {
      for (const { key, count, previous } of changes) {
        const variant = variants.get(key);
        if (!variant || !Number.isInteger(count) || count > maxQuantity || count < 0) {
          throw new Error('Укажите остаток от 0 до 9999 шт.');
        }
        const current = stock(state, key);
        if (current.onSite !== previous && count !== current.onSite) {
          throw new Error('Остаток ' + variant.size + ' изменился. Проверьте данные перед сохранением.');
        }
        if (count < current.reserved) {
          throw new Error('В ' + variant.size + ' уже в резерве ' + current.reserved + ' шт.');
        }
      }
      const at = new Date().toISOString();
      for (const { key, count } of changes) state.stock[key] = { count, at };
    });
  }

  function updateOrder(id, action, quantities = {}, note = '') {
    return update(state => {
      const order = state.orders.find(entry => entry.id === id);
      if (!order) throw new Error('Заявка не найдена.');
      const isOpen = order.status === 'new' || order.status === 'changed';
      const now = new Date().toISOString();
      let event;

      if (action === 'propose' || action === 'confirm') {
        if (!isOpen) throw new Error('Статус заявки изменился. Откройте её заново.');
        const lines = order.lines.map(line => {
          const confirmed = quantities[line.key];
          if (!Number.isInteger(confirmed) || confirmed < 0 || confirmed > line.count) {
            throw new Error('Укажите количество от 0 до запрошенного по каждой позиции.');
          }
          const available = orderStock(state, line)?.available;
          if (available !== undefined && confirmed > available) {
            throw new Error('Недостаточно: ' + line.name + ' ' + line.size + '. Проверьте доступный остаток.');
          }
          return { ...line, confirmed };
        });
        if (sum(lines, 'confirmed') === 0) throw new Error('Укажите хотя бы одну доступную позицию.');

        if (action === 'confirm') {
          if (sum(lines, 'confirmed') < minimum) throw new Error('Согласованный состав должен быть на сумму от 50 000 ₽.');
          const baseline = order.status === 'new' ? 'count' : 'confirmed';
          if (lines.some((line, index) => line.confirmed !== order.lines[index][baseline])) {
            throw new Error('Сначала сохраните изменённые количества на согласование.');
          }
          order.status = 'confirmed';
          event = 'Наличие подтверждено, ожидается предоплата.';
        } else {
          order.status = 'changed';
          event = 'Сохранён вариант для согласования с покупателем.';
        }
        order.lines = lines;
        order.note = note.trim();
      } else if (action === 'reserve') {
        if (order.status !== 'confirmed') throw new Error('Сначала подтвердите заявку.');
        const shortage = order.lines.find(line => line.confirmed > (orderStock(state, line)?.available ?? Infinity));
        if (shortage) throw new Error('Остаток изменился по позиции ' + shortage.name + ' ' + shortage.size + '. Верните заявку на сверку.');
        order.status = 'reserved';
        event = 'Отмечена тестовая предоплата, растения поставлены в деморезерв.';
      } else if (action === 'recheck') {
        if (order.status !== 'confirmed') throw new Error('На сверку можно вернуть заявку, ожидающую предоплаты.');
        order.status = 'changed';
        event = 'Заявка возвращена на сверку наличия.';
      } else if (action === 'cancel') {
        if (order.status === 'cancelled') throw new Error('Заявка уже отменена.');
        event = order.status === 'reserved' ? 'Заявка отменена, деморезерв освобождён.' : 'Заявка отменена.';
        order.status = 'cancelled';
      } else {
        throw new Error('Неизвестное действие.');
      }

      order.history.push({ at: now, text: event });
      return order;
    });
  }

  window.addEventListener('storage', event => {
    if (event.key === storageKey) notify();
  });

  return {
    minimum, maxQuantity, variants, statuses, sum, stock, orderStock, read, createOrder, setStock, updateOrder, dateIn,
    subscribe(listener) { subscribers.add(listener); },
    persistent() { return persistent; },
  };
})();

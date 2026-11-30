'use strict';

const WholesalePrice = (() => {
  const storageKey = 'ryzhiki-wholesale-price-v1';
  const changeEvent = 'ryzhiki-price-change';
  const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
  const normal = value => clean(value).toLocaleLowerCase('ru-RU').replaceAll('ё', 'е').replace(/[’‘]/g, "'");
  const containerCode = value => clean(value).toUpperCase().replace(/^С/, 'C');
  const nameOf = plant => plant.kind + ' ' + plant.name + (plant.note ? ' (' + plant.note + ')' : '');
  const knownPlants = new Map(PRICE_CATALOG.map(plant => [normal(nameOf(plant)), plant]));

  function compile(data) {
    const byKey = new Map();
    const groups = data.groups.map(({ name: group, rows }) => ({
      name: group,
      rows: rows.map(([label, container, price, dimension = '']) => {
        const title = clean(label);
        const size = containerCode(container);
        const plant = knownPlants.get(normal(title));
        const known = !dimension && plant?.sizes.some(([variant]) => variant === size);
        const key = known ? plant.id + ':' + size
          : 'price:' + JSON.stringify([normal(group), normal(title), size, normal(dimension)]);
        const item = { key, title, name: plant?.name ?? title, size, dimension, price, edition: data.edition, origin: 'price' };
        if (byKey.has(key)) throw new Error('Повторяется позиция «' + title + '», ' + size + '.');
        byKey.set(key, item);
        return item;
      }),
    }));
    if (!byKey.size) throw new Error('В файле нет позиций прайса.');
    return { edition: data.edition, year: data.year, groups, byKey };
  }

  let active;
  function read() {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return compile(JSON.parse(saved));
    } catch { /* Keep the bundled price available in this browser. */ }
    return compile(ORIGINAL_WHOLESALE_PRICE);
  }

  function apply(data) {
    const next = compile(data);
    localStorage.setItem(storageKey, JSON.stringify(data));
    active = next;
    window.dispatchEvent(new Event(changeEvent));
  }

  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    active = read();
    window.dispatchEvent(new Event(changeEvent));
  });
  return {
    clean, normal, containerCode, compile, apply, changeEvent,
    current() { return active ??= read(); },
  };
})();

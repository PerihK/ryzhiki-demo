'use strict';

(() => {
  if (new URLSearchParams(location.search).get('view') !== 'manager') return;

  const input = document.querySelector('#work-price-file');
  const apply = document.querySelector('#work-price-apply');
  const note = document.querySelector('#work-price-feedback');
  const errorList = document.querySelector('#work-price-errors');
  const active = document.querySelector('#work-price-active');
  let checked;
  let job = 0;
  let library;

  const all = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  const clean = WholesalePrice.clean;
  const normal = WholesalePrice.normal;

  function showActive() {
    const price = WholesalePrice.current();
    const edition = price.edition ? ' · редакция от ' + price.edition : '';
    active.textContent = 'Текущий прайс · позиций ' + integers.format(price.byKey.size) + edition;
  }

  function setFeedback(text, errors = []) {
    note.textContent = text;
    errorList.replaceChildren(...errors.map(error => makeElement('li', error)));
    errorList.hidden = errors.length === 0;
  }

  function loadLibrary() {
    if (window.JSZip) return Promise.resolve(window.JSZip);
    return library ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = './assets/vendor/jszip.min.js';
      script.onload = () => resolve(window.JSZip);
      script.onerror = () => {
        library = null;
        script.remove();
        reject(new Error('Не загрузился обработчик Excel. Попробуйте ещё раз.'));
      };
      document.head.append(script);
    });
  }

  async function xml(zip, path) {
    const entry = zip.file(path);
    if (!entry) throw new Error('В XLSX отсутствует ' + path + '.');
    const contents = await entry.async('string');
    if (contents.length > 8_000_000 || /<!DOCTYPE/i.test(contents)) throw new Error('Не удалось обработать содержимое XLSX.');
    const doc = new DOMParser().parseFromString(contents, 'application/xml');
    if (all(doc, 'parsererror').length) throw new Error('Повреждена структура XLSX.');
    return doc;
  }

  function workbookPath(relationship) {
    return new URL(relationship.getAttribute('Target'), 'https://xlsx.invalid/xl/workbook.xml').pathname.slice(1);
  }

  function readRows(sheet, strings) {
    return all(sheet, 'row').map(row => ({
      number: row.getAttribute('r'),
      cells: new Map(all(row, 'c').map(cell => {
        const address = cell.getAttribute('r') ?? '';
        const type = cell.getAttribute('t');
        const value = all(cell, 'v')[0]?.textContent;
        return [address.match(/^[A-Z]+/)?.[0], type === 's' && value !== undefined
          ? strings[Number(value)] : type === 'inlineStr' ? all(cell, 't').map(node => node.textContent).join('') : value];
      })),
    }));
  }

  function findHeader(rows) {
    for (const [index, row] of rows.entries()) {
      const find = pattern => [...row.cells].find(([, value]) => pattern.test(normal(value)))?.[0];
      const columns = {
        number: find(/^(№|номер)/), title: find(/^(наименование|сорт)(?:\s|$)/),
        container: find(/^контейнер(?:\s|$)/), price: find(/^цена(?:[\s,]|$)/),
        dimension: find(/^размер(?:[\s,]|$)/), quantity: find(/^количество(?:[\s,]|$)/),
      };
      if (columns.number && columns.title && columns.container && columns.price && columns.quantity) return { index, columns };
    }
    return null;
  }

  function readPriceRows(rows, header, filename) {
    const { index, columns } = header;
    const errors = [];
    const groups = [];
    let group;
    const top = rows.slice(0, index).flatMap(row => [...row.cells.values()]).filter(Boolean).join(' ');
    const edition = (top.match(/(?:редакци\S*)[^.\d]{0,20}(\d{2}\.\d{2}\.\d{4})/i)?.[1]
      ?? filename.match(/\b\d{2}\.\d{2}\.\d{4}\b|\d{2}\.\d{2}\.\d{4}(?=\D|$)/)?.[0] ?? '');
    const year = top.match(/предложение на\s+(\d{4})/i)?.[1] ?? '';
    for (const row of rows.slice(index + 1)) {
      const get = key => clean(row.cells.get(columns[key]));
      const number = get('number');
      const title = get('title');
      const container = get('container');
      const dimension = get('dimension');
      const rawPrice = get('price');
      if (/^итого/i.test(container || title)) break;
      if (title && !number && !container && !rawPrice && !dimension) {
        if (group && !group.rows.length) errors.push('В группе «' + group.name + '» нет позиций.');
        group = { name: title, rows: [] };
        groups.push(group);
        continue;
      }
      if (!number && !title && !rawPrice && !dimension && !container) continue;

      const priceText = rawPrice.replace(/\s/g, '').replace(',', '.');
      const price = Number(priceText);
      const defects = [];
      if (!group) defects.push('нет заголовка группы');
      if (!/^\d+$/.test(number)) defects.push('нет номера позиции');
      if (!title || title.length > 250) defects.push('проверьте наименование');
      if (!container || container.length > 50 || dimension.length > 100) defects.push('проверьте контейнер и размер');
      if (!/^\d+(?:\.\d{1,2})?$/.test(priceText) || price <= 0 || price > 100_000_000) defects.push('нужна цена больше нуля');
      if (defects.length) errors.push('Строка ' + row.number + ' — ' + defects.join(', ') + '.');
      else group.rows.push([title, WholesalePrice.containerCode(container), price, ...(dimension ? [dimension] : [])]);
    }
    if (group && !group.rows.length) errors.push('В группе «' + group.name + '» нет позиций.');
    return { data: { groups, edition, year }, errors };
  }

  async function inspectFile(file) {
    if (!/\.xlsx$/i.test(file.name) || file.size > 3_000_000) {
      throw new Error('Выберите файл .xlsx размером до 3 МБ.');
    }
    const JSZip = await loadLibrary();
    let zip;
    try { zip = await JSZip.loadAsync(await file.arrayBuffer()); }
    catch { throw new Error('Не удалось открыть файл XLSX. Проверьте, что это рабочая книга Excel.'); }

    const [workbook, relations] = await Promise.all([
      xml(zip, 'xl/workbook.xml'), xml(zip, 'xl/_rels/workbook.xml.rels'),
    ]);
    const links = all(relations, 'Relationship');
    const shared = links.find(link => link.getAttribute('Type')?.endsWith('/sharedStrings'));
    const strings = shared ? all(await xml(zip, workbookPath(shared)), 'si')
      .map(item => all(item, 't').map(text => text.textContent).join('')) : [];
    const matches = [];
    for (const sheet of all(workbook, 'sheet')) {
      const id = sheet.getAttribute('r:id');
      const link = links.find(entry => entry.getAttribute('Id') === id && entry.getAttribute('Type')?.endsWith('/worksheet'));
      if (!link) continue;
      const rows = readRows(await xml(zip, workbookPath(link)), strings);
      const header = findHeader(rows);
      if (header) matches.push({ rows, header });
    }
    if (matches.length !== 1) throw new Error(matches.length
      ? 'Найдено несколько листов с таблицей прайса. Оставьте один лист в копии файла.'
      : 'Не найдена таблица с номером, наименованием, контейнером, ценой и количеством.');
    const { rows, header } = matches[0];
    const { data, errors } = readPriceRows(rows, header, file.name);
    const positions = data.groups.reduce((sum, group) => sum + group.rows.length, 0);
    if (!errors.length) {
      try { WholesalePrice.compile(data); }
      catch (error) { errors.push(error.message); }
    }
    return { data, positions, errors };
  }

  input.addEventListener('change', async () => {
    const current = ++job;
    checked = undefined;
    apply.disabled = true;
    const file = input.files[0];
    setFeedback(file ? 'Проверяем файл…' : '');
    if (!file) return;
    try {
      const { data, positions, errors } = await inspectFile(file);
      if (job !== current) return;
      const summary = 'Распознано позиций ' + integers.format(positions) + '. Ошибок ' + integers.format(errors.length) + '.';
      setFeedback(summary + (errors.length ? ' Текущий прайс сохранён.' : ''), errors);
      if (!errors.length) checked = data;
    } catch (error) {
      if (job !== current) return;
      setFeedback('Распознано позиций 0. Ошибок 1. Текущий прайс сохранён.', [error.message]);
    }
    apply.disabled = !checked;
  });

  apply.addEventListener('click', () => {
    if (!checked) return;
    try {
      WholesalePrice.apply(checked);
      setFeedback('Прайс обновлён в этом браузере. Позиций ' + integers.format(WholesalePrice.current().byKey.size) + '.');
      checked = undefined;
      input.value = '';
      apply.disabled = true;
    } catch {
      setFeedback('Текущий прайс сохранён.', ['Браузер не смог сохранить новый прайс.']);
    }
  });

  window.addEventListener(WholesalePrice.changeEvent, showActive);
  showActive();
})();

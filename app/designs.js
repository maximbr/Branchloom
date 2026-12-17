'use strict';

// A thumbnail, the design board and the large preview share one local object.
// Image bytes never enter the guide request, localStorage or a GitHub handoff.
const designShelf = (() => {
  const types = new Map([['image/png', 'png'], ['image/webp', 'webp'], ['image/jpeg', 'jpg']]);
  function store(mode, key, file) {
    const id = accountPrefix + 'art:' + key;
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('branchloom-art', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('files', mode === 'get' ? 'readonly' : 'readwrite');
        const files = tx.objectStore('files');
        const operation = mode === 'put' ? files.add(file, id) :
          mode === 'get' ? files.get(id) : files.delete(id);
        tx.oncomplete = () => resolve(operation.result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }

  function variants(d) {
    const first = { id: 'shore', title: 'Shoreline', source: 'Branchloom · AI illustration',
      brief: 'Threads come together on the shore and grow into a leaf.' };
    const topic = { id: 'topic', title: loomExamples.catalog[d.kind]?.name,
      source: first.source, brief: 'An everyday object from the idea in watercolor.' };
    return [first, ...(topic.title ? [topic] : []), ...d.images];
  }
  function selected(d) {
    const list = variants(d);
    return list.find(v => v.id === d.cover) || list[0];
  }
  function image(d, version = selected(d)) {
    const frame = el('span', undefined, 'art-frame');
    if (version.id === 'topic' || version.id === 'shore') {
      frame.classList.add(version.id === 'topic' ? d.kind : 'shore');
      return frame;
    }
    frame.textContent = 'Loading design…';
    store('get', version.id).then(async file => {
      if (!types.has(file?.type)) throw Error('Missing image');
      const bitmap = await createImageBitmap(file);
      const canvas = el('canvas');
      const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      frame.replaceChildren(canvas);
    }).catch(() => { frame.textContent = 'Image unavailable on this device'; });
    return frame;
  }
  function open(d) {
    const version = selected(d);
    const body = modal(version.title);
    const frame = image(d, version);
    frame.classList.add('large-art');
    body.append(frame, el('p', version.brief), el('small', version.source));
    if (!['topic', 'shore'].includes(version.id)) {
      body.append(button('Save original image', async () => {
        try {
          const file = await store('get', version.id);
          if (!types.has(file?.type)) throw Error();
          const anchor = link('', URL.createObjectURL(file));
          anchor.download = 'design-' + version.id + '.' + types.get(file.type);
          anchor.click();
          setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
        } catch { body.append(el('p', 'Image unavailable on this device.')); }
      }));
    }
  }
  function add(d, refresh) {
    const body = modal('Add a design');
    const form = el('form', undefined, 'stack');
    const parent = selected(d);
    form.append(el('p', 'Keep a sketch or an AI image response with this idea. Only this browser can open it.'));
    function field(title, required = false) {
      const label = el('label', title);
      const input = el('input');
      input.dir = 'auto';
      input.required = required;
      input.maxLength = 400;
      label.append(input);
      form.append(label);
      return input;
    }
    const file = field('Image · PNG, JPEG or WebP, up to 5 MB', true);
    file.type = 'file';
    file.accept = [...types.keys()].join(',');
    const title = field('Design name', true);
    const brief = field('Request or idea');
    const source = field('Creator, AI model if known, source and usage rights', true);
    const save = el('button', 'Save this version', 'primary');
    const status = el('p', '', 'small');
    status.setAttribute('role', 'status');
    form.append(el('small', 'Based on ' + parent.title + ' · Earlier versions stay available.'), status, save);
    body.append(form);
    form.onsubmit = async event => {
      event.preventDefault();
      const data = file.files[0];
      if (!types.has(data?.type) || data.size > 5000000 || !title.value.trim() || !source.value.trim()) {
        status.textContent = 'Choose a supported image under 5 MB and fill in the name and source.';
        return;
      }
      save.disabled = true;
      try {
        const bitmap = await createImageBitmap(data);
        bitmap.close();
        const version = { id: uid(), parent: parent.id, title: title.value.trim(), brief: brief.value,
          source: source.value.trim(), created: now() };
        await store('put', version.id, data);
        if (!form.isConnected || !$('modal').open) {
          await store('delete', version.id);
          return;
        }
        d.images.push(version);
        d.cover = version.id;
        $('modal').close();
        refresh();
      } catch {
        status.textContent = 'Could not read or save this image. Check the file and device storage.';
        save.disabled = false;
      }
    };
  }

  function board(d, save, refresh) {
    const box = el('div', undefined, 'stack');
    box.append(el('h2', 'How should it feel?'), el('small',
      'Choose a version for this idea. Images stay here. Save originals separately when sharing.'));
    const list = el('div', undefined, 'design-list');
    const current = selected(d);
    for (const v of variants(d)) {
      const tile = button(v.title, () => { d.cover = v.id; refresh(); }, 'design-tile');
      tile.setAttribute('aria-pressed', String(current.id === v.id));
      tile.prepend(image(d, v));
      list.append(tile);
    }
    const actions = el('div', undefined, 'row');
    actions.append(button('View artwork', () => open(d)), button('Add design', () => add(d, refresh)));
    const label = el('label', 'Notes for ' + current.title);
    const note = el('textarea');
    note.dir = 'auto';
    note.rows = 3;
    note.maxLength = 1200;
    note.value = d.notes[current.id] || '';
    note.oninput = () => { d.notes[current.id] = note.value; save(); };
    label.append(note);
    const parent = variants(d).find(v => v.id === current.parent);
    box.append(list, actions, label, el('small', [current.brief, current.source,
      parent ? 'Previous version · ' + parent.title : ''].filter(Boolean).join('\n')));
    return box;
  }

  return { selected, board, image, remove: id => store('delete', id) };
})();

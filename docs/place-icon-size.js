function hasRange(record) {
  return record?.icon_min_px != null && record.icon_max_px != null;
}

export function iconSize(zoom, place, type) {
  const scale = Math.sqrt(Math.min(6, Math.max(1, zoom)));
  const range = hasRange(place) ? place : type;
  if (!hasRange(range)) return 36.4 * scale;
  const fraction = (scale - 1) / (Math.sqrt(6) - 1);
  return range.icon_min_px + (range.icon_max_px - range.icon_min_px) * fraction;
}

// Both editors preview and validate the same range the map will draw.
// A null pair means inherit, even when today's inherited endpoints are whole pixels.
export function bindIconSizeFields(root, loadImages) {
  root.querySelector('[data-size-fields]').append(document.getElementById('iconSizeFields').content.cloneNode(true));
  const small = root.querySelector('[name=zoomedOut]'), large = root.querySelector('[name=zoomedIn]');
  const output = root.querySelector('output');
  const zoomButtons = [...root.querySelectorAll('[data-zoom]')];
  let preview = root.querySelector('img'), zoom = 1, inherited = true, fallback;

  function fields() {
    return {icon_min_px:inherited ? null : small.valueAsNumber,
            icon_max_px:inherited ? null : large.valueAsNumber};
  }
  function render() {
    large.setCustomValidity(small.valueAsNumber > large.valueAsNumber ? 'Zoomed In Size must be at least Zoomed Out Size.' : '');
    const valid = small.validity.valid && large.validity.valid;
    preview.hidden = !valid || !(preview.dataset.media || preview.hasAttribute('src'));
    if (valid) {
      const size = iconSize(zoom, fields(), fallback);
      preview.style.width = preview.style.height = size + 'px';
      const source = inherited ? (hasRange(fallback) ? ' · Map Legend default' : ' · Atlas default') : '';
      output.textContent = Math.round(size) + ' px at ' + zoom + '×' + source;
    } else {
      output.textContent = large.validity.customError ? large.validationMessage : 'Enter whole numbers from 12 to 192 px.';
    }
    for (const btn of zoomButtons) btn.setAttribute('aria-pressed', String(Number(btn.dataset.zoom) === zoom));
  }
  function setRange(range) {
    inherited = !hasRange(range);
    small.value = Math.round(iconSize(1, range, fallback));
    large.value = Math.round(iconSize(6, range, fallback));
    render();
  }
  function setImage(path, label, file) {
    const img = document.createElement('img');
    img.alt = label;
    preview.replaceWith(img);
    preview = img;
    if (file) {
      const url = URL.createObjectURL(file);
      img.onload = img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    } else if (path) {
      img.dataset.media = path;
      loadImages(root);
    }
    render();
  }
  for (const field of [small, large]) field.oninput = () => { inherited = false; render(); };
  for (const btn of zoomButtons) btn.onclick = () => { zoom = Number(btn.dataset.zoom); render(); };
  root.querySelector('[data-reset-size]').onclick = () => setRange(null);
  return {
    fields, setImage,
    start(range, parent) { fallback = parent; zoom = 1; setRange(range); },
    updateFallback(parent) { fallback = parent; if (inherited) setRange(null); },
  };
}

// Keep the original location version with an open draft across background refreshes.
export function setupIconSizeEditor(root, loadImages, save) {
  const toggle = root.querySelector('#adjustIconSize');
  const form = root.querySelector('form'), fieldset = form.querySelector('fieldset');
  const editor = bindIconSizeFields(fieldset, loadImages);
  const status = form.querySelector('[role=status]');
  let place, type, draft;

  function close(focus) {
    draft = null;
    form.hidden = true;
    fieldset.disabled = false;
    toggle.disabled = false;
    toggle.setAttribute('aria-expanded','false');
    status.textContent = '';
    if (focus) toggle.focus();
  }
  toggle.onclick = () => {
    if (!place) return;
    if (draft) { close(true); return; }
    draft = {prior:place};
    form.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    editor.start(place, type);
    editor.setImage(type.icon_path, place.name + ' map icon');
    form.elements.zoomedOut.focus();
  };
  form.querySelector('#cancelIconSize').onclick = () => close(true);
  form.onsubmit = async event => {
    event.preventDefault();
    const editing = draft;
    if (!editing || toggle.disabled || !form.reportValidity()) return;
    const {prior} = editing, fields = editor.fields();
    if (fields.icon_min_px === prior.icon_min_px && fields.icon_max_px === prior.icon_max_px) {
      close(true);
      return;
    }
    toggle.disabled = true;
    fieldset.disabled = true;
    status.textContent = 'Saving…';
    try {
      const saved = await save(prior, fields);
      if (draft !== editing) return;
      if (place.version <= saved.version) place = saved;
      close(true);
    } catch (err) {
      if (draft !== editing) return;
      status.textContent = err.message;
      toggle.disabled = false;
      fieldset.disabled = false;
    }
  };
  return (next, nextType) => {
    if (next?.id !== place?.id || !next) close(false);
    root.hidden = !next;
    if (!place || !next || place.id !== next.id || next.version >= place.version) place = next;
    if (draft) {
      editor.updateFallback(nextType);
      if (type.icon_path !== nextType.icon_path) editor.setImage(nextType.icon_path, place.name + ' map icon');
    }
    type = nextType;
  };
}

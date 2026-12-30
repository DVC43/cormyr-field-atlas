// The original curve is retained exactly for placements that inherit the atlas default.
export function iconSize(zoom, place) {
  const scale = Math.sqrt(Math.min(6, Math.max(1, zoom)));
  if (place?.icon_min_px == null || place.icon_max_px == null) return 36.4 * scale;
  const fraction = (scale - 1) / (Math.sqrt(6) - 1);
  return place.icon_min_px + (place.icon_max_px - place.icon_min_px) * fraction;
}

// The form lives outside the redrawn sheet body. A background refresh can update
// the current placement while an open draft keeps the version it started from.
export function setupIconSizeEditor(root, loadImages, save) {
  const toggle = root.querySelector('#adjustIconSize');
  const form = root.querySelector('form');
  const small = form.elements.zoomedOut, large = form.elements.zoomedIn;
  const output = form.querySelector('output'), fieldset = form.querySelector('fieldset');
  let preview = form.querySelector('img');
  const zoomButtons = [...form.querySelectorAll('[data-zoom]')];
  const defaults = form.querySelector('#defaultIconSize');
  const status = form.querySelector('[role=status]');
  let place, icon, draft, zoom, useDefault;

  function updatePreview() {
    const min = small.valueAsNumber, max = large.valueAsNumber;
    large.setCustomValidity(min > max ? 'Zoomed In Size must be at least Zoomed Out Size.' : '');
    const valid = small.validity.valid && large.validity.valid;
    preview.hidden = !valid;
    if (valid) {
      const size = iconSize(zoom, useDefault ? null : {icon_min_px:min, icon_max_px:max});
      preview.style.width = preview.style.height = size + 'px';
      output.textContent = Math.round(size) + ' px at ' + zoom + '×';
    } else {
      output.textContent = min > max ? large.validationMessage : 'Enter whole numbers from 12 to 192 px.';
    }
    for (const btn of zoomButtons) btn.setAttribute('aria-pressed', String(Number(btn.dataset.zoom) === zoom));
  }
  function setSizes(range) {
    useDefault = range?.icon_min_px == null;
    small.value = useDefault ? Math.round(iconSize(1)) : range.icon_min_px;
    large.value = useDefault ? Math.round(iconSize(6)) : range.icon_max_px;
    updatePreview();
  }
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
    zoom = 1;
    if (preview.dataset.media !== icon) {
      const nextImage = document.createElement('img');
      nextImage.dataset.media = icon;
      preview.replaceWith(nextImage);
      preview = nextImage;
    }
    preview.alt = place.name + ' map icon';
    form.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    setSizes(place);
    loadImages(form);
    small.focus();
  };
  for (const field of [small,large]) field.oninput = () => { useDefault = false; updatePreview(); };
  for (const btn of zoomButtons) btn.onclick = () => { zoom = Number(btn.dataset.zoom); updatePreview(); };
  defaults.onclick = () => setSizes(null);
  form.querySelector('#cancelIconSize').onclick = () => close(true);
  form.onsubmit = async event => {
    event.preventDefault();
    const editing = draft;
    if (!editing || toggle.disabled || !form.reportValidity()) return;
    const {prior} = editing;
    const fields = {icon_min_px:useDefault ? null : small.valueAsNumber,
                    icon_max_px:useDefault ? null : large.valueAsNumber};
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
  return (next, path) => {
    if (next?.id !== place?.id || !next) close(false);
    root.hidden = !next;
    if (!place || !next || place.id !== next.id || next.version >= place.version) place = next;
    icon = path;
  };
}

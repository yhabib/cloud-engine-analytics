// A small popover to pick a start and an end date (YYYY-MM-DD, UTC days).

let current = null; // {button, form, onDocClick, doc}

export function isCustomPickerOpen() {
  return current !== null;
}

export function closeCustomPicker() {
  if (!current) return;
  const { button, form, onDocClick, doc } = current;
  current = null;
  button.setAttribute("aria-expanded", "false");
  doc.removeEventListener("click", onDocClick);
  form.remove();
}

function isRealDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 100) date.setUTCFullYear(y);
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// null when valid, else the error text. ISO dates compare as text.
export function checkRange(fromIso, toIso, { min, max } = {}) {
  if (!isRealDate(fromIso) || !isRealDate(toIso)) return "Pick both dates.";
  if (fromIso > toIso) return "Pick a start date on or before the end date.";
  if (fromIso < min || toIso > max) return `Pick dates from ${min} to ${max}.`;
  return null;
}

function field(doc, id, text, value, min, max) {
  const wrap = doc.createElement("div");
  wrap.className = "field";
  const label = doc.createElement("label");
  label.className = "field__label";
  label.setAttribute("for", id);
  label.textContent = text;
  const input = doc.createElement("input");
  input.className = "input";
  input.setAttribute("type", "date");
  input.setAttribute("id", id);
  input.setAttribute("name", text.toLowerCase());
  input.setAttribute("min", min);
  input.setAttribute("max", max);
  input.value = value ?? "";
  wrap.appendChild(label);
  wrap.appendChild(input);
  return { wrap, input };
}

function button(doc, text, type, extra) {
  const el = doc.createElement("button");
  el.setAttribute("type", type);
  el.className = `button ${extra}`;
  el.textContent = text;
  return el;
}

export function openCustomPicker(btn, { from, to, min, max } = {}, onApply) {
  if (current && current.button === btn) return closeCustomPicker();
  closeCustomPicker();

  const doc = btn.ownerDocument ?? globalThis.document;
  const form = doc.createElement("form");
  form.className = "custom-picker";
  form.setAttribute("role", "dialog");
  form.setAttribute("aria-label", "Custom range");

  const row = doc.createElement("div");
  row.className = "custom-picker__fields";
  const f = field(doc, "custom-picker-from", "From", from, min, max);
  const t = field(doc, "custom-picker-to", "To", to, min, max);
  row.appendChild(f.wrap);
  row.appendChild(t.wrap);
  form.appendChild(row);

  const note = doc.createElement("p");
  note.className = "custom-picker__note";
  note.textContent = "Dates are UTC days.";
  form.appendChild(note);

  const error = doc.createElement("p");
  error.className = "custom-picker__error";
  error.setAttribute("role", "alert");
  error.textContent = "";
  form.appendChild(error);

  const actions = doc.createElement("div");
  actions.className = "custom-picker__actions";
  const apply = button(doc, "Apply", "submit", "button--primary");
  const cancel = button(doc, "Cancel", "button", "button--secondary");
  actions.appendChild(apply);
  actions.appendChild(cancel);
  form.appendChild(actions);

  form.addEventListener("submit", (e) => {
    e?.preventDefault?.();
    const a = f.input.value;
    const b = t.input.value;
    const problem = checkRange(a, b, { min, max });
    if (problem) {
      error.textContent = problem;
      return;
    }
    closeCustomPicker();
    btn.focus();
    onApply?.(a, b);
  });
  cancel.addEventListener("click", (e) => {
    e?.preventDefault?.();
    closeCustomPicker();
    btn.focus();
  });
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeCustomPicker();
    btn.focus();
    e.preventDefault?.();
    e.stopPropagation?.();
  });

  const onDocClick = (e) => {
    const target = e.target;
    if (target && (target === btn || btn.contains?.(target) || form.contains?.(target))) return;
    closeCustomPicker();
  };

  btn.setAttribute("aria-expanded", "true");
  current = { button: btn, form, onDocClick, doc };

  const win = doc.defaultView;
  const rect = btn.getBoundingClientRect?.() ?? { left: 0, bottom: 0 };
  form.style.left = `${rect.left + (win?.scrollX ?? 0)}px`;
  form.style.top = `${rect.bottom + (win?.scrollY ?? 0) + 8}px`;
  doc.body.appendChild(form);
  doc.addEventListener("click", onDocClick);

  f.input.focus();
}

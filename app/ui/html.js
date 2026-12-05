const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escape(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

/** Trusted markup. Only html and raw create instances. */
export class Html {
  #markup;
  constructor(markup) {
    this.#markup = markup;
    Object.freeze(this);
  }
  toString() {
    return this.#markup;
  }
}

function render(value) {
  if (value instanceof Html) return value.toString();
  if (Array.isArray(value)) return value.map(render).join("");
  if (value === null || value === undefined) return "";
  return escape(String(value));
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Html(out);
}

/** Only call with a string literal written in the source. */
export function raw(markup) {
  return new Html(String(markup ?? ""));
}

export function isHtml(value) {
  return value instanceof Html;
}

export function setHtml(el, value) {
  if (!(value instanceof Html)) throw new TypeError("setHtml expects an Html value");
  el.innerHTML = String(value);
}

export function replaceHtml(el, value) {
  if (!(value instanceof Html)) throw new TypeError("replaceHtml expects an Html value");
  el.outerHTML = String(value);
}

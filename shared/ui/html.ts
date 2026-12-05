const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escape(text: unknown): string {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

/** Trusted markup. Only html and raw create instances. */
export class Html {
  #markup: string;
  constructor(markup: string) {
    this.#markup = markup;
    Object.freeze(this);
  }
  toString(): string {
    return this.#markup;
  }
}

function render(value: unknown): string {
  if (value instanceof Html) return value.toString();
  if (Array.isArray(value)) return value.map(render).join("");
  if (value === null || value === undefined) return "";
  return escape(String(value));
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Html {
  let out = strings[0] ?? "";
  for (let i = 0; i < values.length; i++) out += render(values[i]) + (strings[i + 1] ?? "");
  return new Html(out);
}

/** Only call with a string literal written in the source. */
export function raw(markup: unknown): Html {
  return new Html(String(markup ?? ""));
}

export function isHtml(value: unknown): value is Html {
  return value instanceof Html;
}

export function setHtml(el: Element | { innerHTML: string }, value: unknown): void {
  if (!(value instanceof Html)) throw new TypeError("setHtml expects an Html value");
  el.innerHTML = String(value);
}

export function replaceHtml(el: Element | { outerHTML: string }, value: unknown): void {
  if (!(value instanceof Html)) throw new TypeError("replaceHtml expects an Html value");
  el.outerHTML = String(value);
}

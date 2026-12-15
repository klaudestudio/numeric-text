import { createNumericText, type NumericTextHandle, type NumericTextOptions } from "./dom";
import type { Trend } from "./core";

/**
 * `<kk-numeric-text value="1,234"></kk-numeric-text>`
 * Set `value` (attribute or property) and it rolls to the new text.
 * Children text is the server-rendered initial value.
 */
export class KkNumericText extends (globalThis.HTMLElement ?? (class {} as typeof HTMLElement)) {
  static observedAttributes = ["value", "trend"];
  #h: NumericTextHandle | null = null;
  #pending: string | number | null = null;
  #options: NumericTextOptions = {};

  connectedCallback() {
    const initial = this.getAttribute("value");
    if (initial !== null && !this.textContent) this.textContent = initial;
    this.#h = createNumericText(this, { ...this.#options, trend: (this.getAttribute("trend") as Trend) ?? "auto" });
    if (this.#pending !== null) this.#h.update(this.#pending);
    this.#pending = null;
  }
  disconnectedCallback() {
    this.#h?.destroy();
    this.#h = null;
  }
  attributeChangedCallback(name: string, _old: string | null, next: string | null) {
    if (name === "trend") this.#h?.configure({ trend: (next as Trend) ?? "auto" });
    else if (next !== null) this.value = next;
  }
  get value(): string {
    return this.#h?.value ?? this.textContent ?? "";
  }
  set value(v: string | number) {
    if (this.#h) this.#h.update(v);
    else this.#pending = v;
  }
  /** Motion and number-format options. */
  set options(o: NumericTextOptions) {
    this.#options = o;
    this.#h?.configure(o);
  }
}

export function defineNumericText(tag = "kk-numeric-text") {
  if (typeof customElements !== "undefined" && !customElements.get(tag)) customElements.define(tag, KkNumericText);
}

defineNumericText();

declare global {
  interface HTMLElementTagNameMap {
    "kk-numeric-text": KkNumericText;
  }
}

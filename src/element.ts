import { createNumericText, formatValue, type NumericTextHandle, type NumericTextOptions } from "./dom";
import type { Trend } from "./core";

// assigning `options` replaces the previous ones, so anything left out goes back to its default
const DEFAULTS: NumericTextOptions = {
  duration: undefined,
  stagger: undefined,
  motion: undefined,
  format: undefined,
  locale: undefined,
  respectReducedMotion: undefined,
  wrap: undefined,
};

/**
 * `<kk-numeric-text value="1,234"></kk-numeric-text>`
 * Set `value` (attribute or property) and it rolls to the new text.
 * Children text is the server-rendered initial value.
 */
export class KkNumericText extends (globalThis.HTMLElement ?? (class {} as typeof HTMLElement)) {
  static observedAttributes = ["value", "trend"];
  #h: NumericTextHandle | null = null;
  #value: string | number | null = null;
  #options: NumericTextOptions = {};

  connectedCallback() {
    // properties set before the element was defined sit on the instance and hide the accessors
    for (const key of ["options", "trend", "value"] as const) {
      if (!Object.prototype.hasOwnProperty.call(this, key)) continue;
      const own = this[key as "value"];
      delete (this as Partial<Record<typeof key, unknown>>)[key];
      this[key as "value"] = own;
    }
    // no server-rendered text to roll from: just show the value
    const empty = !this.textContent?.trim();
    this.#h = createNumericText(this, this.#resolved());
    if (this.#value !== null) this.#h[empty ? "set" : "update"](this.#value);
  }
  disconnectedCallback() {
    this.#h?.destroy();
    this.#h = null;
  }
  attributeChangedCallback(name: string, _old: string | null, next: string | null) {
    if (name === "trend") this.#h?.configure(this.#resolved());
    else if (next !== null) this.value = next;
  }
  /** The `trend` attribute wins over `options.trend`. */
  #resolved(): NumericTextOptions {
    const o = this.#options;
    const emit = (type: string, detail: unknown) => this.dispatchEvent(new CustomEvent(type, { bubbles: true, detail }));
    return {
      ...DEFAULTS,
      ...o,
      trend: (this.getAttribute("trend") as Trend | null) ?? o.trend,
      onRollStart: (detail) => (o.onRollStart?.(detail), emit("rollstart", detail)),
      onRollEnd: (detail) => (o.onRollEnd?.(detail), emit("rollend", detail)),
    };
  }
  get value(): string {
    if (this.#h) return this.#h.value;
    return this.#value !== null ? formatValue(this.#value, this.#options) : (this.textContent ?? "");
  }
  set value(v: string | number) {
    this.#value = v;
    this.#h?.update(v);
  }
  /** Roll direction. Reflects the attribute; `null` or `undefined` removes it. */
  get trend(): Trend {
    return this.#resolved().trend ?? "auto";
  }
  set trend(v: Trend | null | undefined) {
    if (v == null) this.removeAttribute("trend");
    else this.setAttribute("trend", v);
  }
  /** Motion and number-format options. */
  get options(): NumericTextOptions {
    return this.#options;
  }
  set options(o: NumericTextOptions | null | undefined) {
    this.#options = o ?? {};
    this.#h?.configure(this.#resolved());
    // a number is shown again in the new format
    if (typeof this.#value === "number") this.#h?.update(this.#value);
  }
}

export function defineNumericText(tag = "kk-numeric-text") {
  if (typeof customElements === "undefined" || customElements.get(tag)) return;
  // Each tag needs its own constructor in the registry.
  customElements.define(tag, tag === "kk-numeric-text" ? KkNumericText : class extends KkNumericText {});
}

defineNumericText();

declare global {
  interface HTMLElementTagNameMap {
    "kk-numeric-text": KkNumericText;
  }
}

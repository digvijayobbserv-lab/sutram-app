// Tiny safe templating: every interpolated value is HTML-escaped unless it is a Raw fragment.
export class Raw {
  s: string;
  constructor(s: string) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}

export function raw(s: string): Raw {
  return new Raw(s);
}

export function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function part(v: unknown): string {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}

export function html(strings: TemplateStringsArray, ...values: unknown[]): Raw {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1];
  return new Raw(out);
}

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** Attribute helper: attrs({disabled: true, 'data-id': x}) */
export function attrs(a: Record<string, unknown>): Raw {
  return raw(
    Object.entries(a)
      .filter(([, v]) => v !== false && v !== null && v !== undefined)
      .map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`))
      .join(' '),
  );
}

export function join(items: Raw[], sep = ''): Raw {
  return raw(items.map((i) => i.s).join(sep));
}

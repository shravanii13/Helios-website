/**
 * Turns what someone typed in a NEW VALUE cell into the value data/*.json stores.
 * Each parser throws a plain-English message; the importer lists it against the row.
 */
export type Cell = string | number | boolean | Date;
export type Parser = (raw: Cell) => unknown;

function asText(raw: Cell): string {
  if (raw instanceof Date) throw new Error("Excel turned this into a date; type it as text (start with an apostrophe)");
  const s = String(raw).replace(/\r\n?/g, "\n").trim();
  if (!s) throw new Error("empty value");
  return s;
}

export const text: Parser = (raw) => asText(raw);

/** A name or tagline. */
export const label: Parser = (raw) => {
  const s = asText(raw).trim();
  if (!s) throw new Error("empty value");
  return s;
};

/** Rupees → integer paise. "₹7,20,000", "Rs 500.50" and 720000 are fine; "7.2 lakh" and "$100" are not. */
export const rupees: Parser = (raw) => {
  const s = asText(raw)
    .replace(/^(₹|rs\.?|inr)\s*/i, "")
    .replace(/\s*\/-$/, "")
    .replace(/,/g, "");
  if (/^-/.test(s)) throw new Error("a price can't be negative");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error("price not in rupees: type a plain number such as 720000");
  return Math.round(Number(s) * 100);
};

/** A non-negative number, optionally followed by the row's own unit. */
export function number(unit: string | null, { integer = false } = {}): Parser {
  return (raw) => {
    const s = asText(raw).replace(/,/g, "");
    const m = /^(-?\d+(?:\.\d+)?)\s*(.*)$/.exec(s);
    if (!m) throw new Error("not a number");
    const given = m[2]!.trim();
    if (given && given.toLowerCase() !== (unit ?? "").toLowerCase()) {
      throw new Error(`wrong unit "${given}": this row is in ${unit ?? "plain numbers"}`);
    }
    const n = Number(m[1]);
    if (n < 0) throw new Error("can't be negative");
    if (integer && !Number.isInteger(n)) throw new Error("must be a whole number");
    return n;
  };
}

/** Interest and down payment are typed as percentages; rates are stored in basis points. */
export const percentToBps: Parser = (raw) => Math.round((number("%")(raw) as number) * 100);

export const yesNo: Parser = (raw) => {
  const s = asText(raw).toUpperCase();
  if (s === "YES" || s === "TRUE") return true;
  if (s === "NO" || s === "FALSE") return false;
  throw new Error("choose YES or NO");
};

export function oneOf(options: readonly string[]): Parser {
  return (raw) => {
    const s = asText(raw);
    const hit = options.find((o) => o.toLowerCase() === s.toLowerCase());
    if (!hit) throw new Error(`choose one of: ${options.join(", ")}`);
    return hit;
  };
}

/** Wraps a parser so that one word ("none", "on inspection") means null. */
export function orNull(word: string, parse: Parser): Parser {
  return (raw) => (String(raw).trim().toLowerCase() === word ? null : parse(raw));
}

/** One item per line, or separated by semicolons. "none" = empty list. */
export const list: Parser = (raw) => {
  const s = asText(raw);
  if (s.toLowerCase() === "none") return [];
  return s.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
};

export const numberList: Parser = (raw) =>
  asText(raw)
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => number(null, { integer: true })(x));

/** Variant names or slugs, comma separated. "none" = empty list. */
export function variantList(variants: { slug: string; name: string }[]): Parser {
  return (raw) => {
    const s = asText(raw);
    if (s.toLowerCase() === "none") return [];
    return s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean).map((x) => {
      const hit = variants.find((v) => v.slug === x.toLowerCase() || v.name.toLowerCase() === x.toLowerCase());
      if (!hit) throw new Error(`unknown variant "${x}"`);
      return hit.slug;
    });
  };
}

export const hex: Parser = (raw) => {
  const s = asText(raw).toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(s)) throw new Error("use a #RRGGBB colour");
  return s;
};

/** "09:30-17:30", "09:00-13:00, 14:00-17:00" or "closed". */
export const hours: Parser = (raw) => {
  const s = asText(raw);
  if (s.toLowerCase() === "closed") return [];
  return s.split(/[,;\n]/).map((part) => {
    const m = /^\s*(\d{1,2}:\d{2})\s*(?:-|–|to)\s*(\d{1,2}:\d{2})\s*$/.exec(part);
    if (!m) throw new Error('use "09:30-17:30" or "closed"');
    return [m[1]!.padStart(5, "0"), m[2]!.padStart(5, "0")];
  });
};

/** "2027-01-26 Republic Day" or "2027-03-01..2027-03-05 Exams", one per line. "none" = no holidays. */
export const holidays: Parser = (raw) =>
  (list(raw) as string[]).map((line) => {
    const m = /^(\d{4}-\d{2}-\d{2})(?:\s*\.\.\s*(\d{4}-\d{2}-\d{2}))?\s+(.+)$/.exec(line);
    if (!m) throw new Error('use "YYYY-MM-DD reason", one per line');
    return { startsOn: m[1], endsOn: m[2] ?? m[1], resourceKind: null, reason: m[3] };
  });

/** "1-3" working days. */
export const dayRange: Parser = (raw) => {
  const m = /^(\d+)\s*(?:-|–|to)\s*(\d+)$/.exec(asText(raw));
  if (!m) throw new Error('use "min-max" days, e.g. 2-5');
  return [Number(m[1]), Number(m[2])];
};

/** "Material: EN8; Weight: 2 kg" */
export function productSpecs(units: readonly string[]): Parser {
  return (raw) =>
    (list(raw) as string[]).map((line) => {
      const m = /^([^:]+):\s*(.+)$/.exec(line);
      if (!m) throw new Error('use "Label: value", separated by semicolons');
      const [, name, value] = m;
      const withUnit = /^(-?[\d.]+)\s+(\S+)$/.exec(value!.trim());
      return withUnit && units.includes(withUnit[2]!)
        ? { label: name!.trim(), value: withUnit[1], unit: withUnit[2] }
        : { label: name!.trim(), value: value!.trim(), unit: null };
    });
}

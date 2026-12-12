// Reads a _headers file the way the certified-assets canister does: each block is a path
// pattern line and indented "Name: value" lines. A "*" matches any text, "/" included.
export function parseHeaders(text) {
  const rules = [];
  let rule = null;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      rule = null;
    } else if (!/^\s/.test(line)) {
      const source = trimmed
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*");
      rule = { pattern: trimmed, match: new RegExp(`^${source}$`), headers: [] };
      rules.push(rule);
    } else if (rule) {
      const colon = trimmed.indexOf(":");
      if (colon > 0) rule.headers.push([trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim()]);
    }
  }
  return rules;
}

// All matching rules apply. Values of the same header join with ", ".
export function headersFor(rules, assetKey) {
  const headers = {};
  for (const rule of rules) {
    if (!rule.match.test(assetKey)) continue;
    for (const [name, value] of rule.headers) {
      const key = name.toLowerCase();
      headers[key] = key in headers ? `${headers[key]}, ${value}` : value;
    }
  }
  return headers;
}

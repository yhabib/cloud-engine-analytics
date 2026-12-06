const ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&amp;": "&" };

const stripComments = (html) => html.replace(/<!--[\s\S]*?(?:-->|$)/g, "");

// Every start tag in document order, comments, script and style contents skipped.
export function startTags(html) {
  const src = stripComments(html).replace(/<(script|style)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>/gi, (m) =>
    m.replace(/^(<(?:script|style)\b(?:"[^"]*"|'[^']*'|[^>"'])*>)[\s\S]*$/i, "$1"),
  );
  const tags = [];
  const tagRe = /<([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  for (const m of src.matchAll(tagRe)) {
    const attrs = {};
    const attrRe = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
    for (const a of m[2].matchAll(attrRe)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? true;
    }
    tags.push({ name: m[1].toLowerCase(), attrs });
  }
  return tags;
}

export function visibleText(html) {
  return stripComments(html)
    .replace(/<(script|style)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^>"'])*>/g, " ")
    .replace(/&(?:lt|gt|quot|amp|nbsp|#39);/g, (e) => ENTITIES[e])
    .replace(/\s+/g, " ")
    .trim();
}

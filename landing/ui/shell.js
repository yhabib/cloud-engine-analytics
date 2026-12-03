export function carryCanister(root, search) {
  const canister = (new URLSearchParams(search).get("canister") ?? "").trim();
  if (!canister) return;
  for (const link of root.querySelectorAll("a[data-canister-link]")) {
    const href = link.getAttribute("href");
    if (href === null) continue;
    const hashAt = href.indexOf("#");
    const hash = hashAt === -1 ? "" : href.slice(hashAt);
    const rest = hashAt === -1 ? href : href.slice(0, hashAt);
    const queryAt = rest.indexOf("?");
    const path = queryAt === -1 ? rest : rest.slice(0, queryAt);
    const params = new URLSearchParams(queryAt === -1 ? "" : rest.slice(queryAt + 1));
    params.set("canister", canister);
    link.setAttribute("href", `${path}?${params.toString()}${hash}`);
  }
}

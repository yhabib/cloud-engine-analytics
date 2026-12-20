// Groups referrer hosts into channels, and gives known hosts a readable name. Pure module: no DOM, no Preact.
import { MAX_FILTER_KEYS } from "./filters.ts";
import { isDirect } from "./ledger.ts";

export const CHANNELS = ["Direct", "Search", "Social", "AI assistants", "Email", "Referral"] as const;
export type Channel = (typeof CHANNELS)[number];

// A host belongs to a domain of these lists when it is the domain or a subdomain of it.
const AI: Record<string, string> = {
  "chatgpt.com": "ChatGPT",
  "chat.openai.com": "ChatGPT",
  "perplexity.ai": "Perplexity",
  "claude.ai": "Claude",
  "gemini.google.com": "Gemini",
  "copilot.microsoft.com": "Copilot",
  "you.com": "You.com",
  "phind.com": "Phind",
  "chat.mistral.ai": "Le Chat",
  "deepseek.com": "DeepSeek",
};

const EMAIL: Record<string, string> = {
  "mail.google.com": "Gmail",
  "outlook.live.com": "Outlook",
};

const SEARCH: Record<string, string> = {
  "bing.com": "Bing",
  "duckduckgo.com": "DuckDuckGo",
  "search.brave.com": "Brave Search",
  "ecosia.org": "Ecosia",
  "baidu.com": "Baidu",
  "kagi.com": "Kagi",
  "startpage.com": "Startpage",
};

const SOCIAL: Record<string, string> = {
  "t.co": "X",
  "x.com": "X",
  "twitter.com": "X",
  "facebook.com": "Facebook",
  "instagram.com": "Instagram",
  "linkedin.com": "LinkedIn",
  "lnkd.in": "LinkedIn",
  "reddit.com": "Reddit",
  "news.ycombinator.com": "Hacker News",
  "youtube.com": "YouTube",
  "bsky.app": "Bluesky",
  "threads.net": "Threads",
  "tiktok.com": "TikTok",
  "mastodon.social": "Mastodon",
  "mastodon.online": "Mastodon",
  "fosstodon.org": "Mastodon",
  "hachyderm.io": "Mastodon",
  "mas.to": "Mastodon",
};

// google.com, google.de, google.co.uk: the name, then a country ending.
const COUNTRY_ENDING = "\\.(?:[a-z]{2,3}|com?\\.[a-z]{2})$";
const GOOGLE = new RegExp(`(?:^|\\.)google${COUNTRY_ENDING}`);
const YANDEX = new RegExp(`(?:^|\\.)yandex${COUNTRY_ENDING}`);

const clean = (host: string): string =>
  host
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "")
    .replace(/^www\./, "");

function nameIn(list: Record<string, string>, host: string): string | null {
  for (let at = host; at; at = at.slice(at.indexOf(".") + 1)) {
    if (Object.hasOwn(list, at)) return list[at];
    if (!at.includes(".")) break;
  }
  return null;
}

// The channel and the readable name of a host; the name is null for a host that no list knows.
function lookup(key: string): { channel: Channel; name: string | null } {
  if (isDirect(key)) return { channel: "Direct", name: "Direct" };
  const host = clean(key);
  // The order matters: gemini.google.com and mail.google.com come before the Google search rule.
  const ai = nameIn(AI, host);
  if (ai) return { channel: "AI assistants", name: ai };
  const email = nameIn(EMAIL, host);
  if (email) return { channel: "Email", name: email };
  if (host.startsWith("mail.") || host.startsWith("webmail.")) return { channel: "Email", name: null };
  const search = nameIn(SEARCH, host);
  if (search) return { channel: "Search", name: search };
  if (GOOGLE.test(host)) return { channel: "Search", name: "Google" };
  if (YANDEX.test(host)) return { channel: "Search", name: "Yandex" };
  const social = nameIn(SOCIAL, host);
  if (social) return { channel: "Social", name: social };
  return { channel: "Referral", name: null };
}

export const channelOf = (referrerHost: string): Channel => lookup(referrerHost).channel;

/** "X" for t.co, "Hacker News" for news.ycombinator.com; the host itself when no list knows it. */
export const sourceName = (referrerHost: string): string => lookup(referrerHost).name ?? referrerHost;

export type ChannelRow = {
  channel: Channel;
  // The sum over the hosts. A visitor who came from two hosts of the channel counts twice.
  visitors: number;
  // The row keys of the channel for a referrer filter, most visitors first, MAX_FILTER_KEYS at most.
  keys: string[];
};

/** The referrer rows by channel, most visitors first; a channel with no row is left out. */
export function channelRows(referrers: readonly { key: string; visitors?: unknown }[]): ChannelRow[] {
  const byChannel = new Map<Channel, { key: string; visitors: number }[]>();
  for (const row of referrers) {
    const visitors = Number(row.visitors) || 0;
    const channel = channelOf(row.key);
    const list = byChannel.get(channel) ?? [];
    list.push({ key: row.key, visitors });
    byChannel.set(channel, list);
  }
  return CHANNELS.flatMap((channel) => {
    const list = byChannel.get(channel);
    if (!list) return [];
    list.sort((a, b) => b.visitors - a.visitors || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return [
      {
        channel,
        visitors: list.reduce((sum, r) => sum + r.visitors, 0),
        keys: list.slice(0, MAX_FILTER_KEYS).map((r) => r.key),
      },
    ];
  }).sort((a, b) => b.visitors - a.visitors);
}

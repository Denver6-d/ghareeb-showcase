import { BlockList, isIP } from "node:net";

// The real client address, for the per-IP limit on account creation.
//
// On Render the server never sees the client's TCP connection: requests come through
// Cloudflare and Render's own load balancer, and the client address is in X-Forwarded-For.
// That header is a list. Every proxy APPENDS the address it saw, so only the right end is
// written by proxies we trust; everything to the left of the real client is whatever the
// client chose to send. Reading the first (leftmost) entry would let anyone pick a new "IP"
// for every request and so skip the limit.
//
// So the header is read from the right, skipping the proxies' own addresses:
//   - private addresses (the platform's internal network), any number of them;
//   - at most ONE Cloudflare address (the edge that received the request);
// and the next address is the client. One Cloudflare address at most, because a client can
// itself come from a Cloudflare address (WARP, Private Relay).
//
// The header is only read when TRUST_PROXY=true AND the TCP peer is a private address. When
// the server is reached directly (your own computer, a phone on the same Wi-Fi with
// TRUST_PROXY unset, or anything that is not the platform's proxy), the header is ignored.
//
// PRIVACY: addresses are used as rate-limit keys in memory only. They are never logged; the
// one diagnostic line (describeChain) holds kinds of address, not addresses.

/** Loopback, link-local, private and carrier-grade NAT ranges: never a client on the internet. */
const PRIVATE = new BlockList();
PRIVATE.addSubnet("127.0.0.0", 8, "ipv4");
PRIVATE.addSubnet("10.0.0.0", 8, "ipv4");
PRIVATE.addSubnet("172.16.0.0", 12, "ipv4");
PRIVATE.addSubnet("192.168.0.0", 16, "ipv4");
PRIVATE.addSubnet("169.254.0.0", 16, "ipv4");
PRIVATE.addSubnet("100.64.0.0", 10, "ipv4");
PRIVATE.addAddress("::1", "ipv6");
PRIVATE.addSubnet("fc00::", 7, "ipv6");
PRIVATE.addSubnet("fe80::", 10, "ipv6");

/** Cloudflare's published ranges (https://www.cloudflare.com/ips/), checked 2026-11-28. */
const CLOUDFLARE = new BlockList();
for (const range of [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
]) {
  const [network, prefix] = range.split("/") as [string, string];
  CLOUDFLARE.addSubnet(network, Number(prefix), "ipv4");
}
for (const range of [
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
]) {
  const [network, prefix] = range.split("/") as [string, string];
  CLOUDFLARE.addSubnet(network, Number(prefix), "ipv6");
}

/** How many Cloudflare addresses may be skipped as proxies. See the top of this file. */
const CLOUDFLARE_HOPS = 1;

export type AddressKind = "private" | "cloudflare" | "public" | "invalid";

/** "::ffff:10.0.0.1" is the IPv4 address 10.0.0.1 as an IPv6 socket reports it. */
function normalize(address: string): string {
  const trimmed = address.trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(trimmed);
  return mapped?.[1] ?? trimmed;
}

export function addressKind(address: string): AddressKind {
  const value = normalize(address);
  const version = isIP(value);
  if (version === 0) return "invalid";
  const family = version === 4 ? "ipv4" : "ipv6";
  if (PRIVATE.check(value, family)) return "private";
  if (CLOUDFLARE.check(value, family)) return "cloudflare";
  return "public";
}

/** The entries of an X-Forwarded-For header, left to right. */
function forwardedList(header: string | string[] | undefined): string[] {
  if (header === undefined) return [];
  const joined = Array.isArray(header) ? header.join(",") : header;
  return joined
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

/**
 * The address to count a request against.
 * `peer` is the address of the TCP connection; `forwardedFor` the X-Forwarded-For header.
 */
export function clientAddress(
  peer: string | undefined,
  forwardedFor: string | string[] | undefined,
  trustProxy: boolean,
): string {
  const direct = normalize(peer ?? "");
  if (!trustProxy || addressKind(direct) !== "private") return direct;

  let nearest = direct;
  let cloudflareLeft = CLOUDFLARE_HOPS;
  const entries = forwardedList(forwardedFor);
  for (let index = entries.length - 1; index >= 0; index--) {
    const entry = normalize(entries[index] as string);
    const kind = addressKind(entry);
    // Not an address: the header cannot be trusted further. Count against the nearest proxy.
    if (kind === "invalid") return nearest;
    if (kind === "private") {
      nearest = entry;
      continue;
    }
    if (kind === "cloudflare" && cloudflareLeft > 0) {
      cloudflareLeft--;
      nearest = entry;
      continue;
    }
    return entry;
  }
  // Only proxies in the list (or no header): a request from inside the platform.
  return nearest;
}

/**
 * The shape of the proxy chain of one request, as kinds of address only. Logged once after a
 * start, so the first deploy shows whether the chain is what clientAddress expects:
 * `client` should be "public", and `forwarded` should end with the proxies.
 */
export function describeChain(
  peer: string | undefined,
  forwardedFor: string | string[] | undefined,
  trustProxy: boolean,
): { peer: AddressKind; forwarded: AddressKind[]; client: AddressKind } {
  return {
    peer: addressKind(peer ?? ""),
    forwarded: forwardedList(forwardedFor).map(addressKind),
    client: addressKind(clientAddress(peer, forwardedFor, trustProxy)),
  };
}

/**
 * Reads TRUST_PROXY. Only "true" turns it on: set it where the server runs behind the
 * platform's proxy (Render), and nowhere else.
 */
export function loadTrustProxy(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env["TRUST_PROXY"]?.trim().toLowerCase();
  if (raw === undefined || raw === "" || raw === "false") return false;
  if (raw === "true") return true;
  throw new Error("TRUST_PROXY must be true or false");
}

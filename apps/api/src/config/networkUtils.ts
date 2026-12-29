const SINGLE_LABEL_HOST_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === undefined || b === undefined) return false;
  // 127.0.0.0/8 (loopback), 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16 (link-local)
  return (
    a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)
  );
}

function isPrivateIpv6(hostname: string): boolean {
  const bare = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  const lower = bare.toLowerCase();
  if (lower === '::1') return true;
  // ULA fc00::/7 or link-local fe80::/10
  return lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:');
}

export function isHttpOrHttpsUrl(endpointUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    return false;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:';
}

/**
 * Returns true only for http(s) loopback, Docker/internal single-label service names,
 * `.internal`/`.local` suffixes, or private RFC1918/ULA IP addresses (ADR-0009).
 */
export function isPrivateInternalEndpoint(endpointUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.internal') || hostname.endsWith('.local')) {
    return true;
  }
  if (SINGLE_LABEL_HOST_PATTERN.test(hostname)) {
    return true;
  }
  if (isPrivateIpv4(hostname) || isPrivateIpv6(hostname)) {
    return true;
  }
  return false;
}

/**
 * Enforces ADR-0009 production transport rule: HTTPS is required for all external endpoints,
 * while HTTP is permitted exclusively for private/internal network endpoints (e.g. Docker Compose).
 */
export function isAllowedProductionHttpUrl(endpointUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    return false;
  }
  if (parsed.protocol === 'https:') {
    return true;
  }
  if (parsed.protocol === 'http:') {
    return isPrivateInternalEndpoint(endpointUrl);
  }
  return false;
}

export type FastifyTrustProxyValue = boolean | string | string[] | ((address: string, hop: number) => boolean);

export function parseTrustProxyConfig(rawValue: string | undefined, isProduction: boolean): FastifyTrustProxyValue {
  const trimmed = rawValue?.trim() ?? '';
  if (!trimmed || trimmed.toLowerCase() === 'false') {
    return false;
  }

  if (trimmed.toLowerCase() === 'true') {
    if (isProduction) {
      throw new Error(
        'TRUST_PROXY=true is unsafe in production because it trusts arbitrary X-Forwarded-For headers. Use a hop count (e.g. 1) or explicit proxy CIDR/subnet (e.g. loopback,uniquelocal).',
      );
    }
    return true;
  }

  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (hops < 0 || hops > 10) {
      throw new Error('TRUST_PROXY hop count must be between 0 and 10.');
    }
    if (hops === 0) {
      return false;
    }
    return (_address: string, hop: number) => hop < hops;
  }

  const entries = trimmed
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    return false;
  }

  return entries.length === 1 ? entries[0]! : entries;
}

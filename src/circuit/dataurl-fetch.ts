/**
 * The engine ships its WebAssembly as a data: URL and fetches it. Some hosts (sandboxed
 * frames with a strict content security policy) refuse data: fetches, so decode those here
 * instead of going to the network. Imported first by the worker.
 */
const decode = (url: string) => {
  const comma = url.indexOf(",");
  const meta = url.slice(5, comma);
  const body = url.slice(comma + 1);
  const type = meta.split(";")[0] || "application/octet-stream";
  if (meta.endsWith(";base64")) {
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, type };
  }
  return { bytes: new TextEncoder().encode(decodeURIComponent(body)), type };
};

const g = self as unknown as { fetch: typeof fetch };
const original = g.fetch.bind(self);
g.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith("data:")) {
    const { bytes, type } = decode(url);
    return Promise.resolve(new Response(bytes, { status: 200, headers: { "Content-Type": type } }));
  }
  return original(input, init);
};

export {};

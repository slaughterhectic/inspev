import { describe, expect, test } from "bun:test";

// Configure Supabase before the module reads its config.
process.env.SUPABASE_URL = "https://abc.supabase.co/";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
process.env.DOC_BUCKET = "documentos";
const storage = await import("./storage");
// config is captured at import; don't leak these into other test files
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.DOC_BUCKET;

type Call = { url: string; init?: RequestInit };
function fakeFetch(respond: (c: Call) => Response) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const c = { url: String(url), init };
    calls.push(c);
    return respond(c);
  }) as typeof fetch;
  return { f, calls };
}

describe("document storage on Supabase", () => {
  test("uses Supabase when credentials are set", () => {
    expect(storage.documentoStorageKind()).toBe("supabase");
  });

  test("creates a private bucket and tolerates 'already exists'", async () => {
    const { f, calls } = fakeFetch(() => new Response('{"error":"Duplicate"}', { status: 409 }));
    await storage.ensureDocumentoStorage(f);
    expect(calls[0]!.url).toBe("https://abc.supabase.co/storage/v1/bucket");
    expect(JSON.parse(String(calls[0]!.init!.body))).toMatchObject({ id: "documentos", public: false });
  });

  test("uploads with the service key, upsert and the real content type", async () => {
    const { f, calls } = fakeFetch(() => new Response("{}", { status: 200 }));
    await storage.saveDocumento("sol-1/doc 1.pdf", new ArrayBuffer(4), "application/pdf", f);
    const { url, init } = calls[0]!;
    expect(url).toBe("https://abc.supabase.co/storage/v1/object/documentos/sol-1/doc%201.pdf");
    const h = init!.headers as Record<string, string>;
    expect(h.Authorization).toBe("Bearer service-key");
    expect(h["Content-Type"]).toBe("application/pdf");
    expect(h["x-upsert"]).toBe("true");
  });

  test("a failed upload throws (the driver's browser retries)", async () => {
    const { f } = fakeFetch(() => new Response("nope", { status: 500 }));
    await expect(storage.saveDocumento("a/b.pdf", new ArrayBuffer(1), "application/pdf", f)).rejects.toThrow();
  });

  test("streams the object back with its size", async () => {
    const { f } = fakeFetch(() => new Response("%PDF-1.4", { status: 200, headers: { "content-length": "8" } }));
    const doc = await storage.readDocumento("a/b.pdf", f);
    expect(doc?.size).toBe(8);
    expect(await new Response(doc!.body).text()).toBe("%PDF-1.4");
  });

  test("a missing object falls back to disk, then null", async () => {
    const { f } = fakeFetch(() => new Response('{"statusCode":"404"}', { status: 400 }));
    expect(await storage.readDocumento("nao/existe.pdf", f)).toBeNull();
  });
});

describe("photos share the same storage", () => {
  test("photos are namespaced under fotos/ in Supabase", async () => {
    const { f, calls } = fakeFetch(() => new Response("{}", { status: 200 }));
    await storage.savePhoto("resp/q/0.jpg", new ArrayBuffer(3), "image/jpeg", f);
    expect(calls[0]!.url).toBe("https://abc.supabase.co/storage/v1/object/documentos/fotos/resp/q/0.jpg");
    expect((calls[0]!.init!.headers as Record<string, string>)["Content-Type"]).toBe("image/jpeg");
  });
  test("reading a photo returns its content type", async () => {
    const { f } = fakeFetch(() => new Response("jpg", { status: 200, headers: { "content-type": "image/jpeg", "content-length": "3" } }));
    const p = await storage.readPhoto("resp/q/0.jpg", f);
    expect(p?.contentType).toBe("image/jpeg");
  });
});

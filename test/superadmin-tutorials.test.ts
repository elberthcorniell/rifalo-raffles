import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";
import { beforeEach, describe, it, mock } from "node:test";

// Node's ESM loader does not resolve Next's extensionless CJS entry.
const nextServerUrl = new URL("../node_modules/next/server.js", import.meta.url).href;
register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(specifier, context, nextResolve) {
        if (specifier === "next/server") {
          return { url: ${JSON.stringify(nextServerUrl)}, shortCircuit: true };
        }
        return nextResolve(specifier, context);
      }
    `),
  { parentURL: import.meta.url },
);

type Listed = {
  name: string;
  id: string | null;
  created_at: string | null;
  metadata: { size: number } | null;
};

const state: {
  authorized: boolean;
  signError: string | null;
  files: Listed[];
  signed: string[];
} = {
  authorized: true,
  signError: null,
  files: [],
  signed: [],
};

mock.module("@/lib/supabase/require-platform-admin", {
  namedExports: {
    requirePlatformAdmin: async () => {
      if (!state.authorized) {
        return {
          error: new Response(JSON.stringify({ success: false, error: "No autorizado" }), {
            status: 403,
            headers: { "content-type": "application/json" },
          }),
        };
      }
      return {
        user: { id: "admin", email: "elberthcorniell@gmail.com" },
        supabase: {},
        admin: {
          storage: {
            from(bucket: string) {
              if (bucket !== "tutorials") throw new Error(`unexpected bucket ${bucket}`);
              return {
                async createSignedUploadUrl(path: string) {
                  state.signed.push(path);
                  if (state.signError) return { data: null, error: { message: state.signError } };
                  return {
                    data: { path, token: "signed-token", signedUrl: "https://example.test/sign" },
                    error: null,
                  };
                },
                getPublicUrl(path: string) {
                  return {
                    data: {
                      publicUrl: `https://example.supabase.co/storage/v1/object/public/tutorials/${path}`,
                    },
                  };
                },
                async list() {
                  return { data: state.files, error: null };
                },
              };
            },
          },
        },
      };
    },
  },
});

const { GET, POST } = await import("../app/api/platform/superadmin/tutorials/route.ts");

function post(body: unknown, raw?: string) {
  return POST(
    new Request("http://localhost/api/platform/superadmin/tutorials", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw ?? JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  state.authorized = true;
  state.signError = null;
  state.files = [];
  state.signed = [];
});

describe("superadmin tutorial videos", () => {
  it("signs an mp4 upload and returns its public url", async () => {
    const response = await post({
      filename: "Cómo sortear.mp4",
      size: 50 * 1024 * 1024,
      contentType: "video/mp4",
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.token, "signed-token");
    assert.match(body.data.path, /^\d+_como-sortear_[0-9a-f-]{36}\.mp4$/);
    assert.equal(
      body.data.publicUrl,
      `https://example.supabase.co/storage/v1/object/public/tutorials/${body.data.path}`,
    );
    assert.deepEqual(state.signed, [body.data.path]);
  });

  it("rejects a non-mp4, an oversized file, and a bad body", async () => {
    const webm = await post({ filename: "clip.webm", size: 1000, contentType: "video/webm" });
    assert.equal(webm.status, 400);
    assert.equal((await webm.json()).error, "Elige un archivo MP4");

    const huge = await post({
      filename: "largo.mp4",
      size: 50 * 1024 * 1024 + 1,
      contentType: "video/mp4",
    });
    assert.equal(huge.status, 400);
    assert.equal((await huge.json()).error, "El video supera 50 MB");

    const broken = await post(null, "not-json");
    assert.equal(broken.status, 400);
    assert.equal(state.signed.length, 0);
  });

  it("refuses the upload and the list when the caller is not the superadmin", async () => {
    state.authorized = false;

    const upload = await post({ filename: "clase.mp4", size: 1000, contentType: "video/mp4" });
    assert.equal(upload.status, 403);
    assert.equal((await upload.json()).error, "No autorizado");

    const list = await GET();
    assert.equal(list.status, 403);
    assert.equal(state.signed.length, 0);
  });

  it("lists stored mp4s with public urls and skips folders", async () => {
    state.files = [
      {
        name: "1730000000000_clase_11111111-1111-4111-8111-111111111111.mp4",
        id: "file-1",
        created_at: "2026-12-15T12:00:00.000Z",
        metadata: { size: 2048 },
      },
      { name: "folder", id: null, created_at: null, metadata: null },
    ];

    const response = await GET();
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.length, 1);
    assert.equal(body.data[0].name, state.files[0].name);
    assert.equal(body.data[0].size, 2048);
    assert.equal(body.data[0].createdAt, "2026-12-15T12:00:00.000Z");
    assert.equal(
      body.data[0].publicUrl,
      `https://example.supabase.co/storage/v1/object/public/tutorials/${state.files[0].name}`,
    );
  });

  it("keeps the screen, the nav, and the public mp4 bucket together", () => {
    const page = readFileSync(new URL("../app/superadmin/tutorials/page.tsx", import.meta.url), "utf8");
    const shell = readFileSync(
      new URL("../src/components/superadmin/SuperadminShell.tsx", import.meta.url),
      "utf8",
    );
    const migration = readFileSync(
      new URL("../supabase/migrations/20261215140000_tutorial_videos_bucket.sql", import.meta.url),
      "utf8",
    );

    assert.match(page, /fetch\('\/api\/platform\/superadmin\/tutorials'/);
    assert.match(page, /filename: file\.name/);
    assert.match(page, /uploadToSignedUrl\(path, token, uploadFile\)/);
    assert.match(page, /type: 'video\/mp4'/);
    assert.match(page, /Copiar/);
    assert.match(shell, /href: '\/superadmin\/tutorials', label: 'Tutoriales'/);

    assert.match(migration, /'tutorials'/);
    assert.match(migration, /52428800/);
    assert.match(migration, /ARRAY\['video\/mp4'\]/);
    assert.match(migration, /ON CONFLICT \(id\) DO UPDATE/);
    assert.match(migration, /DROP POLICY IF EXISTS tutorials_public_read/);
    assert.match(migration, /FOR SELECT/);
    assert.match(migration, /TO anon, authenticated/);
    assert.match(migration, /bucket_id = 'tutorials'/);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uploadFileInChunks } from "@/lib/chunked-upload";

vi.mock("@/lib/oidc", () => ({
  getAccessToken: async () => "token",
  endExpiredSession: vi.fn(),
  leaveIfSignedOut: vi.fn(),
}));

const FILE = new File(["0123456789"], "image.iso");

/** What to do with the next requests, before the server answers normally again. */
let troubles: (() => Response)[] = [];
let received = "";
let completed = 0;
let requests: string[] = [];

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const noAnswer = () => {
  throw new TypeError("Failed to fetch");
};

async function server(url: string, init: RequestInit = {}): Promise<Response> {
  const method = init.method ?? "GET";
  requests.push(method);
  const trouble = troubles.shift();
  if (trouble) return trouble();
  if (method === "PUT") {
    const start = Number(/bytes (\d+)/.exec(new Headers(init.headers).get("content-range")!)![1]);
    if (start !== received.length) return new Response(null, { status: 308 });
    received += await (init.body as Blob).text();
    return new Response(null, { status: 200 });
  }
  if (method === "GET") return json(200, { id: "up-1", uploadedBytes: received.length });
  completed++;
  return new Response(null, { status: 204 });
}

async function upload() {
  const result = uploadFileInChunks({
    scope: "platform",
    libraryId: "lib",
    itemId: "item",
    uploadId: "up-1",
    file: FILE,
    totalSize: FILE.size,
    chunkSize: 4,
  }).then(
    () => "done",
    (error: Error) => error.message
  );
  await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
  return result;
}

beforeEach(() => {
  troubles = [];
  received = "";
  completed = 0;
  requests = [];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(server));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("uploadFileInChunks", () => {
  it("sends the parts in order and completes the upload", async () => {
    expect(await upload()).toBe("done");
    expect(received).toBe("0123456789");
    expect(requests).toEqual(["PUT", "PUT", "PUT", "POST"]);
  });

  it.each([
    ["does not answer", noAnswer],
    ["is not reachable for the gateway", () => new Response("Bad gateway", { status: 502 })],
    [
      "is not reachable for the console",
      () => new Response("Internal Server Error", { status: 500 }),
    ],
    ["is busy with the upload", () => new Response(null, { status: 308 })],
  ])("goes on from what was received when the API %s", async (_, trouble) => {
    troubles = [trouble, noAnswer];

    expect(await upload()).toBe("done");

    expect(received).toBe("0123456789");
    expect(completed).toBe(1);
  });

  it("does not repeat a part that the API refuses", async () => {
    troubles = [() => json(400, { code: "BAD_REQUEST", message: "Invalid Content-Range header" })];

    expect(await upload()).toContain("Invalid Content-Range header");
    expect(requests).toEqual(["PUT"]);
  });

  it("reports an error of the API itself", async () => {
    troubles = [() => json(500, { code: "INTERNAL_ERROR", message: "disk full" })];

    expect(await upload()).toContain("disk full");
  });

  it("asks again to complete, also while the first request is still at work", async () => {
    const answers = [noAnswer, () => json(409, { code: "CONFLICT", message: "in use" })];
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const answer = init?.method === "POST" ? answers.shift() : undefined;
      return answer ? answer() : server(String(url), init);
    });

    expect(await upload()).toBe("done");
    expect(completed).toBe(1);
  });

  it("does not repeat a completion that is refused", async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      init?.method === "POST"
        ? json(409, { code: "CONFLICT", message: "Failed to move" })
        : server(String(url), init)
    );

    expect(await upload()).toContain("Failed to move");
  });

  it("gives up after some minutes without progress", async () => {
    troubles = Array(1000).fill(noAnswer);

    expect(await upload()).toBe("Failed to fetch");
    expect(requests.length).toBeLessThan(70);
  });
});

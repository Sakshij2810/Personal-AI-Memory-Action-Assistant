import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  localConstructor: vi.fn(),
  s3Constructor: vi.fn(),
}));

afterEach(() => {
  vi.doUnmock("../lib/env.js");
  vi.doUnmock("../services/storage/local-storage.adapter.js");
  vi.doUnmock("../services/storage/s3-storage.adapter.js");
  vi.resetModules();
  vi.clearAllMocks();
});

describe("getMediaStorage", () => {
  it("uses local storage by default and caches the instance", async () => {
    vi.resetModules();

    vi.doMock("../lib/env.js", () => ({
      env: { MEDIA_STORAGE_PROVIDER: "local" },
    }));

    vi.doMock("../services/storage/local-storage.adapter.js", () => ({
      LocalStorageAdapter: class {
        constructor() {
          mocks.localConstructor();
        }
      },
    }));

    vi.doMock("../services/storage/s3-storage.adapter.js", () => ({
      S3StorageAdapter: class {
        constructor() {
          mocks.s3Constructor();
        }
      },
    }));

    const { getMediaStorage } = await import(
      "../services/storage/storage.service.js"
    );

    const first = getMediaStorage();
    const second = getMediaStorage();

    expect(first).toBe(second);
    expect(mocks.localConstructor).toHaveBeenCalledTimes(1);
    expect(mocks.s3Constructor).not.toHaveBeenCalled();
  });

  it("uses S3 storage when the provider is configured as s3", async () => {
    vi.resetModules();

    vi.doMock("../lib/env.js", () => ({
      env: { MEDIA_STORAGE_PROVIDER: "s3" },
    }));

    vi.doMock("../services/storage/local-storage.adapter.js", () => ({
      LocalStorageAdapter: class {
        constructor() {
          mocks.localConstructor();
        }
      },
    }));

    vi.doMock("../services/storage/s3-storage.adapter.js", () => ({
      S3StorageAdapter: class {
        constructor() {
          mocks.s3Constructor();
        }
      },
    }));

    const { getMediaStorage } = await import(
      "../services/storage/storage.service.js"
    );

    const first = getMediaStorage();
    const second = getMediaStorage();

    expect(first).toBe(second);
    expect(mocks.s3Constructor).toHaveBeenCalledTimes(1);
    expect(mocks.localConstructor).not.toHaveBeenCalled();
  });
});

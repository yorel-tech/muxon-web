import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, apiPost, apiPut } from "@/lib/api";
import {
  createGroupMapping,
  fetchAccounts,
  fetchDirectoryGroups,
  setAccountPassword,
} from "@/lib/identity";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

describe("accounts", () => {
  it("searches on the server and leaves out an empty search", async () => {
    await fetchAccounts(" ada l ", 2, 50);
    await fetchAccounts("  ", 1, 200);
    expect(apiGet).toHaveBeenNthCalledWith(1, "/api/v1/accounts?page=2&perPage=50&q=ada+l");
    expect(apiGet).toHaveBeenNthCalledWith(2, "/api/v1/accounts?page=1&perPage=200");
  });

  it("sets a password and passes on why it was refused", async () => {
    await setAccountPassword("a-1", "Secret-123", true);
    expect(apiPut).toHaveBeenCalledWith("/api/v1/accounts/a-1/password", {
      password: "Secret-123",
      temporary: true,
    });

    vi.mocked(apiPut).mockRejectedValue(new ApiError(409, "Managed in the directory"));
    await expect(setAccountPassword("a-2", "Secret-123", true)).rejects.toThrow(
      "Managed in the directory"
    );
  });
});

describe("directory groups", () => {
  it("encodes the search and accepts an answer without items", async () => {
    vi.mocked(apiGet).mockResolvedValue({});
    expect(await fetchDirectoryGroups("vm & db")).toEqual([]);
    expect(apiGet).toHaveBeenCalledWith("/api/v1/directory/groups?q=vm%20%26%20db");
  });

  it("gives a group a role", async () => {
    await createGroupMapping({
      group: "/ops",
      roleName: "tenant:admin",
      scopeType: "tenant",
      tenantId: "t-1",
    });
    expect(apiPost).toHaveBeenCalledWith("/api/v1/directory/group-mappings", {
      group: "/ops",
      roleName: "tenant:admin",
      scopeType: "tenant",
      tenantId: "t-1",
    });
  });
});

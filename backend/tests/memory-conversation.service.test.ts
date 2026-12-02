import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock("../config/db.js", () => ({
  default: { query },
}));

import {
  listConversations,
  getConversationMessages,
  conversationBelongsToUser,
} from "../services/ai/conversations/memory-conversation.service.js";

describe("Memory conversation user isolation", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("lists conversations only for the authenticated user", async () => {
    query.mockResolvedValue({ rows: [] });

    await listConversations("user-a");

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("WHERE user_id = $1"),
      ["user-a"],
    );
  });

  it("retrieves messages only when the conversation belongs to the user", async () => {
    query.mockResolvedValue({ rows: [] });

    await getConversationMessages("user-a", "conversation-123");

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("c.user_id = $2"),
      ["conversation-123", "user-a"],
    );
  });

  it("does not authorize another user's conversation", async () => {
    query.mockResolvedValue({ rows: [] });

    const result = await conversationBelongsToUser(
      "user-b",
      "conversation-owned-by-user-a",
    );

    expect(result).toBe(false);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("user_id = $2"),
      ["conversation-owned-by-user-a", "user-b"],
    );
  });

  it("authorizes a conversation when it belongs to the user", async () => {
    query.mockResolvedValue({ rows: [{ id: "conversation-123" }] });

    const result = await conversationBelongsToUser(
      "user-a",
      "conversation-123",
    );

    expect(result).toBe(true);
  });
});

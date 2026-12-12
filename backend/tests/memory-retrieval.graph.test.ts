import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  extractQueryIntent,
  hybridMemorySearch,
  getPeopleForUser,
} = vi.hoisted(() => ({
  extractQueryIntent: vi.fn(),
  hybridMemorySearch: vi.fn(),
  getPeopleForUser: vi.fn(),
}));

vi.mock("../services/ai/orchestration/nodes/query-intent.service.js", () => ({
  extractQueryIntent,
}));

vi.mock("../services/ai/rag/retrieval/hybrid/memory-search.service.js", () => ({
  hybridMemorySearch,
}));

vi.mock("../services/faces/people.repository.js", () => ({
  getPeopleForUser,
}));

import { retrieveMemoriesWithGraph } from "../services/ai/orchestration/graphs/memory-retrieval.graph.js";
import { PersonQueryAmbiguityError } from "../services/faces/person-query-resolver.service.js";

const USER_ID = "user-a";
const MOM_ID = "person-mom";
const DAD_ID = "person-dad";

function person(id: string, name: string, relationship: string) {
  return {
    id,
    name,
    relationship,
    faceCount: 10,
    photoCount: 8,
    representativeFaceId: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
  };
}

function intent(searchQuery: string) {
  return {
    searchQuery,
    fromDate: null,
    toDate: null,
    mimeType: null,
    filename: null,
  };
}

describe("memory retrieval graph person resolution", () => {
  beforeEach(() => {
    extractQueryIntent.mockReset();
    hybridMemorySearch.mockReset();
    getPeopleForUser.mockReset();

    extractQueryIntent.mockImplementation(async (query: string) =>
      intent(query),
    );

    hybridMemorySearch.mockResolvedValue([]);
    getPeopleForUser.mockResolvedValue({
      count: 3,
      people: [
        person(MOM_ID, "Anita", "mother"),
        person(DAD_ID, "Rajesh", "father"),
        person("person-ruchika", "Ruchika", "friend"),
      ],
    });
  });

  it("resolves a relationship alias and performs person-only retrieval", async () => {
    await retrieveMemoriesWithGraph({
      userId: USER_ID,
      query: "Show me photos of Mom",
    });

    expect(getPeopleForUser).toHaveBeenCalledWith(USER_ID);
    expect(extractQueryIntent).not.toHaveBeenCalled();
    expect(hybridMemorySearch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        query: "",
        personId: MOM_ID,
      }),
    );
  });

  it("resolves a named person and preserves the remaining event query", async () => {
    extractQueryIntent.mockResolvedValue(intent("birthday celebration"));

    await retrieveMemoriesWithGraph({
      userId: USER_ID,
      query: "Show me photos of Anita at my birthday",
    });

    expect(extractQueryIntent).toHaveBeenCalledWith("birthday");
    expect(hybridMemorySearch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        query: "birthday celebration",
        personId: MOM_ID,
      }),
    );
  });

  it("resolves the latest explicit person without matching earlier conversation names", async () => {
    await retrieveMemoriesWithGraph({
      userId: USER_ID,
      query: [
        "user: Show me all photos of Harsh",
        "assistant: Here are the photos.",
        "user: Show me all photos of Ruchika",
      ].join("\\n"),
      personQuery: "Show me all photos of Ruchika",
    });

    expect(hybridMemorySearch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        personId: "person-ruchika",
        query: "",
      }),
    );
  });

  it("returns no results when a relationship alias is ambiguous", async () => {
    getPeopleForUser.mockResolvedValue({
      count: 2,
      people: [
        person(MOM_ID, "Anita", "mother"),
        person("person-mom-2", "Sunita", "mother"),
      ],
    });

    await expect(
      retrieveMemoriesWithGraph({
        userId: USER_ID,
        query: "Show me photos of Mom",
      }),
    ).rejects.toMatchObject({
      name: "PersonQueryAmbiguityError",
      personNames: ["Anita", "Sunita"],
    });

    expect(hybridMemorySearch).not.toHaveBeenCalled();
  });

  it("preserves ordinary searches without a person mention", async () => {
    extractQueryIntent.mockResolvedValue(intent("birthday celebration"));

    await retrieveMemoriesWithGraph({
      userId: USER_ID,
      query: "Find birthday celebration photos",
    });

    expect(hybridMemorySearch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        query: "birthday celebration",
        personId: undefined,
      }),
    );
  });

  it("does not load people again when an explicit personId is provided", async () => {
    await retrieveMemoriesWithGraph({
      userId: USER_ID,
      query: "birthday photos",
      personId: MOM_ID,
    });

    expect(getPeopleForUser).not.toHaveBeenCalled();
    expect(hybridMemorySearch).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        personId: MOM_ID,
        query: "birthday photos",
      }),
    );
  });

  it("forwards extracted date and media filters", async () => {
    extractQueryIntent.mockResolvedValue({
      searchQuery: "birthday",
      fromDate: "2026-01-01T00:00:00.000Z",
      toDate: "2026-12-31T23:59:59.999Z",
      mimeType: "image/jpeg",
      filename: "birthday",
    });

    await retrieveMemoriesWithGraph({
      userId: USER_ID,
      query: "birthday photos",
    });

    expect(hybridMemorySearch).toHaveBeenCalledWith(
      expect.objectContaining({
        fromDate: new Date("2026-01-01T00:00:00.000Z"),
        toDate: new Date("2026-12-31T23:59:59.999Z"),
        mimeType: "image/jpeg",
        filename: "birthday",
      }),
    );
  });
});

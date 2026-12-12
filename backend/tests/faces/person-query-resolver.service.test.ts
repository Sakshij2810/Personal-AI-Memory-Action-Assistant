import { describe, expect, it } from "vitest";

import { resolvePersonMention } from "../../services/faces/person-query-resolver.service.js";
import type { PersonSummary } from "../../services/faces/types.js";

const makePerson = (
  id: string,
  name: string,
  relationship: string | null,
): PersonSummary => ({
  id,
  name,
  relationship,
  faceCount: 1,
  photoCount: 1,
  representativeFaceId: null,
  createdAt: new Date(),
});

const people = [
  makePerson("1", "Ruchika", null),
  makePerson("2", "Aarati Jadhav", "Mother"),
  makePerson("3", "Kalyan Jadhav", "Father"),
];

describe("resolvePersonMention", () => {
  it("resolves an exact person name without changing the event query", () => {
    expect(resolvePersonMention("Give me all photos of Ruchika", people)).toEqual({
      status: "resolved",
      personId: "1",
      personName: "Ruchika",
      remainingQuery: "",
    });
  });

  it("resolves a relationship alias from the saved relationship", () => {
    expect(
      resolvePersonMention("Show me my mom's photos from the Haldi ceremony", people),
    ).toEqual({
      status: "resolved",
      personId: "2",
      personName: "Aarati Jadhav",
      remainingQuery: "Haldi ceremony",
    });
  });

  it("resolves father aliases", () => {
    const result = resolvePersonMention("Show me photos with my dad", people);

    expect(result.status).toBe("resolved");
    if (result.status === "resolved") {
      expect(result.personId).toBe("3");
    }
  });

  it("does not resolve an unknown relationship", () => {
    expect(
      resolvePersonMention("Show me photos of my uncle", people).status,
    ).toBe("none");
  });

  it("returns ambiguity when multiple people share a relationship", () => {
    const result = resolvePersonMention("Show me photos of my mom", [
      ...people,
      makePerson("4", "Another Mother", "Mother"),
    ]);

    expect(result.status).toBe("ambiguous");
  });

  it("does not choose between multiple named people", () => {
    expect(
      resolvePersonMention("Show me photos of Ruchika and Aarati Jadhav", people)
        .status,
    ).toBe("ambiguous");
  });

  it("detects a named person and a relationship mentioned together", () => {
    const result = resolvePersonMention(
      "Show me photos with Ruchika and my mom",
      people,
    );

    expect(result.status).toBe("ambiguous");
    if (result.status === "ambiguous") {
      expect(result.personNames).toEqual(
        expect.arrayContaining(["Ruchika", "Aarati Jadhav"]),
      );
    }
  });

  it("does not match a partial name when it is not present as a whole phrase", () => {
    expect(resolvePersonMention("Show me photos of Ruchi", people).status).toBe(
      "none",
    );
  });
});

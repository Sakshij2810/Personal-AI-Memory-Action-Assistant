import type { PersonSummary } from "./types.js";

export class PersonQueryAmbiguityError extends Error {
  constructor(public readonly personNames: string[]) {
    super(`Multiple people match this request: ${personNames.join(", ")}.`);
    this.name = "PersonQueryAmbiguityError";
  }
}

export type PersonQueryResolution =
  | {
      status: "none";
      personId: null;
      remainingQuery: string;
    }
  | {
      status: "resolved";
      personId: string;
      personName: string;
      remainingQuery: string;
    }
  | {
      status: "ambiguous";
      personId: null;
      personNames: string[];
      remainingQuery: string;
    };

const normalize = (value: string): string =>
  value
    .toLocaleLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

const relationshipAliases: Record<string, string[]> = {
  mother: ["mother", "mom", "mum", "mommy", "mummy"],
  father: ["father", "dad", "daddy", "papa"],
  wife: ["wife", "spouse"],
  husband: ["husband", "spouse"],
  sister: ["sister"],
  brother: ["brother"],
  son: ["son"],
  daughter: ["daughter"],
  grandmother: ["grandmother", "grandma", "granny"],
  grandfather: ["grandfather", "grandpa", "granddad"],
};

const relationshipMatches = (
  relationship: string | null,
  requested: string,
): boolean => {
  if (!relationship) return false;

  const normalizedRelationship = normalize(relationship).replace(/^my /, "");
  const normalizedRequested = normalize(requested).replace(/^my /, "");

  if (normalizedRelationship === normalizedRequested) return true;

  return Object.values(relationshipAliases).some((aliases) => {
    const normalizedAliases = aliases.map(normalize);
    return (
      normalizedAliases.includes(normalizedRequested) &&
      normalizedAliases.includes(normalizedRelationship)
    );
  });
};

const removeMention = (query: string, mention: string): string => {
  const escaped = mention.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`\\b${escaped}(?:'s)?\\b`, "i");

  return query
    .replace(pattern, " ")
    .replace(/\b(?:my|of|with|about|for|the|from|at)\b/gi, " ")
    .replace(/\b(?:all|show|give|me|find|search|photos?|pictures?|images?)\b/gi, " ")
    .replace(/\b(?:person|people)\b/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.'-]+|[\s,.'-]+$/g, "")
    .trim();
};

export function resolvePersonMention(
  query: string,
  people: PersonSummary[],
): PersonQueryResolution {
  const normalizedQuery = normalize(query);
  const matches = new Map<string, { id: string; name: string; mention: string }>();

  for (const person of people) {
    const normalizedName = normalize(person.name);
    if (!normalizedName) continue;

    const namePattern = new RegExp(
      `(?:^| )${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?: |$)`,
    );

    if (namePattern.test(normalizedQuery)) {
      matches.set(person.id, {
        id: person.id,
        name: person.name,
        mention: person.name,
      });
    }
  }

  // Always inspect relationship aliases as well as names. Otherwise a query
  // mentioning a saved name and "my mom" could silently select only the name.
  const relationshipTerms = Object.values(relationshipAliases).flat();
  const requestedRelationships = relationshipTerms.filter((term) => {
    const normalizedTerm = normalize(term);
    return new RegExp(`(?:^| )${normalizedTerm}s?(?: |$)`).test(normalizedQuery);
  });

  for (const requested of requestedRelationships) {
    for (const person of people) {
      if (relationshipMatches(person.relationship, requested)) {
        matches.set(person.id, {
          id: person.id,
          name: person.name,
          mention: requested,
        });
      }
    }
  }

  if (matches.size === 0) {
    return {
      status: "none",
      personId: null,
      remainingQuery: query.trim(),
    };
  }

  if (matches.size > 1) {
    return {
      status: "ambiguous",
      personId: null,
      personNames: [...matches.values()].map((person) => person.name),
      remainingQuery: query.trim(),
    };
  }

  const person = [...matches.values()][0];

  return {
    status: "resolved",
    personId: person.id,
    personName: person.name,
    remainingQuery: removeMention(query, person.mention),
  };
}

import { Annotation, END, START, StateGraph } from "@langchain/langgraph";

import {
  hybridMemorySearch,
  type HybridMemorySearchInput,
  type HybridMemorySearchResult,
} from "../../rag/retrieval/hybrid/memory-search.service.js";

import { getPeopleForUser } from "../../../faces/people.repository.js";
import {
  PersonQueryAmbiguityError,
  resolvePersonMention,
} from "../../../faces/person-query-resolver.service.js";

import {
  extractQueryIntent,
  type QueryIntent,
} from "../nodes/query-intent.service.js";

const RetrievalState = Annotation.Root({
  userId: Annotation<string>(),
  query: Annotation<string>(),
  personQuery: Annotation<string | undefined>({
    reducer: (_, value) => value,
    default: () => undefined,
  }),
  limit: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 10,
  }),
  minSimilarity: Annotation<number | undefined>({
    reducer: (_, value) => value,
    default: () => undefined,
  }),
  personId: Annotation<string | null>({
    reducer: (_, value) => value,
    default: () => null,
  }),
  searchQuery: Annotation<string>({
    reducer: (_, value) => value,
    default: () => "",
  }),
  intent: Annotation<QueryIntent | null>({
    reducer: (_, value) => value,
    default: () => null,
  }),
  results: Annotation<HybridMemorySearchResult[]>({
    reducer: (_, value) => value,
    default: () => [],
  }),
});

const retrievalGraph = new StateGraph(RetrievalState)
  .addNode("resolvePerson", async (state) => {
    if (state.personId) {
      return {
        searchQuery: state.query,
        ...(state.query.trim() ? {} : { limit: 50 }),
      };
    }

    const { people } = await getPeopleForUser(state.userId);
    const resolution = resolvePersonMention(
      state.personQuery ?? state.query,
      people,
    );

    if (resolution.status === "ambiguous") {
      throw new PersonQueryAmbiguityError(resolution.personNames);
    }

    if (resolution.status === "resolved") {
      return {
        personId: resolution.personId,
        searchQuery: resolution.remainingQuery,
        ...(resolution.remainingQuery.trim() ? {} : { limit: 50 }),
      };
    }

    return { searchQuery: state.query };
  })
  .addNode("extractIntent", async (state) => {
    if (!state.searchQuery.trim()) {
      return { intent: null };
    }

    return {
      intent: await extractQueryIntent(state.searchQuery),
    };
  })
  .addNode("retrieveMemories", async (state) => {
    const intent = state.intent;

    return {
      results: await hybridMemorySearch({
        userId: state.userId,
        query: intent?.searchQuery ?? "",
        personId: state.personId ?? undefined,
        limit: state.limit,
        minSimilarity: state.minSimilarity,
        fromDate: intent?.fromDate ? new Date(intent.fromDate) : undefined,
        toDate: intent?.toDate ? new Date(intent.toDate) : undefined,
        mimeType: intent?.mimeType ?? undefined,
        filename: intent?.filename ?? undefined,
      }),
    };
  })
  .addEdge(START, "resolvePerson")
  .addEdge("resolvePerson", "extractIntent")
  .addEdge("extractIntent", "retrieveMemories")
  .addEdge("retrieveMemories", END)
  .compile();

export async function retrieveMemoriesWithGraph(
  input: HybridMemorySearchInput,
): Promise<HybridMemorySearchResult[]> {
  const state = await retrievalGraph.invoke({
    userId: input.userId,
    query: input.query,
    personQuery: input.personQuery,
    limit: input.limit ?? 10,
    minSimilarity: input.minSimilarity,
    personId: input.personId ?? null,
  });

  return state.results;
}

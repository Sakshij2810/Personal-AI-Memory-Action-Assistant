import { Annotation, END, START, StateGraph } from "@langchain/langgraph";

import {
  hybridMemorySearch,
  type HybridMemorySearchInput,
  type HybridMemorySearchResult,
} from "../../rag/retrieval/hybrid/memory-search.service.js";

import {
  extractQueryIntent,
  type QueryIntent,
} from "../nodes/query-intent.service.js";

const RetrievalState = Annotation.Root({
  userId: Annotation<string>(),
  query: Annotation<string>(),
  limit: Annotation<number>({
    reducer: (_, value) => value,
    default: () => 10,
  }),
  minSimilarity: Annotation<number | undefined>({
    reducer: (_, value) => value,
    default: () => undefined,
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
  .addNode("extractIntent", async (state) => ({
    intent: await extractQueryIntent(state.query),
  }))
  .addNode("retrieveMemories", async (state) => {
    if (!state.intent) {
      throw new Error("Query intent extraction failed.");
    }

    const intent = state.intent;

    return {
      results: await hybridMemorySearch({
        userId: state.userId,
        query: intent.searchQuery,
        limit: state.limit,
        minSimilarity: state.minSimilarity,
        fromDate: intent.fromDate ? new Date(intent.fromDate) : undefined,
        toDate: intent.toDate ? new Date(intent.toDate) : undefined,
        mimeType: intent.mimeType ?? undefined,
        filename: intent.filename ?? undefined,
      }),
    };
  })
  .addEdge(START, "extractIntent")
  .addEdge("extractIntent", "retrieveMemories")
  .addEdge("retrieveMemories", END)
  .compile();

export async function retrieveMemoriesWithGraph(
  input: HybridMemorySearchInput,
): Promise<HybridMemorySearchResult[]> {
  const state = await retrievalGraph.invoke({
    userId: input.userId,
    query: input.query,
    limit: input.limit ?? 10,
    minSimilarity: input.minSimilarity,
  });

  return state.results;
}

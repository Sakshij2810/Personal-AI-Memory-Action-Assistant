import { Embeddings } from "@langchain/core/embeddings";
import {
  generateQueryEmbedding,
  generateTextEmbedding,
} from "./embedding.service.js";

export class GeminiMemoryEmbeddings extends Embeddings {
  async embedDocuments(texts: string[]): Promise<number[][]> {
    return Promise.all(
      texts.map(async (text) => {
        const result = await generateTextEmbedding(text);
        return result.values;
      }),
    );
  }

  async embedQuery(text: string): Promise<number[]> {
    const result = await generateQueryEmbedding(text);
    return result.values;
  }
}

export const memoryEmbeddings = new GeminiMemoryEmbeddings({});

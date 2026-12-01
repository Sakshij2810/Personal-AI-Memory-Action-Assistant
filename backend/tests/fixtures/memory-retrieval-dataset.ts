export interface RetrievalEvaluationCase {
  query: string;
  relevantMediaIds: string[];
}

export const retrievalEvaluationDataset: RetrievalEvaluationCase[] = [
  {
    query: "Show me group photos",
    relevantMediaIds: [
      "b5348129-b840-46fc-a951-dca2fa18e582",
      "53c20906-80a2-4245-9668-5cd9e59ce193",
      "752ef25d-067e-4271-b098-ef0a7963ac11",
      "de4f9339-8419-4ded-a27c-9e56c2e16ef5",
    ],
  },
  {
    query: "Find the Friends television show poster",
    relevantMediaIds: ["de4f9339-8419-4ded-a27c-9e56c2e16ef5"],
  },
  {
    query: "Find a screenshot of my photo gallery web application",
    relevantMediaIds: ["652d3b5f-ebfa-4270-8821-cb05201297e2"],
  },
  {
    query: "Find mathematics textbook pages about real functions",
    relevantMediaIds: ["3565085a-cf9a-4f49-85bc-f7e6e8180e62"],
  },
  {
    query: "Find my electricity bill",
    relevantMediaIds: ["7a8ab484-0cd2-4042-9baa-bbaa30e16a69"],
  },
  {
    query: "Find the flight checklist manual with handwritten notes",
    relevantMediaIds: ["f03ad0fd-648f-4620-abeb-fb10ecb7271e"],
  },
  {
    query: "Show sunflower fields during sunset",
    relevantMediaIds: ["68b1a870-8312-489f-ac05-fc2a47760cb2"],
  },
  {
    query: "Find the Neil Armstrong biography",
    relevantMediaIds: ["241f7c20-c0b0-42db-952b-bbf45a2f5c1b"],
  },
  {
    query: "Find my American Airlines boarding pass",
    relevantMediaIds: ["0aeb72ed-4c1f-4d1b-a7e2-7a4948ca481c"],
  },
  {
    query: "Find the document with UAE and Maharashtra government stamps",
    relevantMediaIds: ["26f58a68-c382-4a1f-ba12-c6e13c818df8"],
  },
  {
    query: "Find a scenic mountain road through a green valley",
    relevantMediaIds: ["91623df2-fe08-4300-9081-9221a2702732"],
  },
  {
    query: "Find the movie ticket with a barcode",
    relevantMediaIds: ["e4a874e1-6087-40b1-92fe-44bd1fadcd93"],
  },
  {
    query: "Find my old Sholay movie ticket",
    relevantMediaIds: ["1d31eddf-42af-4c33-838d-b0d19866e8c4"],
  },
  {
    query: "Find documents containing handwritten information",
    relevantMediaIds: [
      "f03ad0fd-648f-4620-abeb-fb10ecb7271e",
      "a7a74032-794d-4225-86e6-207a42acb1b4",
      "5033b11c-cf17-4a61-aef8-d0c7772d7433",
      "3ef08272-d054-4624-a0ab-b7205d37333a",
    ],
  },
  {
    query: "Find my medical documents",
    relevantMediaIds: [
      "5033b11c-cf17-4a61-aef8-d0c7772d7433",
      "3ef08272-d054-4624-a0ab-b7205d37333a",
    ],
  },
];

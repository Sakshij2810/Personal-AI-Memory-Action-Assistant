# MemoSphereAI — Personal AI Memory & Action Assistant

A privacy-first, multimodal AI-powered personal memory assistant that understands your digital life. Organize photos, videos, documents, screenshots, and audio recordings into connected memories — then search, recall information, and perform tasks using natural language or voice.

> **Your Life. Your Memories. Your AI.**

## Overview

People store thousands of personal files across devices, folders, and applications. Finding a particular photograph, document, booking detail, or important piece of information often requires searching manually.

**MemoSphereAI** aims to transform scattered digital files into an interconnected, searchable personal memory system.

Rather than simply storing files, it uses AI to understand their contents, identify meaningful connections, retrieve relevant information, and assist users with everyday tasks.

## Key Capabilities

These capabilities will be developed progressively:

- **Multimodal Understanding:** Analyse photographs, screenshots, PDFs, documents, receipts, tickets, videos, and audio recordings.
- **People Recognition:** Group similar faces and allow users to confirm identities and relationships.
- **Event Intelligence:** Recognize occasions and ceremonies such as weddings, Haldi, Mehendi, Sangeet, and Reception.
- **Connected Personal Memory:** Connect people, places, dates, events, documents, and extracted information.
- **AI Memory Search:** Find relevant memories using natural language, semantic search, and hybrid retrieval.
- **RAG-Powered Answers:** Generate evidence-based responses with references to original files.
- **Agentic Actions:** Use validated AI tools to organize memories and perform user-approved tasks.
- **MCP Integration:** Expose selected memory capabilities to compatible external AI clients.
- **Chat & Voice Assistant:** Interact with the same memory and agent system through text or voice.

## How It Works

```mermaid
flowchart TD
    A["Personal Files"] --> B["Multimodal Processing"]
    B --> C["Information Extraction"]
    C --> D["Connected Personal Memory"]
    D --> E["Hybrid Retrieval"]
    E --> F["RAG & AI Agent"]
    F --> G["Evidence-Based Answers"]
    F --> H["Requested Actions"]
    H --> I["Preview & User Confirmation"]
    I --> J["Execute Approved Action"]
```

MemoSphereAI aims to provide answers grounded in retrieved information, with references to original files whenever possible. When evidence is insufficient, the assistant should communicate uncertainty rather than guess.

## Initial Use Case: Wedding Photo Intelligence

The first major use case is organizing large wedding photo collections.

The system aims to:

- Group photographs containing the same people.
- Suggest wedding ceremonies and event classifications.
- Allow users to confirm identities and review AI suggestions.
- Organize photographs into searchable collections.
- Create albums based on people, ceremonies, and occasions.

A photograph can belong to multiple collections. For example, a photograph of someone's mother during the Haldi ceremony can appear in both the **Mother** and **Haldi** collections.

This provides a practical starting point for building a broader personal memory assistant.

## Technology Stack

| Layer                       | Technology                            |
| --------------------------- | ------------------------------------- |
| Frontend                    | React, TypeScript, Vite               |
| Styling                     | Tailwind CSS                          |
| Backend                     | Node.js, Express, TypeScript          |
| Database                    | PostgreSQL, pgvector                  |
| Authentication              | Firebase Authentication               |
| Background Jobs             | Redis, BullMQ                         |
| AI & Computer Vision        | Python, FastAPI, OpenCV, YuNet, SFace |
| Multimodal AI               | Gemini and evaluated vision models    |
| AI Retrieval                | Embeddings, Hybrid Search, RAG        |
| AI Orchestration            | LangChain, LangGraph                  |
| Agent Integration           | Tool Calling, MCP                     |
| Document & Media Processing | OCR, PDF extraction, FFmpeg           |
| Voice Capabilities          | Speech-to-Text, Text-to-Speech        |
| Observability               | LangSmith, OpenTelemetry              |

_Technologies will be introduced progressively according to their architectural responsibilities._

## Development Roadmap

The roadmap is organized into three categories:

**Completed Phases**

1. Project Foundation & Media Upload.
2. Background Media Processing.
3. Image Understanding & Visual Analysis.
4. Face Detection & Face Embeddings.
5. People Grouping & User Identity Confirmation.

**Current Working Phases**

6. AI Memory Search, Hybrid Retrieval & RAG.
7. Screenshots, PDFs & Document Intelligence.
8. Video & Audio Memory Intelligence.
9. MCP Integration & Extensible Agentic Tool Platform.
10. Voice Agent & Conversational Interface.
11. AI Evaluation, Security, Reliability & Production Deployment.

**Future Requirements (Paused)**

- Event & Ceremony Recognition.
- Expanded Personal Memory & Relationship Graph.
- Dedicated Structured Search & Advanced Filters.
- Albums, Collections & Safe Memory Actions.

See the [Complete Development Roadmap](R%26D/Research/Memora_AI_All_Phases_Roadmap.md) for implementation checkpoints, technologies, skills and definitions of done.

## Core Principles

- **Privacy First:** Every user's personal files and memories must remain private and isolated.
- **User Control:** Users can review, correct, manage, and delete their information.
- **Human Confirmation:** AI-suggested identities and relationships must be confirmed by users.
- **Evidence-Based Answers:** Responses should be grounded in retrieved information and original sources.
- **Safe Actions:** Sensitive operations require explicit user approval.
- **Modular Architecture:** AI models, retrieval systems and agent workflows should remain replaceable and independently testable.
- **Progressive Development:** Build reliable foundations before introducing complex AI capabilities.

## Project Status

<code>Under Active Development</code>

**Completed:** Foundational infrastructure, authentication, media management, background processing, image analysis, face detection and user-confirmed people recognition.

**Currently Planned:** Hybrid memory retrieval, RAG, document intelligence, agentic workflows, MCP integration and voice interaction.

## Research & Documentation

- [Project Idea & R&D](R%26D/Research/project-idea.md)
- [Complete Development Roadmap](R%26D/Research/Memora_AI_All_Phases_Roadmap.md)
- [Project Setup Guide](R%26D/Notes/setup)

---

**MemoSphereAI — Building a trusted AI that doesn't just store your digital life, but understands it.**

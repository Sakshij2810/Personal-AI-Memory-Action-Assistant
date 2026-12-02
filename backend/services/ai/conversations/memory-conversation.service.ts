import pool from "../../../config/db.js";
import type { MemoryAnswer } from "../rag/generation/memory-answer.service.js";

export interface ConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  evidence: unknown[];
  uncertainty: string | null;
  createdAt: Date;
}

export async function createConversation(userId: string, title: string) {
  const result = await pool.query(
    `INSERT INTO memory_conversations (user_id, title)
     VALUES ($1, $2)
     RETURNING id, title, created_at AS "createdAt", updated_at AS "updatedAt"`,
    [userId, title.slice(0, 200)],
  );
  return result.rows[0];
}

export async function listConversations(userId: string) {
  const result = await pool.query(
    `SELECT id, title, created_at AS "createdAt",
            updated_at AS "updatedAt"
     FROM memory_conversations
     WHERE user_id = $1
     ORDER BY updated_at DESC
     LIMIT 100`,
    [userId],
  );
  return result.rows;
}

export async function getConversationMessages(
  userId: string,
  conversationId: string,
) {
  const result = await pool.query(
    `SELECT m.id, m.role, m.content, m.evidence,
            m.uncertainty, m.created_at AS "createdAt"
     FROM memory_conversation_messages m
     INNER JOIN memory_conversations c ON c.id = m.conversation_id
     WHERE c.id = $1 AND c.user_id = $2
     ORDER BY m.created_at ASC`,
    [conversationId, userId],
  );
  return result.rows as ConversationMessage[];
}

export async function saveConversationTurn(
  userId: string,
  conversationId: string | null,
  question: string,
  answer: MemoryAnswer,
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    let activeConversationId = conversationId;

    if (activeConversationId) {
      const owned = await client.query(
        `SELECT id FROM memory_conversations
         WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [activeConversationId, userId],
      );

      if (!owned.rows.length) {
        throw new Error("Conversation not found.");
      }
    } else {
      const created = await client.query(
        `INSERT INTO memory_conversations (user_id, title)
         VALUES ($1, $2) RETURNING id`,
        [userId, question.slice(0, 200)],
      );
      activeConversationId = created.rows[0].id;
    }

    await client.query(
      `INSERT INTO memory_conversation_messages
        (conversation_id, role, content)
       VALUES ($1, 'user', $2)`,
      [activeConversationId, question],
    );

    await client.query(
      `INSERT INTO memory_conversation_messages
        (conversation_id, role, content, evidence, uncertainty)
       VALUES ($1, 'assistant', $2, $3::jsonb, $4)`,
      [
        activeConversationId,
        answer.answer,
        JSON.stringify(answer.evidence),
        answer.uncertainty,
      ],
    );

    await client.query(
      `UPDATE memory_conversations SET updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [activeConversationId, userId],
    );

    await client.query("COMMIT");
    return activeConversationId;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function conversationBelongsToUser(
  userId: string,
  conversationId: string,
) {
  const result = await pool.query(
    `SELECT id FROM memory_conversations WHERE id = $1 AND user_id = $2`,
    [conversationId, userId],
  );
  return result.rows.length > 0;
}

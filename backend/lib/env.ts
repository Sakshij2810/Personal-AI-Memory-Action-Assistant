// backend/lib/env.ts

import { z } from "zod";

const envSchema = z
  .object({
    // Server
    PORT: z.coerce.number().default(3000),
    NODE_ENV: z
      .enum(["development", "production", "test", "dev"])
      .default("development"),
    FRONTEND_URL: z.string().url(),
    MEDIA_STORAGE_DIR: z.string().optional(),
    MEDIA_THUMBNAIL_DIR: z.string().optional(),

    // s3

    MEDIA_STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
    AWS_REGION: z.string().optional(),
    AWS_S3_BUCKET: z.string().optional(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),

    // Firebase Admin credentials
    FIREBASE_PROJECT_ID: z.string().min(1).optional(),
    FIREBASE_CLIENT_EMAIL: z.string().email().optional(),
    FIREBASE_PRIVATE_KEY: z.string().min(1).optional(),

    // Authentication
    JWT_SECRET: z.string().min(1),
    BETA_MAX_USERS: z.coerce.number().int().positive().max(1000000).default(100),
    ADMIN_EMAILS: z.string().default(""),

    // Per-user media quotas
    MAX_IMAGES_PER_USER: z.coerce.number().int().positive().max(10000).default(50),
    MAX_AUDIO_PER_USER: z.coerce.number().int().positive().max(1000).default(10),
    MAX_VIDEOS_PER_USER: z.coerce.number().int().positive().max(1000).default(10),
    MAX_DOCUMENTS_PER_USER: z.coerce.number().int().positive().max(1000).default(10),
    MAX_STORAGE_MB_PER_USER: z.coerce.number().int().positive().max(1048576).default(1024),

    // Maximum upload file sizes, in MB
    MAX_IMAGE_SIZE_MB: z.coerce.number().int().positive().max(1024).default(10),
    MAX_DOCUMENT_SIZE_MB: z.coerce.number().int().positive().max(1024).default(20),
    MAX_AUDIO_SIZE_MB: z.coerce.number().int().positive().max(4096).default(500),
    MAX_VIDEO_SIZE_MB: z.coerce.number().int().positive().max(4096).default(100),
    MAX_VOICE_SIZE_MB: z.coerce.number().int().positive().max(1024).default(15),

    // Maximum audio/video duration, in minutes
    MAX_AUDIO_DURATION_MINUTES: z.coerce.number().int().positive().max(1440).default(60),
    MAX_VIDEO_DURATION_MINUTES: z.coerce.number().int().positive().max(1440).default(30),

    // Maximum files accepted in one upload request
    MAX_IMAGES_PER_UPLOAD: z.coerce.number().int().positive().max(100).default(20),
    MAX_DOCUMENTS_PER_UPLOAD: z.coerce.number().int().positive().max(100).default(10),

    // Database
    DATABASE_URL: z.string().min(1),
    PGSSL: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    // Redis
    REDIS_URL: z.string().url(),

    // AI providers
    GEMINI_API_KEY: z.string().min(1),
    GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
    GEMINI_API_NAME: z.string().default("MemoraAI"),
    GEMINI_API_PROJECT_NAME: z.string().optional(),
    GEMINI_API_PROJECT_NUMBER: z.string().optional(),
    VOYAGE_API_KEY: z.string().optional(),
    COHERE_API_KEY: z.string().optional(),

    // Python face service
    FACE_SERVICE_URL: z.string().url().default("http://127.0.0.1:8000"),
    INTERNAL_SERVICE_TOKEN: z.string().min(1).optional(),

    // Python document processing
    DOCUMENT_PYTHON_PATH: z.string().default(".venv/bin/python"),
  })
  .superRefine((values, context) => {
    if (
      values.NODE_ENV === "production" &&
      (!values.FIREBASE_PROJECT_ID ||
        !values.FIREBASE_CLIENT_EMAIL ||
        !values.FIREBASE_PRIVATE_KEY)
    ) {
      context.addIssue({
        code: "custom",
        path: ["FIREBASE_PROJECT_ID"],
        message: "Firebase credentials are required in production.",
      });
    }

    if (values.NODE_ENV === "production" && !values.INTERNAL_SERVICE_TOKEN) {
      context.addIssue({
        code: "custom",
        path: ["INTERNAL_SERVICE_TOKEN"],
        message: "INTERNAL_SERVICE_TOKEN is required in production.",
      });
    }

    if (values.MEDIA_STORAGE_PROVIDER === "s3") {
      const requiredS3Fields = [
        "AWS_REGION",
        "AWS_S3_BUCKET",
      ] as const;

      for (const field of requiredS3Fields) {
        if (!values[field]) {
          context.addIssue({
            code: "custom",
            path: [field],
            message: `${field} is required when MEDIA_STORAGE_PROVIDER is s3.`,
          });
        }
      }

      if (
        Boolean(values.AWS_ACCESS_KEY_ID) !==
        Boolean(values.AWS_SECRET_ACCESS_KEY)
      ) {
        context.addIssue({
          code: "custom",
          path: ["AWS_SECRET_ACCESS_KEY"],
          message: "AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be provided together.",
        });
      }
    }
  });

export const env = envSchema.parse(process.env);

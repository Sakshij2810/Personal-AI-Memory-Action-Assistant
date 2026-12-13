
-- Replace production public schema with the local schema.
DROP SCHEMA public CASCADE;

CREATE SCHEMA public AUTHORIZATION pg_database_owner;

GRANT USAGE ON SCHEMA public TO PUBLIC;

--
-- PostgreSQL database dump
--

\restrict 1GiHfzkkJ798TyaKDToX432x3A4bZYhEC3MpGhnJZrX42YkZiGsAR8wlehnUogI

-- Dumped from database version 15.14 (Homebrew)
-- Dumped by pg_dump version 18.7 (Homebrew)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: vector; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;


--
-- Name: EXTENSION vector; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION vector IS 'vector data type and ivfflat and hnsw access methods';


--
-- Name: analysis_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.analysis_status AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


--
-- Name: audio_processing_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.audio_processing_status_enum AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


--
-- Name: document_processing_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.document_processing_status_enum AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


--
-- Name: embedding_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.embedding_status AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


--
-- Name: face_processing_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.face_processing_status AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


--
-- Name: media_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.media_status AS ENUM (
    'uploaded',
    'failed'
);


--
-- Name: processing_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.processing_status AS ENUM (
    'uploaded',
    'processing',
    'completed',
    'failed'
);


--
-- Name: video_processing_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.video_processing_status_enum AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


--
-- Name: cleanup_empty_person(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.cleanup_empty_person() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM people p
        WHERE p.id = OLD.person_id
          AND NOT EXISTS (
              SELECT 1
              FROM person_faces pf
              WHERE pf.person_id = OLD.person_id
          );

        RETURN OLD;
    END IF;

    IF OLD.person_id IS DISTINCT FROM NEW.person_id THEN
        DELETE FROM people p
        WHERE p.id = OLD.person_id
          AND NOT EXISTS (
              SELECT 1
              FROM person_faces pf
              WHERE pf.person_id = OLD.person_id
          );
    END IF;

    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: audio_transcript_segments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audio_transcript_segments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    media_file_id uuid NOT NULL,
    user_id uuid NOT NULL,
    segment_index integer NOT NULL,
    start_seconds numeric(12,3) NOT NULL,
    end_seconds numeric(12,3) NOT NULL,
    transcript_text text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    speaker_label text,
    CONSTRAINT audio_segments_valid_time_range CHECK ((end_seconds > start_seconds)),
    CONSTRAINT audio_transcript_segments_segment_index_check CHECK ((segment_index >= 0)),
    CONSTRAINT audio_transcript_segments_start_seconds_check CHECK ((start_seconds >= (0)::numeric)),
    CONSTRAINT audio_transcript_segments_transcript_text_check CHECK ((char_length(TRIM(BOTH FROM transcript_text)) > 0)),
    CONSTRAINT audio_transcript_speaker_label_nonempty CHECK (((speaker_label IS NULL) OR (char_length(TRIM(BOTH FROM speaker_label)) > 0)))
);


--
-- Name: detected_faces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.detected_faces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    media_file_id uuid NOT NULL,
    face_number integer NOT NULL,
    bounding_box jsonb NOT NULL,
    detection_confidence real NOT NULL,
    embedding public.vector(128) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    crop_key text,
    CONSTRAINT detected_faces_bounding_box_check CHECK ((jsonb_typeof(bounding_box) = 'object'::text)),
    CONSTRAINT detected_faces_detection_confidence_check CHECK (((detection_confidence >= (0)::double precision) AND (detection_confidence <= (1)::double precision))),
    CONSTRAINT detected_faces_face_number_check CHECK ((face_number > 0))
);


--
-- Name: document_extracted_fields; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_extracted_fields (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    media_file_id uuid NOT NULL,
    user_id uuid NOT NULL,
    field_key character varying(100) NOT NULL,
    field_value text NOT NULL,
    normalized_value text,
    page_number integer NOT NULL,
    confidence numeric(4,3),
    evidence text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT document_extracted_fields_confidence_check CHECK (((confidence >= (0)::numeric) AND (confidence <= (1)::numeric))),
    CONSTRAINT document_extracted_fields_evidence_check CHECK ((length(TRIM(BOTH FROM evidence)) > 0)),
    CONSTRAINT document_extracted_fields_field_key_check CHECK ((length(TRIM(BOTH FROM field_key)) > 0)),
    CONSTRAINT document_extracted_fields_field_value_check CHECK ((length(TRIM(BOTH FROM field_value)) > 0)),
    CONSTRAINT document_extracted_fields_page_number_check CHECK ((page_number > 0))
);


--
-- Name: document_pages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_pages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    media_file_id uuid NOT NULL,
    user_id uuid NOT NULL,
    page_number integer NOT NULL,
    text text DEFAULT ''::text NOT NULL,
    character_count integer DEFAULT 0 NOT NULL,
    extraction_method character varying(20) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT document_pages_character_count_check CHECK ((character_count = char_length(text))),
    CONSTRAINT document_pages_character_count_nonnegative_check CHECK ((character_count >= 0)),
    CONSTRAINT document_pages_extraction_method_check CHECK (((extraction_method)::text = ANY ((ARRAY['pdf_text'::character varying, 'gemini_ocr'::character varying])::text[]))),
    CONSTRAINT document_pages_page_number_check CHECK ((page_number > 0))
);


--
-- Name: media_analysis; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_analysis (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    media_file_id uuid NOT NULL,
    description text,
    labels jsonb DEFAULT '[]'::jsonb NOT NULL,
    provider character varying(50),
    model character varying(100),
    status public.analysis_status DEFAULT 'pending'::public.analysis_status NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    error_message text,
    analysis_started_at timestamp with time zone,
    analyzed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT media_analysis_attempt_count_check CHECK ((attempt_count >= 0)),
    CONSTRAINT media_analysis_labels_check CHECK ((jsonb_typeof(labels) = 'array'::text))
);


--
-- Name: media_deletion_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_deletion_jobs (
    id bigint NOT NULL,
    user_id uuid NOT NULL,
    media_id uuid NOT NULL,
    objects jsonb DEFAULT '[]'::jsonb NOT NULL,
    prefixes jsonb DEFAULT '[]'::jsonb NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    available_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    lease_token uuid,
    CONSTRAINT media_deletion_jobs_attempts_check CHECK ((attempts >= 0)),
    CONSTRAINT media_deletion_jobs_objects_check CHECK ((jsonb_typeof(objects) = 'array'::text)),
    CONSTRAINT media_deletion_jobs_prefixes_check CHECK ((jsonb_typeof(prefixes) = 'array'::text)),
    CONSTRAINT media_deletion_jobs_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'processing'::text, 'completed'::text, 'failed'::text])))
);


--
-- Name: media_deletion_jobs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.media_deletion_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: media_deletion_jobs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.media_deletion_jobs_id_seq OWNED BY public.media_deletion_jobs.id;


--
-- Name: media_files; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    filename text NOT NULL,
    storage_key text NOT NULL,
    mime_type character varying(100) NOT NULL,
    file_size bigint NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now(),
    status public.media_status DEFAULT 'uploaded'::public.media_status NOT NULL,
    processing_status public.processing_status DEFAULT 'uploaded'::public.processing_status NOT NULL,
    thumbnail_key text,
    width integer,
    height integer,
    format character varying(20),
    processing_started_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    face_processing_status public.face_processing_status DEFAULT 'pending'::public.face_processing_status NOT NULL,
    face_processing_started_at timestamp with time zone,
    face_processing_attempt_count integer DEFAULT 0 NOT NULL,
    face_processing_error text,
    document_processing_status public.document_processing_status_enum,
    document_processing_attempt_count integer DEFAULT 0 NOT NULL,
    document_processing_error text,
    document_processing_started_at timestamp with time zone,
    document_processed_at timestamp with time zone,
    audio_processing_status public.audio_processing_status_enum,
    audio_processing_attempt_count integer DEFAULT 0 NOT NULL,
    audio_processing_error text,
    audio_processing_started_at timestamp with time zone,
    audio_processed_at timestamp with time zone,
    video_processing_status public.video_processing_status_enum,
    video_processing_attempt_count integer DEFAULT 0 NOT NULL,
    video_processing_error text,
    video_processing_started_at timestamp with time zone,
    video_processed_at timestamp with time zone,
    duration_seconds numeric(12,3),
    manual_description text,
    CONSTRAINT media_files_audio_attempt_count_check CHECK ((audio_processing_attempt_count >= 0)),
    CONSTRAINT media_files_document_attempt_count_check CHECK ((document_processing_attempt_count >= 0)),
    CONSTRAINT media_files_duration_seconds_check CHECK (((duration_seconds IS NULL) OR (duration_seconds >= (0)::numeric))),
    CONSTRAINT media_files_face_attempt_count_check CHECK ((face_processing_attempt_count >= 0)),
    CONSTRAINT media_files_file_size_check CHECK ((file_size > 0)),
    CONSTRAINT media_files_video_attempt_count_check CHECK ((video_processing_attempt_count >= 0))
);


--
-- Name: media_storage_objects; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_storage_objects (
    area text NOT NULL,
    storage_key text NOT NULL,
    media_id uuid NOT NULL,
    user_id uuid NOT NULL,
    size_bytes bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT media_storage_objects_area_check CHECK ((area = ANY (ARRAY['thumbnails'::text, 'face-crops'::text, 'video-frames'::text]))),
    CONSTRAINT media_storage_objects_size_bytes_check CHECK ((size_bytes > 0))
);


--
-- Name: media_storage_reservations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.media_storage_reservations (
    area text NOT NULL,
    storage_key text NOT NULL,
    media_id uuid NOT NULL,
    user_id uuid NOT NULL,
    size_bytes bigint NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT media_storage_reservations_area_check CHECK ((area = ANY (ARRAY['thumbnails'::text, 'face-crops'::text, 'video-frames'::text]))),
    CONSTRAINT media_storage_reservations_size_bytes_check CHECK ((size_bytes > 0))
);


--
-- Name: memory_conversation_messages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memory_conversation_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    conversation_id uuid NOT NULL,
    role character varying(20) NOT NULL,
    content text NOT NULL,
    evidence jsonb DEFAULT '[]'::jsonb NOT NULL,
    uncertainty text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT memory_conversation_messages_role_check CHECK (((role)::text = ANY ((ARRAY['user'::character varying, 'assistant'::character varying])::text[])))
);


--
-- Name: memory_conversations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memory_conversations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title character varying(200) DEFAULT 'New conversation'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: memory_embeddings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memory_embeddings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    media_file_id uuid NOT NULL,
    embedding_type character varying(20) NOT NULL,
    chunk_index integer DEFAULT 0 NOT NULL,
    content text,
    source_metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    embedding public.vector(768),
    provider character varying(50) NOT NULL,
    model character varying(100) NOT NULL,
    dimensions smallint DEFAULT 768 NOT NULL,
    content_hash character(64) NOT NULL,
    status public.embedding_status DEFAULT 'pending'::public.embedding_status NOT NULL,
    attempt_count integer DEFAULT 0 NOT NULL,
    error_message text,
    embedding_started_at timestamp with time zone,
    embedded_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source_type character varying(40) DEFAULT 'media_description'::character varying NOT NULL,
    CONSTRAINT memory_embeddings_attempt_count_check CHECK ((attempt_count >= 0)),
    CONSTRAINT memory_embeddings_chunk_index_check CHECK ((chunk_index >= 0)),
    CONSTRAINT memory_embeddings_content_check CHECK ((((embedding_type)::text <> 'text'::text) OR (content IS NOT NULL))),
    CONSTRAINT memory_embeddings_dimensions_check CHECK ((dimensions = 768)),
    CONSTRAINT memory_embeddings_embedding_type_check CHECK (((embedding_type)::text = ANY ((ARRAY['text'::character varying, 'image'::character varying])::text[]))),
    CONSTRAINT memory_embeddings_source_metadata_check CHECK ((jsonb_typeof(source_metadata) = 'object'::text)),
    CONSTRAINT memory_embeddings_source_type_check CHECK (((source_type)::text = ANY ((ARRAY['media_description'::character varying, 'manual_description'::character varying, 'media_image'::character varying, 'document_pages'::character varying, 'audio_transcript'::character varying, 'video_scene'::character varying])::text[]))),
    CONSTRAINT memory_embeddings_vector_check CHECK (((status <> 'completed'::public.embedding_status) OR (embedding IS NOT NULL)))
);


--
-- Name: people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.people (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    relationship character varying(100),
    CONSTRAINT people_name_check CHECK ((length(TRIM(BOTH FROM name)) > 0))
);


--
-- Name: person_faces; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.person_faces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    person_id uuid NOT NULL,
    face_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: schema_baselines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_baselines (
    baseline_key character varying(64) NOT NULL,
    description text NOT NULL,
    schema_fingerprint character(64) NOT NULL,
    adopted_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying(32) NOT NULL,
    filename character varying(255) NOT NULL,
    checksum character(64) NOT NULL,
    applied_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: user_media_quota_locks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_media_quota_locks (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    firebase_uid text NOT NULL,
    email character varying(255),
    display_name character varying(255),
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: video_scenes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.video_scenes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    media_file_id uuid NOT NULL,
    user_id uuid NOT NULL,
    scene_index integer NOT NULL,
    start_seconds numeric(12,3) NOT NULL,
    end_seconds numeric(12,3) NOT NULL,
    description text NOT NULL,
    frame_storage_key text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT video_scenes_description_check CHECK ((char_length(TRIM(BOTH FROM description)) > 0)),
    CONSTRAINT video_scenes_scene_index_check CHECK ((scene_index >= 0)),
    CONSTRAINT video_scenes_start_seconds_check CHECK ((start_seconds >= (0)::numeric)),
    CONSTRAINT video_scenes_valid_time_range CHECK ((end_seconds > start_seconds))
);


--
-- Name: media_deletion_jobs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_deletion_jobs ALTER COLUMN id SET DEFAULT nextval('public.media_deletion_jobs_id_seq'::regclass);


--
-- Name: audio_transcript_segments audio_segments_media_segment_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audio_transcript_segments
    ADD CONSTRAINT audio_segments_media_segment_unique UNIQUE (media_file_id, segment_index);


--
-- Name: audio_transcript_segments audio_transcript_segments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audio_transcript_segments
    ADD CONSTRAINT audio_transcript_segments_pkey PRIMARY KEY (id);


--
-- Name: detected_faces detected_faces_media_file_id_face_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detected_faces
    ADD CONSTRAINT detected_faces_media_file_id_face_number_key UNIQUE (media_file_id, face_number);


--
-- Name: detected_faces detected_faces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detected_faces
    ADD CONSTRAINT detected_faces_pkey PRIMARY KEY (id);


--
-- Name: document_extracted_fields document_extracted_fields_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_extracted_fields
    ADD CONSTRAINT document_extracted_fields_pkey PRIMARY KEY (id);


--
-- Name: document_pages document_pages_media_page_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_pages
    ADD CONSTRAINT document_pages_media_page_unique UNIQUE (media_file_id, page_number);


--
-- Name: document_pages document_pages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_pages
    ADD CONSTRAINT document_pages_pkey PRIMARY KEY (id);


--
-- Name: media_analysis media_analysis_media_file_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_analysis
    ADD CONSTRAINT media_analysis_media_file_id_key UNIQUE (media_file_id);


--
-- Name: media_analysis media_analysis_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_analysis
    ADD CONSTRAINT media_analysis_pkey PRIMARY KEY (id);


--
-- Name: media_deletion_jobs media_deletion_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_deletion_jobs
    ADD CONSTRAINT media_deletion_jobs_pkey PRIMARY KEY (id);


--
-- Name: media_files media_files_id_user_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_files
    ADD CONSTRAINT media_files_id_user_id_unique UNIQUE (id, user_id);


--
-- Name: media_files media_files_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_files
    ADD CONSTRAINT media_files_pkey PRIMARY KEY (id);


--
-- Name: media_files media_files_storage_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_files
    ADD CONSTRAINT media_files_storage_key_key UNIQUE (storage_key);


--
-- Name: media_storage_objects media_storage_objects_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_storage_objects
    ADD CONSTRAINT media_storage_objects_pkey PRIMARY KEY (area, storage_key);


--
-- Name: media_storage_reservations media_storage_reservations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_storage_reservations
    ADD CONSTRAINT media_storage_reservations_pkey PRIMARY KEY (area, storage_key);


--
-- Name: memory_conversation_messages memory_conversation_messages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_conversation_messages
    ADD CONSTRAINT memory_conversation_messages_pkey PRIMARY KEY (id);


--
-- Name: memory_conversations memory_conversations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_conversations
    ADD CONSTRAINT memory_conversations_pkey PRIMARY KEY (id);


--
-- Name: memory_embeddings memory_embeddings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_embeddings
    ADD CONSTRAINT memory_embeddings_pkey PRIMARY KEY (id);


--
-- Name: memory_embeddings memory_embeddings_source_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_embeddings
    ADD CONSTRAINT memory_embeddings_source_unique UNIQUE (media_file_id, source_type, embedding_type, chunk_index, provider, model);


--
-- Name: people people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT people_pkey PRIMARY KEY (id);


--
-- Name: person_faces person_faces_face_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_faces
    ADD CONSTRAINT person_faces_face_id_key UNIQUE (face_id);


--
-- Name: person_faces person_faces_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_faces
    ADD CONSTRAINT person_faces_pkey PRIMARY KEY (id);


--
-- Name: schema_baselines schema_baselines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_baselines
    ADD CONSTRAINT schema_baselines_pkey PRIMARY KEY (baseline_key);


--
-- Name: schema_migrations schema_migrations_filename_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_filename_key UNIQUE (filename);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: user_media_quota_locks user_media_quota_locks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_media_quota_locks
    ADD CONSTRAINT user_media_quota_locks_pkey PRIMARY KEY (user_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_firebase_uid_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_firebase_uid_key UNIQUE (firebase_uid);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: video_scenes video_scenes_media_scene_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_scenes
    ADD CONSTRAINT video_scenes_media_scene_unique UNIQUE (media_file_id, scene_index);


--
-- Name: video_scenes video_scenes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_scenes
    ADD CONSTRAINT video_scenes_pkey PRIMARY KEY (id);


--
-- Name: idx_audio_segments_user_media; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audio_segments_user_media ON public.audio_transcript_segments USING btree (user_id, media_file_id, segment_index);


--
-- Name: idx_detected_faces_media_file_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_detected_faces_media_file_id ON public.detected_faces USING btree (media_file_id);


--
-- Name: idx_document_extracted_fields_key; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_document_extracted_fields_key ON public.document_extracted_fields USING btree (user_id, field_key);


--
-- Name: idx_document_extracted_fields_user_media; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_document_extracted_fields_user_media ON public.document_extracted_fields USING btree (user_id, media_file_id);


--
-- Name: idx_document_pages_user_media; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_document_pages_user_media ON public.document_pages USING btree (user_id, media_file_id);


--
-- Name: idx_media_analysis_memory_search; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_analysis_memory_search ON public.media_analysis USING gin (((setweight(to_tsvector('english'::regconfig, COALESCE(description, ''::text)), 'A'::"char") || setweight(to_tsvector('english'::regconfig, COALESCE((labels)::text, ''::text)), 'B'::"char"))));


--
-- Name: idx_media_analysis_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_analysis_status ON public.media_analysis USING btree (status);


--
-- Name: idx_media_analysis_updated_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_analysis_updated_at ON public.media_analysis USING btree (updated_at);


--
-- Name: idx_media_files_audio_processing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_audio_processing ON public.media_files USING btree (audio_processing_status, audio_processing_started_at) WHERE (audio_processing_status = ANY (ARRAY['pending'::public.audio_processing_status_enum, 'processing'::public.audio_processing_status_enum]));


--
-- Name: idx_media_files_document_processing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_document_processing ON public.media_files USING btree (document_processing_status, document_processing_started_at) WHERE (document_processing_status = ANY (ARRAY['pending'::public.document_processing_status_enum, 'processing'::public.document_processing_status_enum]));


--
-- Name: idx_media_files_face_processing_started_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_face_processing_started_at ON public.media_files USING btree (face_processing_started_at);


--
-- Name: idx_media_files_face_processing_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_face_processing_status ON public.media_files USING btree (face_processing_status);


--
-- Name: idx_media_files_uploaded_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_uploaded_at ON public.media_files USING btree (uploaded_at DESC);


--
-- Name: idx_media_files_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_user_id ON public.media_files USING btree (user_id);


--
-- Name: idx_media_files_video_processing; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_media_files_video_processing ON public.media_files USING btree (video_processing_status, video_processing_started_at) WHERE (video_processing_status = ANY (ARRAY['pending'::public.video_processing_status_enum, 'processing'::public.video_processing_status_enum]));


--
-- Name: idx_memory_conversation_messages_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_conversation_messages_history ON public.memory_conversation_messages USING btree (conversation_id, created_at);


--
-- Name: idx_memory_conversations_user_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_conversations_user_updated ON public.memory_conversations USING btree (user_id, updated_at DESC);


--
-- Name: idx_memory_embeddings_media_file_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_embeddings_media_file_id ON public.memory_embeddings USING btree (media_file_id);


--
-- Name: idx_memory_embeddings_source_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_embeddings_source_type ON public.memory_embeddings USING btree (user_id, source_type, status);


--
-- Name: idx_memory_embeddings_status_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_embeddings_status_updated ON public.memory_embeddings USING btree (status, updated_at);


--
-- Name: idx_memory_embeddings_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_embeddings_user_id ON public.memory_embeddings USING btree (user_id);


--
-- Name: idx_memory_embeddings_vector_hnsw; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memory_embeddings_vector_hnsw ON public.memory_embeddings USING hnsw (embedding public.vector_cosine_ops) WHERE (status = 'completed'::public.embedding_status);


--
-- Name: idx_people_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_people_user_id ON public.people USING btree (user_id);


--
-- Name: idx_people_user_unique_normalized_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_people_user_unique_normalized_name ON public.people USING btree (user_id, lower(btrim(name)));


--
-- Name: idx_person_faces_person_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_person_faces_person_id ON public.person_faces USING btree (person_id);


--
-- Name: idx_video_scenes_user_media; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_video_scenes_user_media ON public.video_scenes USING btree (user_id, media_file_id, scene_index);


--
-- Name: media_deletion_jobs_pending_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_deletion_jobs_pending_idx ON public.media_deletion_jobs USING btree (available_at, id) WHERE (status = ANY (ARRAY['pending'::text, 'failed'::text]));


--
-- Name: media_deletion_jobs_processing_lease_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_deletion_jobs_processing_lease_idx ON public.media_deletion_jobs USING btree (available_at, id) WHERE (status = 'processing'::text);


--
-- Name: media_storage_objects_media_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_storage_objects_media_idx ON public.media_storage_objects USING btree (media_id);


--
-- Name: media_storage_objects_user_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_storage_objects_user_idx ON public.media_storage_objects USING btree (user_id);


--
-- Name: media_storage_reservations_user_expiry_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX media_storage_reservations_user_expiry_idx ON public.media_storage_reservations USING btree (user_id, expires_at);


--
-- Name: person_faces trigger_cleanup_empty_person; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trigger_cleanup_empty_person AFTER DELETE OR UPDATE OF person_id ON public.person_faces FOR EACH ROW EXECUTE FUNCTION public.cleanup_empty_person();


--
-- Name: audio_transcript_segments audio_segments_media_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audio_transcript_segments
    ADD CONSTRAINT audio_segments_media_owner_fk FOREIGN KEY (media_file_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- Name: detected_faces detected_faces_media_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detected_faces
    ADD CONSTRAINT detected_faces_media_file_id_fkey FOREIGN KEY (media_file_id) REFERENCES public.media_files(id) ON DELETE CASCADE;


--
-- Name: document_extracted_fields document_extracted_fields_media_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_extracted_fields
    ADD CONSTRAINT document_extracted_fields_media_owner_fk FOREIGN KEY (media_file_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- Name: document_extracted_fields document_extracted_fields_page_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_extracted_fields
    ADD CONSTRAINT document_extracted_fields_page_fk FOREIGN KEY (media_file_id, page_number) REFERENCES public.document_pages(media_file_id, page_number) ON DELETE CASCADE;


--
-- Name: document_pages document_pages_media_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_pages
    ADD CONSTRAINT document_pages_media_owner_fk FOREIGN KEY (media_file_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- Name: media_analysis media_analysis_media_file_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_analysis
    ADD CONSTRAINT media_analysis_media_file_id_fkey FOREIGN KEY (media_file_id) REFERENCES public.media_files(id) ON DELETE CASCADE;


--
-- Name: media_files media_files_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_files
    ADD CONSTRAINT media_files_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: media_storage_objects media_storage_objects_media_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_storage_objects
    ADD CONSTRAINT media_storage_objects_media_id_user_id_fkey FOREIGN KEY (media_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- Name: media_storage_reservations media_storage_reservations_media_id_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.media_storage_reservations
    ADD CONSTRAINT media_storage_reservations_media_id_user_id_fkey FOREIGN KEY (media_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- Name: memory_conversation_messages memory_conversation_messages_conversation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_conversation_messages
    ADD CONSTRAINT memory_conversation_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.memory_conversations(id) ON DELETE CASCADE;


--
-- Name: memory_conversations memory_conversations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_conversations
    ADD CONSTRAINT memory_conversations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: memory_embeddings memory_embeddings_media_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memory_embeddings
    ADD CONSTRAINT memory_embeddings_media_owner_fk FOREIGN KEY (media_file_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- Name: people people_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT people_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: person_faces person_faces_face_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_faces
    ADD CONSTRAINT person_faces_face_id_fkey FOREIGN KEY (face_id) REFERENCES public.detected_faces(id) ON DELETE CASCADE;


--
-- Name: person_faces person_faces_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.person_faces
    ADD CONSTRAINT person_faces_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.people(id) ON DELETE CASCADE;


--
-- Name: user_media_quota_locks user_media_quota_locks_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_media_quota_locks
    ADD CONSTRAINT user_media_quota_locks_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: video_scenes video_scenes_media_owner_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_scenes
    ADD CONSTRAINT video_scenes_media_owner_fk FOREIGN KEY (media_file_id, user_id) REFERENCES public.media_files(id, user_id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict 1GiHfzkkJ798TyaKDToX432x3A4bZYhEC3MpGhnJZrX42YkZiGsAR8wlehnUogI


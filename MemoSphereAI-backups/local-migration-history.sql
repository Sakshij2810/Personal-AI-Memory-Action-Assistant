--
-- PostgreSQL database dump
--

\restrict Xq2ST2fiKTt2tKKngZb4YFJCXp3g5q90vcKpjhOKgzAxiJ5TqcBzfdVU7AfWMH2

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
-- Data for Name: schema_baselines; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_baselines (baseline_key, description, schema_fingerprint, adopted_at) FROM stdin;
legacy-public-schema-v1	Validated adoption of the pre-existing development database schema. Historical migrations were not replayed.	5441e0fb59dbc6a98eb152a9084508a49d83d3eae6a0db484e237f4a8e9f8ac5	2026-12-13 17:42:27.194367+05:30
\.


--
-- Data for Name: schema_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.schema_migrations (version, filename, checksum, applied_at) FROM stdin;
0001	0001_beta_media_quotas.sql	09afb3e1533c31a0acc63d3f17f58b2d0acd00908fcf13d41cfa28970e167ed6	2026-12-13 17:42:27.194367+05:30
0002	0002_media_deletion_leases.sql	d6841987715587e8cba790ad9a7d7d3f764436df0b2bf824e6493c03b75f4183	2026-12-13 17:42:27.194367+05:30
\.


--
-- PostgreSQL database dump complete
--

\unrestrict Xq2ST2fiKTt2tKKngZb4YFJCXp3g5q90vcKpjhOKgzAxiJ5TqcBzfdVU7AfWMH2


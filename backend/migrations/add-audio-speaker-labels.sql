-- Preserve optional speaker diarization labels on timestamped audio segments.
-- Existing transcript rows remain valid with NULL speaker labels.

ALTER TABLE audio_transcript_segments
ADD COLUMN speaker_label TEXT NULL;

ALTER TABLE audio_transcript_segments
ADD CONSTRAINT audio_transcript_speaker_label_nonempty
CHECK (
    speaker_label IS NULL
    OR char_length(trim(speaker_label)) > 0
);

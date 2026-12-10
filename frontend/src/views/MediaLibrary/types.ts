
export type MediaProcessingStatus = "pending" | "processing" | "completed" | "failed";

export interface AudioVideoRecord {
  id: string;
  filename: string;
  manual_description: string | null;
  mime_type: string;
  file_size: number;
  duration_seconds: number | null;
  uploaded_at: string;
  processing_status: MediaProcessingStatus;
  processing_error: string | null;
  processing_attempt_count: number;
  processed_at: string | null;
}

export interface AudioVideoLibraryResponse {
  success: boolean;
  count: number;
  media: AudioVideoRecord[];
}

export interface TranscriptSegment {
  id: string;
  segment_index: number;
  start_seconds: number | string;
  end_seconds: number | string;
  transcript_text: string;
  speaker_label: string | null;
}

export interface VideoScene {
  id: string;
  scene_index: number;
  start_seconds: number | string;
  end_seconds: number | string;
  description: string;
  frame_url: string;
}

export interface AudioVideoDetailsResponse {
  success: boolean;
  media: AudioVideoRecord;
  transcript: TranscriptSegment[];
  scenes: VideoScene[];
}

export interface AudioVideoUploadResponse {
  success: boolean;
  message: string;
  processingQueued: boolean;
  audio?: { id: string };
  video?: { id: string };
}

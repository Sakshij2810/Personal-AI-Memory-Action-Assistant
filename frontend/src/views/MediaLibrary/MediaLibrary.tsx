import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiFilm,
  FiHeadphones,
  FiPlay,
  FiRefreshCw,
  FiSearch,
  FiUpload,
  FiVideo,
} from "react-icons/fi";
import { toast } from "sonner";

import {
  fetchAudioVideoDetails,
  fetchAudioVideoLibrary,
  uploadAudioVideo,
} from "../../apis/audio-video.api";
import { server_base_endpoints } from "../../utils/server_base_endpoints";
import type {
  AudioVideoRecord,
  MediaProcessingStatus,
  TranscriptSegment,
  VideoScene,
} from "./types";

const QUERY_KEY = ["audio-video"];

const statusClass: Record<MediaProcessingStatus, string> = {
  pending: "border-blue-200 bg-blue-50 text-blue-700",
  processing: "border-amber-200 bg-amber-50 text-amber-700",
  completed: "border-emerald-200 bg-emerald-50 text-emerald-700",
  failed: "border-red-200 bg-red-50 text-red-700",
};

const backendBaseUrl = (import.meta.env.VITE_BACKEND_URL ?? "").replace(
  /\/$/,
  "",
);

function mediaUrl(endpoint: string) {
  return `${backendBaseUrl}${endpoint}`;
}

function formatDuration(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value)))
    return "Duration unavailable";
  const total = Math.max(0, Math.floor(Number(value)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatTimestamp(value: number | string) {
  return formatDuration(Number(value));
}

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function ProcessingIcon({ status }: { status: MediaProcessingStatus }) {
  if (status === "completed") return <FiCheckCircle />;
  if (status === "failed") return <FiAlertCircle />;
  return <FiClock />;
}

function MediaLibrary() {
  const queryClient = useQueryClient();
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const libraryQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchAudioVideoLibrary,
    retry: false,
    refetchInterval: (query) => {
      const records = query.state.data?.media ?? [];
      return records.some(
        (item) =>
          item.processing_status === "pending" ||
          item.processing_status === "processing",
      )
        ? 3000
        : false;
    },
  });

  const detailsQuery = useQuery({
    queryKey: [...QUERY_KEY, activeId],
    queryFn: () => fetchAudioVideoDetails(activeId!),
    enabled: Boolean(activeId),
    retry: false,
  });

  const uploadMutation = useMutation({
    mutationFn: uploadAudioVideo,
    onSuccess: (response) => {
      toast.success(
        response.processingQueued
          ? "Upload complete. Processing has started."
          : "Upload complete. Processing could not be queued; check the recording status.",
      );
      setSelectedFile(null);
      setActiveId(response.audio?.id ?? response.video?.id ?? null);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: () => toast.error("Audio/video upload failed."),
  });

  const records = libraryQuery.data?.media ?? [];

  const filteredRecords = useMemo(
    () =>
      records.filter((record) =>
        record.filename.toLowerCase().includes(search.toLowerCase()),
      ),
    [records, search],
  );

  const activeRecord = detailsQuery.data?.media;

  const submitUpload = () => {
    if (!selectedFile) {
      toast.error("Choose an audio or video file first.");
      return;
    }

    const isAudio = selectedFile.type.startsWith("audio/");
    const isVideo = selectedFile.type.startsWith("video/");

    if (!isAudio && !isVideo) {
      toast.error("Choose a supported audio or video file.");
      return;
    }

    const maxSize = isAudio ? 500 * 1024 ** 2 : 1024 ** 3;
    if (selectedFile.size > maxSize) {
      toast.error(
        `This ${isAudio ? "audio" : "video"} file exceeds the upload size limit.`,
      );
      return;
    }

    uploadMutation.mutate(selectedFile);
  };

  const seekTo = (seconds: number) => {
    const player = activeRecord?.mime_type.startsWith("audio/")
      ? audioRef.current
      : videoRef.current;

    if (!player || !Number.isFinite(seconds)) return;

    player.currentTime = Math.max(0, seconds);
    void player.play().catch(() => {
      toast.error("Playback could not start. Use the player's play control.");
    });
  };

  const streamUrl = activeId
    ? mediaUrl(server_base_endpoints.media.stream_audio_video(activeId))
    : "";

  const isAudio = activeRecord?.mime_type.startsWith("audio/") ?? false;
  const isVideo = activeRecord?.mime_type.startsWith("video/") ?? false;

  return (
    <main className="min-h-screen theme-bg-secondary px-4 py-8 theme-text sm:px-8">
      <div className="mx-auto max-w-7xl space-y-7">
        <header className="flex items-center gap-3">
          <div className="rounded-xl theme-bg-tertiary p-3 theme-text-secondary">
            <FiFilm size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-semibold">Audio & Video Memory</h1>
            <p className="mt-1 text-sm theme-text-secondary">
              Browse recordings, explore transcripts and jump directly to
              moments.
            </p>
          </div>
        </header>

        <section className="rounded-2xl border theme-border theme-surface p-5">
          <h2 className="mb-1 font-medium">Upload a recording</h2>
          <p className="mb-4 text-sm theme-text-secondary">
            Audio: MP3, WAV, M4A, AAC, FLAC, OGG or WebM · Up to 500 MB / 60
            minutes.
            <br />
            Video: MP4, MOV or WebM · Up to 1 GB / 30 minutes.
          </p>

          <input
            type="file"
            accept="audio/*,video/mp4,video/quicktime,video/webm"
            onChange={(event) =>
              setSelectedFile(event.target.files?.[0] ?? null)
            }
            className="block w-full text-sm theme-text-secondary file:mr-4 file:rounded-lg file:border-0 file:theme-bg-tertiary file:px-4 file:py-2 file:theme-text hover:file:theme-bg-tertiary"
          />

          {selectedFile && (
            <p className="mt-2 text-xs theme-text-secondary">
              {selectedFile.name} · {formatSize(selectedFile.size)}
            </p>
          )}

          <button
            onClick={submitUpload}
            disabled={!selectedFile || uploadMutation.isPending}
            className="mt-4 inline-flex items-center gap-2 rounded-lg theme-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:theme-text-button-black"
          >
            <FiUpload />
            {uploadMutation.isPending ? "Uploading..." : "Upload recording"}
          </button>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold">Your recordings</h2>
              <p className="text-sm theme-text-secondary">
                {records.length} audio/video recording(s)
              </p>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1 sm:w-72">
                <FiSearch className="absolute left-3 top-3 theme-text-muted" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search recordings..."
                  className="w-full rounded-lg border theme-border theme-surface py-2.5 pl-9 pr-3 text-sm outline-none placeholder:theme-text-muted focus:border-[var(--border-strong)]"
                />
              </div>
              <button
                onClick={() => void libraryQuery.refetch()}
                title="Refresh recordings"
                className="rounded-lg border theme-border theme-surface p-2 hover:theme-bg-tertiary"
              >
                <FiRefreshCw
                  className={libraryQuery.isFetching ? "animate-spin" : ""}
                />
              </button>
            </div>
          </div>

          {libraryQuery.isPending && (
            <p className="py-10 text-center theme-text-secondary">
              Loading recordings...
            </p>
          )}

          {libraryQuery.isError && (
            <p className="py-10 text-center text-red-600">
              Unable to load your recordings.
            </p>
          )}

          {!libraryQuery.isPending &&
            !libraryQuery.isError &&
            filteredRecords.length === 0 && (
              <div className="rounded-xl border border-dashed theme-border theme-surface py-12 text-center theme-text-secondary">
                No recordings found. Upload an audio or video file to get
                started.
              </div>
            )}

          <div className="space-y-3">
            {filteredRecords.map((record: AudioVideoRecord) => {
              const expanded = activeId === record.id;
              const audio = record.mime_type.startsWith("audio/");

              return (
                <article
                  key={record.id}
                  className="overflow-hidden rounded-xl border theme-border theme-surface"
                >
                  <button
                    onClick={() => setActiveId(expanded ? null : record.id)}
                    className="flex w-full items-center justify-between gap-4 p-4 text-left hover:theme-bg-tertiary"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="rounded-lg theme-bg-tertiary p-3 theme-text-secondary">
                        {audio ? (
                          <FiHeadphones size={20} />
                        ) : (
                          <FiVideo size={20} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {record.filename}
                        </p>
                        <p className="mt-1 text-xs theme-text-secondary">
                          {formatSize(record.file_size)} ·{" "}
                          {formatDuration(record.duration_seconds)} ·{" "}
                          {new Date(record.uploaded_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium capitalize ${statusClass[record.processing_status]}`}
                    >
                      <ProcessingIcon status={record.processing_status} />
                      {record.processing_status}
                    </span>
                  </button>

                  {record.processing_status === "failed" &&
                    record.processing_error && (
                      <p className="px-4 pb-3 text-sm text-red-600">
                        {record.processing_error}
                      </p>
                    )}

                  {expanded && (
                    <div className="space-y-5 border-t theme-border p-4">
                      {detailsQuery.isPending && (
                        <p className="text-sm theme-text-secondary">
                          Loading recording details...
                        </p>
                      )}

                      {detailsQuery.isError && (
                        <p className="text-sm text-red-600">
                          Unable to load recording details.
                        </p>
                      )}

                      {detailsQuery.data &&
                        detailsQuery.data.media.id === record.id && (
                          <>
                            <div className="rounded-xl theme-accent p-3">
                              {isAudio && (
                                <audio
                                  key={record.id}
                                  ref={audioRef}
                                  controls
                                  preload="metadata"
                                  crossOrigin="use-credentials"
                                  src={streamUrl}
                                  className="w-full"
                                >
                                  Your browser does not support audio playback.
                                </audio>
                              )}

                              {isVideo && (
                                <video
                                  key={record.id}
                                  ref={videoRef}
                                  controls
                                  preload="metadata"
                                  crossOrigin="use-credentials"
                                  src={streamUrl}
                                  className="max-h-[560px] w-full rounded-lg theme-accent"
                                >
                                  Your browser does not support video playback.
                                </video>
                              )}
                            </div>

                            {isAudio && (
                              <div>
                                <div className="mb-3 flex items-center justify-between">
                                  <h3 className="font-semibold">Transcript</h3>
                                  <span className="text-xs theme-text-secondary">
                                    {detailsQuery.data.transcript.length}{" "}
                                    segment(s)
                                  </span>
                                </div>

                                {detailsQuery.data.transcript.length === 0 ? (
                                  <p className="rounded-lg theme-bg-tertiary p-4 text-sm theme-text-secondary">
                                    {record.processing_status === "completed"
                                      ? "No transcript segments were generated."
                                      : "Transcript will appear when processing completes."}
                                  </p>
                                ) : (
                                  <div className="max-h-[480px] space-y-2 overflow-y-auto">
                                    {detailsQuery.data.transcript.map(
                                      (segment: TranscriptSegment) => (
                                        <button
                                          key={segment.id}
                                          onClick={() =>
                                            seekTo(
                                              Number(segment.start_seconds),
                                            )
                                          }
                                          className="flex w-full gap-3 rounded-lg border theme-border theme-bg-tertiary p-3 text-left transition hover:theme-border-secondary hover:theme-bg-tertiary"
                                          title={`Play from ${formatTimestamp(segment.start_seconds)}`}
                                        >
                                          <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-blue-700">
                                            <FiPlay size={11} />
                                            {formatTimestamp(
                                              segment.start_seconds,
                                            )}
                                          </span>
                                          <span className="min-w-0">
                                            {segment.speaker_label && (
                                              <span className="mb-1 block text-xs font-semibold theme-text-secondary">
                                                {segment.speaker_label.replace(
                                                  /^spk:/,
                                                  "Speaker ",
                                                )}
                                              </span>
                                            )}
                                            <span className="text-sm leading-6 theme-text">
                                              {segment.transcript_text}
                                            </span>
                                          </span>
                                        </button>
                                      ),
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {isVideo && (
                              <div>
                                <div className="mb-3 flex items-center justify-between">
                                  <h3 className="font-semibold">
                                    Detected scenes
                                  </h3>
                                  <span className="text-xs theme-text-secondary">
                                    {detailsQuery.data.scenes.length} scene(s)
                                  </span>
                                </div>

                                {detailsQuery.data.scenes.length === 0 ? (
                                  <p className="rounded-lg theme-bg-tertiary p-4 text-sm theme-text-secondary">
                                    {record.processing_status === "completed"
                                      ? "No scenes were detected."
                                      : "Scenes will appear when processing completes."}
                                  </p>
                                ) : (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    {detailsQuery.data.scenes.map(
                                      (scene: VideoScene) => (
                                        <button
                                          key={scene.id}
                                          onClick={() =>
                                            seekTo(Number(scene.start_seconds))
                                          }
                                          className="overflow-hidden rounded-xl border theme-border theme-bg-tertiary text-left transition hover:theme-border-secondary hover:theme-bg-tertiary"
                                        >
                                          {scene.frame_url && (
                                            <img
                                              src={mediaUrl(scene.frame_url)}
                                              crossOrigin="use-credentials"
                                              alt={`Video scene ${scene.scene_index + 1}`}
                                              loading="lazy"
                                              className="aspect-video w-full theme-bg-tertiary object-cover"
                                            />
                                          )}
                                          <div className="p-3">
                                            <span className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700">
                                              <FiPlay size={11} />
                                              {formatTimestamp(
                                                scene.start_seconds,
                                              )}
                                              {" – "}
                                              {formatTimestamp(
                                                scene.end_seconds,
                                              )}
                                            </span>
                                            <p className="text-sm leading-6 theme-text">
                                              {scene.description}
                                            </p>
                                          </div>
                                        </button>
                                      ),
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </>
                        )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}

export default MediaLibrary;

import { useQuery } from "@tanstack/react-query";
import { FiUser, FiImage, FiFileText, FiMusic, FiFilm, FiHardDrive } from "react-icons/fi";
import { useState } from "react";
import type { User } from "../../types/user";
import { getUploadLimits } from "../../apis/profile.api";
import { getVoicePreference, saveVoicePreference } from "../../utils/voice-preference";

interface Props {
  user: User;
}

export default function Me({ user }: Props) {
  const [voice, setVoice] = useState<"male" | "female">(getVoicePreference);

  const { data: limits, isLoading, isError } = useQuery({
    queryKey: ["profile-upload-limits"],
    queryFn: getUploadLimits,
  });

  const changeVoice = (value: "male" | "female") => {
    setVoice(value);
    saveVoicePreference(value);
  };

  const formatStorage = (mb: number) =>
    mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`;

  const rows = limits ? [
    { name: "Images", icon: FiImage, count: limits.images.perUser, size: limits.images.maxFileSizeMB, extra: `${limits.images.maxFilesPerUpload} files per upload` },
    { name: "Documents", icon: FiFileText, count: limits.documents.perUser, size: limits.documents.maxFileSizeMB, extra: `${limits.documents.maxFilesPerUpload} files per upload` },
    { name: "Audio", icon: FiMusic, count: limits.audio.perUser, size: limits.audio.maxFileSizeMB, extra: `${limits.audio.maxDurationMinutes} minutes maximum duration` },
    { name: "Videos", icon: FiFilm, count: limits.videos.perUser, size: limits.videos.maxFileSizeMB, extra: `${limits.videos.maxDurationMinutes} minutes maximum duration` },
  ] : [];

  return (
    <div className="min-h-screen theme-bg-secondary p-5 sm:p-8">
      <div className="mx-auto max-w-4xl">
        <div className="mb-8">
          <p className="text-xs uppercase tracking-widest theme-text-muted">Account</p>
          <h1 className="mt-2 text-2xl font-bold theme-text">My Profile</h1>
          <p className="mt-1 text-sm theme-text-secondary">Your account and preferences.</p>
        </div>

        <section className="mb-6 rounded-xl border theme-border theme-surface p-5">
          <div className="mb-4 flex items-center gap-2">
            <FiUser className="theme-text-secondary" />
            <h2 className="font-semibold theme-text">Basic information</h2>
          </div>
          <p className="text-sm font-medium theme-text">{user.display_name || "User"}</p>
          <p className="mt-1 text-sm theme-text-muted">{user.email || "No email available"}</p>
        </section>

        <section className="mb-6 rounded-xl border theme-border theme-surface p-5">
          <h2 className="font-semibold theme-text">AI voice preference</h2>
          <p className="mt-1 text-sm theme-text-secondary">Choose the voice used in voice conversations.</p>
          <div className="mt-4 flex gap-3">
            {(["male", "female"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => changeVoice(option)}
                aria-pressed={voice === option}
                className={`rounded-lg border px-6 py-2.5 text-sm font-semibold capitalize transition ${
                  voice === option
                    ? "theme-accent border-transparent"
                    : "theme-border theme-text-secondary"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs theme-text-muted">Your selection is saved in this browser. It will be used the next time you start a voice conversation.</p>
        </section>

        <section className="rounded-xl border theme-border theme-surface p-5">
          <div className="mb-4 flex items-center gap-2">
            <FiHardDrive className="theme-text-secondary" />
            <h2 className="font-semibold theme-text">Upload limits</h2>
          </div>

          {isLoading && <p className="text-sm theme-text-muted">Loading upload limits...</p>}
          {isError && <p className="text-sm text-red-500">Unable to load upload limits. Please refresh.</p>}

          {limits && (
            <>
              <div className="mb-5 rounded-lg theme-bg-tertiary p-4">
                <p className="text-xs theme-text-muted">Total storage allowance</p>
                <p className="mt-1 text-2xl font-bold theme-text">{formatStorage(limits.storage.maxMB)}</p>
              </div>

              <div className="divide-y theme-border">
                {rows.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.name} className="flex items-start gap-3 py-4">
                      <Icon className="mt-1 shrink-0 theme-text-secondary" size={18} />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium theme-text">{item.name}</p>
                        <p className="mt-1 text-xs theme-text-muted">{item.count} files per user · {item.size} MB maximum per file</p>
                        <p className="mt-1 text-xs theme-text-muted">{item.extra}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

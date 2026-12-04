import { useState } from "react";
import {
  FiUsers,
  FiRefreshCw,
  FiImage,
  FiAlertCircle,
  FiChevronDown,
} from "react-icons/fi";

import Button from "../../components/form/Button";
import { useFaceGroups } from "../../hooks/useFaceGroups";
import { useConfirmPerson } from "../../hooks/useConfirmPerson";

import type {
  FaceCandidateGroup,
  FaceGroupMember,
  UngroupedFace,
} from "../../apis/types";
import CustomInputField from "../../components/form/CustomInputField";
import { useAssignFacesToPerson } from "../../hooks/useAssignFacesToPerson";
import { usePeople } from "../../hooks/usePeople";

type ReviewableFace = FaceGroupMember | UngroupedFace;

interface SelectedFaceReview {
  title: string;
  members: ReviewableFace[];
  faceCount: number;
  photoCount: number;
}

const getRepresentativeMember = (
  group: FaceCandidateGroup,
): FaceGroupMember | undefined => {
  if (group.members.length === 0) return undefined;

  const seed = group.members.reduce((hash, member) => {
    for (let i = 0; i < member.faceId.length; i++) {
      hash = (hash * 31 + member.faceId.charCodeAt(i)) >>> 0;
    }
    return hash;
  }, 0);

  return group.members[seed % group.members.length];
};

const getErrorMessage = (error: unknown): string => {
  if (error && typeof error === "object" && "response" in error) {
    const response = (
      error as {
        response?: {
          data?: {
            message?: string;
          };
        };
      }
    ).response;

    if (response?.data?.message) {
      return response.data.message;
    }
  }

  if (error instanceof Error) return error.message;

  return "Something went wrong. Please try again.";
};

const PeopleRecognition = () => {
  const [threshold, setThreshold] = useState(0.45);
  const [personName, setPersonName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitSuccess, setSubmitSuccess] = useState("");
  const [selectedReview, setSelectedReview] =
    useState<SelectedFaceReview | null>(null);
  const [selectedPersonId, setSelectedPersonId] = useState("");

  const { data, isPending, isError, isFetching, refetch } =
    useFaceGroups(threshold);
  const { data: peopleData, isPending: isPeoplePending } = usePeople();

  const confirmPersonMutation = useConfirmPerson();
  const assignFacesMutation = useAssignFacesToPerson();

  const selectedPerson = peopleData?.people.find(
    (person) => person.id === selectedPersonId,
  );

  const isSubmitting =
    confirmPersonMutation.isPending || assignFacesMutation.isPending;

  const backendUrl = import.meta.env.VITE_BACKEND_URL;

  const getFaceImageUrl = (face: ReviewableFace) =>
    `${backendUrl}${face.cropUrl}`;

  const getOriginalImageUrl = (mediaFileId: string) =>
    `${backendUrl}/api/v1/media/${mediaFileId}/thumbnail`;

  const closeModal = () => {
    if (isSubmitting) return;

    setSelectedReview(null);
    setSelectedPersonId("");
    setPersonName("");
    setRelationship("");
    setSubmitError("");
  };

  const handleConfirmPerson = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    if (!selectedReview || isSubmitting) return;

    const faceIds = selectedReview.members.map((member) => member.faceId);

    if (faceIds.length < 1 || faceIds.length > 200) {
      setSubmitError("Invalid number of faces.");
      return;
    }

    if (new Set(faceIds).size !== faceIds.length) {
      setSubmitError("Duplicate faces detected.");
      return;
    }

    setSubmitError("");
    setSubmitSuccess("");

    try {
      if (selectedPersonId && !selectedPerson) {
        setSubmitError(
          "Selected person could not be found. Please select again.",
        );
        return;
      }

      // Existing person selected: assign faces to that person's group.
      if (selectedPerson) {
        await assignFacesMutation.mutateAsync({
          targetPersonId: selectedPerson.id,
          faceIds,
        });

        setSubmitSuccess(
          `${faceIds.length} face(s) successfully added to ${selectedPerson.name}.`,
        );
      } else {
        // No existing person selected: create a new person.
        const name = personName.trim();

        if (name.length < 1 || name.length > 100) {
          setSubmitError("Name must contain between 1 and 100 characters.");
          return;
        }

        const result = await confirmPersonMutation.mutateAsync({
          name,
          relationship: relationship.trim() || null,
          faceIds,
        });

        setSubmitSuccess(
          result.message || `${name} was successfully confirmed.`,
        );
      }

      setSelectedReview(null);
      setSelectedPersonId("");
      setPersonName("");
      setRelationship("");
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    }
  };

  const renderGroupPhoto = (member: ReviewableFace) => (
    <div
      key={member.faceId}
      className="overflow-hidden rounded-xl border theme-border theme-surface"
    >
      <div className="aspect-[4/3] overflow-hidden theme-bg-tertiary">
        <img
          src={getOriginalImageUrl(member.mediaFileId)}
          alt={`Photo containing face ${member.faceNumber}`}
          crossOrigin="use-credentials"
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </div>

      <div className="p-3">
        <p className="truncate text-xs font-medium theme-text">
          {member.filename}
        </p>

        <p className="mt-1 text-xs theme-text-muted">
          Face #{member.faceNumber}
        </p>

        {"maxSimilarityToGroup" in member && (
          <p className="mt-1 text-xs theme-text-secondary">
            Similarity: {(member.maxSimilarityToGroup * 100).toFixed(1)}%
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen theme-bg-secondary p-5 md:p-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FiUsers className="theme-text-secondary" size={22} />
              <h1 className="text-2xl font-bold theme-text">
                People Recognition
              </h1>
            </div>

            <p className="mt-2 text-sm theme-text-secondary">
              Review faces that may belong to the same person. You decide who
              they are.
            </p>
          </div>

          <Button onClick={() => void refetch()} disabled={isFetching}>
            <FiRefreshCw className={isFetching ? "animate-spin" : ""} />
            Refresh groups
          </Button>
        </div>

        {submitSuccess && (
          <div className="mb-5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {submitSuccess}
          </div>
        )}

        {data && (
          <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { label: "Detected faces", value: data.totalFaces },
              { label: "Candidate groups", value: data.groupCount },
              { label: "Grouped faces", value: data.groupedFaces },
              { label: "Ungrouped faces", value: data.ungroupedFaces },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border theme-border theme-surface p-5"
              >
                <p className="text-sm theme-text-secondary">{stat.label}</p>
                <p className="mt-2 text-2xl font-bold theme-text">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border theme-border theme-surface p-4">
          <div>
            <p className="text-sm font-semibold theme-text">
              Similarity threshold
            </p>
            <p className="mt-1 text-xs theme-text-secondary">
              Higher values produce stricter candidate groups.
            </p>
          </div>

          <div className="relative">
            <select
              value={threshold}
              onChange={(event) => {
                setThreshold(Number(event.target.value));
                setSelectedReview(null);
                setPersonName("");
                setRelationship("");
                setSubmitError("");
                setSubmitSuccess("");
              }}
              className="appearance-none rounded-lg border theme-border theme-surface py-2 pl-3 pr-9 text-sm theme-text outline-none focus:border-[var(--border-strong)]"
            >
              <option value={0.3}>30% — More matches</option>
              <option value={0.45}>45% — Balanced</option>
              <option value={0.6}>60% — Strict</option>
            </select>

            <FiChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 theme-text-muted" />
          </div>
        </div>

        {isPending && (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="animate-pulse rounded-xl border theme-border theme-surface p-4"
              >
                <div className="mb-4 h-5 w-32 rounded theme-bg-tertiary" />
                <div className="grid grid-cols-3 gap-3">
                  {Array.from({ length: 3 }).map((_, imageIndex) => (
                    <div
                      key={imageIndex}
                      className="aspect-square rounded-lg theme-bg-tertiary"
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {isError && (
          <div className="rounded-xl border border-red-100 theme-surface p-10 text-center">
            <FiAlertCircle className="mx-auto mb-3 text-3xl text-red-500" />
            <p className="font-semibold theme-text">
              Unable to load face groups
            </p>
            <p className="mt-2 text-sm theme-text-secondary">
              Please check your backend and try again.
            </p>
            <button
              onClick={() => void refetch()}
              className="mt-5 rounded-lg theme-accent px-4 py-2 text-sm text-white"
            >
              Try again
            </button>
          </div>
        )}

        {!isPending &&
          !isError &&
          data &&
          data.groups.length === 0 &&
          data.ungrouped.length === 0 && (
            <div className="rounded-xl border border-dashed theme-border theme-surface px-5 py-20 text-center">
              <FiImage className="mx-auto mb-4 text-4xl theme-text-muted" />
              <h2 className="text-lg font-semibold theme-text">
                No candidate groups found
              </h2>
              <p className="mt-2 text-sm theme-text-secondary">
                Upload more photographs containing faces to discover potential
                matches.
              </p>
            </div>
          )}

        {!isPending && !isError && data && data.groups.length > 0 && (
          <>
            <div className="mb-4">
              <h2 className="text-lg font-semibold theme-text">
                Unknown people
              </h2>
              <p className="mt-1 text-sm theme-text-secondary">
                {data.groupCount} candidate groups found. These groups have not
                been assigned identities.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.groups.map((group, index) => {
                const representative = getRepresentativeMember(group);

                return (
                  <button
                    key={group.groupId}
                    type="button"
                    onClick={() => {
                      setSelectedReview({
                        title: "Review candidate group",
                        members: group.members,
                        faceCount: group.faceCount,
                        photoCount: group.photoCount,
                      });

                      setPersonName("");
                      setRelationship("");
                      setSubmitError("");
                      setSubmitSuccess("");
                    }}
                    className="rounded-xl border theme-border theme-surface p-4 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-md"
                  >
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold theme-text">
                          Unknown Person {index + 1}
                        </p>
                        <p className="mt-1 text-xs theme-text-secondary">
                          {group.faceCount} faces · {group.photoCount} photos
                        </p>
                      </div>

                      <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">
                        Needs review
                      </span>
                    </div>

                    <div className="flex justify-center">
                      <div className="h-32 w-32 overflow-hidden rounded-xl border theme-border theme-bg-tertiary">
                        {representative && (
                          <img
                            src={getFaceImageUrl(representative)}
                            alt={`Representative face for candidate group ${index + 1}`}
                            crossOrigin="use-credentials"
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                      </div>
                    </div>

                    <p className="mt-4 text-xs font-medium theme-text-secondary">
                      Review group →
                    </p>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {selectedReview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selectedReview.title}
            className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl theme-surface p-5 md:p-7"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-6 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold theme-text">
                  {selectedReview.title}
                </h2>
                <p className="mt-1 text-sm theme-text-secondary">
                  {selectedReview.faceCount} faces across{" "}
                  {selectedReview.photoCount} photographs
                </p>
              </div>

              <button
                onClick={closeModal}
                disabled={isSubmitting}
                aria-label="Close review"
                className="rounded-lg px-3 py-1 theme-text-secondary hover:theme-bg-tertiary disabled:opacity-50"
              >
                ✕
              </button>
            </div>

            <div className="mb-5 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              {selectedReview.faceCount === 1
                ? "This face has not been assigned to a person. Confirm its identity before continuing."
                : "These faces are AI-generated suggestions. Review them before confirming that they belong to the same person."}
            </div>

            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
              {selectedReview.members.map(renderGroupPhoto)}
            </div>

            <form
              onSubmit={handleConfirmPerson}
              className="border-t theme-border pt-5"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-2 block text-sm font-medium theme-text-secondary">
                    Who is this person?
                  </label>

                  <select
                    value={selectedPersonId}
                    onChange={(event) => {
                      setSelectedPersonId(event.target.value);
                      setSubmitError("");
                    }}
                    disabled={isPeoplePending || isSubmitting}
                    className="w-full rounded-lg border theme-border theme-surface px-4 py-3 text-sm theme-text outline-none focus:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:theme-bg-tertiary"
                  >
                    <option value="">+ Create new person</option>

                    {peopleData?.people.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                  </select>

                  {selectedPerson && (
                    <p className="mt-1 text-xs theme-text-secondary">
                      This face will be added to {selectedPerson.name}'s
                      existing group.
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium theme-text-secondary">
                    Relationship
                  </label>

                  {selectedPerson ? (
                    <input
                      type="text"
                      value={selectedPerson.relationship || ""}
                      readOnly
                      className="w-full cursor-not-allowed rounded-lg border theme-border theme-bg-tertiary px-4 py-3 text-sm theme-text-secondary"
                    />
                  ) : (
                    <CustomInputField
                      label=""
                      value={relationship}
                      onChange={(value) => {
                        setRelationship(value);
                        setSubmitError("");
                      }}
                      placeholder="Enter relationship (e.g. Mother, Friend, Colleague)"
                      className="px-4 py-3 text-sm"
                    />
                  )}
                </div>

                {!selectedPerson && (
                  <div className="md:col-span-2">
                    <CustomInputField
                      label="New person's name"
                      value={personName}
                      onChange={(value) => {
                        setPersonName(value);
                        setSubmitError("");
                      }}
                      placeholder="Enter a name (e.g. Mother, Father)"
                      className="px-4 py-3 text-sm"
                    />
                  </div>
                )}
              </div>

              {submitError && (
                <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {submitError}
                </p>
              )}

              <div className="mt-5 flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="rounded-lg border theme-border px-5 py-2.5 text-sm font-medium theme-text-secondary theme-hover disabled:opacity-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    (selectedPersonId ? !selectedPerson : !personName.trim())
                  }
                  className="rounded-lg theme-accent px-5 py-2.5 text-sm font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isSubmitting
                    ? "Saving..."
                    : selectedPerson
                      ? "Add to Existing Person"
                      : "Confirm New Person"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {!isPending && !isError && data && data.ungrouped.length > 0 && (
        <section className="mt-10">
          <div className="mb-4">
            <h2 className="text-lg font-semibold theme-text">
              Individual faces
            </h2>

            <p className="mt-1 text-sm theme-text-secondary">
              {data.ungrouped.length} faces that haven't been grouped with other
              faces. You can identify them individually.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {data.ungrouped.map((face, index) => (
              <button
                key={face.faceId}
                type="button"
                onClick={() => {
                  setSelectedReview({
                    title: "Identify individual face",
                    members: [face],
                    faceCount: 1,
                    photoCount: 1,
                  });

                  setPersonName("");
                  setRelationship("");
                  setSubmitError("");
                  setSubmitSuccess("");
                }}
                className="rounded-xl border theme-border theme-surface p-4 text-left shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold theme-text">
                    Unknown Face {index + 1}
                  </p>

                  <span className="rounded-full theme-bg-tertiary px-2 py-1 text-xs theme-text-secondary">
                    Unassigned
                  </span>
                </div>

                <div className="flex justify-center">
                  <div className="h-32 w-32 overflow-hidden rounded-xl border theme-border theme-bg-tertiary">
                    <img
                      src={getFaceImageUrl(face)}
                      alt={`Unassigned face ${index + 1}`}
                      crossOrigin="use-credentials"
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>

                <p className="mt-3 truncate text-xs theme-text-secondary">
                  {face.filename}
                </p>

                <p className="mt-2 text-xs font-medium theme-text-secondary">
                  Identify person →
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default PeopleRecognition;

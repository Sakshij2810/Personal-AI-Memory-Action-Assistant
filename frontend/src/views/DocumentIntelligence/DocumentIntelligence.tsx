import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FiFileText,
  FiUpload,
  FiRefreshCw,
  FiSearch,
  FiChevronDown,
  FiChevronUp,
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiTrash2,
} from "react-icons/fi";
import { toast } from "sonner";
import {
  fetchDocuments,
  fetchDocumentDetails,
  uploadDocuments,
  updateManualMediaDescription,
  deleteMedia,
} from "../../apis/media.api";
import type { DocumentRecord, DocumentProcessingStatus } from "./types";

const QUERY_KEY = ["documents"];

const statusClass: Record<DocumentProcessingStatus, string> = {
  pending: "border border-blue-200 bg-blue-50 text-blue-700",
  processing: "border border-amber-200 bg-amber-50 text-amber-700",
  completed: "border border-emerald-200 bg-emerald-50 text-emerald-700",
  failed: "border border-red-200 bg-red-50 text-red-700",
};

function DocumentIntelligence() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [manualDescription, setManualDescription] = useState("");

  const documentsQuery = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchDocuments,
    retry: false,
    refetchInterval: (query) => {
      const docs = query.state.data?.documents ?? [];
      return docs.some(
        (doc) =>
          doc.document_processing_status === "pending" ||
          doc.document_processing_status === "processing",
      )
        ? 3000
        : false;
    },
  });

  const detailsQuery = useQuery({
    queryKey: [...QUERY_KEY, activeId],
    queryFn: () => fetchDocumentDetails(activeId!),
    enabled: Boolean(activeId),
    retry: false,
  });

  const activeDocument = detailsQuery.data?.document;

  useEffect(() => {
    if (activeDocument && activeDocument.id === activeId) {
      setManualDescription(activeDocument.manual_description ?? "");
    }
  }, [activeId, activeDocument?.id, activeDocument?.manual_description]);

  const descriptionMutation = useMutation({
    mutationFn: (description: string) =>
      updateManualMediaDescription(activeId!, description),
    onSuccess: async () => {
      toast.success("Manual description saved.");
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: () => toast.error("Could not save the manual description."),
  });

  const uploadMutation = useMutation({
    mutationFn: uploadDocuments,
    onSuccess: (response) => {
      toast.success(`${response.count} document(s) uploaded.`);
      setSelectedFiles([]);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: () => toast.error("Document upload failed."),
  });

  const deleteMutation = useMutation({
    mutationFn: deleteMedia,
    onSuccess: async (response, mediaId) => {
      if (!response.success) {
        toast.error(response.message ?? "Could not delete this document.");
        return;
      }

      if (activeId === mediaId) {
        setActiveId(null);
        setManualDescription("");
      }

      queryClient.removeQueries({ queryKey: [...QUERY_KEY, mediaId] });
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });

      if (response.cleanupComplete === false) {
        toast.warning(
          "Document record deleted, but some associated files could not be removed.",
        );
      } else {
        toast.success("Document deleted successfully.");
      }
    },
    onError: () => toast.error("Could not delete this document."),
  });

  const handleDeleteDocument = (mediaId: string, filename: string) => {
    if (
      !window.confirm(
        `Delete "${filename}" permanently? This will also remove its extracted content.`,
      )
    ) {
      return;
    }

    deleteMutation.mutate(mediaId);
  };

  const documents = documentsQuery.data?.documents ?? [];
  const filteredDocuments = useMemo(
    () =>
      documents.filter((doc) =>
        doc.filename.toLowerCase().includes(search.toLowerCase()),
      ),
    [documents, search],
  );

  const submitUpload = () => {
    if (!selectedFiles.length) {
      toast.error("Choose at least one document.");
      return;
    }
    if (selectedFiles.length > 10) {
      toast.error("You can upload up to 10 documents at once.");
      return;
    }
    const formData = new FormData();
    selectedFiles.forEach((file) => formData.append("documents", file));
    uploadMutation.mutate(formData);
  };

  const formatSize = (bytes: number) =>
    bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  const StatusIcon = ({
    status,
  }: {
    status: DocumentProcessingStatus | null;
  }) => {
    if (status === "completed") return <FiCheckCircle />;
    if (status === "failed") return <FiAlertCircle />;
    return <FiClock />;
  };

  return (
    <main className="min-h-screen theme-bg-secondary px-4 py-8 theme-text sm:px-8">
      <div className="mx-auto max-w-7xl space-y-7">
        <header>
          <div className="flex items-center gap-3">
            <div className="rounded-xl theme-bg-tertiary p-3 theme-text-secondary">
              <FiFileText size={24} />
            </div>
            <div>
              <h1 className="text-2xl font-semibold">Document Intelligence</h1>
              <p className="mt-1 text-sm theme-text-secondary">
                Extract, review and search information from your documents.
              </p>
            </div>
          </div>
        </header>

        <section
          className="rounded-2xl border theme-border theme-surface p-5 sm:p-6"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const files = Array.from(event.dataTransfer.files ?? []);
            const pdfFiles = files.filter(
              (file) =>
                file.type === "application/pdf" ||
                file.name.toLowerCase().endsWith(".pdf"),
            );
            if (pdfFiles.length !== files.length) {
              toast.error("Document Intelligence accepts PDF files only.");
            }
            setSelectedFiles(pdfFiles.slice(0, 10));
          }}
        >
          <div className="mb-5">
            <h2 className="text-lg font-semibold">Upload your memories</h2>
            <p className="mt-1 text-sm theme-text-secondary">
              Add PDF documents to extract and search their information.
            </p>
          </div>

          <div className="rounded-xl border-2 border-dashed theme-border p-6 text-center sm:p-9">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full theme-bg-tertiary">
              <FiFileText size={22} className="theme-text-secondary" />
            </div>
            <p className="font-medium">Drag and drop your PDFs here</p>
            <p className="mt-1 text-sm theme-text-secondary">
              or choose documents from your device
            </p>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,application/pdf"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                const pdfFiles = files.filter(
                  (file) =>
                    file.type === "application/pdf" ||
                    file.name.toLowerCase().endsWith(".pdf"),
                );
                if (pdfFiles.length !== files.length) {
                  toast.error("Document Intelligence accepts PDF files only.");
                }
                if (pdfFiles.length > 10) {
                  toast.error("You can upload up to 10 PDFs at once.");
                }
                setSelectedFiles(pdfFiles.slice(0, 10));
                event.target.value = "";
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 rounded-lg border theme-border px-4 py-2 text-sm font-medium hover:theme-bg-tertiary"
            >
              Browse files
            </button>
          </div>

          <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs theme-text-secondary">
            <span>PDF only</span>
            <span>Maximum 20 MB per file</span>
            <span>Up to 10 files at once</span>
          </div>

          {selectedFiles.length > 0 && (
            <div className="mt-4 space-y-2">
              {selectedFiles.map((file, index) => (
                <div
                  key={`${file.name}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-xl theme-bg-tertiary p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FiFileText className="shrink-0 theme-text-secondary" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{file.name}</p>
                      <p className="text-xs theme-text-secondary">
                        {formatSize(file.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedFiles((current) =>
                        current.filter((_, fileIndex) => fileIndex !== index),
                      )
                    }
                    className="shrink-0 text-sm theme-text-secondary hover:theme-text"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 flex justify-end">
            <button
              onClick={submitUpload}
              disabled={uploadMutation.isPending || selectedFiles.length === 0}
              className="inline-flex items-center gap-2 rounded-lg theme-accent px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FiUpload />
              {uploadMutation.isPending ? "Uploading..." : "Upload memories"}
            </button>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold">Your documents</h2>
              <p className="text-sm theme-text-secondary">
                {documents.length} document(s)
              </p>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1 sm:w-72">
                <FiSearch className="absolute left-3 top-3 theme-text-muted" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search documents..."
                  className="w-full rounded-lg border theme-border theme-surface py-2.5 pl-9 pr-3 text-sm theme-text shadow-sm outline-none transition placeholder:theme-text-muted hover:theme-border-secondary focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--border-strong)]"
                />
              </div>
              <button
                onClick={() => void documentsQuery.refetch()}
                className="rounded-lg border theme-border p-2 hover:theme-bg-tertiary"
                title="Refresh"
              >
                <FiRefreshCw
                  className={documentsQuery.isFetching ? "animate-spin" : ""}
                />
              </button>
            </div>
          </div>

          {documentsQuery.isPending && (
            <p className="py-10 text-center theme-text-secondary">
              Loading documents...
            </p>
          )}
          {documentsQuery.isError && (
            <p className="py-10 text-center text-red-600">
              Unable to load documents.
            </p>
          )}
          {!documentsQuery.isPending &&
            !documentsQuery.isError &&
            filteredDocuments.length === 0 && (
              <div className="rounded-xl border border-dashed theme-border py-12 text-center theme-text-secondary">
                No documents found. Upload a PDF to get started.
              </div>
            )}

          <div className="space-y-3">
            {filteredDocuments.map((doc: DocumentRecord) => {
              const status = doc.document_processing_status;
              const expanded = activeId === doc.id;
              return (
                <article
                  key={doc.id}
                  className="overflow-hidden rounded-xl border theme-border theme-surface"
                >
                  <div className="flex items-center gap-2 p-2">
                    <button
                      type="button"
                      onClick={() => setActiveId(expanded ? null : doc.id)}
                      className="flex min-w-0 flex-1 items-center justify-between gap-4 rounded-lg p-2 text-left hover:theme-bg-tertiary/50"
                    >
                    <div className="flex min-w-0 items-center gap-3">
                      <FiFileText
                        className="shrink-0 theme-text-secondary"
                        size={21}
                      />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{doc.filename}</p>
                        <p className="mt-1 text-xs theme-text-secondary">
                          {formatSize(doc.file_size)} ·{" "}
                          {new Date(doc.uploaded_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium capitalize ${status ? statusClass[status] : "border border-gray-200 theme-bg-tertiary theme-text-secondary"}`}
                      >
                        <StatusIcon status={status} />
                        {status ?? "unknown"}
                      </span>
                      {expanded ? <FiChevronUp /> : <FiChevronDown />}
                    </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDocument(doc.id, doc.filename)}
                      disabled={
                        deleteMutation.isPending &&
                        deleteMutation.variables === doc.id
                      }
                      title="Delete document"
                      aria-label={`Delete ${doc.filename}`}
                      className="shrink-0 rounded-lg p-3 text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {deleteMutation.isPending &&
                      deleteMutation.variables === doc.id ? (
                        <FiRefreshCw className="animate-spin" />
                      ) : (
                        <FiTrash2 />
                      )}
                    </button>
                  </div>

                  {status === "failed" && doc.document_processing_error && (
                    <p className="px-4 pb-3 text-sm text-red-600">
                      {doc.document_processing_error}
                    </p>
                  )}

                  {expanded && (
                    <div className="border-t theme-border p-4">
                      {detailsQuery.isPending && (
                        <p className="text-sm theme-text-secondary">
                          Loading extracted content...
                        </p>
                      )}
                      {detailsQuery.isError && (
                        <p className="text-sm text-red-600">
                          Unable to load document details.
                        </p>
                      )}
                      {detailsQuery.data && (
                        <div className="space-y-5">
                          <section className="space-y-3 rounded-xl border theme-border p-4">
                            <div>
                              <h3 className="font-semibold">Manual Description</h3>
                              <p className="mt-1 text-xs theme-text-secondary">
                                Add your own context for this PDF. This stays separate from extracted document content.
                              </p>
                            </div>
                            <textarea
                              value={manualDescription}
                              onChange={(event) => setManualDescription(event.target.value)}
                              maxLength={2000}
                              rows={4}
                              placeholder="Describe this document, its purpose, people, events, or other context..."
                              className="w-full rounded-lg border theme-border theme-surface p-3 text-sm outline-none focus:border-[var(--border-strong)]"
                            />
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <span className="text-xs theme-text-secondary">
                                {manualDescription.length}/2000 characters
                              </span>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={descriptionMutation.isPending || !manualDescription.trim()}
                                  onClick={() => {
                                    setManualDescription("");
                                    descriptionMutation.mutate("");
                                  }}
                                  className="rounded-lg border theme-border px-4 py-2 text-sm font-medium theme-text-secondary disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Clear
                                </button>
                                <button
                                  type="button"
                                  disabled={descriptionMutation.isPending}
                                  onClick={() => descriptionMutation.mutate(manualDescription)}
                                  className="rounded-lg theme-button-primary px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {descriptionMutation.isPending ? "Saving..." : "Save description"}
                                </button>
                              </div>
                            </div>
                          </section>

                          <div>
                            <h3 className="mb-3 font-semibold">
                              Extracted fields
                            </h3>
                            {detailsQuery.data.fields.length === 0 ? (
                              <p className="text-sm theme-text-secondary">
                                No structured fields extracted.
                              </p>
                            ) : (
                              <div className="grid gap-3 sm:grid-cols-2">
                                {detailsQuery.data.fields.map((field) => (
                                  <div
                                    key={field.id}
                                    className="rounded-lg theme-bg-tertiary p-3"
                                  >
                                    <p className="text-xs capitalize theme-text-secondary">
                                      {field.fieldKey.replaceAll("_", " ")}
                                    </p>
                                    <p className="mt-1 break-words font-medium">
                                      {field.fieldValue}
                                    </p>
                                    <p className="mt-1 text-xs theme-text-muted">
                                      Page {field.pageNumber} ·{" "}
                                      {Math.round(field.confidence * 100)}%
                                      confidence
                                    </p>
                                    <p className="mt-2 border-l-2 theme-border-secondary pl-2 text-xs theme-text-secondary">
                                      {field.evidence}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div>
                            <h3 className="mb-3 font-semibold">
                              Extracted pages
                            </h3>
                            {detailsQuery.data.pages.map((page) => (
                              <div
                                key={page.id}
                                className="mb-3 rounded-lg theme-bg-tertiary p-4"
                              >
                                <div className="mb-2 flex justify-between text-xs theme-text-secondary">
                                  <span>Page {page.pageNumber}</span>
                                  <span>{page.characterCount} characters</span>
                                </div>
                                <p className="whitespace-pre-wrap break-words text-sm leading-6 theme-text-secondary">
                                  {page.text ||
                                    "No text extracted from this page."}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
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

export default DocumentIntelligence;

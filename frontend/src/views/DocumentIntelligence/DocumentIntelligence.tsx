import { useMemo, useState } from "react";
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
} from "react-icons/fi";
import { toast } from "sonner";
import {
  fetchDocuments,
  fetchDocumentDetails,
  uploadDocuments,
} from "../../apis/media.api";
import type {
  DocumentRecord,
  DocumentProcessingStatus,
} from "./types";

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

  const uploadMutation = useMutation({
    mutationFn: uploadDocuments,
    onSuccess: (response) => {
      toast.success(`${response.count} document(s) uploaded.`);
      setSelectedFiles([]);
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: () => toast.error("Document upload failed."),
  });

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

  const StatusIcon = ({ status }: { status: DocumentProcessingStatus | null }) => {
    if (status === "completed") return <FiCheckCircle />;
    if (status === "failed") return <FiAlertCircle />;
    return <FiClock />;
  };

  return (
    <main className="min-h-screen bg-[#f8f9fb] px-4 py-8 text-[#0A0A0A] sm:px-8">
      <div className="mx-auto max-w-7xl space-y-7">
        <header>
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-black/5 p-3 text-gray-700">
              <FiFileText size={24} />
            </div>
            <div>
              <h1 className="text-2xl font-semibold">Document Intelligence</h1>
              <p className="mt-1 text-sm text-gray-500">
                Extract, review and search information from your documents.
              </p>
            </div>
          </div>
        </header>

        <section className="rounded-2xl border border-black/10 bg-white p-5">
          <h2 className="mb-2 font-medium">Upload documents</h2>
          <p className="mb-4 text-sm text-gray-500">
            PDF, JPEG, PNG or WEBP · Maximum 20 MB per file · Up to 10 files
          </p>
          <input
            type="file"
            multiple
            accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
            onChange={(event) =>
              setSelectedFiles(Array.from(event.target.files ?? []))
            }
            className="block w-full text-sm text-gray-700 file:mr-4 file:rounded-lg file:border-0 file:bg-gray-100 file:px-4 file:py-2 file:text-gray-800 hover:file:bg-gray-200"
          />
          {selectedFiles.length > 0 && (
            <p className="mt-2 text-xs text-gray-500">
              {selectedFiles.length} file(s) selected
            </p>
          )}
          <button
            onClick={submitUpload}
            disabled={uploadMutation.isPending || selectedFiles.length === 0}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-black px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-gray-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600 disabled:opacity-100"
          >
            <FiUpload />
            {uploadMutation.isPending ? "Uploading..." : "Upload documents"}
          </button>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold">Your documents</h2>
              <p className="text-sm text-gray-500">
                {documents.length} document(s)
              </p>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1 sm:w-72">
                <FiSearch className="absolute left-3 top-3 text-gray-400" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search documents..."
                  className="w-full rounded-lg border border-black/10 bg-white py-2.5 pl-9 pr-3 text-sm text-gray-900 shadow-sm outline-none transition placeholder:text-gray-400 hover:border-black/20 focus:border-black/40 focus:ring-2 focus:ring-black/5"
                />
              </div>
              <button
                onClick={() => void documentsQuery.refetch()}
                className="rounded-lg border border-black/10 p-2 hover:bg-gray-100"
                title="Refresh"
              >
                <FiRefreshCw className={documentsQuery.isFetching ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          {documentsQuery.isPending && (
            <p className="py-10 text-center text-gray-500">Loading documents...</p>
          )}
          {documentsQuery.isError && (
            <p className="py-10 text-center text-red-600">Unable to load documents.</p>
          )}
          {!documentsQuery.isPending && !documentsQuery.isError && filteredDocuments.length === 0 && (
            <div className="rounded-xl border border-dashed border-black/10 py-12 text-center text-gray-500">
              No documents found. Upload a PDF or image to get started.
            </div>
          )}

          <div className="space-y-3">
            {filteredDocuments.map((doc: DocumentRecord) => {
              const status = doc.document_processing_status;
              const expanded = activeId === doc.id;
              return (
                <article
                  key={doc.id}
                  className="overflow-hidden rounded-xl border border-black/10 bg-white"
                >
                  <button
                    onClick={() => setActiveId(expanded ? null : doc.id)}
                    className="flex w-full items-center justify-between gap-4 p-4 text-left hover:bg-gray-100/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <FiFileText className="shrink-0 text-gray-700" size={21} />
                      <div className="min-w-0">
                        <p className="truncate font-medium">{doc.filename}</p>
                        <p className="mt-1 text-xs text-gray-500">
                          {formatSize(doc.file_size)} · {new Date(doc.uploaded_at).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium capitalize ${status ? statusClass[status] : "border border-gray-200 bg-gray-100 text-gray-600"}`}>
                        <StatusIcon status={status} />
                        {status ?? "unknown"}
                      </span>
                      {expanded ? <FiChevronUp /> : <FiChevronDown />}
                    </div>
                  </button>

                  {status === "failed" && doc.document_processing_error && (
                    <p className="px-4 pb-3 text-sm text-red-600">
                      {doc.document_processing_error}
                    </p>
                  )}

                  {expanded && (
                    <div className="border-t border-black/10 p-4">
                      {detailsQuery.isPending && <p className="text-sm text-gray-500">Loading extracted content...</p>}
                      {detailsQuery.isError && <p className="text-sm text-red-600">Unable to load document details.</p>}
                      {detailsQuery.data && (
                        <div className="space-y-5">
                          <div>
                            <h3 className="mb-3 font-semibold">Extracted fields</h3>
                            {detailsQuery.data.fields.length === 0 ? (
                              <p className="text-sm text-gray-500">No structured fields extracted.</p>
                            ) : (
                              <div className="grid gap-3 sm:grid-cols-2">
                                {detailsQuery.data.fields.map((field) => (
                                  <div key={field.id} className="rounded-lg bg-gray-50 p-3">
                                    <p className="text-xs capitalize text-gray-500">
                                      {field.fieldKey.replaceAll("_", " ")}
                                    </p>
                                    <p className="mt-1 break-words font-medium">{field.fieldValue}</p>
                                    <p className="mt-1 text-xs text-gray-400">
                                      Page {field.pageNumber} · {Math.round(field.confidence * 100)}% confidence
                                    </p>
                                    <p className="mt-2 border-l-2 border-black/30 pl-2 text-xs text-gray-500">
                                      {field.evidence}
                                    </p>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          <div>
                            <h3 className="mb-3 font-semibold">Extracted pages</h3>
                            {detailsQuery.data.pages.map((page) => (
                              <div key={page.id} className="mb-3 rounded-lg bg-gray-50 p-4">
                                <div className="mb-2 flex justify-between text-xs text-gray-500">
                                  <span>Page {page.pageNumber}</span>
                                  <span>{page.characterCount} characters</span>
                                </div>
                                <p className="whitespace-pre-wrap break-words text-sm leading-6 text-gray-700">
                                  {page.text || "No text extracted from this page."}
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

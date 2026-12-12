import api from "../utils/axios";
import { server_base_endpoints } from "../utils/server_base_endpoints";
import type { MultipleUploadImageResponse } from "../views/MediaUploads/types";
import type { GalleryResponse } from "../views/Storage/types";
import type { DeleteMediaResponse } from "./types";

// Fetch all gallery images
export const fetchGalleryImages = async (): Promise<GalleryResponse> => {
  const { data } = await api.get<GalleryResponse>(
    server_base_endpoints.media.get_all_images,
  );

  return data;
};

// Delete any media item (image, document, audio, or video).
export const deleteMedia = async (
  mediaId: string,
): Promise<DeleteMediaResponse> => {
  const { data } = await api.delete<DeleteMediaResponse>(
    server_base_endpoints.media.delete_img(mediaId),
  );

  return data;
};

// Backward-compatible alias used by Image Gallery.
export const deleteGalleryImage = deleteMedia;

// Upload multiple images to the backend.
export const uploadImages = async (
  formData: FormData,
): Promise<MultipleUploadImageResponse> => {
  const { data } = await api.post<MultipleUploadImageResponse>(
    server_base_endpoints.media.upload_multiple_img,
    formData,
  );

  return data;
};


import type {
  DocumentsResponse,
  DocumentDetailsResponse,
} from "../views/DocumentIntelligence/types";

export const fetchDocuments = async (): Promise<DocumentsResponse> => {
  const { data } = await api.get<DocumentsResponse>(
    server_base_endpoints.media.get_documents,
  );
  return data;
};

export const fetchDocumentDetails = async (
  documentId: string,
): Promise<DocumentDetailsResponse> => {
  const { data } = await api.get<DocumentDetailsResponse>(
    server_base_endpoints.media.get_document(documentId),
  );
  return data;
};

export const uploadDocuments = async (
  formData: FormData,
): Promise<{ success: boolean; count: number; processingQueued: boolean }> => {
  const { data } = await api.post(
    server_base_endpoints.media.upload_documents,
    formData,
  );
  return data;
};

// Update or clear the user-provided description for any media type.
export const updateManualMediaDescription = async (
  mediaId: string,
  description: string,
): Promise<void> => {
  await api.patch(
    server_base_endpoints.media.update_manual_description(mediaId),
    { description },
  );
};

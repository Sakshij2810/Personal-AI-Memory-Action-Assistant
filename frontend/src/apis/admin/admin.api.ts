import api from "../../utils/axios";
import { server_base_endpoints } from "../../utils/server_base_endpoints";

export interface AdminOverview {
  users: {
    registered: number;
    betaLimit: number;
    remainingSlots: number;
  };
  media: {
    total: number;
    images: number;
    audio: number;
    video: number;
    documents: number;
    uploaded: number;
    failed: number;
  };
  storage: {
    originalBytes: string;
    generatedBytes: string;
    actualStoredBytes: string;
    pendingReservationBytes: string;
    pendingReservations: number;
  };
}

export interface AdminUser {
  id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  media_count: string;
  original_storage_bytes: string;
  generated_storage_bytes: string;
  actual_stored_bytes: string;
}

export interface AdminUsersResponse {
  users: AdminUser[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export const fetchAdminOverview = async () => {
  const { data } = await api.get(server_base_endpoints.admin.overview);
  return data as { success: boolean; overview: AdminOverview };
};

export const fetchAdminUsers = async (
  page: number,
  limit: number,
  search: string,
) => {
  const { data } = await api.get(server_base_endpoints.admin.users, {
    params: { page, limit, search },
  });

  return data as AdminUsersResponse & { success: boolean };
};

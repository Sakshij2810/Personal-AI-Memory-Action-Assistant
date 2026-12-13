import { useQuery } from "@tanstack/react-query";
import {
  fetchAdminOverview,
  fetchAdminUsers,
} from "../apis/admin/admin.api";

export function useAdminOverview() {
  return useQuery({
    queryKey: ["admin", "overview"],
    queryFn: fetchAdminOverview,
    retry: false,
    refetchOnWindowFocus: true,
  });
}

export function useAdminUsers(
  page: number,
  limit: number,
  search: string,
) {
  return useQuery({
    queryKey: ["admin", "users", page, limit, search],
    queryFn: () => fetchAdminUsers(page, limit, search),
    retry: false,
    placeholderData: (previousData) => previousData,
  });
}

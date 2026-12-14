import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import {
  fetchCurrentUser,
  loginWithGoogle,
  logoutUser,
} from "../apis/auth.api";
import { signInWithPopup } from "firebase/auth";
import { auth, provider } from "../utils/firebase";

export function useCurrentUser() {
  return useQuery({
    queryKey: ["current-user"],
    queryFn: fetchCurrentUser,
    staleTime: 5 * 60 * 1000,

    retry: (failureCount, error: unknown) => {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;

      if (status === 401 || status === 403) return false;

      if (status !== undefined && status >= 400 && status < 500) {
        return false;
      }

      return failureCount < 24;
    },

    retryDelay: (attemptIndex) =>
      Math.min(1000 * 2 ** attemptIndex, 10000),

    refetchOnWindowFocus: false,
  });
}

export function useGoogleLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const result = await signInWithPopup(auth, provider);
      const token = await result.user.getIdToken();
      return loginWithGoogle(token);
    },

    onSuccess: (userData) => {
      queryClient.setQueryData(["current-user"], userData);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: logoutUser,

    onSuccess: (data) => {
      if (data?.success) {
        queryClient.clear();
      }
    },
  });
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { assignFaceToPerson } from "../apis/face-groups.api";

interface AssignFacesInput {
  targetPersonId: string;
  faceIds: string[];
}

export const useAssignFacesToPerson = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ targetPersonId, faceIds }: AssignFacesInput) => {
      if (faceIds.length === 0) {
        throw new Error("At least one face must be selected.");
      }

      const assignedFaceIds: string[] = [];

      for (const faceId of faceIds) {
        await assignFaceToPerson(targetPersonId, faceId);
        assignedFaceIds.push(faceId);
      }

      return {
        assignedCount: assignedFaceIds.length,
        assignedFaceIds,
      };
    },

    onSettled: async (_data, _error, variables) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["face-groups"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["people"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["person-gallery", variables.targetPersonId],
        }),
      ]);
    },
  });
};

const VIDEO_WORD = /\bvideos?\b/i;

const EXPLICIT_GALLERY =
  /\b(video\s+)?(gallery|galleries|library|libraries)\b/i;

const COLLECTION_REQUEST =
  /\b(show|display|list|share|open|browse|view|get)\b/i;

const COLLECTION_SCOPE =
  /\b(all|every|entire|complete|uploaded)\b/i;

const PERSONAL_COLLECTION =
  /\b(my|our)\s+(?:uploaded\s+)?videos?\b/i;

const FIRST_PERSON_UPLOAD =
  /\bvideos?\s+(?:i|we)\s+(?:have\s+)?uploaded\b/i;

export function isVideoGalleryRequest(query: string): boolean {
  const normalized = query.trim();

  if (!normalized || !VIDEO_WORD.test(normalized)) {
    return false;
  }

  const hasCollectionAction = COLLECTION_REQUEST.test(normalized);

  if (!hasCollectionAction) {
    return false;
  }

  if (EXPLICIT_GALLERY.test(normalized)) {
    return true;
  }

  if (
    PERSONAL_COLLECTION.test(normalized) ||
    FIRST_PERSON_UPLOAD.test(normalized)
  ) {
    return true;
  }

  return COLLECTION_SCOPE.test(normalized);
}

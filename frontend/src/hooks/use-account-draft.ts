import { useCurrentUser } from "@/features/auth/use-current-user";
import { useDraft } from "./use-draft";

export function accountDraftKey(key: string, userId: string, businessId?: string) {
  return key + ":v2:" + JSON.stringify([businessId ?? null, userId]);
}

export function useAccountDraft<T>(key: string, initial: T) {
  const user = useCurrentUser();
  return useDraft(accountDraftKey(key, user.id, user.businessId), initial);
}

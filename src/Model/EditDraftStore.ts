import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Drafts, EditDraft, pruneDrafts, putDraft, removeDraft } from "./EditDraft";
import useStore from "./Store";

type EditDraftState = {
  drafts: Drafts;
  setDraft: (draft: EditDraft) => void;
  /** Drop the draft with the given key, if there is one */
  clearDraft: (key: string) => void;
  /** Drop the drafts of activities that no longer exist */
  pruneDrafts: (activityUuids: Set<string>) => void;
};

/**
 * Unsaved Edit Data Point drafts, a few per activity. Persisted under their own key,
 * apart from the main store, so that saving one on every keystroke does not reserialize
 * all activities.
 */
const useEditDraftStore = create<EditDraftState>()(
  persist(
    (set) => ({
      drafts: {},
      setDraft: (draft: EditDraft) => set((state) => ({ drafts: putDraft(state.drafts, draft) })),
      clearDraft: (key: string) => set((state) => ({ drafts: removeDraft(state.drafts, key) })),
      pruneDrafts: (activityUuids: Set<string>) =>
        set((state) => ({ drafts: pruneDrafts(state.drafts, activityUuids) })),
    }),
    {
      name: "editDataPointDraft",
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ drafts: state.drafts }),
      // Version 0 kept a single draft that did not say how to reopen it; it is dropped
      migrate: () => ({ drafts: {} }),
    },
  ),
);

// A deleted activity, or one replaced by a restored backup, takes its drafts with it
useStore.subscribe((state, prev) => {
  if (state.activities !== prev.activities) {
    useEditDraftStore.getState().pruneDrafts(new Set(Object.keys(state.activities)));
  }
});

export default useEditDraftStore;

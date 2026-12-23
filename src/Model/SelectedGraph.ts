import { createContext } from "react";

/**
 * Which of a screen's graphs holds a selection, so that selecting in one clears the
 * other's: given by the screen that shows the graphs. Elsewhere every graph may select.
 */
export const SelectedGraphContext = createContext<{
  selected: string | null;
  setSelected: (graphUuid: string | null) => void;
}>({ selected: null, setSelected: () => {} });

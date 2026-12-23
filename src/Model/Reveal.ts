import React, { createContext } from "react";
import type { View } from "react-native";

/**
 * Scrolls the screen, if needed, so that a view shows in full: given by a scrolling screen
 * to what it holds, such as a graph's selection box, which grows upward and could start
 * above the screen's top. Elsewhere it does nothing.
 */
export const RevealContext = createContext<(view: React.ComponentRef<typeof View>) => void>(() => {});

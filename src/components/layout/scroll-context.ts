import { createContext, type RefObject, useContext } from "react";

export const ScrollContainerContext = createContext<RefObject<HTMLDivElement | null> | null>(null);

export function useScrollContainerRef(): RefObject<HTMLDivElement | null> | null {
  return useContext(ScrollContainerContext);
}

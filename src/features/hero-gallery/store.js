import { create } from "zustand";

export const useGallery = create(set => ({
  focusId: null,
  detailId: null,
  nearestIndex: 0,
  activeIndex: 0,
  hoverId: null,
  infiniteScroll: false,
  setInfiniteScroll: infiniteScroll => set({ infiniteScroll }),
  setNearestIndex: nearestIndex => set(state => ({
    nearestIndex,
    activeIndex: state.focusId ? state.activeIndex : nearestIndex,
  })),
  focus: (id, index) => set({ focusId: id, activeIndex: index }),
  openDetail: id => set({ detailId: id }),
  closeDetail: () => set({ detailId: null }),
  clearFocus: () => set(state => ({
    focusId: null,
    detailId: null,
    activeIndex: state.nearestIndex,
  })),
  setHoverId: hoverId => set({ hoverId }),
}));

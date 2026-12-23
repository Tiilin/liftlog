let wanted = false;

/** Call before opening the exercise catalogue from a search field: its own search field takes over. */
export const focusSearchOnOpen = () => {
  wanted = true;
};

/** Whether to focus the search field now. True once per call above, so going back to the catalogue doesn't open the keyboard. */
export function takeSearchFocus(): boolean {
  const was = wanted;
  wanted = false;
  return was;
}

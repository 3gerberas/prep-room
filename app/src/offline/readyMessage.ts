/**
 * The status line after the running app reports "offline ready". A failed update comes first: the old app is still ready,
 * but saying only that would hide that the update did not happen.
 */
export const readyMessage = (files: number, updateFailure: string) =>
  updateFailure || `Offline download ready: ${files} app files, including all diagrams. Videos still need Internet.`;

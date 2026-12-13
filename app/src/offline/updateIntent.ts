/** The sidebar's Update App button asks the Updates tab to start the update as soon as it has checked, if nothing unfinished is affected. Read once. */
let wanted = false;
export const wantUpdate = () => {
  wanted = true;
};
export const takeUpdateIntent = () => {
  const w = wanted;
  wanted = false;
  return w;
};

// API enum values read as words on screen: "CriticalIllness" becomes "Critical illness",
// "UnderReview" becomes "Under review". Values that are already one word stay as they are.
export function words(value: string): string {
  const s = value.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

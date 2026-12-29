/** Adds a typed condition, allergy or medicine to a list. "None" goes once there is something to list. */
export function addToList(list: string[], typed: string): string[] {
  const item = typed.trim()
  return !item || list.includes(item) ? list : [...list.filter(i => i !== 'None'), item]
}

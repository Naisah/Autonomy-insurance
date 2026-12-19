import type { AssignHook } from '../login/store.js';
import { assignNewClient } from '../assignment/assign.js';

// T026 assignment: the Available agent with room and the fewest clients, or null (waiting).
// Tests can swap the hook with setAssignHook.
let hook: AssignHook = assignNewClient;

export function setAssignHook(h: AssignHook | undefined): void {
  hook = h ?? assignNewClient;
}

export const assignAgent: AssignHook = (clientId, tx) => hook(clientId, tx);

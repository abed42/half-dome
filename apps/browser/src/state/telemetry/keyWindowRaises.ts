import type { ConsentToken } from "./choice";
import { consentOrNow, countFor } from "./countFor";

let commandRaises = 0;

export const noteCommandKeyWindowRaise = (consent: ConsentToken | null) => countFor(consentOrNow(consent), () => void commandRaises++);

export function takeKeyWindowRaises() {
  const taken = { command_key_window_raises: commandRaises };
  commandRaises = 0;
  return taken;
}

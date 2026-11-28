import { AsyncLocalStorage } from "node:async_hooks";
import { COLOC, describeHousehold } from "../public/household.mjs";

const active = new AsyncLocalStorage();
const defaultHousehold = describeHousehold(COLOC);

export const getHousehold = () => active.getStore()?.household || defaultHousehold;
export const getWorkspace = () => active.getStore();
export const isPerson = p => getHousehold().isPerson(p);
export const isBathroom = k => getHousehold().isBathroom(k);

export function runInWorkspace(record, member, handler) {
  return active.run({ record, member, household: describeHousehold(record.config) }, handler);
}

import { browserApi } from './browserAdapter';
import { isTauri, tauriApi, type IstoryaApi } from './ipc';

export const api: IstoryaApi = isTauri() ? tauriApi : browserApi;
export type { IstoryaApi };

/** 資料套件裡「寫入」的那一半：我們改資料都走 @kit/data 的 api()，用不到。只留 QueryClient 會叫到的幾支。 */
export class MutationCache {
  constructor(config = {}) {
    this.config = config;
  }
  find = () => undefined;
  findAll = () => [];
  getAll = () => [];
  subscribe = () => () => undefined;
  clear() {}
  notify() {}
  resumePausedMutations = () => Promise.resolve();
}

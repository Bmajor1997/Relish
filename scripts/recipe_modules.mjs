// Run dependency-free recipe modules in Node the same way the app resolves them.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context);
      } catch (error) {
        if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
      }
    }
    return next(specifier, context);
  },
});

export const root = new URL("../", import.meta.url);
export const app = (file) => new URL(`apps/mobile/src/recipes/${file}`, root).href;

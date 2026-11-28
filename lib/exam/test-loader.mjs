// Lets `node --test` follow the app's extensionless TypeScript imports.
import { register } from "node:module";

const hooks = `export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    if (specifier.startsWith(".")) return next(specifier + ".ts", context);
    throw error;
  }
}`;

register(`data:text/javascript,${encodeURIComponent(hooks)}`);

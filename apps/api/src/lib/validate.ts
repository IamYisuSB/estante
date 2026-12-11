import { zValidator } from '@hono/zod-validator';
import type { ValidationTargets } from 'hono';
import type { ZodType } from 'zod';

/** zValidator que responde `{ error, issues }` con un mensaje legible en vez del ZodError crudo. */
export const validate = <T extends ZodType, Target extends keyof ValidationTargets>(target: Target, schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      const first = issues[0];
      return c.json({ error: first ? `${first.path || target}: ${first.message}` : 'Datos no válidos', issues }, 400);
    }
  });

import { z } from "zod";
import { ApiError } from "../utils/ApiError.js";

function fail(error) {
  const flat = z.flattenError(error);
  const errors = {};
  for (const [k, v] of Object.entries(flat.fieldErrors)) if (v) errors[k] = v;
  if (flat.formErrors.length) errors._form = flat.formErrors;
  const first = error.issues[0];
  const msg = first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input";
  throw ApiError.badRequest(msg, errors);
}

export function validate(schemas) {
  return (req, _res, next) => {
    if (schemas.body) {
      const r = schemas.body.safeParse(req.body ?? {});
      if (!r.success) fail(r.error);
      req.body = r.data;
    }
    if (schemas.query) {
      const r = schemas.query.safeParse(req.query);
      if (!r.success) fail(r.error);
      req.validatedQuery = r.data;
    }
    if (schemas.params) {
      const r = schemas.params.safeParse(req.params);
      if (!r.success) fail(r.error);
    }
    next();
  };
}
